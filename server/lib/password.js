// ======================================================
// PASSWORD HASHING — Argon2id (Node's built-in crypto.argon2)
// Stored as a PHC string:
//   $argon2id$v=19$m=<KiB>,t=<passes>,p=<lanes>$<salt b64>$<hash b64>
// ======================================================

import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';

// OWASP baseline for Argon2id: 19 MiB memory, 2 passes, 1 lane.
const PARAMS = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 };
const SALT_BYTES = 16;

export const PASSWORD_MIN_LENGTH = 10;
export const PASSWORD_MAX_LENGTH = 128;

function derive(password, salt, params) {
    return new Promise((resolve, reject) => {
        argon2('argon2id', {
            message: Buffer.from(password, 'utf8'),
            nonce: salt,
            parallelism: params.parallelism,
            tagLength: params.tagLength,
            memory: params.memory,
            passes: params.passes
        }, (error, key) => (error ? reject(error) : resolve(key)));
    });
}

const b64 = buffer => buffer.toString('base64').replace(/=+$/, '');

export async function hashPassword(password) {
    const salt = randomBytes(SALT_BYTES);
    const hash = await derive(password, salt, PARAMS);
    return `$argon2id$v=19$m=${PARAMS.memory},t=${PARAMS.passes},p=${PARAMS.parallelism}$${b64(salt)}$${b64(hash)}`;
}

function parse(stored) {
    const match = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/.exec(stored || '');
    if (!match) return null;

    const hash = Buffer.from(match[5], 'base64');

    return {
        params: { memory: Number(match[1]), passes: Number(match[2]), parallelism: Number(match[3]), tagLength: hash.length },
        salt: Buffer.from(match[4], 'base64'),
        hash
    };
}

export async function verifyPassword(password, stored) {
    const parsed = parse(stored);
    if (!parsed) return false;

    const candidate = await derive(password, parsed.salt, parsed.params);
    return candidate.length === parsed.hash.length && timingSafeEqual(candidate, parsed.hash);
}

// True when the hash uses weaker parameters than the current ones.
export function needsRehash(stored) {
    const parsed = parse(stored);
    return !parsed || parsed.params.memory < PARAMS.memory || parsed.params.passes < PARAMS.passes;
}

// A real hash of a random value, used to spend the same time on logins
// for unknown accounts as for known ones (prevents account enumeration).
let dummyHash = null;
export async function getDummyHash() {
    dummyHash ??= await hashPassword(randomBytes(24).toString('hex'));
    return dummyHash;
}

// Returns an error message, or null if the password is acceptable.
export function checkPasswordPolicy(password, { email, name } = {}) {
    if (typeof password !== 'string') return 'Password is required.';
    if (password.length < PASSWORD_MIN_LENGTH) return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
    if (password.length > PASSWORD_MAX_LENGTH) return `Password must be at most ${PASSWORD_MAX_LENGTH} characters.`;
    if (/^(.)\1+$/.test(password)) return 'Password cannot be a single repeated character.';

    const lower = password.toLowerCase();
    if (email && lower === email.toLowerCase()) return 'Password cannot be your email address.';
    if (email && lower.includes(email.split('@')[0].toLowerCase()) && email.split('@')[0].length >= 4) {
        return 'Password cannot contain your email name.';
    }
    if (name && name.length >= 4 && lower.includes(name.toLowerCase())) return 'Password cannot contain your name.';
    if (COMMON_PASSWORDS.has(lower)) return 'This password is too common. Choose a less predictable one.';

    return null;
}

const COMMON_PASSWORDS = new Set([
    '1234567890', '12345678910', '0123456789', '1111111111', 'qwertyuiop', 'password12', 'password123',
    'password1234', 'passw0rd123', 'iloveyou12', 'qwerty1234', 'qwerty12345', 'abcdefghij', 'azertyuiop',
    'letmein123', 'welcome123', 'admin12345', 'administrator', 'changeme123', 'trustno1234', 'football12',
    'baseball12', 'superman12', 'starwars12', '1q2w3e4r5t', 'zaq12wsxcde', 'abc1234567', 'motdepasse'
]);
