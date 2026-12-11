// ======================================================
// RUN ENGINE
// Executes investigation runs server-side: modules run in
// parallel after the primary lookup, results are stored as
// they finish, and the asset graph is saved at the end.
// ======================================================

import { getDb } from '../lib/db.js';
import { runWithConcurrency } from '../lib/concurrency.js';
import { MODULES_BY_TYPE, MODULE_RUNNERS } from './moduleRunners.js';
import { verifyHostname } from './verificationService.js';
import { buildRunGraph, saveRunGraph } from './graphService.js';
import { redactSecrets } from '../middleware/security.js';

const MAX_CONCURRENT_RUNS = Math.max(1, Number(process.env.MAX_CONCURRENT_RUNS) || 3);
const VERIFY_BATCH_SIZE = 100;
const VERIFY_CONCURRENCY = 8;

export const MAX_VERIFY_HOSTS = Math.max(10, Number(process.env.MAX_VERIFY_HOSTS) || 2000);

// In-memory job state (single server instance).
const runControllers = new Map();          // runId -> AbortController
const verificationControllers = new Map(); // runId -> AbortController
const queue = [];
let activeRuns = 0;

class AbortError extends Error {
    constructor() {
        super('Cancelled');
        this.name = 'AbortError';
    }
}

// Rejects as soon as signal aborts, even if promise is still pending.
function abortable(promise, signal) {
    return new Promise((resolve, reject) => {
        if (signal.aborted) return reject(new AbortError());

        const onAbort = () => reject(new AbortError());
        signal.addEventListener('abort', onAbort, { once: true });

        promise.then(
            value => { signal.removeEventListener('abort', onAbort); resolve(value); },
            error => { signal.removeEventListener('abort', onAbort); reject(error); }
        );
    });
}

const upper = value => value.toUpperCase();

// ---------------- RUN EXECUTION ----------------

async function updateModule(runId, module, data) {
    await getDb().moduleResult.update({
        where: { runId_module: { runId, module: upper(module) } },
        data
    });
}

async function runModule(run, module, signal) {
    await updateModule(run.id, module, { status: 'RUNNING', startedAt: new Date() });

    try {
        const data = await abortable(MODULE_RUNNERS[module](run.target), signal);
        await updateModule(run.id, module, { status: 'SUCCESS', data, error: null, finishedAt: new Date() });
        return { ok: true, data };
    } catch (error) {
        const cancelled = error.name === 'AbortError';

        await updateModule(run.id, module, {
            status: cancelled ? 'CANCELLED' : 'ERROR',
            error: cancelled ? null : String(error.message || 'Module failed').slice(0, 2000),
            data: !cancelled && error.extra ? error.extra : undefined,
            finishedAt: new Date()
        });

        return { ok: false, cancelled };
    }
}

async function persistGraph(runId) {
    const db = getDb();

    const run = await db.investigationRun.findUnique({
        where: { id: runId },
        include: { investigation: true, modules: true, verification: true }
    });

    if (!run) return;

    const moduleData = Object.fromEntries(
        run.modules.filter(m => m.status === 'SUCCESS').map(m => [m.module.toLowerCase(), m.data])
    );

    const graph = buildRunGraph({
        targetType: run.investigation.targetType.toLowerCase(),
        target: run.investigation.target,
        moduleData,
        verificationResults: run.verification?.results
    });

    await saveRunGraph(db, runId, graph);
}

async function executeRun(run) {
    const db = getDb();
    const controller = new AbortController();
    runControllers.set(run.id, controller);

    try {
        // Cancelled while queued.
        const current = await db.investigationRun.findUnique({ where: { id: run.id }, select: { status: true } });
        if (!current || current.status !== 'QUEUED') return;

        await db.investigationRun.update({
            where: { id: run.id },
            data: { status: 'RUNNING', startedAt: new Date() }
        });

        const [primary, ...secondary] = MODULES_BY_TYPE[run.type];
        const primaryResult = await runModule(run, primary, controller.signal);

        let status = 'COMPLETED';
        let error = null;

        if (controller.signal.aborted) {
            status = 'CANCELLED';
        } else if (!primaryResult.ok) {
            status = 'FAILED';
            error = `${primary.toUpperCase()} lookup failed.`;
        } else {
            await Promise.all(secondary.map(module => runModule(run, module, controller.signal)));
            if (controller.signal.aborted) status = 'CANCELLED';
        }

        // Anything not started (primary failure / cancellation) is skipped.
        await db.moduleResult.updateMany({
            where: { runId: run.id, status: 'PENDING' },
            data: { status: status === 'CANCELLED' ? 'CANCELLED' : 'SKIPPED' }
        });

        if (status !== 'FAILED') await persistGraph(run.id);

        await db.investigationRun.update({
            where: { id: run.id },
            data: { status, error, finishedAt: new Date() }
        });
    } catch (error) {
        console.error(`[TRACE] Run ${run.id} crashed:`, redactSecrets(error.message));

        await db.investigationRun.update({
            where: { id: run.id },
            data: { status: 'FAILED', error: 'Internal error while running the investigation.', finishedAt: new Date() }
        }).catch(() => {});
    } finally {
        runControllers.delete(run.id);
    }
}

function pump() {
    while (activeRuns < MAX_CONCURRENT_RUNS && queue.length > 0) {
        const run = queue.shift();
        activeRuns++;

        executeRun(run).finally(() => {
            activeRuns--;
            pump();
        });
    }
}

// Creates a QUEUED run (with PENDING module rows) and schedules it.
export async function createRun(investigation) {
    const type = investigation.targetType.toLowerCase();

    const run = await getDb().investigationRun.create({
        data: {
            investigationId: investigation.id,
            status: 'QUEUED',
            modules: {
                create: MODULES_BY_TYPE[type].map(module => ({ module: upper(module) }))
            }
        }
    });

    await getDb().investigation.update({
        where: { id: investigation.id },
        data: { updatedAt: new Date() }
    });

    queue.push({ id: run.id, target: investigation.target, type });
    pump();

    return run;
}

export async function cancelRun(runId) {
    const db = getDb();
    const run = await db.investigationRun.findUnique({ where: { id: runId }, select: { status: true } });

    if (!run) return null;

    if (run.status === 'QUEUED') {
        const index = queue.findIndex(item => item.id === runId);
        if (index !== -1) queue.splice(index, 1);

        await db.moduleResult.updateMany({ where: { runId }, data: { status: 'CANCELLED' } });
        await db.investigationRun.update({
            where: { id: runId },
            data: { status: 'CANCELLED', finishedAt: new Date() }
        });
    } else if (run.status === 'RUNNING') {
        runControllers.get(runId)?.abort();
    }

    return true;
}

export function isRunActive(runId) {
    return runControllers.has(runId) || queue.some(item => item.id === runId);
}

// ---------------- ACTIVE VERIFICATION ----------------

// Starts verification of the run's discovered subdomains. The caller
// must have checked the operator's authorization confirmation.
export async function startVerification(runId, requestedLimit) {
    const db = getDb();

    const subdomainModule = await db.moduleResult.findUnique({
        where: { runId_module: { runId, module: 'SUBDOMAINS' } }
    });

    const hostnames = (subdomainModule?.status === 'SUCCESS' ? subdomainModule.data?.subdomains || [] : [])
        .map(item => item.hostname);

    if (hostnames.length === 0) {
        const error = new Error('This run has no discovered subdomains to verify.');
        error.status = 400;
        throw error;
    }

    if (verificationControllers.has(runId)) {
        const error = new Error('Verification is already running for this run.');
        error.status = 409;
        throw error;
    }

    const limit = Math.min(MAX_VERIFY_HOSTS, Math.max(1, Number(requestedLimit) || MAX_VERIFY_HOSTS));
    const selected = hostnames.slice(0, limit);

    const data = {
        status: 'RUNNING',
        total: selected.length,
        truncatedFrom: hostnames.length > limit ? hostnames.length : null,
        active: 0,
        unreachable: 0,
        unknown: 0,
        results: [],
        error: null,
        startedAt: new Date(),
        finishedAt: null
    };

    const verification = await db.verificationRun.upsert({
        where: { runId },
        create: { runId, ...data },
        update: data
    });

    const controller = new AbortController();
    verificationControllers.set(runId, controller);

    executeVerification(runId, selected, controller).finally(() => {
        verificationControllers.delete(runId);
    });

    return verification;
}

async function executeVerification(runId, hostnames, controller) {
    const db = getDb();
    const results = [];
    let status = 'COMPLETED';
    let error = null;

    try {
        for (let i = 0; i < hostnames.length; i += VERIFY_BATCH_SIZE) {
            if (controller.signal.aborted) {
                status = 'CANCELLED';
                break;
            }

            const batch = await runWithConcurrency(
                hostnames.slice(i, i + VERIFY_BATCH_SIZE),
                VERIFY_CONCURRENCY,
                verifyHostname
            );

            results.push(...batch);

            const count = value => results.filter(item => item.status === value).length;

            await db.verificationRun.update({
                where: { runId },
                data: {
                    results,
                    active: count('Active'),
                    unreachable: count('Unreachable'),
                    unknown: count('Unknown')
                }
            });
        }
    } catch (err) {
        console.error(`[TRACE] Verification ${runId} failed:`, redactSecrets(err.message));
        status = 'FAILED';
        error = 'Verification stopped because of an internal error.';
    }

    await db.verificationRun.update({
        where: { runId },
        data: { status, error, finishedAt: new Date() }
    }).catch(() => {});

    // Statuses and resolved IPs enrich the stored map.
    await persistGraph(runId).catch(err => console.error('[TRACE] Graph update failed:', redactSecrets(err.message)));
}

export function cancelVerification(runId) {
    const controller = verificationControllers.get(runId);
    if (!controller) return false;
    controller.abort();
    return true;
}

// ---------------- STARTUP RECOVERY ----------------

// Runs left QUEUED/RUNNING by a previous process can never finish.
export async function recoverInterruptedRuns() {
    const db = getDb();
    const message = 'Interrupted by a server restart.';

    const { count } = await db.investigationRun.updateMany({
        where: { status: { in: ['QUEUED', 'RUNNING'] } },
        data: { status: 'FAILED', error: message, finishedAt: new Date() }
    });

    await db.moduleResult.updateMany({
        where: { status: { in: ['PENDING', 'RUNNING'] } },
        data: { status: 'CANCELLED' }
    });

    await db.verificationRun.updateMany({
        where: { status: 'RUNNING' },
        data: { status: 'FAILED', error: message, finishedAt: new Date() }
    });

    if (count > 0) console.log(`[TRACE] Marked ${count} interrupted run(s) as failed.`);
}
