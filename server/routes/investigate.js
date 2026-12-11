// ======================================================
// INVESTIGATION ROUTES  (/api/investigate/*)
// ======================================================

import { Router } from 'express';
import { isIP } from 'node:net';
import { isValidDomain, normalizeDomain, isWithinDomain, HttpError } from '../lib/validation.js';
import { runWithConcurrency } from '../lib/concurrency.js';
import { lookupDnsRecords } from '../services/dnsService.js';
import { investigateIp } from '../services/ipService.js';
import { lookupWhois } from '../services/whoisService.js';
import { inspectCertificate } from '../services/sslService.js';
import { enumerateSubdomains } from '../services/subdomainService.js';
import { verifyHostname } from '../services/verificationService.js';
import { detectTechnologies } from '../services/technologyService.js';

const router = Router();

export const MAX_VERIFY_PER_REQUEST = 100;

const timestamp = () => new Date().toISOString();

// Validates :domain, runs handler, and maps failures to the standard
// { success:false, investigation, domain, error } shape.
function domainRoute(investigation, handler) {
    return async (req, res) => {
        const domain = normalizeDomain(req.params.domain);

        if (!isValidDomain(domain)) {
            return res.status(400).json({ success: false, error: 'Invalid domain name' });
        }

        try {
            const { status = 200, body } = await handler(domain);

            res.status(status).json({
                success: status < 400,
                investigation,
                domain,
                timestamp: timestamp(),
                ...body
            });
        } catch (error) {
            if (!(error instanceof HttpError)) {
                console.error(`[TRACE] ${investigation} error (${domain}):`, error.message);
            }

            res.status(error.status || 500).json({
                success: false,
                investigation,
                domain,
                error: error.message || 'Investigation failed',
                ...(error.extra || {})
            });
        }
    };
}

// ---------------- DNS ----------------

router.get('/domain/:domain', domainRoute('DNS', async domain => ({
    body: { records: await lookupDnsRecords(domain) }
})));

// ---------------- IP ----------------

router.get('/ip/:ip', async (req, res) => {
    const ip = String(req.params.ip || '').trim();

    if (!isIP(ip)) {
        return res.status(400).json({ success: false, error: 'Invalid IP address' });
    }

    try {
        res.json({
            success: true,
            investigation: 'IP Address',
            ip,
            ...(await investigateIp(ip)),
            timestamp: timestamp()
        });
    } catch (error) {
        console.error('[TRACE] IP investigation error:', error.message);
        res.status(500).json({ success: false, investigation: 'IP Address', ip, error: error.message });
    }
});

// ---------------- WHOIS ----------------

router.get('/whois/:domain', domainRoute('WHOIS', async domain => ({
    body: { information: await lookupWhois(domain) }
})));

// ---------------- SSL / TLS ----------------

router.get('/ssl/:domain', domainRoute('SSL/TLS Certificate', async domain => ({
    body: { certificate: await inspectCertificate(domain) }
})));

// ---------------- SUBDOMAINS ----------------

router.get('/subdomains/:domain', domainRoute('Subdomain Enumeration', async domain => {
    const result = await enumerateSubdomains(domain);

    console.log(
        `[TRACE] ${domain}: ${result.subdomains.length} unique hostnames from ${result.successfulSources} successful sources`
    );

    if (result.successfulSources === 0) {
        return {
            status: 502,
            body: {
                error: 'All configured subdomain intelligence sources failed.',
                successfulSources: 0,
                failedSources: result.failedSources,
                sources: result.sources,
                subdomains: []
            }
        };
    }

    return {
        body: {
            source: 'Multi-Source Intelligence',
            totalFound: result.subdomains.length,
            ...result,
            note: 'These are publicly observed hostnames. Their presence does not confirm that they are currently active or reachable.'
        }
    };
}));

// ---------------- TECHNOLOGIES ----------------

router.get('/technologies/:domain', domainRoute('Technology Detection', async domain => ({
    body: {
        ...(await detectTechnologies(domain)),
        note: 'Technology fingerprints are based on publicly observable response headers and HTML patterns. Redirects are restricted to the original domain and its subdomains. Some technologies may remain hidden by proxies, CDNs or server configuration. Detection does not confirm the complete technology stack.'
    }
})));

// ---------------- ACTIVE VERIFICATION ----------------

router.post('/verify-subdomains', async (req, res) => {
    const { domain, subdomains, authorizationConfirmed } = req.body || {};
    const normalizedDomain = normalizeDomain(domain);

    if (!isValidDomain(normalizedDomain)) {
        return res.status(400).json({ success: false, error: 'A valid domain is required.' });
    }

    // Active probing requires an explicit operator confirmation.
    if (authorizationConfirmed !== true) {
        return res.status(403).json({
            success: false,
            error: 'Active verification requires confirming that you are authorized to test this domain.'
        });
    }

    if (!Array.isArray(subdomains) || subdomains.length === 0) {
        return res.status(400).json({ success: false, error: 'Provide at least one subdomain to verify.' });
    }

    if (subdomains.length > MAX_VERIFY_PER_REQUEST) {
        return res.status(400).json({
            success: false,
            error: `Maximum ${MAX_VERIFY_PER_REQUEST} subdomains per verification request.`
        });
    }

    const hostnames = [
        ...new Set(
            subdomains
                .map(item => {
                    const hostname = typeof item === 'string' ? item : item?.hostname;
                    return typeof hostname === 'string' ? normalizeDomain(hostname) : '';
                })
                .filter(hostname =>
                    isValidDomain(hostname) &&
                    hostname !== normalizedDomain &&
                    isWithinDomain(hostname, normalizedDomain)
                )
        )
    ];

    if (hostnames.length === 0) {
        return res.status(400).json({
            success: false,
            error: 'No valid subdomains belonging to the supplied domain were provided.'
        });
    }

    console.log(`[TRACE] Verifying ${hostnames.length} hostnames for ${normalizedDomain}`);

    try {
        const results = await runWithConcurrency(hostnames, 8, verifyHostname);
        const count = status => results.filter(item => item.status === status).length;

        res.json({
            success: true,
            investigation: 'Subdomain Verification',
            domain: normalizedDomain,
            timestamp: timestamp(),
            totalChecked: results.length,
            active: count('Active'),
            unreachable: count('Unreachable'),
            unknown: count('Unknown'),
            results,
            note: 'Verification results describe connectivity observed during this test. They do not establish ownership, security, or vulnerability.'
        });
    } catch (error) {
        console.error('[TRACE] Verification error:', error.message);

        res.status(500).json({
            success: false,
            investigation: 'Subdomain Verification',
            domain: normalizedDomain,
            error: error.message
        });
    }
});

export default router;
