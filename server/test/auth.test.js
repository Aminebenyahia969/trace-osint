// Authentication integration tests. Runs only with TEST_DATABASE_URL
// (a disposable database). Users created here use unique emails.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';

const TEST_DB = process.env.TEST_DATABASE_URL;

describe('authentication', { skip: !TEST_DB && 'TEST_DATABASE_URL not set' }, () => {
    let server;
    let base;
    let db;
    let disconnectDb;

    const run = Date.now().toString(36);
    const email = suffix => `user-${suffix}-${run}@test.example`;
    const PASSWORD = 'Correct-horse-battery-9';

    before(async () => {
        process.env.DATABASE_URL = TEST_DB;
        process.env.REGISTER_RATE_LIMIT_PER_HOUR = '1000';
        process.env.LOGIN_RATE_LIMIT_PER_15_MIN = '40';
        process.env.LOGIN_FAILURES_PER_ACCOUNT = '3';

        const dbModule = await import('../lib/db.js');
        db = dbModule.getDb();
        disconnectDb = dbModule.disconnectDb;

        const { default: app } = await import('../app.js');
        server = app.listen(0);
        await new Promise(resolve => server.once('listening', resolve));
        base = `http://127.0.0.1:${server.address().port}`;
    });

    after(async () => {
        await db?.user.deleteMany({ where: { email: { endsWith: `-${run}@test.example` } } });
        server?.close();
        await disconnectDb?.();
    });

    async function call(method, path, { body, cookie, origin } = {}) {
        const headers = {};
        if (body) headers['Content-Type'] = 'application/json';
        if (cookie) headers.Cookie = cookie;
        if (origin) headers.Origin = origin;

        const response = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
        const setCookie = response.headers.get('set-cookie');

        return {
            status: response.status,
            body: await response.json(),
            setCookie,
            cookie: setCookie ? setCookie.split(';')[0] : null
        };
    }

    const register = (suffix, extra = {}) =>
        call('POST', '/api/auth/register', { body: { name: 'Test User', email: email(suffix), password: PASSWORD, ...extra } });

    test('registration creates a USER, ignores a requested role and starts a session', async () => {
        const result = await register('alice', { role: 'ADMIN', status: 'ACTIVE' });

        assert.equal(result.status, 201);
        assert.equal(result.body.user.role, 'user');
        assert.equal(result.body.user.email, email('alice'));
        assert.equal(result.body.user.passwordHash, undefined);

        const stored = await db.user.findUnique({ where: { email: email('alice') } });
        assert.equal(stored.role, 'USER');
        assert.match(stored.passwordHash, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
        assert.ok(!stored.passwordHash.includes(PASSWORD));

        // HttpOnly, SameSite=Lax, not Secure outside production.
        assert.match(result.setCookie, /^trace_session=[A-Za-z0-9_-]{43};/);
        assert.match(result.setCookie, /HttpOnly/);
        assert.match(result.setCookie, /SameSite=Lax/);
        assert.match(result.setCookie, /Path=\//);
        assert.doesNotMatch(result.setCookie, /Secure/);

        // Only the token hash is stored.
        const token = result.cookie.split('=')[1];
        const sessions = await db.session.findMany({ where: { userId: stored.id } });
        assert.equal(sessions.length, 1);
        assert.notEqual(sessions[0].tokenHash, token);
        assert.equal(sessions[0].tokenHash.length, 64);

        const me = await call('GET', '/api/auth/me', { cookie: result.cookie });
        assert.equal(me.status, 200);
        assert.equal(me.body.user.email, email('alice'));
    });

    test('the first registered user is not an administrator', async () => {
        const count = await db.user.count({ where: { role: 'ADMIN' } });
        const result = await register('first-check');
        assert.equal(result.body.user.role, 'user');
        assert.equal(await db.user.count({ where: { role: 'ADMIN' } }), count);
    });

    test('registration validates input and rejects duplicates', async () => {
        const bad = async (body, field) => {
            const result = await call('POST', '/api/auth/register', { body });
            assert.equal(result.status, 400, JSON.stringify(body));
            assert.equal(result.body.field, field);
            assert.equal(result.setCookie, null);
        };

        await bad({ name: 'X', email: 'not-an-email', password: PASSWORD }, 'email');
        await bad({ name: '', email: email('v1'), password: PASSWORD }, 'name');
        await bad({ name: '<script>', email: email('v2'), password: PASSWORD }, 'name');
        await bad({ name: 'Short Pass', email: email('v3'), password: 'short' }, 'password');
        await bad({ name: 'Common', email: email('v4'), password: 'password123' }, 'password');
        await bad({ name: 'Repeat', email: email('v5'), password: 'aaaaaaaaaaaa' }, 'password');
        await bad({ name: 'Long', email: email('v6'), password: 'x'.repeat(129) }, 'password');
        await bad({ name: 'Bobby Tables', email: email('v7'), password: 'bobby tables 2026!' }, 'password');
        await bad({ name: 'Typed', email: { $ne: '' }, password: PASSWORD }, 'email');

        const duplicate = await call('POST', '/api/auth/register', {
            body: { name: 'Again', email: email('alice').toUpperCase(), password: PASSWORD }
        });
        assert.equal(duplicate.status, 409);
    });

    test('login rejects wrong credentials with one generic message', async () => {
        const wrongPassword = await call('POST', '/api/auth/login', { body: { email: email('alice'), password: 'Wrong-password-123' } });
        const unknownUser = await call('POST', '/api/auth/login', { body: { email: email('nobody'), password: PASSWORD } });
        const malformed = await call('POST', '/api/auth/login', { body: { email: ['x'], password: { a: 1 } } });

        for (const result of [wrongPassword, unknownUser, malformed]) {
            assert.equal(result.status, 401);
            assert.equal(result.body.error, 'Invalid email or password.');
            assert.equal(result.setCookie, null);
        }
    });

    test('login succeeds, replaces a presented session and logout ends it', async () => {
        const first = await call('POST', '/api/auth/login', { body: { email: email('alice'), password: PASSWORD } });
        assert.equal(first.status, 200);

        // Logging in again while sending the old cookie invalidates it.
        const second = await call('POST', '/api/auth/login', {
            body: { email: email('alice').toUpperCase(), password: PASSWORD },
            cookie: first.cookie
        });
        assert.equal(second.status, 200);
        assert.notEqual(second.cookie, first.cookie);
        assert.equal((await call('GET', '/api/auth/me', { cookie: first.cookie })).status, 401);
        assert.equal((await call('GET', '/api/auth/me', { cookie: second.cookie })).status, 200);

        const logout = await call('POST', '/api/auth/logout', { cookie: second.cookie });
        assert.equal(logout.status, 200);
        assert.match(logout.setCookie, /trace_session=;/);
        assert.equal((await call('GET', '/api/auth/me', { cookie: second.cookie })).status, 401);
    });

    test('registering while signed in ends the previous session', async () => {
        const first = await register('switch-a');
        const second = await call('POST', '/api/auth/register', {
            body: { name: 'Second', email: email('switch-b'), password: PASSWORD },
            cookie: first.cookie
        });

        assert.equal(second.status, 201);
        assert.equal((await call('GET', '/api/auth/me', { cookie: first.cookie })).status, 401);
        assert.equal((await call('GET', '/api/auth/me', { cookie: second.cookie })).body.user.email, email('switch-b'));
    });

    test('protected endpoints need a valid session', async () => {
        const session = (await register('protected')).cookie;

        for (const path of ['/api/investigations', '/api/stats', '/api/graph', '/api/config',
            '/api/runs/00000000-0000-0000-0000-000000000000', '/api/investigate/whois/example.com']) {
            assert.equal((await call('GET', path)).status, 401, path);
            assert.equal((await call('GET', path, { cookie: 'trace_session=forged-token-value-that-is-long-enough' })).status, 401, path);
        }

        assert.equal((await call('GET', '/api/investigations', { cookie: session })).status, 200);
        assert.equal((await call('GET', '/api/config', { cookie: session })).status, 200);
        assert.equal((await call('POST', '/api/investigations', { body: { target: 'example.com' } })).status, 401);
        assert.equal((await call('GET', '/api/health')).status, 200);
    });

    test('expired, idle and disabled-user sessions are rejected', async () => {
        const absolute = await register('expired');
        const user = await db.user.findUnique({ where: { email: email('expired') } });

        await db.session.updateMany({ where: { userId: user.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
        assert.equal((await call('GET', '/api/auth/me', { cookie: absolute.cookie })).status, 401);
        assert.equal(await db.session.count({ where: { userId: user.id } }), 0);

        const idle = await call('POST', '/api/auth/login', { body: { email: email('expired'), password: PASSWORD } });
        await db.session.updateMany({ where: { userId: user.id }, data: { lastSeenAt: new Date(Date.now() - 25 * 3600 * 1000) } });
        assert.equal((await call('GET', '/api/auth/me', { cookie: idle.cookie })).status, 401);

        const active = await call('POST', '/api/auth/login', { body: { email: email('expired'), password: PASSWORD } });
        await db.user.update({ where: { id: user.id }, data: { status: 'DISABLED' } });
        assert.equal((await call('GET', '/api/auth/me', { cookie: active.cookie })).status, 401);

        const blocked = await call('POST', '/api/auth/login', { body: { email: email('expired'), password: PASSWORD } });
        assert.equal(blocked.status, 401);
        assert.equal(blocked.body.error, 'Invalid email or password.');
    });

    test('cross-site state-changing requests are blocked', async () => {
        const evil = await call('POST', '/api/auth/login', {
            body: { email: email('alice'), password: PASSWORD },
            origin: 'https://evil.example'
        });
        assert.equal(evil.status, 403);
        assert.equal(evil.body.code, 'BAD_ORIGIN');

        const allowed = await call('POST', '/api/auth/login', {
            body: { email: email('alice'), password: PASSWORD },
            origin: 'http://localhost:5173'
        });
        assert.equal(allowed.status, 200);
    });

    test('repeated failures lock the account temporarily, even with the right password', async () => {
        await register('locked');

        for (let i = 0; i < 3; i++) {
            const result = await call('POST', '/api/auth/login', { body: { email: email('locked'), password: `Wrong-guess-${i}-xyz` } });
            assert.equal(result.status, 401);
        }

        const locked = await call('POST', '/api/auth/login', { body: { email: email('locked'), password: PASSWORD } });
        assert.equal(locked.status, 429);
        assert.ok(locked.body.retryAfter > 0);
    });

    test('login attempts are rate limited per IP address', async () => {
        let limited = null;

        for (let i = 0; i < 45 && !limited; i++) {
            const result = await call('POST', '/api/auth/login', { body: { email: email(`ip-${i}`), password: 'Wrong-guess-xyz-1' } });
            if (result.status === 429) limited = result;
        }

        assert.ok(limited, 'expected a 429 response');
    });
});
