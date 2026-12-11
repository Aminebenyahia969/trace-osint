// ======================================================
// ADMINISTRATION  (/api/admin/*)
// Mounted behind authenticate + requireAuth + requireRole('ADMIN').
// Roles always come from the database, never from the request.
// ======================================================

import { Router } from 'express';
import { getDb } from '../lib/db.js';
import { destroyUserSessions } from '../lib/sessions.js';
import { serializeInvestigation } from '../services/serializers.js';

const router = Router();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROLES = { admin: 'ADMIN', user: 'USER' };
const STATUSES = { active: 'ACTIVE', disabled: 'DISABLED' };
const PAGE_SIZE = 25;

function fail(res, status, error, code) {
    return res.status(status).json({ success: false, error, code });
}

function parsePage(value) {
    const page = Number.parseInt(value, 10);
    return Number.isInteger(page) && page > 0 && page < 10_000 ? page : 1;
}

function parseQuery(value) {
    return typeof value === 'string' ? value.trim().slice(0, 100) : '';
}

function serializeAdminUser(user) {
    return {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role.toLowerCase(),
        status: user.status.toLowerCase(),
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt,
        investigationCount: user._count?.investigations ?? 0,
        activeSessions: user._count?.sessions ?? 0
    };
}

const userInclude = {
    _count: { select: { investigations: true, sessions: true } }
};

// ---------------- OVERVIEW ----------------

router.get('/stats', async (req, res) => {
    const db = getDb();
    const since = new Date(Date.now() - 30 * 24 * 3600 * 1000);

    const [users, admins, active, disabled, newUsers, investigations, unassigned, runs, recentUsers] = await Promise.all([
        db.user.count(),
        db.user.count({ where: { role: 'ADMIN' } }),
        db.user.count({ where: { status: 'ACTIVE' } }),
        db.user.count({ where: { status: 'DISABLED' } }),
        db.user.count({ where: { createdAt: { gte: since } } }),
        db.investigation.count(),
        db.investigation.count({ where: { ownerId: null } }),
        db.investigationRun.count(),
        db.user.findMany({ orderBy: { createdAt: 'desc' }, take: 5, include: userInclude })
    ]);

    res.json({
        success: true,
        stats: {
            users: { total: users, active, disabled, admins, newLast30Days: newUsers },
            investigations: { total: investigations, unassigned },
            runs: { total: runs }
        },
        recentUsers: recentUsers.map(serializeAdminUser)
    });
});

// ---------------- USERS ----------------

router.get('/users', async (req, res) => {
    const db = getDb();
    const page = parsePage(req.query.page);
    const query = parseQuery(req.query.q);
    const role = ROLES[req.query.role];
    const status = STATUSES[req.query.status];

    const where = {
        ...(query ? {
            OR: [
                { email: { contains: query, mode: 'insensitive' } },
                { name: { contains: query, mode: 'insensitive' } }
            ]
        } : {}),
        ...(role ? { role } : {}),
        ...(status ? { status } : {})
    };

    const [total, users] = await Promise.all([
        db.user.count({ where }),
        db.user.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (page - 1) * PAGE_SIZE,
            take: PAGE_SIZE,
            include: userInclude
        })
    ]);

    res.json({ success: true, total, page, pageSize: PAGE_SIZE, users: users.map(serializeAdminUser) });
});

// Changes a user's role and/or status. Administrators cannot change
// their own account here (prevents accidental lock-out), and the last
// active administrator can never be demoted or disabled.
router.patch('/users/:id', async (req, res) => {
    if (!UUID.test(req.params.id)) return fail(res, 404, 'User not found', 'NOT_FOUND');

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const unknown = Object.keys(body).filter(key => !['role', 'status'].includes(key));

    if (unknown.length) return fail(res, 400, `Only role and status can be changed.`, 'BAD_FIELD');

    const role = body.role === undefined ? undefined : ROLES[body.role];
    const status = body.status === undefined ? undefined : STATUSES[body.status];

    if (body.role !== undefined && !role) return fail(res, 400, 'Role must be "admin" or "user".', 'BAD_ROLE');
    if (body.status !== undefined && !status) return fail(res, 400, 'Status must be "active" or "disabled".', 'BAD_STATUS');
    if (!role && !status) return fail(res, 400, 'Nothing to change.', 'NO_CHANGE');

    if (req.params.id === req.user.id) {
        return fail(res, 403, 'You cannot change your own role or status.', 'SELF_CHANGE');
    }

    const db = getDb();

    const updated = await db.$transaction(async tx => {
        const target = await tx.user.findUnique({ where: { id: req.params.id } });
        if (!target) return { error: [404, 'User not found', 'NOT_FOUND'] };

        const losesAdmin = target.role === 'ADMIN' && target.status === 'ACTIVE'
            && ((role && role !== 'ADMIN') || (status && status !== 'ACTIVE'));

        if (losesAdmin) {
            const activeAdmins = await tx.user.count({ where: { role: 'ADMIN', status: 'ACTIVE' } });
            if (activeAdmins <= 1) return { error: [409, 'TRACE needs at least one active administrator.', 'LAST_ADMIN'] };
        }

        const user = await tx.user.update({
            where: { id: target.id },
            data: { ...(role ? { role } : {}), ...(status ? { status } : {}) },
            include: userInclude
        });

        return { user, previous: target };
    }, { isolationLevel: 'Serializable' });

    if (updated.error) return fail(res, ...updated.error);

    // A disabled account is signed out everywhere immediately.
    if (status === 'DISABLED') await destroyUserSessions(updated.user.id);

    const changes = [];
    if (role && role !== updated.previous.role) changes.push(`role ${updated.previous.role} -> ${role}`);
    if (status && status !== updated.previous.status) changes.push(`status ${updated.previous.status} -> ${status}`);
    if (changes.length) console.info(`[admin] ${req.user.id} changed user ${updated.user.id}: ${changes.join(', ')}`);

    res.json({ success: true, user: serializeAdminUser({ ...updated.user, _count: { ...updated.user._count, sessions: status === 'DISABLED' ? 0 : updated.user._count.sessions } }) });
});

// ---------------- INVESTIGATIONS (read-only oversight) ----------------

router.get('/investigations', async (req, res) => {
    const db = getDb();
    const page = parsePage(req.query.page);
    const query = parseQuery(req.query.q);
    const ownerId = UUID.test(String(req.query.owner || '')) ? req.query.owner : undefined;

    const where = {
        ...(query ? {
            OR: [
                { name: { contains: query, mode: 'insensitive' } },
                { target: { contains: query, mode: 'insensitive' } }
            ]
        } : {}),
        ...(req.query.owner === 'none' ? { ownerId: null } : ownerId ? { ownerId } : {})
    };

    const [total, items] = await Promise.all([
        db.investigation.count({ where }),
        db.investigation.findMany({
            where,
            orderBy: { updatedAt: 'desc' },
            skip: (page - 1) * PAGE_SIZE,
            take: PAGE_SIZE,
            include: {
                runs: { orderBy: { createdAt: 'desc' }, take: 1 },
                _count: { select: { runs: true } },
                owner: { select: { id: true, name: true, email: true } }
            }
        })
    ]);

    res.json({
        success: true,
        total,
        page,
        pageSize: PAGE_SIZE,
        investigations: items.map(item => ({
            ...serializeInvestigation(item),
            owner: item.owner ? { id: item.owner.id, name: item.owner.name, email: item.owner.email } : null
        }))
    });
});

export default router;
