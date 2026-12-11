// Integration tests for investigations, runs, graph and stats.
// Runs only when TEST_DATABASE_URL points at a disposable database:
// every table in it is emptied before the tests.

import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';

const TEST_DB = process.env.TEST_DATABASE_URL;

describe('persistence', { skip: !TEST_DB && 'TEST_DATABASE_URL not set' }, () => {
    let server;
    let base;
    let db;
    let runners;
    let recoverInterruptedRuns;
    let disconnectDb;
    let cookie;

    const originals = {};

    before(async () => {
        // This suite empties every table. Refuse to run unless the target is a
        // separate, clearly named test database, so a misconfigured
        // TEST_DATABASE_URL can never wipe real data.
        if (process.env.DATABASE_URL && process.env.DATABASE_URL === TEST_DB) {
            throw new Error('TEST_DATABASE_URL must not be the same as DATABASE_URL.');
        }
        process.env.DATABASE_URL = TEST_DB;

        const dbModule = await import('../lib/db.js');
        db = dbModule.getDb();
        disconnectDb = dbModule.disconnectDb;

        const [{ name }] = await db.$queryRawUnsafe('SELECT current_database()::text AS name');
        if (!/test/i.test(name)) {
            throw new Error(`Refusing to empty database "${name}": its name must contain "test".`);
        }

        await db.$executeRawUnsafe(
            'TRUNCATE "Relationship", "Asset", "VerificationRun", "ModuleResult", "MapLayout", "InvestigationRun", "Investigation", "Session", "User" CASCADE'
        );

        ({ MODULE_RUNNERS: runners } = await import('../services/moduleRunners.js'));
        ({ recoverInterruptedRuns } = await import('../services/runService.js'));
        Object.assign(originals, runners);

        // Deterministic module results: no external network access.
        runners.dns = async () => ({
            records: { A: ['93.184.216.34'], AAAA: [], MX: [{ exchange: 'mail.example.com', priority: 10 }], NS: ['ns1.example.net'], TXT: [] }
        });
        runners.whois = async () => ({ information: { registrar: 'Example Registrar', nameServers: 'ns1.example.net ns2.example.net' } });
        runners.ssl = async () => ({ certificate: { issuer: { O: 'Example CA', CN: 'Example CA R1' }, certificateValid: true } });
        runners.technologies = async () => ({ technologies: [{ name: 'Nginx', category: 'Web Server', confidence: 'High', evidence: 'Server header' }] });
        // localtest.me names resolve to 127.0.0.1, so verification never contacts them.
        runners.subdomains = async () => ({
            totalFound: 2,
            sources: {},
            subdomains: [
                { hostname: 'a.localtest.me', sources: ['crt.sh'] },
                { hostname: 'b.localtest.me', sources: ['crt.sh'] }
            ]
        });

        const { default: app } = await import('../app.js');
        server = app.listen(0);
        await new Promise(resolve => server.once('listening', resolve));
        base = `http://127.0.0.1:${server.address().port}`;

        const registered = await fetch(`${base}/api/auth/register`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: 'Persistence Tester', email: 'persistence@test.example', password: 'Unit-test-passphrase-1' })
        });
        assert.equal(registered.status, 201);
        cookie = registered.headers.get('set-cookie').split(';')[0];
    });

    after(async () => {
        Object.assign(runners, originals);
        server?.close();
        await disconnectDb?.();
    });

    async function call(method, path, body) {
        const response = await fetch(base + path, {
            method,
            headers: { Cookie: cookie, ...(body ? { 'Content-Type': 'application/json' } : {}) },
            body: body ? JSON.stringify(body) : undefined
        });
        return { status: response.status, body: await response.json() };
    }

    async function waitForRun(runId, done = run => !['queued', 'running'].includes(run.status)) {
        for (let i = 0; i < 100; i++) {
            const { status, body } = await call('GET', `/api/runs/${runId}`);
            // The embedded dev database used for local testing serializes
            // connections and can transiently fail concurrent queries.
            if (status === 200 && done(body.run)) return body.run;
            await new Promise(resolve => setTimeout(resolve, 100));
        }
        throw new Error('Run did not finish in time');
    }

    let investigationId;
    let runId;

    test('creating an investigation starts and completes a run', async () => {
        const created = await call('POST', '/api/investigations', { target: 'https://Example.com/path' });

        assert.equal(created.status, 201);
        assert.equal(created.body.investigation.target, 'example.com');
        assert.equal(created.body.investigation.name, 'example.com');
        assert.equal(created.body.investigation.type, 'domain');

        investigationId = created.body.investigation.id;
        runId = created.body.run.id;

        const run = await waitForRun(runId);

        assert.equal(run.status, 'completed');
        assert.deepEqual(Object.keys(run.modules).sort(), ['dns', 'ssl', 'subdomains', 'technologies', 'whois']);
        assert.ok(Object.values(run.modules).every(module => module.status === 'success'));
        assert.deepEqual(run.modules.dns.data.records.A, ['93.184.216.34']);
    });

    test('invalid targets and names are rejected', async () => {
        assert.equal((await call('POST', '/api/investigations', { target: 'not a domain' })).status, 400);
        assert.equal((await call('POST', '/api/investigations', { target: 'example.com', name: 'x'.repeat(121) })).status, 400);
        assert.equal((await call('GET', '/api/investigations/not-a-uuid')).status, 404);
    });

    test('the run graph is persisted and served', async () => {
        const { body } = await call('GET', `/api/investigations/${investigationId}/graph`);
        const ids = body.nodes.map(node => node.id);

        for (const id of ['domain:example.com', 'ip:93.184.216.34', 'mail:mail.example.com', 'nameserver:ns1.example.net',
            'nameserver:ns2.example.net', 'registrar:example registrar', 'certificate:example ca', 'technology:nginx',
            'subdomain:a.localtest.me']) {
            assert.ok(ids.includes(id), `missing ${id}`);
        }

        assert.ok(body.edges.some(edge => edge.source === 'domain:example.com' && edge.target === 'ip:93.184.216.34'));

        const limited = await call('GET', `/api/investigations/${investigationId}/graph?subdomainLimit=1`);
        assert.equal(limited.body.hiddenSubdomains, 1);
    });

    test('map layout is saved, validated and returned', async () => {
        const saved = await call('PUT', `/api/investigations/${investigationId}/map-layout`, {
            positions: { 'domain:example.com': { x: 12.34, y: -5 } }
        });
        assert.equal(saved.status, 200);

        const graph = await call('GET', `/api/investigations/${investigationId}/graph`);
        assert.deepEqual(graph.body.positions['domain:example.com'], { x: 12.3, y: -5 });

        const invalid = await call('PUT', `/api/investigations/${investigationId}/map-layout`, {
            positions: { 'domain:example.com': { x: 'a', y: 1 } }
        });
        assert.equal(invalid.status, 400);
    });

    test('verification needs consent and uses stored hostnames', async () => {
        const refused = await call('POST', `/api/runs/${runId}/verification`, {});
        assert.equal(refused.status, 403);

        const started = await call('POST', `/api/runs/${runId}/verification`, { authorizationConfirmed: true, limit: 1 });
        assert.equal(started.status, 202);
        assert.equal(started.body.verification.total, 1);
        assert.equal(started.body.verification.truncatedFrom, 2);

        const run = await waitForRun(runId, item => item.verification?.status === 'completed');
        assert.equal(run.verification.results.length, 1);
        assert.equal(run.verification.results[0].status, 'Unknown');
        assert.match(run.verification.results[0].error, /No public IP/);
    });

    test('a PDF report is generated for a finished run', async () => {
        const response = await fetch(`${base}/api/runs/${runId}/report.pdf`, { headers: { Cookie: cookie } });
        assert.equal(response.status, 200);
        assert.equal(response.headers.get('content-type'), 'application/pdf');
        assert.match(response.headers.get('content-disposition'), /TRACE-example\.com-/);

        const bytes = Buffer.from(await response.arrayBuffer());
        assert.equal(bytes.subarray(0, 5).toString(), '%PDF-');
        assert.ok(bytes.length > 3000);

        const { writeFile } = await import('node:fs/promises');
        if (process.env.REPORT_SAMPLE_PATH) await writeFile(process.env.REPORT_SAMPLE_PATH, bytes);
    });

    test('rename, search and history listing', async () => {
        const renamed = await call('PATCH', `/api/investigations/${investigationId}`, { name: '  Example   audit ' });
        assert.equal(renamed.body.investigation.name, 'Example audit');

        const found = await call('GET', '/api/investigations?q=audit');
        assert.equal(found.body.total, 1);
        assert.equal(found.body.investigations[0].latestRun.status, 'completed');

        const none = await call('GET', '/api/investigations?q=zzz-nothing');
        assert.equal(none.body.total, 0);
    });

    test('multiple runs per investigation', async () => {
        const second = await call('POST', `/api/investigations/${investigationId}/runs`);
        assert.equal(second.status, 201);

        // Only one active run per investigation.
        const conflict = await call('POST', `/api/investigations/${investigationId}/runs`);
        assert.equal(conflict.status, 409);

        await waitForRun(second.body.run.id);

        const detail = await call('GET', `/api/investigations/${investigationId}`);
        assert.equal(detail.body.investigation.runCount, 2);
        assert.equal(detail.body.investigation.runs[0].id, second.body.run.id);
    });

    test('a failed primary lookup fails the run and skips other modules', async () => {
        const dns = runners.dns;
        runners.dns = async () => { throw new Error('DNS exploded'); };

        const created = await call('POST', '/api/investigations', { target: 'broken.example' });
        const run = await waitForRun(created.body.run.id);

        runners.dns = dns;

        assert.equal(run.status, 'failed');
        assert.equal(run.modules.dns.error, 'DNS exploded');
        assert.equal(run.modules.whois.status, 'skipped');
    });

    test('a running investigation can be cancelled', async () => {
        const whois = runners.whois;
        runners.whois = () => new Promise(resolve => setTimeout(() => resolve({ information: {} }), 5000));

        const created = await call('POST', '/api/investigations', { target: 'slow.example' });
        await waitForRun(created.body.run.id, run => run.modules.whois?.status === 'running');

        const cancelled = await call('POST', `/api/runs/${created.body.run.id}/cancel`);
        assert.equal(cancelled.status, 200);

        const run = await waitForRun(created.body.run.id);
        runners.whois = whois;

        assert.equal(run.status, 'cancelled');
        assert.equal(run.modules.whois.status, 'cancelled');
        assert.equal(run.modules.dns.status, 'success');
    });

    test('dashboard statistics reflect stored data', async () => {
        const { body } = await call('GET', '/api/stats');

        assert.equal(body.totals.investigations, 3);
        assert.ok(body.totals.runs >= 4);
        assert.ok(body.totals.domains >= 3);
        assert.ok(body.totals.ipAddresses >= 1);
        assert.equal(body.activity.length, 14);
        assert.equal(body.activity.at(-1).runs >= 4, true);
        assert.equal(body.topTechnologies[0].name, 'Nginx');
        assert.equal(body.recentInvestigations.length, 3);
    });

    test('merged map across investigations', async () => {
        const { body } = await call('GET', '/api/graph');
        assert.ok(body.nodes.some(node => node.id === 'domain:example.com'));
        assert.ok(body.nodes.some(node => node.id === 'domain:slow.example'));
    });

    test('interrupted runs are marked failed on startup', async () => {
        const investigation = await db.investigation.create({
            data: { name: 'orphan', target: 'orphan.example', targetType: 'DOMAIN' }
        });
        const orphan = await db.investigationRun.create({
            data: { investigationId: investigation.id, status: 'RUNNING' }
        });

        await recoverInterruptedRuns();

        const run = await db.investigationRun.findUnique({ where: { id: orphan.id } });
        assert.equal(run.status, 'FAILED');
        assert.match(run.error, /restart/);
    });

    test('deleting an investigation removes all of its data', async () => {
        const blocked = await db.investigationRun.count({ where: { investigationId, status: { in: ['QUEUED', 'RUNNING'] } } });
        assert.equal(blocked, 0);

        const deleted = await call('DELETE', `/api/investigations/${investigationId}`);
        assert.equal(deleted.status, 200);

        assert.equal((await call('GET', `/api/investigations/${investigationId}`)).status, 404);

        const runs = await db.investigationRun.findMany({ where: { investigationId }, select: { id: true } });
        assert.equal(runs.length, 0);
        assert.equal(await db.asset.count({ where: { runId } }), 0);
        assert.equal(await db.mapLayout.count({ where: { investigationId } }), 0);
    });
});
