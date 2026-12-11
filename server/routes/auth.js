// ======================================================
// AUTHENTICATION  (/api/auth/*)
// ======================================================

import { Router } from 'express';
import { getDb, requireDatabase } from '../lib/db.js';
import { createRateLimiter } from '../middleware/security.js';
import { requireAuth, serializeUser } from '../middleware/auth.js';
import { checkPasswordPolicy, getDummyHash, hashPassword, needsRehash, verifyPassword, PASSWORD_MAX_LENGTH } from '../lib/password.js';
import { SESSION_COOKIE, cookieOptions, createSession, destroySession } from '../lib/sessions.js';

const router = Router();

const envNumber = (name, fallback) => {
    const value = Number(process.env[name]);
    return Number.isFinite(value) && value > 0 ? value : fallback;
};

const MINUTE = 60 * 1000;
const EMAIL_PATTERN = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i;
const GENERIC_LOGIN_ERROR = 'Invalid email or password.';

// Per-IP limits.
const loginLimiter = createRateLimiter({
    name: 'login',
    windowMs: 15 * MINUTE,
    max: envNumber('LOGIN_RATE_LIMIT_PER_15_MIN', 10)
});

const registerLimiter = createRateLimiter({
    name: 'registration',
    windowMs: 60 * MINUTE,
    max: envNumber('REGISTER_RATE_LIMIT_PER_HOUR', 5)
});

// Per-account limit on failed logins, whatever the source IP
// (slows distributed password guessing against one account).
const ACCOUNT_FAILURE_LIMIT = envNumber('LOGIN_FAILURES_PER_ACCOUNT', 5);
const ACCOUNT_WINDOW_MS = 15 * MINUTE;
const accountFailures = new Map();

setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of accountFailures) if (entry.resetAt <= now) accountFailures.delete(key);
}, ACCOUNT_WINDOW_MS).unref();

function accountLocked(email) {
    const entry = accountFailures.get(email);
    return entry && entry.resetAt > Date.now() && entry.count >= ACCOUNT_FAILURE_LIMIT ? entry : null;
}

function recordFailure(email) {
    const now = Date.now();
    const entry = accountFailures.get(email);

    if (!entry || entry.resetAt <= now) accountFailures.set(email, { count: 1, resetAt: now + ACCOUNT_WINDOW_MS });
    else entry.count++;
}

// ---------------- VALIDATION ----------------

function normalizeEmail(value) {
    if (typeof value !== 'string') return null;
    const email = value.trim().toLowerCase();
    return email.length <= 254 && EMAIL_PATTERN.test(email) ? email : null;
}

function normalizeName(value) {
    if (typeof value !== 'string') return null;
    const name = value.trim().replace(/\s+/g, ' ');
    // Letters, digits, spaces and common name punctuation only.
    return name.length >= 1 && name.length <= 80 && /^[\p{L}\p{M}\p{N} .'\-_]+$/u.test(name) ? name : null;
}

function invalid(res, error, field) {
    return res.status(400).json({ success: false, error, field });
}

function startSession(res, token) {
    res.cookie(SESSION_COOKIE, token, cookieOptions());
}

// ---------------- REGISTER ----------------

// Public registration always creates a USER. Any role or status in the
// request body is ignored: only the private admin script grants ADMIN.
router.post('/register', registerLimiter, requireDatabase, async (req, res) => {
    const body = req.body || {};
    const email = normalizeEmail(body.email);
    const name = normalizeName(body.name);

    if (!name) return invalid(res, 'Enter your name (letters, numbers, spaces, . \' - _ ; up to 80 characters).', 'name');
    if (!email) return invalid(res, 'Enter a valid email address.', 'email');

    const policyError = checkPasswordPolicy(body.password, { email, name });
    if (policyError) return invalid(res, policyError, 'password');

    const db = getDb();
    const passwordHash = await hashPassword(body.password);

    let user;

    try {
        user = await db.user.create({ data: { email, name, passwordHash, role: 'USER', lastLoginAt: new Date() } });
    } catch (error) {
        if (error.code === 'P2002') {
            return res.status(409).json({ success: false, error: 'An account with this email already exists.', field: 'email' });
        }
        throw error;
    }

    // A session the client already had (another account) ends here too.
    if (req.sessionToken) await destroySession(req.sessionToken);

    const token = await createSession(user.id, req.get('user-agent'));
    startSession(res, token);

    res.status(201).json({ success: true, user: serializeUser(user) });
});

// ---------------- LOGIN ----------------

router.post('/login', loginLimiter, requireDatabase, async (req, res) => {
    const body = req.body || {};
    const email = normalizeEmail(body.email);
    const password = typeof body.password === 'string' ? body.password : '';

    if (!email || !password || password.length > PASSWORD_MAX_LENGTH) {
        return res.status(401).json({ success: false, error: GENERIC_LOGIN_ERROR });
    }

    const locked = accountLocked(email);

    if (locked) {
        const retryAfter = Math.ceil((locked.resetAt - Date.now()) / 1000);
        res.setHeader('Retry-After', String(retryAfter));
        return res.status(429).json({
            success: false,
            error: 'Too many failed sign-in attempts for this account. Try again later.',
            retryAfter
        });
    }

    const db = getDb();
    const user = await db.user.findUnique({ where: { email } });

    // Always run one Argon2 verification so response time does not
    // reveal whether the account exists.
    const valid = await verifyPassword(password, user ? user.passwordHash : await getDummyHash());

    if (!user || !valid || user.status !== 'ACTIVE') {
        recordFailure(email);
        return res.status(401).json({ success: false, error: GENERIC_LOGIN_ERROR });
    }

    accountFailures.delete(email);

    // Prevent session fixation: drop any session the client presented.
    if (req.sessionToken) await destroySession(req.sessionToken);

    const update = { lastLoginAt: new Date() };
    if (needsRehash(user.passwordHash)) update.passwordHash = await hashPassword(password);

    const updated = await db.user.update({ where: { id: user.id }, data: update });
    const token = await createSession(user.id, req.get('user-agent'));
    startSession(res, token);

    res.json({ success: true, user: serializeUser(updated) });
});

// ---------------- LOGOUT / SESSION ----------------

router.post('/logout', async (req, res) => {
    if (req.sessionToken) await destroySession(req.sessionToken);

    const { maxAge, ...options } = cookieOptions();
    void maxAge;
    res.clearCookie(SESSION_COOKIE, options);
    res.json({ success: true });
});

router.get('/me', requireAuth, (req, res) => {
    res.json({ success: true, user: serializeUser(req.user), sessionExpiresAt: req.session.expiresAt });
});

export default router;
