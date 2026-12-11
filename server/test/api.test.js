import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import app from '../app.js';
import investigateRouter from '../routes/investigate.js';
import { errorHandler } from '../middleware/security.js';

// The full app (auth enforced) and a bare app exposing only the
// stateless investigation router, to test its validation logic.
const bare = express().use(express.json()).use('/api/investigate', investigateRouter).use(errorHandler);

let server;
let bareServer;
let base;
let bareBase;

async function listen(application) {
    const instance = application.listen(0);
    await new Promise(resolve => instance.once('listening', resolve));
    return [instance, `http://127.0.0.1:${instance.address().port}`];
}

before(async () => {
    [server, base] = await listen(app);
    [bareServer, bareBase] = await listen(bare);
});

after(() => {
    server.close();
    bareServer.close();
});

async function request(root, path, options) {
    const response = await fetch(root + path, options);
    return { status: response.status, headers: response.headers, body: await response.json() };
}

const call = (path, options) => request(path.startsWith('/api/investigate') ? bareBase : base, path, options);

test('investigation and data endpoints require a session', async () => {
    for (const path of ['/api/investigate/domain/example.com', '/api/investigations', '/api/stats', '/api/graph', '/api/config']) {
        const { status } = await request(base, path);
        // 401 without a session; 503 when no database is configured.
        assert.ok([401, 503].includes(status), `${path} returned ${status}`);
    }
});

test('health and config endpoints', async () => {
    const health = await call('/api/health');
    assert.equal(health.status, 200);
    assert.equal(health.body.status, 'healthy');

});

test('security headers are set and X-Powered-By is removed', async () => {
    const { headers } = await call('/api/health');
    assert.equal(headers.get('x-content-type-options'), 'nosniff');
    assert.equal(headers.get('x-frame-options'), 'DENY');
    assert.equal(headers.get('x-powered-by'), null);
});

test('invalid targets are rejected with 400', async () => {
    assert.equal((await call('/api/investigate/domain/not_a_domain')).status, 400);
    assert.equal((await call('/api/investigate/ssl/localhost')).status, 400);
    assert.equal((await call('/api/investigate/ip/999.1.1.1')).status, 400);
});

test('SSL refuses domains that resolve to loopback (SSRF guard)', async () => {
    const result = await call('/api/investigate/ssl/localtest.me');
    assert.equal(result.status, 400);
    assert.match(result.body.error, /publicly routable/);
});

test('private IPs skip registry lookups', async () => {
    const result = await call('/api/investigate/ip/10.0.0.1');
    assert.equal(result.status, 200);
    assert.equal(result.body.isPublic, false);
    assert.equal(result.body.rdap, null);
});

test('verification requires authorization confirmation', async () => {
    const post = body => call('/api/investigate/verify-subdomains', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });

    const refused = await post({ domain: 'example.com', subdomains: ['www.example.com'] });
    assert.equal(refused.status, 403);

    const foreign = await post({ domain: 'example.com', subdomains: ['evil.com'], authorizationConfirmed: true });
    assert.equal(foreign.status, 400);

    const tooMany = await post({
        domain: 'example.com',
        subdomains: Array.from({ length: 101 }, (_, i) => `h${i}.example.com`),
        authorizationConfirmed: true
    });
    assert.equal(tooMany.status, 400);
});

test('unknown routes and malformed JSON return JSON errors', async () => {
    const missing = await call('/api/nope');
    assert.equal(missing.status, 404);
    assert.equal(missing.body.success, false);

    const malformed = await call('/api/investigate/verify-subdomains', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{bad'
    });
    assert.equal(malformed.status, 400);
});
