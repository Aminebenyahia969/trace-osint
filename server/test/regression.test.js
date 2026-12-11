// Security regression tests: injection, XSS payloads, IDOR with malformed
// identifiers, mass assignment, sensitive fields and request limits.
// Runs only with TEST_DATABASE_URL (a disposable database). Module runners
// are stubbed, so no external network access happens. Uses unique emails
// and removes its own users and investigations afterwards.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';

const TEST_DB = process.env.TEST_DATABASE_URL;
const PASSWORD = 'Regression-test-passphrase-3';

const SQLI = ["' OR '1'='1", "'; DROP TABLE \"User\"; --", '%\' OR 1=1 --', '\\', '"', "1' UNION SELECT * FROM \"Session\" --"];
const XSS = '<img src=x onerror=alert(1)><script>alert("x")</script>';
const SENSITIVE = /passwordHash|tokenHash|argon2|\$argon/i;

describe('security regression', { skip: !TEST_DB && 'TEST_DATABASE_URL not set' }, () => {
    let server;
    let base;
    let db;
    let disconnectDb;
    let runners;
    const originals = {};

    const run = Date.now().toString(36);
    const email = name => `${name}-${run}@regress.example`;
    const users = {};

    before(async () => {
        process.env.DATABASE_URL = TEST_DB;
        process.env.REGISTER_RATE_LIMIT_PER_HOUR = '1000';
        process.env.LOGIN_RATE_LIMIT_PER_15_MIN = '1000';

        const dbModule = await import('../lib/db.js');
        db = dbModule.getDb();
        disconnectDb = dbModule.disconnectDb;

        ({ MODULE_RUNNERS: runners } = await import('../services/moduleRunners.js'));
        Object.assign(originals, runners);
        runners.dns = async () => ({ records: { A: ['192.0.2.10'], AAAA: [], MX: [], NS: [], TXT: [XSS] } });
        runners.whois = async () => ({ information: { registrar: XSS } });
        runners.ssl = async () => ({ certificate: { issuer: { O: XSS }, certificateValid: true } });
        runners.technologies = async () => ({ technologies: [] });
        runners.subdomains = async () => ({ totalFound: 0, sources: {}, subdomains: [] });

        const { default: app } = await import('../app.js');
        server = app.listen(0);
        await new Promise(resolve => server.once('listening', resolve));
        base = `http://127.0.0.1:${server.address().port}`;

        for (const name of ['carol', 'dave']) {
            const result = await call('POST', '/api/auth/register', { body: { name: `Test ${name}`, email: email(name), password: PASSWORD } });
            assert.equal(result.status, 201);
            users[name] = { id: result.body.user.id, cookie: result.cookie, raw: result.rawCookie, body: result.body };
        }

        const { hashPassword } = await import('../lib/password.js');
        const admin = await db.user.create({
            data: { email: email('admin'), name: 'Test Admin', role: 'ADMIN', passwordHash: await hashPassword(PASSWORD) }
        });
        const login = await call('POST', '/api/auth/login', { body: { email: email('admin'), password: PASSWORD } });
        users.admin = { id: admin.id, cookie: login.cookie, body: login.body };
    });

    after(async () => {
        Object.assign(runners, originals);
        const ids = Object.values(users).map(user => user.id);
        await db?.investigation.deleteMany({ where: { ownerId: { in: ids } } });
        await db?.user.deleteMany({ where: { id: { in: ids } } });
        server?.close();
        await disconnectDb?.();
    });

    async function call(method, path, { body, cookie, headers: extra = {}, raw } = {}) {
        const headers = { ...extra };
        if (body !== undefined || raw !== undefined) headers['Content-Type'] = 'application/json';
        if (cookie) headers.Cookie = cookie;

        const response = await fetch(base + path, { method, headers, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined) });
        const type = response.headers.get('content-type') || '';
        const setCookie = response.headers.get('set-cookie');
        const text = type.includes('json') ? await response.text() : null;

        return {
            status: response.status,
            headers: response.headers,
            type,
            text,
            body: text !== null ? JSON.parse(text) : await response.arrayBuffer(),
            cookie: setCookie ? setCookie.split(';')[0] : null,
            rawCookie: setCookie
        };
    }

    const as = name => ({ cookie: users[name].cookie });

    async function waitForRun(runId, name) {
        for (let i = 0; i < 100; i++) {
            const { status, body } = await call('GET', `/api/runs/${runId}`, as(name));
            if (status === 200 && !['queued', 'running'].includes(body.run.status)) return body.run;
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        throw new Error('Run did not finish in time');
    }

    let carolInvestigation;
    let carolRun;

    async function carolData() {
        if (carolInvestigation) return;
        const created = await call('POST', '/api/investigations', { body: { target: `carol-${run}.example`, name: XSS }, ...as('carol') });
        assert.equal(created.status, 201);
        carolInvestigation = created.body.investigation.id;
        carolRun = created.body.run.id;
        assert.equal((await waitForRun(carolRun, 'carol')).status, 'completed');
    }

    test('session cookies are HttpOnly, SameSite and never exposed in response bodies', () => {
        const cookie = users.carol.raw;
        assert.match(cookie, /HttpOnly/i);
        assert.match(cookie, /SameSite=Lax/i);
        assert.match(cookie, /Path=\//i);
        const token = users.carol.cookie.split('=')[1];
        assert.ok(!JSON.stringify(users.carol.body).includes(token), 'token must not be in the body');
    });

    test('no password hashes or session hashes in any account response', async () => {
        const responses = [
            JSON.stringify(users.carol.body),
            JSON.stringify(users.admin.body),
            (await call('GET', '/api/auth/me', as('carol'))).text,
            (await call('GET', '/api/admin/users', as('admin'))).text,
            (await call('GET', '/api/admin/stats', as('admin'))).text
        ];
        for (const text of responses) assert.doesNotMatch(text, SENSITIVE);
    });

    test('SQL injection strings in search parameters are treated as plain text', async () => {
        await carolData();
        const before = await db.user.count();

        for (const payload of SQLI) {
            const q = encodeURIComponent(payload);
            const own = await call('GET', `/api/investigations?q=${q}&type=${q}`, as('dave'));
            assert.equal(own.status, 200, payload);
            assert.equal(own.body.investigations.length, 0, `dave sees nothing for ${payload}`);

            const users = await call('GET', `/api/admin/users?q=${q}&role=${q}&status=${q}`, as('admin'));
            assert.ok([200, 400].includes(users.status), `admin users ${payload}: ${users.status}`);
            // Any match must literally contain the payload (plain substring search).
            if (users.status === 200) {
                for (const user of users.body.users) {
                    assert.ok(`${user.email} ${user.name}`.toLowerCase().includes(payload.toLowerCase()), payload);
                }
            }

            const oversight = await call('GET', `/api/admin/investigations?q=${q}&owner=${q}`, as('admin'));
            assert.equal(oversight.status, 200, payload);
            for (const item of oversight.body.investigations) {
                assert.ok(`${item.name} ${item.target}`.toLowerCase().includes(payload.toLowerCase()), payload);
            }

            const graph = await call('GET', `/api/graph?investigationIds=${q}`, as('dave'));
            assert.ok([200, 400].includes(graph.status), `graph ${payload}: ${graph.status}`);
        }

        assert.equal(await db.user.count(), before, 'no rows were added or removed');
    });

    test('malformed and foreign identifiers return 404, never 500', async () => {
        await carolData();
        const bad = ['not-a-uuid', "1' OR '1'='1", '..%2F..%2Fetc%2Fpasswd', '00000000-0000-0000-0000-000000000000'];

        for (const id of bad) {
            for (const [method, path, body] of [
                ['GET', `/api/investigations/${id}`],
                ['PATCH', `/api/investigations/${id}`, { name: 'x' }],
                ['DELETE', `/api/investigations/${id}`],
                ['GET', `/api/investigations/${id}/graph`],
                ['PUT', `/api/investigations/${id}/map-layout`, { positions: {} }],
                ['GET', `/api/runs/${id}`],
                ['GET', `/api/runs/${id}/report.pdf`],
                ['POST', `/api/runs/${id}/cancel`],
                ['PATCH', `/api/admin/users/${id}`, { status: 'disabled' }]
            ]) {
                const who = path.startsWith('/api/admin') ? 'admin' : 'dave';
                const result = await call(method, path, { body, ...as(who) });
                assert.equal(result.status, 404, `${method} ${path} → ${result.status}`);
            }
        }
    });

    test('mass assignment: ownership, role and ids cannot be set through request bodies', async () => {
        await carolData();

        const created = await call('POST', '/api/investigations', {
            body: { target: `dave-${run}.example`, ownerId: users.carol.id, id: carolInvestigation, owner: { connect: { id: users.carol.id } } },
            ...as('dave')
        });
        assert.equal(created.status, 201);
        assert.notEqual(created.body.investigation.id, carolInvestigation);
        const stored = await db.investigation.findUnique({ where: { id: created.body.investigation.id } });
        assert.equal(stored.ownerId, users.dave.id);
        await waitForRun(created.body.run.id, 'dave');

        const patched = await call('PATCH', `/api/investigations/${created.body.investigation.id}`, {
            body: { name: 'renamed', ownerId: users.carol.id, target: 'evil.example' },
            ...as('dave')
        });
        assert.equal(patched.status, 200);
        const after = await db.investigation.findUnique({ where: { id: created.body.investigation.id } });
        assert.equal(after.ownerId, users.dave.id);
        assert.equal(after.target, `dave-${run}.example`);

        // Registration ignores role, and the account stays a USER.
        const reg = await call('POST', '/api/auth/register', {
            body: { name: 'Mallory', email: email('mallory'), password: PASSWORD, role: 'ADMIN', status: 'ACTIVE', isAdmin: true }
        });
        assert.equal(reg.status, 201);
        users.mallory = { id: reg.body.user.id, cookie: reg.cookie };
        assert.equal(reg.body.user.role, 'user');
        assert.equal((await call('GET', '/api/admin/stats', as('mallory'))).status, 403);
    });

    test('stored XSS payloads are returned as inert JSON data and do not break reports', async () => {
        await carolData();

        const detail = await call('GET', `/api/investigations/${carolInvestigation}`, as('carol'));
        assert.equal(detail.status, 200);
        assert.match(detail.type, /application\/json/);
        assert.equal(detail.headers.get('x-content-type-options'), 'nosniff');
        assert.equal(detail.body.investigation.name, XSS, 'stored verbatim; React escapes it on render');

        const pdf = await call('GET', `/api/runs/${carolRun}/report.pdf`, as('carol'));
        assert.equal(pdf.status, 200);
        assert.match(pdf.type, /application\/pdf/);
        assert.match(pdf.headers.get('content-disposition') || '', /attachment/);
        assert.doesNotMatch(pdf.headers.get('content-disposition') || '', /[<>"]script/i);
    });

    test('oversized bodies, bad JSON and huge page sizes are handled safely', async () => {
        const big = await call('POST', '/api/investigations', { raw: JSON.stringify({ target: 'a.example', name: 'x'.repeat(200 * 1024) }), ...as('dave') });
        assert.equal(big.status, 413);
        assert.match(big.type, /json/);

        const malformed = await call('POST', '/api/investigations', { raw: '{"target":', ...as('dave') });
        assert.equal(malformed.status, 400);
        assert.doesNotMatch(malformed.text, /at .*\.js:\d+/, 'no stack traces');

        const page = await call('GET', '/api/investigations?pageSize=100000&page=-5', as('dave'));
        assert.equal(page.status, 200);
        assert.ok(page.body.pageSize <= 100, `pageSize clamped, got ${page.body.pageSize}`);

        const longName = await call('POST', '/api/investigations', { body: { target: `x-${run}.example`, name: 'n'.repeat(500) }, ...as('dave') });
        assert.equal(longName.status, 400);
    });

    test('state-changing requests from another origin are refused, same-origin ones allowed', async () => {
        const evil = await call('POST', '/api/investigations', { body: { target: 'evil.example' }, headers: { Origin: 'https://evil.example' }, ...as('dave') });
        assert.equal(evil.status, 403);
        const evilLogout = await call('POST', '/api/auth/logout', { headers: { Origin: 'https://evil.example' }, ...as('dave') });
        assert.equal(evilLogout.status, 403);
        assert.equal((await call('GET', '/api/auth/me', as('dave'))).status, 200, 'session survived the forged logout');

        const evilAdmin = await call('PATCH', `/api/admin/users/${users.dave.id}`, {
            body: { status: 'disabled' }, headers: { Origin: 'https://evil.example' }, ...as('admin')
        });
        assert.equal(evilAdmin.status, 403);
        assert.equal((await db.user.findUnique({ where: { id: users.dave.id } })).status, 'ACTIVE');
    });

    test('a logged-out or forged session cookie grants nothing', async () => {
        const forged = await call('GET', '/api/investigations', { cookie: 'trace_session=' + 'A'.repeat(43) });
        assert.equal(forged.status, 401);

        const login = await call('POST', '/api/auth/login', { body: { email: email('dave'), password: PASSWORD } });
        const temp = login.cookie;
        assert.equal((await call('POST', '/api/auth/logout', { cookie: temp })).status, 200);
        assert.equal((await call('GET', '/api/auth/me', { cookie: temp })).status, 401);
    });
});
