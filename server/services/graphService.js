// ======================================================
// INTELLIGENCE GRAPH
// Derives assets (nodes) and relationships (edges) from a
// run's module results, and merges stored graphs for display.
// ======================================================

const NOT_AVAILABLE = 'Not available';

function splitList(value) {
    if (Array.isArray(value)) return value;
    if (!value || value === NOT_AVAILABLE) return [];
    return String(value).split(/\s+/).filter(Boolean);
}

const clean = value => String(value).replace(/\.$/, '');

// moduleData: { dns, ip, whois, ssl, subdomains, technologies } (stored module data)
// verification: stored verification results array (or null)
export function buildRunGraph({ targetType, target, moduleData, verificationResults }) {
    const assets = new Map();
    const relationships = new Map();

    function addAsset(type, value, { label, details = [], status = null, isRoot = false } = {}) {
        if (value === null || value === undefined || value === '') return null;

        const normalized = String(value).slice(0, 512);
        const key = `${type}:${normalized.toLowerCase()}`;
        const existing = assets.get(key);

        if (existing) {
            if (details.length > existing.details.length) existing.details = details;
            if (status && !existing.status) existing.status = status;
            if (isRoot) existing.isRoot = true;
            return key;
        }

        assets.set(key, {
            key,
            type,
            value: normalized,
            label: String(label || normalized).slice(0, 512),
            details: details.filter(([, item]) => item !== null && item !== undefined && item !== ''),
            status,
            isRoot
        });

        return key;
    }

    function relate(sourceKey, targetKey, label) {
        if (!sourceKey || !targetKey || sourceKey === targetKey) return;
        const key = `${sourceKey}|${targetKey}|${label}`;
        if (!relationships.has(key)) relationships.set(key, { sourceKey, targetKey, label });
    }

    if (targetType === 'ip') {
        const data = moduleData.ip;
        const ipKey = addAsset('IP', target, {
            isRoot: true,
            details: data ? [['Version', data.version], ['Scope', data.isPublic ? 'Public' : 'Private / reserved']] : []
        });

        for (const hostname of data?.hostnames || []) {
            relate(ipKey, addAsset('HOSTNAME', clean(hostname)), 'reverse DNS');
        }

        const rdap = data?.rdap;

        if (rdap?.organization || rdap?.networkName) {
            relate(ipKey, addAsset('NETWORK', rdap.organization || rdap.networkName, {
                details: [
                    ['Network', rdap.networkName],
                    ['CIDR', rdap.cidrs?.join(', ')],
                    ['Country', rdap.country],
                    ['Registry', rdap.registry]
                ]
            }), 'allocated to');
        }

        return { assets: [...assets.values()], relationships: [...relationships.values()] };
    }

    const domainKey = addAsset('DOMAIN', target, { isRoot: true });
    const records = moduleData.dns?.records;

    for (const address of [...(records?.A || []), ...(records?.AAAA || [])]) {
        relate(domainKey, addAsset('IP', address), 'resolves to');
    }

    for (const server of records?.NS || []) {
        relate(domainKey, addAsset('NAMESERVER', clean(server).toLowerCase()), 'name server');
    }

    for (const mx of records?.MX || []) {
        if (!mx?.exchange) continue;
        relate(domainKey, addAsset('MAIL', clean(mx.exchange).toLowerCase(), {
            details: [['Priority', mx.priority]]
        }), 'mail exchange');
    }

    const whois = moduleData.whois?.information;

    if (whois?.registrar && whois.registrar !== NOT_AVAILABLE) {
        relate(domainKey, addAsset('REGISTRAR', whois.registrar), 'registered via');
    }

    for (const server of splitList(whois?.nameServers)) {
        relate(domainKey, addAsset('NAMESERVER', clean(server).toLowerCase()), 'name server');
    }

    const issuer = moduleData.ssl?.certificate?.issuer;
    const caName = issuer && (issuer.O || issuer.CN);

    if (caName) {
        relate(domainKey, addAsset('CERTIFICATE', caName, {
            details: [['Issuer', Object.entries(issuer).map(([k, v]) => `${k}=${v}`).join(', ')]]
        }), 'certificate issued by');
    }

    for (const tech of moduleData.technologies?.technologies || []) {
        relate(domainKey, addAsset('TECHNOLOGY', tech.name, {
            details: [['Category', tech.category], ['Confidence', tech.confidence], ['Evidence', tech.evidence]]
        }), 'uses');
    }

    const verification = new Map((verificationResults || []).map(item => [item.hostname, item]));

    for (const item of moduleData.subdomains?.subdomains || []) {
        const result = verification.get(item.hostname);

        const subKey = addAsset('SUBDOMAIN', item.hostname, {
            status: result?.status || null,
            details: [
                ['Sources', item.sources?.join(', ')],
                ...(result
                    ? [['Status', result.status], ['HTTP', result.httpStatus], ['Protocol', result.protocol]]
                    : [['Status', 'Not verified']])
            ]
        });

        relate(domainKey, subKey, 'subdomain');

        // Verified addresses reveal infrastructure shared between assets.
        for (const address of result?.ipAddresses || []) {
            relate(subKey, addAsset('IP', address), 'resolves to');
        }
    }

    return { assets: [...assets.values()], relationships: [...relationships.values()] };
}

// Replaces the stored graph of a run inside one transaction.
export async function saveRunGraph(db, runId, graph) {
    await db.$transaction(async tx => {
        await tx.relationship.deleteMany({ where: { runId } });
        await tx.asset.deleteMany({ where: { runId } });

        if (graph.assets.length === 0) return;

        const created = await tx.asset.createManyAndReturn({
            data: graph.assets.map(asset => ({
                runId,
                type: asset.type,
                value: asset.value,
                label: asset.label,
                details: asset.details,
                status: asset.status,
                isRoot: asset.isRoot
            })),
            select: { id: true, type: true, value: true }
        });

        const ids = new Map(created.map(asset => [`${asset.type}:${asset.value.toLowerCase()}`, asset.id]));

        const data = graph.relationships
            .map(rel => ({
                runId,
                sourceId: ids.get(rel.sourceKey),
                targetId: ids.get(rel.targetKey),
                label: rel.label
            }))
            .filter(rel => rel.sourceId && rel.targetId);

        if (data.length > 0) {
            await tx.relationship.createMany({ data, skipDuplicates: true });
        }
    }, { timeout: 30000 });
}

const STATUS_PRIORITY = { Active: 0, Unreachable: 1, Unknown: 2 };

// Merges the stored graphs of several runs into one display graph.
// Nodes are keyed "type:value" so shared infrastructure links runs.
export async function loadMergedGraph(db, runIds, { subdomainLimit = 40 } = {}) {
    const [assets, relationships] = await Promise.all([
        db.asset.findMany({ where: { runId: { in: runIds } } }),
        db.relationship.findMany({ where: { runId: { in: runIds } } })
    ]);

    // Per run, keep the most relevant subdomains (verified active first).
    const hidden = new Set();
    let hiddenSubdomains = 0;

    for (const runId of runIds) {
        const subdomains = assets
            .filter(asset => asset.runId === runId && asset.type === 'SUBDOMAIN')
            .sort((a, b) =>
                (STATUS_PRIORITY[a.status] ?? 3) - (STATUS_PRIORITY[b.status] ?? 3) ||
                a.value.localeCompare(b.value)
            );

        for (const asset of subdomains.slice(subdomainLimit)) hidden.add(asset.id);
        hiddenSubdomains += Math.max(0, subdomains.length - subdomainLimit);
    }

    const nodes = new Map();
    const nodeIdByAsset = new Map();

    for (const asset of assets) {
        if (hidden.has(asset.id)) continue;

        const id = `${asset.type.toLowerCase()}:${asset.value.toLowerCase()}`;
        nodeIdByAsset.set(asset.id, id);

        const existing = nodes.get(id);

        if (existing) {
            if (asset.details.length > existing.details.length) existing.details = asset.details;
            if (asset.status && !existing.status) existing.status = asset.status;
            if (asset.isRoot) existing.root = true;
            continue;
        }

        nodes.set(id, {
            id,
            type: asset.type.toLowerCase(),
            value: asset.value,
            label: asset.label,
            details: asset.details,
            status: asset.status,
            root: asset.isRoot,
            investigable: ['DOMAIN', 'SUBDOMAIN', 'IP', 'HOSTNAME', 'NAMESERVER', 'MAIL'].includes(asset.type)
                ? { target: asset.value }
                : null
        });
    }

    const edges = new Map();

    for (const rel of relationships) {
        const source = nodeIdByAsset.get(rel.sourceId);
        const target = nodeIdByAsset.get(rel.targetId);
        if (!source || !target || source === target) continue;

        const id = `${source}|${target}|${rel.label}`;
        if (!edges.has(id)) edges.set(id, { id, source, target, label: rel.label });
    }

    return { nodes: [...nodes.values()], edges: [...edges.values()], hiddenSubdomains };
}
