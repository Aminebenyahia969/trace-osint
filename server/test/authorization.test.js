// Roles, administration and per-user data isolation. Runs only with
// TEST_DATABASE_URL (a disposable database). Module runners are stubbed,
// so no external network access happens. Uses unique emails and removes
// its own users and investigations afterwards.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';

const TEST_DB = process.env.TEST_DATABASE_URL;
const PASSWORD = 'Authz-test-passphrase-7';

describe('authorization and data isolation', { skip: !TEST_DB && 'TEST_DATABASE_URL not set' }, () => {
    let server;
    let base;
    let db;
    let disconnectDb;
    let runners;
    const originals = {};

    const run = Date.now().toString(36);
    const email = name => `${name}-${run}@authz.example`;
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
        runners.dns = async () => ({ records: { A: ['192.0.2.10'], AAAA: [], MX: [], NS: ['ns1.example.net'], TXT: [] } });
        runners.whois = async () => ({ information: { registrar: 'Example Registrar' } });
        runners.ssl = async () => ({ certificate: { issuer: { O: 'Example CA' }, certificateValid: true } });
        runners.technologies = async () => ({ technologies: [] });
        runners.subdomains = async () => ({ totalFound: 1, sources: {}, subdomains: [{ hostname: 'www.localtest.me', sources: ['crt.sh'] }] });

        const { default: app } = await import('../app.js');
        server = app.listen(0);
        await new Promise(resolve => server.once('listening', resolve));
        base = `http://127.0.0.1:${server.address().port}`;

        // Two regular users through the public registration endpoint.
        for (const name of ['alice', 'bob']) {
            const result = await call('POST', '/api/auth/register', { body: { name: `Test ${name}`, email: email(name), password: PASSWORD } });
            assert.equal(result.status, 201);
            users[name] = { id: result.body.user.id, cookie: result.cookie };
        }

        // The administrator is created the way the private setup script
        // does it: directly in the database, never through the API.
        const { hashPassword } = await import('../lib/password.js');
        const admin = await db.user.create({
            data: { email: email('admin'), name: 'Test Admin', role: 'ADMIN', passwordHash: await hashPassword(PASSWORD) }
        });
        users.admin = { id: admin.id, cookie: (await login('admin')).cookie };
    });

    after(async () => {
        Object.assign(runners, originals);
        const ids = Object.values(users).map(user => user.id);
        await db?.investigation.deleteMany({ where: { OR: [{ ownerId: { in: ids } }, { target: `legacy-${run}.example` }] } });
        await db?.user.deleteMany({ where: { id: { in: ids } } });
        server?.close();
        await disconnectDb?.();
    });

    async function call(method, path, { body, cookie } = {}) {
        const headers = {};
        if (body) headers['Content-Type'] = 'application/json';
        if (cookie) headers.Cookie = cookie;

        const response = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
        const type = response.headers.get('content-type') || '';
        const setCookie = response.headers.get('set-cookie');

        return {
            status: response.status,
            body: type.includes('json') ? await response.json() : await response.arrayBuffer(),
            type,
            cookie: setCookie ? setCookie.split(';')[0] : null
        };
    }

    const as = name => ({ cookie: users[name].cookie });
    const login = name => call('POST', '/api/auth/login', { body: { email: email(name), password: PASSWORD } });

    async function waitForRun(runId, name) {
        for (let i = 0; i < 100; i++) {
            const { status, body } = await call('GET', `/api/runs/${runId}`, as(name));
            if (status === 200 && !['queued', 'running'].includes(body.run.status)) return body.run;
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        throw new Error('Run did not finish in time');
    }

    // Alice's investigation, created once and used by the isolation tests.
    let aliceInvestigation;
    let aliceRun;

    async function aliceData() {
        if (aliceInvestigation) return;

        const created = await call('POST', '/api/investigations', { body: { target: `alice-${run}.example` }, ...as('alice') });
        assert.equal(created.status, 201);
        aliceInvestigation = created.body.investigation.id;
        aliceRun = created.body.run.id;
        assert.equal((await waitForRun(aliceRun, 'alice')).status, 'completed');

        const stored = await db.investigation.findUnique({ where: { id: aliceInvestigation } });
        assert.equal(stored.ownerId, users.alice.id);
    }

    // ---------------- ROLES ----------------

    test('registration always creates a USER, whatever role is submitted', async () => {
        const result = await call('POST', '/api/auth/register', {
            body: { name: 'Sneaky', email: email('sneaky'), password: PASSWORD, role: 'admin', status: 'active' }
        });
        users.sneaky = { id: result.body.user.id, cookie: result.cookie };

        assert.equal(result.status, 201);
        assert.equal(result.body.user.role, 'user');
        assert.equal((await db.user.findUnique({ where: { id: users.sneaky.id } })).role, 'USER');
        assert.equal((await call('GET', '/api/admin/stats', as('sneaky'))).status, 403);
    });

    test('users cannot change their own role or status', async () => {
        for (const body of [{ role: 'admin' }, { status: 'active' }]) {
            const result = await call('PATCH', `/api/admin/users/${users.alice.id}`, { body, ...as('alice') });
            assert.equal(result.status, 403);
            assert.equal(result.body.code, 'FORBIDDEN');
        }

        assert.equal((await db.user.findUnique({ where: { id: users.alice.id } })).role, 'USER');
    });

    test('admin endpoints require a session and the ADMIN role', async () => {
        const endpoints = [
            ['GET', '/api/admin/stats'],
            ['GET', '/api/admin/users'],
            ['GET', '/api/admin/investigations'],
            ['PATCH', `/api/admin/users/${users.bob.id}`, { status: 'disabled' }]
        ];

        for (const [method, path, body] of endpoints) {
            assert.equal((await call(method, path, { body })).status, 401, `${method} ${path} anonymous`);
            assert.equal((await call(method, path, { body, ...as('alice') })).status, 403, `${method} ${path} as user`);
        }

        assert.equal((await db.user.findUnique({ where: { id: users.bob.id } })).status, 'ACTIVE');

        const stats = await call('GET', '/api/admin/stats', as('admin'));
        assert.equal(stats.status, 200);
        assert.ok(stats.body.stats.users.total >= 3);
        assert.ok(stats.body.stats.users.admins >= 1);
        assert.equal(stats.body.stats.users.active + stats.body.stats.users.disabled, stats.body.stats.users.total);
        assert.equal(typeof stats.body.stats.investigations.total, 'number');

        const list = await call('GET', `/api/admin/users?q=${encodeURIComponent(email('alice'))}`, as('admin'));
        assert.equal(list.status, 200);
        assert.equal(list.body.users.length, 1);
        assert.equal(list.body.users[0].role, 'user');
        assert.equal(list.body.users[0].passwordHash, undefined);
    });

    // ---------------- DATA ISOLATION ----------------

    test('investigations are visible and editable only by their owner', async () => {
        await aliceData();
        const id = aliceInvestigation;

        assert.equal((await call('GET', `/api/investigations/${id}`, as('alice'))).body.investigation.access, 'owner');

        const bobList = await call('GET', '/api/investigations', as('bob'));
        assert.equal(bobList.status, 200);
        assert.ok(!bobList.body.investigations.some(item => item.id === id));
        assert.ok((await call('GET', '/api/investigations', as('alice'))).body.investigations.some(item => item.id === id));

        // Every route returns 404, so other users' records are not even confirmed to exist.
        const attempts = [
            ['GET', `/api/investigations/${id}`],
            ['PATCH', `/api/investigations/${id}`, { name: 'taken over' }],
            ['DELETE', `/api/investigations/${id}`],
            ['POST', `/api/investigations/${id}/runs`],
            ['GET', `/api/runs/${aliceRun}`],
            ['POST', `/api/runs/${aliceRun}/cancel`],
            ['POST', `/api/runs/${aliceRun}/verification`, { authorizationConfirmed: true }],
            ['POST', `/api/runs/${aliceRun}/verification/cancel`]
        ];

        for (const [method, path, body] of attempts) {
            assert.equal((await call(method, path, { body, ...as('bob') })).status, 404, `${method} ${path}`);
        }

        const stored = await db.investigation.findUnique({ where: { id }, include: { _count: { select: { runs: true } } } });
        assert.equal(stored.name, `alice-${run}.example`);
        assert.equal(stored._count.runs, 1);
    });

    test('dashboard statistics and the combined map include only the user\'s own data', async () => {
        await aliceData();

        const bobStats = await call('GET', '/api/stats', as('bob'));
        assert.equal(bobStats.body.totals.investigations, 0);
        assert.equal(bobStats.body.recentInvestigations.length, 0);

        const aliceStats = await call('GET', '/api/stats', as('alice'));
        assert.equal(aliceStats.body.totals.investigations, 1);

        const node = `domain:alice-${run}.example`;
        assert.ok((await call('GET', '/api/graph', as('alice'))).body.nodes.some(item => item.id === node));
        assert.ok(!(await call('GET', '/api/graph', as('bob'))).body.nodes.some(item => item.id === node));
        // Explicitly requesting someone else's investigation ID does not help.
        const forced = await call('GET', `/api/graph?investigationIds=${aliceInvestigation}`, as('bob'));
        assert.equal(forced.status, 200);
        assert.ok(!forced.body.nodes.some(item => item.id === node));
    });

    test('PDF reports are available only to the owner and administrators', async () => {
        await aliceData();
        const path = `/api/runs/${aliceRun}/report.pdf`;

        const own = await call('GET', path, as('alice'));
        assert.equal(own.status, 200);
        assert.match(own.type, /application\/pdf/);

        assert.equal((await call('GET', path, as('bob'))).status, 404);
        assert.equal((await call('GET', path)).status, 401);
        assert.equal((await call('GET', path, as('admin'))).status, 200);
    });

    test('saved map layouts are private to the owner', async () => {
        await aliceData();
        const graph = `/api/investigations/${aliceInvestigation}/graph`;
        const layout = `/api/investigations/${aliceInvestigation}/map-layout`;
        const positions = { [`domain:alice-${run}.example`]: { x: 10, y: 20 } };

        assert.equal((await call('PUT', layout, { body: { positions }, ...as('alice') })).status, 200);

        assert.equal((await call('GET', graph, as('bob'))).status, 404);
        assert.equal((await call('PUT', layout, { body: { positions: {} }, ...as('bob') })).status, 404);
        assert.equal((await call('DELETE', layout, as('bob'))).status, 404);

        const own = await call('GET', graph, as('alice'));
        assert.deepEqual(own.body.positions[`domain:alice-${run}.example`], { x: 10, y: 20 });
    });

    test('administrators have read-only access to other users\' investigations', async () => {
        await aliceData();
        const id = aliceInvestigation;

        const detail = await call('GET', `/api/investigations/${id}`, as('admin'));
        assert.equal(detail.status, 200);
        assert.equal(detail.body.investigation.access, 'admin');
        assert.equal(detail.body.investigation.owner.email, email('alice'));
        assert.equal((await call('GET', `/api/runs/${aliceRun}`, as('admin'))).status, 200);
        assert.equal((await call('GET', `/api/investigations/${id}/graph`, as('admin'))).status, 200);

        for (const [method, path, body] of [
            ['PATCH', `/api/investigations/${id}`, { name: 'renamed by admin' }],
            ['DELETE', `/api/investigations/${id}`],
            ['POST', `/api/investigations/${id}/runs`],
            ['PUT', `/api/investigations/${id}/map-layout`, { positions: {} }],
            ['DELETE', `/api/investigations/${id}/map-layout`],
            ['POST', `/api/runs/${aliceRun}/verification`, { authorizationConfirmed: true }]
        ]) {
            const result = await call(method, path, { body, ...as('admin') });
            assert.equal(result.status, 403, `${method} ${path}`);
            assert.equal(result.body.code, 'READ_ONLY');
        }

        // The admin's own workspace still lists only the admin's investigations.
        assert.ok(!(await call('GET', '/api/investigations', as('admin'))).body.investigations.some(item => item.id === id));

        const oversight = await call('GET', `/api/admin/investigations?q=alice-${run}`, as('admin'));
        assert.equal(oversight.body.investigations.length, 1);
        assert.equal(oversight.body.investigations[0].owner.email, email('alice'));

        const layout = await db.mapLayout.findUnique({ where: { investigationId: id } });
        assert.ok(layout, 'the owner\'s layout is untouched');
        assert.equal((await db.investigation.findUnique({ where: { id } })).name, `alice-${run}.example`);
    });

    test('investigations without an owner are visible only to administrators', async () => {
        const legacy = await db.investigation.create({
            data: { name: 'legacy', target: `legacy-${run}.example`, targetType: 'DOMAIN' }
        });

        assert.equal((await call('GET', `/api/investigations/${legacy.id}`, as('alice'))).status, 404);
        assert.equal((await call('GET', `/api/investigations/${legacy.id}`, as('admin'))).status, 200);

        const unowned = await call('GET', '/api/admin/investigations?owner=none', as('admin'));
        assert.ok(unowned.body.investigations.some(item => item.id === legacy.id && item.owner === null));
    });

    // ---------------- ACCOUNT MANAGEMENT ----------------

    test('administrators can deactivate and reactivate accounts', async () => {
        const path = `/api/admin/users/${users.bob.id}`;
        const second = await login('bob');
        assert.equal(second.status, 200);

        const disabled = await call('PATCH', path, { body: { status: 'disabled' }, ...as('admin') });
        assert.equal(disabled.status, 200);
        assert.equal(disabled.body.user.status, 'disabled');

        // Every session of the account ends immediately.
        assert.equal((await call('GET', '/api/auth/me', as('bob'))).status, 401);
        assert.equal((await call('GET', '/api/auth/me', { cookie: second.cookie })).status, 401);
        assert.equal(await db.session.count({ where: { userId: users.bob.id } }), 0);

        const blocked = await login('bob');
        assert.equal(blocked.status, 401);
        assert.equal(blocked.body.error, 'Invalid email or password.');

        const enabled = await call('PATCH', path, { body: { status: 'active' }, ...as('admin') });
        assert.equal(enabled.body.user.status, 'active');

        const again = await login('bob');
        assert.equal(again.status, 200);
        users.bob.cookie = again.cookie;
    });

    test('administrators can grant and remove the ADMIN role; it takes effect immediately', async () => {
        const path = `/api/admin/users/${users.alice.id}`;

        const promoted = await call('PATCH', path, { body: { role: 'admin' }, ...as('admin') });
        assert.equal(promoted.status, 200);
        assert.equal(promoted.body.user.role, 'admin');
        assert.equal((await call('GET', '/api/admin/stats', as('alice'))).status, 200);

        const demoted = await call('PATCH', path, { body: { role: 'user' }, ...as('admin') });
        assert.equal(demoted.body.user.role, 'user');
        assert.equal((await call('GET', '/api/admin/stats', as('alice'))).status, 403);
    });

    test('account changes are validated and administrators cannot change themselves', async () => {
        const path = `/api/admin/users/${users.bob.id}`;

        const self = await call('PATCH', `/api/admin/users/${users.admin.id}`, { body: { role: 'user' }, ...as('admin') });
        assert.equal(self.status, 403);
        assert.equal(self.body.code, 'SELF_CHANGE');

        for (const [body, code] of [
            [{ role: 'superuser' }, 'BAD_ROLE'],
            [{ status: 'banned' }, 'BAD_STATUS'],
            [{ email: 'new@example.com' }, 'BAD_FIELD'],
            [{ passwordHash: 'x' }, 'BAD_FIELD'],
            [{}, 'NO_CHANGE']
        ]) {
            const result = await call('PATCH', path, { body, ...as('admin') });
            assert.equal(result.status, 400, JSON.stringify(body));
            assert.equal(result.body.code, code);
        }

        assert.equal((await call('PATCH', '/api/admin/users/00000000-0000-0000-0000-000000000000', { body: { status: 'disabled' }, ...as('admin') })).status, 404);

        const bob = await db.user.findUnique({ where: { id: users.bob.id } });
        assert.equal(bob.email, email('bob'));
        assert.equal(bob.role, 'USER');
        assert.equal((await db.user.findUnique({ where: { id: users.admin.id } })).role, 'ADMIN');
    });
});
