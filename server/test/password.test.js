import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, needsRehash, checkPasswordPolicy } from '../lib/password.js';

test('Argon2id hashes verify correctly and are salted', async () => {
    const first = await hashPassword('Correct-horse-battery-9');
    const second = await hashPassword('Correct-horse-battery-9');

    assert.match(first, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/);
    assert.notEqual(first, second);
    assert.equal(await verifyPassword('Correct-horse-battery-9', first), true);
    assert.equal(await verifyPassword('correct-horse-battery-9', first), false);
    assert.equal(await verifyPassword('anything', 'not-a-hash'), false);
    assert.equal(needsRehash(first), false);
    assert.equal(needsRehash('$argon2id$v=19$m=4096,t=1,p=1$c2FsdHNhbHRzYWx0c2FsdA$aGFzaGhhc2hoYXNoaGFzaGhhc2hoYXNoaGFzaGhhc2g'), true);
});

test('password policy', () => {
    assert.equal(checkPasswordPolicy('Correct-horse-battery-9', { email: 'a@b.co', name: 'Ann' }), null);
    assert.match(checkPasswordPolicy('short'), /at least 10/);
    assert.match(checkPasswordPolicy('x'.repeat(129)), /at most 128/);
    assert.match(checkPasswordPolicy('PASSWORD123'), /too common/);
    assert.match(checkPasswordPolicy('jsmith-is-great', { email: 'jsmith@example.com' }), /email/);
    assert.match(checkPasswordPolicy(undefined), /required/);
});
