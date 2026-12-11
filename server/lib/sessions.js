// ======================================================
// SERVER-SIDE SESSIONS (PostgreSQL)
// The cookie holds a random 256-bit token; the database stores
// only its SHA-256 hash, so a database leak exposes no sessions.
// ======================================================

import { createHash, randomBytes } from 'node:crypto';
import { getDb } from './db.js';

const HOUR = 60 * 60 * 1000;

export const SESSION_COOKIE = process.env.NODE_ENV === 'production' ? '__Host-trace_session' : 'trace_session';

// Absolute lifetime and idle timeout.
export const SESSION_TTL_MS = (Number(process.env.SESSION_TTL_HOURS) || 168) * HOUR;
export const SESSION_IDLE_MS = (Number(process.env.SESSION_IDLE_HOURS) || 24) * HOUR;

// lastSeenAt is written at most this often, to limit database writes.
const TOUCH_INTERVAL_MS = 5 * 60 * 1000;

const hashToken = token => createHash('sha256').update(token).digest('hex');

export function cookieOptions() {
    return {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production' || process.env.COOKIE_SECURE === 'true',
        path: '/',
        maxAge: SESSION_TTL_MS
    };
}

export async function createSession(userId, userAgent) {
    const token = randomBytes(32).toString('base64url');

    await getDb().session.create({
        data: {
            tokenHash: hashToken(token),
            userId,
            expiresAt: new Date(Date.now() + SESSION_TTL_MS),
            userAgent: userAgent ? String(userAgent).slice(0, 200) : null
        }
    });

    return token;
}

// Returns { session, user } for a valid token, or null. Expired, idle
// or disabled-user sessions are deleted.
export async function resolveSession(token) {
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;

    const db = getDb();
    const session = await db.session.findUnique({
        where: { tokenHash: hashToken(token) },
        include: { user: true }
    });

    if (!session) return null;

    const now = Date.now();
    const expired = session.expiresAt.getTime() <= now || session.lastSeenAt.getTime() + SESSION_IDLE_MS <= now;

    if (expired || session.user.status !== 'ACTIVE') {
        await db.session.delete({ where: { id: session.id } }).catch(() => {});
        return null;
    }

    if (now - session.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
        await db.session.update({ where: { id: session.id }, data: { lastSeenAt: new Date(now) } }).catch(() => {});
    }

    return { session, user: session.user };
}

export async function destroySession(token) {
    if (typeof token !== 'string' || !token) return;
    await getDb().session.deleteMany({ where: { tokenHash: hashToken(token) } });
}

export async function destroyUserSessions(userId) {
    await getDb().session.deleteMany({ where: { userId } });
}

export async function purgeExpiredSessions() {
    const now = new Date();
    const { count } = await getDb().session.deleteMany({
        where: {
            OR: [
                { expiresAt: { lte: now } },
                { lastSeenAt: { lte: new Date(now.getTime() - SESSION_IDLE_MS) } }
            ]
        }
    });
    return count;
}

// Minimal cookie parsing (avoids a dependency).
export function readCookie(req, name) {
    const header = req.headers.cookie;
    if (!header) return null;

    for (const part of header.split(';')) {
        const index = part.indexOf('=');
        if (index === -1) continue;
        if (part.slice(0, index).trim() === name) {
            try {
                return decodeURIComponent(part.slice(index + 1).trim());
            } catch {
                return null;
            }
        }
    }

    return null;
}
