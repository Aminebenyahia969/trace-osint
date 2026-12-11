import { test } from 'node:test';
import assert from 'node:assert/strict';
import { redactSecrets, securityHeaders } from '../middleware/security.js';

test('credentials are removed from logged messages', () => {
    const message = 'connect failed: postgresql://trace:S3cret!pass@localhost:5432/trace (password=hunter2)';
    const redacted = redactSecrets(message);

    assert.ok(!redacted.includes('S3cret'));
    assert.ok(!redacted.includes('hunter2'));
    assert.match(redacted, /postgresql:\/\/<redacted>@localhost:5432\/trace/);
    assert.equal(redactSecrets('plain message'), 'plain message');
    assert.equal(redactSecrets(undefined), '');
});

test('HSTS is sent only for HTTPS deployments', () => {
    const headersFor = env => {
        const saved = { NODE_ENV: process.env.NODE_ENV, COOKIE_SECURE: process.env.COOKIE_SECURE };
        Object.assign(process.env, env);
        const headers = {};
        securityHeaders({}, { setHeader: (name, value) => { headers[name] = value; } }, () => {});
        for (const [key, value] of Object.entries(saved)) {
            if (value === undefined) delete process.env[key]; else process.env[key] = value;
        }
        return headers;
    };

    assert.equal(headersFor({ NODE_ENV: 'development', COOKIE_SECURE: 'false' })['Strict-Transport-Security'], undefined);
    assert.match(headersFor({ NODE_ENV: 'production' })['Strict-Transport-Security'], /max-age=31536000/);
    assert.equal(headersFor({ NODE_ENV: 'development', COOKIE_SECURE: 'false' })['X-Frame-Options'], 'DENY');
});
