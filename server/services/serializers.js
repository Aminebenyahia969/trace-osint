// Converts database rows into the API's JSON shapes
// (lower-case statuses and module keys, as the UI expects).

const lower = value => (value ? String(value).toLowerCase() : value);
const MODULE_ORDER = ['DNS', 'IP', 'WHOIS', 'SSL', 'SUBDOMAINS', 'TECHNOLOGIES'];

export function serializeVerification(verification) {
    if (!verification) return null;

    return {
        status: lower(verification.status),
        total: verification.total,
        truncatedFrom: verification.truncatedFrom,
        active: verification.active,
        unreachable: verification.unreachable,
        unknown: verification.unknown,
        results: verification.results,
        progress: verification.total
            ? Math.round(((verification.results?.length || 0) / verification.total) * 100)
            : 0,
        error: verification.error,
        startedAt: verification.startedAt,
        finishedAt: verification.finishedAt
    };
}

export function serializeRunSummary(run) {
    if (!run) return null;

    return {
        id: run.id,
        status: lower(run.status),
        error: run.error,
        createdAt: run.createdAt,
        startedAt: run.startedAt,
        finishedAt: run.finishedAt
    };
}

export function serializeRun(run, investigation) {
    const modules = {};

    const ordered = [...(run.modules || [])].sort((a, b) => MODULE_ORDER.indexOf(a.module) - MODULE_ORDER.indexOf(b.module));

    for (const module of ordered) {
        modules[lower(module.module)] = {
            status: lower(module.status),
            data: module.data,
            error: module.error,
            startedAt: module.startedAt,
            finishedAt: module.finishedAt
        };
    }

    return {
        ...serializeRunSummary(run),
        investigationId: run.investigationId,
        target: investigation?.target,
        type: investigation ? lower(investigation.targetType) : undefined,
        modules,
        verification: serializeVerification(run.verification)
    };
}

// runs must be ordered newest first. includeRuns adds the full run list.
export function serializeInvestigation(investigation, { includeRuns = false } = {}) {
    const runs = investigation.runs || [];

    return {
        id: investigation.id,
        name: investigation.name,
        target: investigation.target,
        type: lower(investigation.targetType),
        createdAt: investigation.createdAt,
        updatedAt: investigation.updatedAt,
        runCount: investigation._count?.runs ?? runs.length,
        latestRun: serializeRunSummary(runs[0]),
        runs: includeRuns ? runs.map(serializeRunSummary) : undefined
    };
}
