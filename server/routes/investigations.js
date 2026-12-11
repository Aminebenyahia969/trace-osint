// ======================================================
// INVESTIGATION MANAGEMENT  (/api/investigations/*)
// ======================================================

import { Router } from 'express';
import { isIP } from 'node:net';
import { getDb } from '../lib/db.js';
import { isValidDomain, normalizeDomain } from '../lib/validation.js';
import { createRun } from '../services/runService.js';
import { loadMergedGraph } from '../services/graphService.js';
import { serializeInvestigation, serializeRunSummary } from '../services/serializers.js';
import { AccessError, assertAccess, ownedBy } from '../lib/access.js';

const router = Router();

const MAX_NAME_LENGTH = 120;
const MAX_LAYOUT_NODES = 5000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function badRequest(res, error, status = 400) {
    return res.status(status).json({ success: false, error });
}

// Accepts a domain, IP address or URL and returns { type, target }.
export function parseTarget(input) {
    let value = String(input ?? '').trim();

    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) {
        try {
            value = new URL(value).hostname;
        } catch {
            return null;
        }
    }

    value = value.replace(/^\[|\]$/g, '');

    if (isIP(value)) return { type: 'ip', target: value.toLowerCase() };

    const domain = normalizeDomain(value);
    return isValidDomain(domain) ? { type: 'domain', target: domain } : null;
}

function parseName(value) {
    const name = String(value ?? '').trim().replace(/\s+/g, ' ');
    return name.length >= 1 && name.length <= MAX_NAME_LENGTH ? name : null;
}

const latestRunInclude = {
    runs: { orderBy: { createdAt: 'desc' }, take: 1 },
    _count: { select: { runs: true } }
};

// Validates :id, loads the investigation and checks the caller's access
// (404 for other users' data; 403 when an administrator tries to modify it).
async function loadInvestigation(req, res, { write = false } = {}) {
    if (!UUID.test(req.params.id)) {
        badRequest(res, 'Investigation not found', 404);
        return null;
    }

    const investigation = await getDb().investigation.findUnique({ where: { id: req.params.id } });

    try {
        assertAccess(req.user, investigation, { write });
    } catch (error) {
        if (!(error instanceof AccessError)) throw error;
        res.status(error.status).json({ success: false, error: error.message, code: error.code });
        return null;
    }

    return investigation;
}

// ---------------- LIST ----------------

router.get('/', async (req, res) => {
    const query = String(req.query.q || '').trim().slice(0, 100);
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(req.query.pageSize, 10) || 20));
    const type = ['domain', 'ip'].includes(req.query.type) ? req.query.type.toUpperCase() : undefined;

    // Everyone (administrators included) lists only their own
    // investigations here; administrators use /api/admin/investigations.
    const where = {
        ...ownedBy(req.user),
        ...(type ? { targetType: type } : {}),
        ...(query
            ? {
                OR: [
                    { name: { contains: query, mode: 'insensitive' } },
                    { target: { contains: query, mode: 'insensitive' } }
                ]
            }
            : {})
    };

    const db = getDb();

    const [total, items] = await Promise.all([
        db.investigation.count({ where }),
        db.investigation.findMany({
            where,
            orderBy: { updatedAt: 'desc' },
            skip: (page - 1) * pageSize,
            take: pageSize,
            include: latestRunInclude
        })
    ]);

    res.json({
        success: true,
        total,
        page,
        pageSize,
        investigations: items.map(item => serializeInvestigation(item))
    });
});

// ---------------- CREATE (and start first run) ----------------

router.post('/', async (req, res) => {
    const parsed = parseTarget(req.body?.target);

    if (!parsed) return badRequest(res, 'Enter a valid domain, IP address or URL.');

    const name = req.body?.name === undefined || req.body?.name === ''
        ? parsed.target
        : parseName(req.body.name);

    if (!name) return badRequest(res, `Name must be 1-${MAX_NAME_LENGTH} characters.`);

    const investigation = await getDb().investigation.create({
        data: { name, target: parsed.target, targetType: parsed.type.toUpperCase(), ownerId: req.user.id }
    });

    const run = await createRun(investigation);

    res.status(201).json({
        success: true,
        investigation: { ...serializeInvestigation({ ...investigation, runs: [run], _count: { runs: 1 } }), access: 'owner' },
        run: serializeRunSummary(run)
    });
});

// ---------------- DETAIL ----------------

router.get('/:id', async (req, res) => {
    if (!UUID.test(req.params.id)) return badRequest(res, 'Investigation not found', 404);

    const investigation = await getDb().investigation.findUnique({
        where: { id: req.params.id },
        include: {
            runs: { orderBy: { createdAt: 'desc' } },
            _count: { select: { runs: true } },
            owner: { select: { id: true, name: true, email: true } }
        }
    });

    let access;

    try {
        access = assertAccess(req.user, investigation);
    } catch (error) {
        if (!(error instanceof AccessError)) throw error;
        return res.status(error.status).json({ success: false, error: error.message, code: error.code });
    }

    res.json({
        success: true,
        investigation: {
            ...serializeInvestigation(investigation, { includeRuns: true }),
            access,
            // Administrators viewing someone else's investigation see who owns it.
            owner: access === 'admin' && investigation.owner
                ? { name: investigation.owner.name, email: investigation.owner.email }
                : undefined
        }
    });
});

// ---------------- RENAME ----------------

router.patch('/:id', async (req, res) => {
    const investigation = await loadInvestigation(req, res, { write: true });
    if (!investigation) return;

    const name = parseName(req.body?.name);
    if (!name) return badRequest(res, `Name must be 1-${MAX_NAME_LENGTH} characters.`);

    const updated = await getDb().investigation.update({
        where: { id: investigation.id },
        data: { name },
        include: latestRunInclude
    });

    res.json({ success: true, investigation: { ...serializeInvestigation(updated), access: 'owner' } });
});

// ---------------- DELETE ----------------

router.delete('/:id', async (req, res) => {
    const investigation = await loadInvestigation(req, res, { write: true });
    if (!investigation) return;

    const running = await getDb().investigationRun.count({
        where: { investigationId: investigation.id, status: { in: ['QUEUED', 'RUNNING'] } }
    });

    if (running > 0) {
        return badRequest(res, 'Cancel the running investigation before deleting it.', 409);
    }

    // Cascades to runs, module results, verification, graph and layout.
    await getDb().investigation.delete({ where: { id: investigation.id } });

    res.json({ success: true });
});

// ---------------- NEW RUN ----------------

router.post('/:id/runs', async (req, res) => {
    const investigation = await loadInvestigation(req, res, { write: true });
    if (!investigation) return;

    const running = await getDb().investigationRun.count({
        where: { investigationId: investigation.id, status: { in: ['QUEUED', 'RUNNING'] } }
    });

    if (running > 0) return badRequest(res, 'A run is already in progress for this investigation.', 409);

    const run = await createRun(investigation);
    res.status(201).json({ success: true, run: serializeRunSummary(run) });
});

// ---------------- GRAPH + LAYOUT ----------------

router.get('/:id/graph', async (req, res) => {
    const investigation = await loadInvestigation(req, res);
    if (!investigation) return;

    const db = getDb();
    const runId = UUID.test(String(req.query.runId || '')) ? req.query.runId : null;

    const run = await db.investigationRun.findFirst({
        where: {
            investigationId: investigation.id,
            ...(runId ? { id: runId } : { status: { in: ['COMPLETED', 'CANCELLED'] } })
        },
        orderBy: { createdAt: 'desc' }
    });

    const subdomainLimit = Math.min(500, Math.max(0, Number.parseInt(req.query.subdomainLimit, 10) || 40));
    const graph = run ? await loadMergedGraph(db, [run.id], { subdomainLimit }) : { nodes: [], edges: [], hiddenSubdomains: 0 };
    const layout = await db.mapLayout.findUnique({ where: { investigationId: investigation.id } });

    res.json({ success: true, runId: run?.id || null, ...graph, positions: layout?.positions || {} });
});

router.put('/:id/map-layout', async (req, res) => {
    const investigation = await loadInvestigation(req, res, { write: true });
    if (!investigation) return;

    const positions = req.body?.positions;

    if (!positions || typeof positions !== 'object' || Array.isArray(positions)) {
        return badRequest(res, 'positions must be an object of { x, y } values.');
    }

    const entries = Object.entries(positions);

    if (entries.length > MAX_LAYOUT_NODES) return badRequest(res, 'Too many positions.');

    const clean = {};

    for (const [key, point] of entries) {
        if (
            key.length > 600 ||
            !point ||
            !Number.isFinite(point.x) ||
            !Number.isFinite(point.y) ||
            Math.abs(point.x) > 1e6 ||
            Math.abs(point.y) > 1e6
        ) {
            return badRequest(res, 'Invalid position entry.');
        }

        clean[key] = { x: Math.round(point.x * 10) / 10, y: Math.round(point.y * 10) / 10 };
    }

    await getDb().mapLayout.upsert({
        where: { investigationId: investigation.id },
        create: { investigationId: investigation.id, positions: clean },
        update: { positions: clean }
    });

    res.json({ success: true, saved: entries.length });
});

router.delete('/:id/map-layout', async (req, res) => {
    const investigation = await loadInvestigation(req, res, { write: true });
    if (!investigation) return;

    await getDb().mapLayout.deleteMany({ where: { investigationId: investigation.id } });
    res.json({ success: true });
});

export default router;
