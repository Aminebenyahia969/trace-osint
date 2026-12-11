// ======================================================
// RUNS  (/api/runs/*)
// ======================================================

import { Router } from 'express';
import { getDb } from '../lib/db.js';
import { cancelRun, startVerification, cancelVerification, MAX_VERIFY_HOSTS } from '../services/runService.js';
import { serializeRun, serializeVerification } from '../services/serializers.js';
import { loadReportData, writeReport } from '../services/reportService.js';
import { AccessError, assertAccess } from '../lib/access.js';

const router = Router();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function notFound(res) {
    return res.status(404).json({ success: false, error: 'Run not found' });
}

// Loads a run and checks access through its investigation. Responds and
// returns null when the run is missing or not accessible.
async function loadRun(req, res, { write = false, include = {} } = {}) {
    if (!UUID.test(req.params.runId)) {
        notFound(res);
        return null;
    }

    const run = await getDb().investigationRun.findUnique({
        where: { id: req.params.runId },
        include: { investigation: true, ...include }
    });

    try {
        assertAccess(req.user, run?.investigation, { write, notFound: 'Run not found' });
    } catch (error) {
        if (!(error instanceof AccessError)) throw error;
        res.status(error.status).json({ success: false, error: error.message, code: error.code });
        return null;
    }

    return run;
}

router.get('/:runId', async (req, res) => {
    const run = await loadRun(req, res, { include: { modules: true, verification: true } });
    if (!run) return;

    res.json({ success: true, run: serializeRun(run, run.investigation) });
});

router.get('/:runId/report.pdf', async (req, res) => {
    if (!(await loadRun(req, res))) return;

    const data = await loadReportData(getDb(), req.params.runId);
    if (!data) return notFound(res);

    if (['QUEUED', 'RUNNING'].includes(data.run.status)) {
        return res.status(409).json({ success: false, error: 'The report is available when the run has finished.' });
    }

    const slug = data.investigation.target.replace(/[^a-z0-9.-]+/gi, '_');
    const day = (data.run.finishedAt || data.run.createdAt).toISOString().slice(0, 10);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="TRACE-${slug}-${day}.pdf"`);
    res.setHeader('Cache-Control', 'no-store');

    writeReport(data, res);
});

router.post('/:runId/cancel', async (req, res) => {
    if (!(await loadRun(req, res, { write: true }))) return;

    const result = await cancelRun(req.params.runId);
    if (!result) return notFound(res);

    res.json({ success: true });
});

// Active verification of the run's own discovered subdomains. The
// hostnames come from stored results, never from the request.
router.post('/:runId/verification', async (req, res) => {
    const run = await loadRun(req, res, { write: true });
    if (!run) return;

    if (req.body?.authorizationConfirmed !== true) {
        return res.status(403).json({
            success: false,
            error: 'Active verification requires confirming that you are authorized to test this domain.'
        });
    }

    if (['QUEUED', 'RUNNING'].includes(run.status)) {
        return res.status(409).json({ success: false, error: 'Wait for the run to finish before verifying.' });
    }

    try {
        const verification = await startVerification(req.params.runId, req.body?.limit);
        res.status(202).json({ success: true, verification: serializeVerification(verification), maxHosts: MAX_VERIFY_HOSTS });
    } catch (error) {
        if (!error.status) throw error;
        res.status(error.status).json({ success: false, error: error.message });
    }
});

router.post('/:runId/verification/cancel', async (req, res) => {
    if (!(await loadRun(req, res, { write: true }))) return;

    const cancelled = cancelVerification(req.params.runId);
    res.status(cancelled ? 200 : 409).json(
        cancelled ? { success: true } : { success: false, error: 'No verification is running for this run.' }
    );
});

export default router;
