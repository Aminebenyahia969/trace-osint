// ======================================================
// CROSS-INVESTIGATION DATA  (/api/stats, /api/graph)
// Always scoped to the signed-in user's own investigations.
// ======================================================

import { Router } from 'express';
import { getDb, requireDatabase } from '../lib/db.js';
import { loadMergedGraph } from '../services/graphService.js';
import { serializeInvestigation } from '../services/serializers.js';
import { ownedBy } from '../lib/access.js';

const router = Router();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIVITY_DAYS = 14;

// Latest finished run per investigation (the "current" findings).
async function latestFinishedRunIds(db, user, investigationIds) {
    const runs = await db.investigationRun.findMany({
        where: {
            status: { in: ['COMPLETED', 'CANCELLED'] },
            investigation: ownedBy(user),
            ...(investigationIds ? { investigationId: { in: investigationIds } } : {})
        },
        orderBy: { createdAt: 'desc' },
        distinct: ['investigationId'],
        select: { id: true, investigationId: true }
    });

    return runs;
}

router.get('/stats', requireDatabase, async (req, res) => {
    const db = getDb();
    const latest = await latestFinishedRunIds(db, req.user);
    const mine = ownedBy(req.user);
    const runIds = latest.map(run => run.id);

    const since = new Date();
    since.setUTCHours(0, 0, 0, 0);
    since.setUTCDate(since.getUTCDate() - (ACTIVITY_DAYS - 1));

    const [
        investigations,
        runsByStatus,
        domains,
        ips,
        successfulModules,
        verifiedHosts,
        recentRuns,
        technologies,
        recent
    ] = await Promise.all([
        db.investigation.count({ where: mine }),
        db.investigationRun.groupBy({ by: ['status'], where: { investigation: mine }, _count: { _all: true } }),
        db.asset.findMany({
            where: { runId: { in: runIds }, type: { in: ['DOMAIN', 'SUBDOMAIN'] } },
            distinct: ['value'],
            select: { value: true }
        }),
        db.asset.findMany({
            where: { runId: { in: runIds }, type: 'IP' },
            distinct: ['value'],
            select: { value: true }
        }),
        db.moduleResult.count({ where: { status: 'SUCCESS', run: { investigation: mine } } }),
        db.verificationRun.aggregate({ where: { run: { investigation: mine } }, _sum: { total: true } }),
        db.investigationRun.findMany({
            where: { createdAt: { gte: since }, investigation: mine },
            select: { createdAt: true, status: true }
        }),
        db.asset.groupBy({
            by: ['value'],
            where: { runId: { in: runIds }, type: 'TECHNOLOGY' },
            _count: { _all: true },
            orderBy: { _count: { value: 'desc' } },
            take: 6
        }),
        db.investigation.findMany({
            where: mine,
            orderBy: { updatedAt: 'desc' },
            take: 5,
            include: { runs: { orderBy: { createdAt: 'desc' }, take: 1 }, _count: { select: { runs: true } } }
        })
    ]);

    // Runs per day for the activity chart (UTC days, oldest first).
    const activity = Array.from({ length: ACTIVITY_DAYS }, (_, index) => {
        const day = new Date(since);
        day.setUTCDate(since.getUTCDate() + index);
        return { date: day.toISOString().slice(0, 10), runs: 0, failed: 0 };
    });

    const byDate = new Map(activity.map(item => [item.date, item]));

    for (const run of recentRuns) {
        const bucket = byDate.get(run.createdAt.toISOString().slice(0, 10));
        if (!bucket) continue;
        bucket.runs++;
        if (run.status === 'FAILED') bucket.failed++;
    }

    const runCounts = Object.fromEntries(runsByStatus.map(item => [item.status.toLowerCase(), item._count._all]));

    res.json({
        success: true,
        totals: {
            investigations,
            runs: Object.values(runCounts).reduce((sum, value) => sum + value, 0),
            domains: domains.length,
            ipAddresses: ips.length,
            securityChecks: successfulModules + (verifiedHosts._sum.total || 0)
        },
        runsByStatus: runCounts,
        activity,
        topTechnologies: technologies.map(item => ({ name: item.value, investigations: item._count._all })),
        recentInvestigations: recent.map(item => serializeInvestigation(item))
    });
});

// Merged map across investigations: ?investigationIds=a,b (default: all, newest 25).
router.get('/graph', requireDatabase, async (req, res) => {
    const db = getDb();

    const requested = String(req.query.investigationIds || '')
        .split(',')
        .map(id => id.trim())
        .filter(id => UUID.test(id))
        .slice(0, 50);

    // Requested IDs are intersected with the caller's own investigations.
    const owned = await db.investigation.findMany({
        where: { ...ownedBy(req.user), ...(requested.length ? { id: { in: requested } } : {}) },
        orderBy: { updatedAt: 'desc' },
        take: requested.length ? 50 : 25,
        select: { id: true }
    });
    const investigationIds = owned.map(item => item.id);

    const runs = await latestFinishedRunIds(db, req.user, investigationIds);
    const subdomainLimit = Math.min(500, Math.max(0, Number.parseInt(req.query.subdomainLimit, 10) || 40));
    const graph = await loadMergedGraph(db, runs.map(run => run.id), { subdomainLimit });

    const layouts = await db.mapLayout.findMany({ where: { investigationId: { in: investigationIds } } });
    const positions = Object.assign({}, ...layouts.map(layout => layout.positions));

    res.json({ success: true, investigationIds: runs.map(run => run.investigationId), ...graph, positions });
});

export default router;
