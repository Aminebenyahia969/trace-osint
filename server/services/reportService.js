// ======================================================
// PDF INTELLIGENCE REPORT
// Renders a stored run (findings + map) as a PDF with pdfkit.
// ======================================================

import PDFDocument from 'pdfkit';
import { loadMergedGraph } from './graphService.js';

const COLORS = {
    ink: '#0f172a',
    text: '#334155',
    muted: '#64748b',
    line: '#e2e8f0',
    accent: '#2563eb',
    dark: '#080b14',
    good: '#059669',
    bad: '#dc2626',
    warn: '#d97706'
};

// Matches the web map's node colors.
const NODE_COLORS = {
    domain: '#60a5fa', subdomain: '#22d3ee', ip: '#a78bfa', hostname: '#67e8f9', network: '#94a3b8',
    nameserver: '#f59e0b', mail: '#fb923c', technology: '#f472b6', certificate: '#34d399', registrar: '#c084fc'
};

const NODE_LABELS = {
    domain: 'Domain', subdomain: 'Subdomain', ip: 'IP address', hostname: 'Reverse DNS', network: 'Network owner',
    nameserver: 'Name server', mail: 'Mail server', technology: 'Technology', certificate: 'Certificate authority',
    registrar: 'Registrar'
};

const MODULE_TITLES = {
    dns: 'DNS Records', ip: 'IP Intelligence', whois: 'WHOIS Registration', ssl: 'SSL / TLS Certificate',
    subdomains: 'Subdomains', technologies: 'Technologies'
};

const MAX_SUBDOMAIN_ROWS = 400;
const MARGIN = 50;

const NA = 'Not available';
const show = value => (value === null || value === undefined || value === '' ? NA : String(value));
const date = value => (value ? new Date(value).toISOString().replace('T', ' ').slice(0, 19) + ' UTC' : NA);
const certName = value => (value && typeof value === 'object'
    ? Object.entries(value).map(([key, item]) => `${key}=${Array.isArray(item) ? item.join(', ') : item}`).join(', ') || NA
    : show(value));

class ReportWriter {
    constructor(doc) {
        this.doc = doc;
        this.width = doc.page.width - MARGIN * 2;
    }

    get bottom() {
        return this.doc.page.height - MARGIN - 20;
    }

    ensure(height) {
        if (this.doc.y + height > this.bottom) this.doc.addPage();
    }

    heading(text) {
        this.ensure(60);
        const { doc } = this;
        doc.moveDown(0.8);
        doc.font('Helvetica-Bold').fontSize(15).fillColor(COLORS.ink).text(text, MARGIN);
        const y = doc.y + 3;
        doc.moveTo(MARGIN, y).lineTo(MARGIN + this.width, y).lineWidth(1).strokeColor(COLORS.accent).stroke();
        doc.moveDown(0.8);
    }

    subheading(text) {
        this.ensure(40);
        this.doc.moveDown(0.4);
        this.doc.font('Helvetica-Bold').fontSize(11).fillColor(COLORS.ink).text(text, MARGIN);
        this.doc.moveDown(0.3);
    }

    paragraph(text, { color = COLORS.text, size = 9.5 } = {}) {
        this.ensure(30);
        this.doc.font('Helvetica').fontSize(size).fillColor(color).text(text, MARGIN, this.doc.y, { width: this.width });
        this.doc.moveDown(0.4);
    }

    // Two-column label/value list.
    fields(rows) {
        const { doc } = this;
        const labelWidth = 140;

        for (const [label, value, color] of rows) {
            const text = show(value);
            doc.font('Helvetica').fontSize(9.5);
            const height = Math.max(14, doc.heightOfString(text, { width: this.width - labelWidth }) + 5);
            this.ensure(height);

            const y = doc.y;
            doc.fillColor(COLORS.muted).text(label, MARGIN, y, { width: labelWidth - 10 });
            doc.fillColor(color || COLORS.ink).text(text, MARGIN + labelWidth, y, { width: this.width - labelWidth });
            doc.y = y + height;
        }

        doc.moveDown(0.3);
    }

    // Simple table: columns = [{ title, width (fraction) }], rows = arrays of strings.
    table(columns, rows) {
        const { doc } = this;
        const widths = columns.map(column => column.width * this.width);

        const drawRow = (cells, { header = false, colors = [] } = {}) => {
            doc.font(header ? 'Helvetica-Bold' : 'Helvetica').fontSize(header ? 8.5 : 8.5);
            const height = Math.max(
                ...cells.map((cell, index) => doc.heightOfString(show(cell), { width: widths[index] - 8 }))
            ) + 7;

            if (doc.y + height > this.bottom) {
                doc.addPage();
                if (!header) drawRow(columns.map(column => column.title), { header: true });
            }

            const y = doc.y;
            if (header) doc.rect(MARGIN, y, this.width, height).fill('#f1f5f9');

            let x = MARGIN;
            cells.forEach((cell, index) => {
                doc.fillColor(header ? COLORS.muted : colors[index] || COLORS.text)
                    .text(show(cell), x + 4, y + 4, { width: widths[index] - 8 });
                x += widths[index];
            });

            doc.moveTo(MARGIN, y + height).lineTo(MARGIN + this.width, y + height).lineWidth(0.5).strokeColor(COLORS.line).stroke();
            doc.y = y + height;
        };

        drawRow(columns.map(column => column.title), { header: true });
        for (const row of rows) drawRow(row.cells || row, { colors: row.colors });
        doc.moveDown(0.6);
    }

    moduleUnavailable(module) {
        const status = module?.status || 'missing';
        const messages = {
            error: `Module failed: ${module?.error || 'no data returned'}`,
            cancelled: 'Module was cancelled before it finished.',
            skipped: 'Module was skipped because the primary lookup failed.',
            missing: 'Module did not run.'
        };
        this.paragraph(messages[status] || `Module status: ${status}`, { color: COLORS.warn });
    }
}

// ---------------- SECTIONS ----------------

function writeCover(writer, { investigation, run }) {
    const { doc } = writer;

    doc.rect(0, 0, doc.page.width, 150).fill(COLORS.dark);
    doc.font('Helvetica-Bold').fontSize(26).fillColor('#ffffff').text('TRACE', MARGIN, 45);
    doc.font('Helvetica').fontSize(10).fillColor('#93c5fd').text('Digital Intelligence Report', MARGIN, 78);
    doc.font('Helvetica-Bold').fontSize(16).fillColor('#ffffff')
        .text(investigation.name, MARGIN, 104, { width: writer.width, ellipsis: true, height: 22 });

    doc.y = 175;

    const statusColor = { COMPLETED: COLORS.good, FAILED: COLORS.bad, CANCELLED: COLORS.warn }[run.status];

    writer.fields([
        ['Target', investigation.target],
        ['Target type', investigation.targetType === 'DOMAIN' ? 'Domain' : 'IP address'],
        ['Run status', run.status.charAt(0) + run.status.slice(1).toLowerCase(), statusColor],
        ['Run started', date(run.startedAt || run.createdAt)],
        ['Run finished', date(run.finishedAt)],
        ['Investigation created', date(investigation.createdAt)],
        ['Report generated', date(new Date())],
        ['Investigation ID', investigation.id],
        ['Run ID', run.id]
    ]);

    if (run.error) writer.paragraph(`Run error: ${run.error}`, { color: COLORS.bad });
}

function writeSummary(writer, { investigation, modules, run, graph }) {
    writer.heading('Executive Summary');

    const rows = [];

    if (investigation.targetType === 'IP') {
        const ip = modules.ip?.data;
        rows.push(
            ['Scope', ip ? (ip.isPublic ? 'Public address' : 'Private / reserved address') : NA],
            ['Reverse DNS names', ip ? ip.hostnames?.length || 0 : NA],
            ['Network owner', ip?.rdap?.organization || ip?.rdap?.networkName],
            ['Country', ip?.rdap?.country]
        );
    } else {
        const records = modules.dns?.data?.records || {};
        const cert = modules.ssl?.data?.certificate;
        const whois = modules.whois?.data?.information;
        const verification = run.verification;

        rows.push(
            ['IP addresses', modules.dns?.data ? (records.A?.length || 0) + (records.AAAA?.length || 0) : NA],
            ['Mail servers', modules.dns?.data ? records.MX?.length || 0 : NA],
            ['Registrar', whois?.registrar],
            ['Domain expires', whois?.expirationDate],
            ['Certificate', cert ? (cert.certificateValid ? 'Valid' : 'Not fully valid') : NA,
                cert ? (cert.certificateValid ? COLORS.good : COLORS.bad) : undefined],
            ['Technologies detected', modules.technologies?.data ? modules.technologies.data.technologies?.length || 0 : NA],
            ['Subdomains discovered', modules.subdomains?.data ? modules.subdomains.data.subdomains?.length || 0 : NA],
            ['Active verification', verification
                ? `${verification.results.length} checked: ${verification.active} active, ${verification.unreachable} unreachable, ${verification.unknown} unknown`
                : 'Not performed']
        );
    }

    rows.push(['Mapped assets', `${graph.nodes.length} assets, ${graph.edges.length} relationships`]);
    writer.fields(rows);

    writer.subheading('Module status');
    writer.table(
        [{ title: 'Module', width: 0.3 }, { title: 'Status', width: 0.2 }, { title: 'Finished', width: 0.5 }],
        Object.entries(modules).map(([key, module]) => ({
            cells: [MODULE_TITLES[key], module.status.toLowerCase(), module.finishedAt ? date(module.finishedAt) : NA],
            colors: [undefined, { SUCCESS: COLORS.good, ERROR: COLORS.bad }[module.status] || COLORS.warn]
        }))
    );
}

function writeDns(writer, module) {
    writer.heading(MODULE_TITLES.dns);
    if (module?.status !== 'SUCCESS') return writer.moduleUnavailable(module);

    const records = module.data.records || {};
    const rows = [];

    for (const [type, values] of Object.entries(records)) {
        for (const value of values || []) {
            const text = type === 'MX' && typeof value === 'object' ? `${value.exchange} (priority ${value.priority})`
                : Array.isArray(value) ? value.join('') : String(value);
            rows.push([type, text]);
        }
    }

    if (rows.length === 0) return writer.paragraph('No DNS records were returned.');
    writer.table([{ title: 'Type', width: 0.12 }, { title: 'Value', width: 0.88 }], rows);
}

function writeIp(writer, module) {
    writer.heading(MODULE_TITLES.ip);
    if (module?.status !== 'SUCCESS') return writer.moduleUnavailable(module);

    const data = module.data;
    const rdap = data.rdap || {};

    writer.fields([
        ['IP address', data.ip],
        ['Version', data.version ? `IPv${data.version}` : NA],
        ['Scope', data.isPublic ? 'Public' : 'Private / reserved'],
        ['Reverse DNS', data.hostnames?.length ? data.hostnames.join(', ') : 'None found']
    ]);

    writer.subheading('Network registration (RDAP)');
    if (!data.rdap) return writer.paragraph(data.rdapError || 'No RDAP data available.', { color: COLORS.muted });

    writer.fields([
        ['Organization', rdap.organization],
        ['Network name', rdap.networkName],
        ['Handle', rdap.handle],
        ['Range', rdap.startAddress && `${rdap.startAddress} - ${rdap.endAddress}`],
        ['CIDR', rdap.cidrs?.join(', ')],
        ['Country', rdap.country],
        ['Registry', rdap.registry],
        ['Abuse contact', rdap.abuseEmail],
        ['Registered', rdap.registered],
        ['Last changed', rdap.lastChanged]
    ]);
}

function writeWhois(writer, module) {
    writer.heading(MODULE_TITLES.whois);
    if (module?.status !== 'SUCCESS') return writer.moduleUnavailable(module);

    const info = module.data.information || {};
    writer.fields([
        ['Registrar', info.registrar],
        ['Created', info.creationDate],
        ['Expires', info.expirationDate],
        ['Updated', info.updatedDate],
        ['DNSSEC', info.dnssec],
        ['Status', info.domainStatus],
        ['Name servers', info.nameServers]
    ]);
}

function writeSsl(writer, module) {
    writer.heading(MODULE_TITLES.ssl);
    if (module?.status !== 'SUCCESS') return writer.moduleUnavailable(module);

    const cert = module.data.certificate || {};
    writer.fields([
        ['Validity', cert.certificateValid ? 'Valid' : 'Not fully valid', cert.certificateValid ? COLORS.good : COLORS.bad],
        ['Validation error', cert.authorizationError || 'None'],
        ['Subject', certName(cert.subject)],
        ['Issuer', certName(cert.issuer)],
        ['Valid from', cert.validFrom],
        ['Valid until', cert.validUntil],
        ['Protocol', cert.protocol],
        ['Served by', cert.ipAddress],
        ['Serial number', cert.serialNumber],
        ['SHA-256 fingerprint', cert.fingerprint],
        ['Alternative names', cert.subjectAltNames?.length
            ? `${cert.subjectAltNames.slice(0, 50).join(', ')}${cert.subjectAltNames.length > 50 ? ` (+${cert.subjectAltNames.length - 50} more)` : ''}`
            : NA]
    ]);
}

function writeTechnologies(writer, module) {
    writer.heading(MODULE_TITLES.technologies);
    if (module?.status !== 'SUCCESS') return writer.moduleUnavailable(module);

    const data = module.data;
    writer.fields([
        ['Final URL', data.connection?.finalUrl],
        ['HTTP status', data.connection?.httpStatus],
        ['Redirects followed', data.redirects?.total ?? 0]
    ]);

    if (!data.technologies?.length) {
        writer.paragraph('No technologies were identified from public response headers and HTML.');
    } else {
        writer.table(
            [{ title: 'Technology', width: 0.25 }, { title: 'Category', width: 0.2 }, { title: 'Confidence', width: 0.15 }, { title: 'Evidence', width: 0.4 }],
            data.technologies.map(tech => [tech.name, tech.category, tech.confidence, tech.evidence])
        );
    }

    if (data.note) writer.paragraph(data.note, { color: COLORS.muted, size: 8 });
}

function writeSubdomains(writer, module, verification) {
    writer.heading(MODULE_TITLES.subdomains);
    if (module?.status !== 'SUCCESS') return writer.moduleUnavailable(module);

    const data = module.data;
    const subdomains = data.subdomains || [];
    const results = new Map((verification?.results || []).map(item => [item.hostname, item]));

    writer.fields([
        ['Discovered', subdomains.length],
        ['Sources', Object.entries(data.sources || {}).map(([name, info]) => `${name}: ${info.status}`).join(', ')],
        ['Verification', verification
            ? `${verification.status.toLowerCase()} on ${date(verification.startedAt)}: ${verification.active} active, ${verification.unreachable} unreachable, ${verification.unknown} unknown`
            : 'Not performed']
    ]);

    if (subdomains.length === 0) return writer.paragraph('No subdomains were found in public sources.');

    const statusColor = { Active: COLORS.good, Unreachable: COLORS.bad, Unknown: COLORS.warn };

    writer.table(
        [{ title: 'Hostname', width: 0.42 }, { title: 'Sources', width: 0.28 }, { title: 'Status', width: 0.14 }, { title: 'HTTP', width: 0.16 }],
        subdomains.slice(0, MAX_SUBDOMAIN_ROWS).map(item => {
            const result = results.get(item.hostname);
            return {
                cells: [item.hostname, item.sources?.join(', '), result?.status || 'Not verified', result?.httpStatus || ''],
                colors: [undefined, undefined, statusColor[result?.status] || COLORS.muted]
            };
        })
    );

    if (subdomains.length > MAX_SUBDOMAIN_ROWS) {
        writer.paragraph(`${subdomains.length - MAX_SUBDOMAIN_ROWS} further subdomains are omitted from this report. The full list is available in TRACE.`, { color: COLORS.muted });
    }

    writer.paragraph(
        'Hostnames come from public intelligence sources. Their presence does not confirm that they are active. Verification reflects DNS and HTTP(S) reachability at the time of testing only.',
        { color: COLORS.muted, size: 8 }
    );
}

// ---------------- MAP ----------------

// Saved positions when present; otherwise rings around the root by type.
function mapPositions(graph, saved) {
    const positions = new Map();
    const roots = graph.nodes.filter(node => node.root);
    const others = graph.nodes.filter(node => !node.root);

    roots.forEach((node, index) => positions.set(node.id, { x: index * 300, y: 0 }));

    const order = Object.keys(NODE_COLORS);
    others.sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type) || a.label.localeCompare(b.label));

    const inner = others.filter(node => node.type !== 'subdomain');
    const outer = others.filter(node => node.type === 'subdomain');

    const ring = (nodes, radius) => nodes.forEach((node, index) => {
        const angle = (index / Math.max(1, nodes.length)) * Math.PI * 2 - Math.PI / 2;
        positions.set(node.id, { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius });
    });

    ring(inner, 160);
    ring(outer, outer.length > 30 ? 290 : 250);

    for (const [id, point] of Object.entries(saved || {})) {
        if (positions.has(id) && Number.isFinite(point?.x) && Number.isFinite(point?.y)) positions.set(id, point);
    }

    return positions;
}

function writeMap(writer, graph, savedPositions) {
    const { doc } = writer;
    doc.addPage();
    writer.heading('Intelligence Map');

    if (graph.nodes.length === 0) return writer.paragraph('No assets were mapped for this run.');

    const positions = mapPositions(graph, savedPositions);
    const points = [...positions.values()];
    const minX = Math.min(...points.map(p => p.x));
    const maxX = Math.max(...points.map(p => p.x));
    const minY = Math.min(...points.map(p => p.y));
    const maxY = Math.max(...points.map(p => p.y));

    const box = { x: MARGIN, y: doc.y, w: writer.width, h: 430 };
    const pad = 40;
    const scale = Math.min((box.w - pad * 2) / Math.max(1, maxX - minX), (box.h - pad * 2) / Math.max(1, maxY - minY), 1.6);
    const offsetX = box.x + box.w / 2 - ((minX + maxX) / 2) * scale;
    const offsetY = box.y + box.h / 2 - ((minY + maxY) / 2) * scale;
    const at = id => {
        const point = positions.get(id);
        return { x: offsetX + point.x * scale, y: offsetY + point.y * scale };
    };

    doc.save();
    doc.roundedRect(box.x, box.y, box.w, box.h, 6).fill(COLORS.dark);

    for (const edge of graph.edges) {
        const a = at(edge.source);
        const b = at(edge.target);
        doc.moveTo(a.x, a.y).lineTo(b.x, b.y).lineWidth(0.4).strokeColor('#475569').strokeOpacity(0.7).stroke();
    }

    const labelAll = graph.nodes.length <= 45;

    for (const node of graph.nodes) {
        const { x, y } = at(node.id);
        const color = NODE_COLORS[node.type] || '#94a3b8';
        const radius = node.root ? 8 : node.type === 'subdomain' ? 3 : 5;

        doc.circle(x, y, radius).fillColor(color).fillOpacity(0.35).fill();
        doc.circle(x, y, radius).lineWidth(0.8).strokeColor(color).strokeOpacity(1).stroke();

        if (node.root || labelAll || node.type !== 'subdomain') {
            const label = node.label.length > 28 ? `${node.label.slice(0, 26)}...` : node.label;
            doc.fillOpacity(1).font(node.root ? 'Helvetica-Bold' : 'Helvetica').fontSize(node.root ? 8 : 6)
                .fillColor(node.root ? '#ffffff' : '#cbd5e1')
                .text(label, x - 60, y + radius + 2, { width: 120, align: 'center', lineBreak: false });
        }
    }

    doc.restore();
    doc.fillOpacity(1).strokeOpacity(1);
    doc.y = box.y + box.h + 12;

    // Legend
    const types = [...new Set(graph.nodes.map(node => node.type))];
    let x = MARGIN;
    for (const type of types) {
        const label = `${NODE_LABELS[type]} (${graph.nodes.filter(node => node.type === type).length})`;
        doc.font('Helvetica').fontSize(8);
        const width = doc.widthOfString(label) + 22;
        if (x + width > MARGIN + writer.width) {
            x = MARGIN;
            doc.y += 14;
        }
        doc.circle(x + 4, doc.y + 4, 3.5).fill(NODE_COLORS[type]);
        doc.fillColor(COLORS.text).text(label, x + 11, doc.y, { lineBreak: false });
        x += width;
    }
    doc.y += 20;
    doc.x = MARGIN;

    if (graph.hiddenSubdomains > 0) {
        writer.paragraph(`${graph.hiddenSubdomains} lower-priority subdomains are not drawn; verified active subdomains are shown first.`, { color: COLORS.muted, size: 8 });
    }

    writer.subheading('Relationships');
    const labelOf = new Map(graph.nodes.map(node => [node.id, node.label]));
    const edges = graph.edges.filter(edge => !edge.target.startsWith('subdomain:'));
    writer.table(
        [{ title: 'Source', width: 0.36 }, { title: 'Relationship', width: 0.24 }, { title: 'Target', width: 0.4 }],
        edges.map(edge => [labelOf.get(edge.source), edge.label, labelOf.get(edge.target)])
    );
}

function addFooters(doc, investigation) {
    const range = doc.bufferedPageRange();

    for (let index = range.start; index < range.start + range.count; index++) {
        doc.switchToPage(index);
        const y = doc.page.height - MARGIN + 10;
        doc.font('Helvetica').fontSize(7.5).fillColor(COLORS.muted);
        doc.text(`TRACE Intelligence Report · ${investigation.target} · Data from publicly available sources`, MARGIN, y, { lineBreak: false });
        doc.text(`Page ${index + 1} of ${range.count}`, MARGIN, y, { width: doc.page.width - MARGIN * 2, align: 'right', lineBreak: false });
    }
}

// ---------------- ENTRY ----------------

export async function loadReportData(db, runId) {
    const run = await db.investigationRun.findUnique({
        where: { id: runId },
        include: { investigation: { include: { mapLayout: true } }, modules: true, verification: true }
    });

    if (!run) return null;

    const graph = await loadMergedGraph(db, [run.id], { subdomainLimit: 60 });
    const modules = Object.fromEntries(run.modules
        .sort((a, b) => Object.keys(MODULE_TITLES).indexOf(a.module.toLowerCase()) - Object.keys(MODULE_TITLES).indexOf(b.module.toLowerCase()))
        .map(module => [module.module.toLowerCase(), module]));

    return { run, investigation: run.investigation, modules, graph };
}

// Streams the PDF to a writable stream (e.g. the HTTP response).
export function writeReport({ run, investigation, modules, graph }, stream) {
    const doc = new PDFDocument({
        size: 'A4',
        margin: MARGIN,
        bufferPages: true,
        info: {
            Title: `TRACE report - ${investigation.name}`,
            Subject: `Intelligence report for ${investigation.target}`,
            Creator: 'TRACE'
        }
    });

    doc.pipe(stream);
    const writer = new ReportWriter(doc);

    writeCover(writer, { investigation, run });
    writeSummary(writer, { investigation, modules, run, graph });

    if (investigation.targetType === 'IP') {
        writeIp(writer, modules.ip);
    } else {
        writeDns(writer, modules.dns);
        writeWhois(writer, modules.whois);
        writeSsl(writer, modules.ssl);
        writeTechnologies(writer, modules.technologies);
        writeSubdomains(writer, modules.subdomains, run.verification);
    }

    writeMap(writer, graph, investigation.mapLayout?.positions);
    addFooters(doc, investigation);
    doc.end();

    return doc;
}
