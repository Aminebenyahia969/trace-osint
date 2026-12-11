// ======================================================
// AUTHENTICATION MIDDLEWARE
// ======================================================

import { isDatabaseConfigured } from '../lib/db.js';
import { SESSION_COOKIE, readCookie, resolveSession } from '../lib/sessions.js';

// Attaches req.user / req.session when a valid session cookie is sent.
export async function authenticate(req, res, next) {
    req.user = null;
    req.session = null;

    if (!isDatabaseConfigured()) return next();

    const token = readCookie(req, SESSION_COOKIE);
    if (!token) return next();

    const resolved = await resolveSession(token);

    if (resolved) {
        req.user = resolved.user;
        req.session = resolved.session;
        req.sessionToken = token;
    }

    next();
}

export function requireAuth(req, res, next) {
    if (!isDatabaseConfigured()) {
        return res.status(503).json({ success: false, error: 'Authentication requires a configured database.' });
    }

    if (!req.user) {
        return res.status(401).json({ success: false, error: 'Authentication required.', code: 'UNAUTHENTICATED' });
    }

    next();
}

// Roles always come from the database user, never from the request.
export function requireRole(...roles) {
    return (req, res, next) => {
        if (!req.user) {
            return res.status(401).json({ success: false, error: 'Authentication required.', code: 'UNAUTHENTICATED' });
        }
        if (!roles.includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'You do not have permission to do this.', code: 'FORBIDDEN' });
        }
        next();
    };
}

// CSRF defence in depth (cookies are also SameSite=Lax): state-changing
// requests that carry an Origin (or Referer) must come from this site or
// an allowed CORS origin. Browsers always send Origin on cross-site POSTs.
export function createOriginCheck(allowedOrigins) {
    const allowed = new Set(allowedOrigins);
    const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);

    return (req, res, next) => {
        if (SAFE.has(req.method)) return next();

        let origin = req.get('origin');

        if (!origin && req.get('referer')) {
            try {
                origin = new URL(req.get('referer')).origin;
            } catch {
                origin = 'invalid';
            }
        }

        if (!origin) return next();

        const self = `${req.protocol}://${req.get('host')}`;

        if (origin === self || allowed.has(origin)) return next();

        return res.status(403).json({ success: false, error: 'Cross-site request blocked.', code: 'BAD_ORIGIN' });
    };
}

export function serializeUser(user) {
    return {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role.toLowerCase(),
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt
    };
}
