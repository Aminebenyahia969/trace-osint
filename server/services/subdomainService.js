// ======================================================
// MULTI-SOURCE SUBDOMAIN ENUMERATION (passive)
// ======================================================

import { delay, fetchWithTimeout, USER_AGENT } from '../lib/network.js';
import { isValidDomain, isWithinDomain } from '../lib/validation.js';

export function normalizeSubdomain(name, domain) {
    if (!name) return null;

    let hostname = String(name).trim().toLowerCase();

    if (hostname.startsWith('*.')) {
        hostname = hostname.substring(2);
    }

    hostname = hostname.replace(/\.$/, '');

    if (!isValidDomain(hostname)) return null;

    return isWithinDomain(hostname, domain) ? hostname : null;
}

// Adds every valid subdomain (not the apex) from names into a Set.
function collect(names, domain) {
    const found = new Set();

    for (const rawName of names) {
        const hostname = normalizeSubdomain(rawName, domain);

        if (hostname && hostname !== domain) {
            found.add(hostname);
        }
    }

    return [...found];
}

async function getCrtShSubdomains(domain) {
    let lastError;

    for (let attempt = 1; attempt <= 3; attempt++) {
        try {
            console.log(`[TRACE] crt.sh attempt ${attempt}/3: ${domain}`);

            const response = await fetchWithTimeout(
                `https://crt.sh/?q=${encodeURIComponent(`%.${domain}`)}&output=json`,
                {
                    headers: {
                        'User-Agent': USER_AGENT,
                        'Accept': 'application/json'
                    }
                },
                30000
            );

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}`);
            }

            const data = await response.json();

            if (!Array.isArray(data)) {
                throw new Error('Invalid JSON response from crt.sh');
            }

            return collect(
                data.flatMap(entry =>
                    entry.name_value ? entry.name_value.split(/\r?\n/) : []
                ),
                domain
            );

        } catch (error) {
            lastError = error;

            console.log(`[TRACE] crt.sh attempt ${attempt} failed: ${error.message}`);

            if (attempt < 3) {
                await delay(attempt * 3000);
            }
        }
    }

    throw lastError;
}

async function getHackerTargetSubdomains(domain) {
    const response = await fetchWithTimeout(
        `https://api.hackertarget.com/hostsearch/?q=${encodeURIComponent(domain)}`,
        { headers: { 'User-Agent': USER_AGENT } },
        20000
    );

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }

    const text = (await response.text()).trim();

    if (!text) return [];

    // Results are "hostname,ip" lines. Error and quota messages are a
    // single line without a comma. (Checking for the word "error" anywhere
    // would wrongly reject hostnames such as error.example.com.)
    const firstLine = text.split(/\r?\n/)[0];

    if (!firstLine.includes(',')) {
        if (/no records found/i.test(firstLine)) return [];
        throw new Error(firstLine.substring(0, 200));
    }

    return collect(
        text.split(/\r?\n/).map(line => line.split(',')[0]),
        domain
    );
}

async function getCertSpotterSubdomains(domain) {
    const url = new URL('https://api.certspotter.com/v1/issuances');

    url.searchParams.set('domain', domain);
    url.searchParams.set('include_subdomains', 'true');
    url.searchParams.append('expand', 'dns_names');

    const response = await fetchWithTimeout(
        url.toString(),
        {
            headers: {
                'User-Agent': USER_AGENT,
                'Accept': 'application/json'
            }
        },
        25000
    );

    if (!response.ok) {
        if (response.status === 429) {
            throw new Error('HTTP 429: Cert Spotter rate limit reached');
        }

        throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();

    if (!Array.isArray(data)) {
        throw new Error('Invalid JSON response from Cert Spotter');
    }

    return collect(
        data.flatMap(issuance =>
            Array.isArray(issuance.dns_names) ? issuance.dns_names : []
        ),
        domain
    );
}

async function getRapidDNSSubdomains(domain) {
    const apiKey = process.env.RAPIDDNS_API_KEY;

    if (!apiKey) {
        throw new Error('RapidDNS API key not configured');
    }

    const response = await fetchWithTimeout(
        `https://rapiddns.io/api/search/${encodeURIComponent(domain)}?page=1&pagesize=100&search_type=subdomain`,
        {
            headers: {
                'X-API-KEY': apiKey,
                'Accept': 'application/json'
            }
        },
        20000
    );

    if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();

    if (data.status !== 'ok' || data.message?.status !== 'ok') {
        throw new Error(data.message?.error || 'RapidDNS search failed');
    }

    return collect(
        (data.message?.data || []).map(record => record.subdomain),
        domain
    );
}

const SOURCES = [
    { name: 'crt.sh', run: getCrtShSubdomains },
    { name: 'HackerTarget', run: getHackerTargetSubdomains },
    { name: 'Cert Spotter', run: getCertSpotterSubdomains },
    {
        name: 'RapidDNS',
        run: getRapidDNSSubdomains,
        isConfigured: () => Boolean(process.env.RAPIDDNS_API_KEY)
    }
];

export async function enumerateSubdomains(domain) {
    console.log(`[TRACE] Starting multi-source enumeration: ${domain}`);

    const results = await Promise.all(SOURCES.map(async source => {
        if (source.isConfigured && !source.isConfigured()) {
            return {
                name: source.name,
                status: 'not_configured',
                names: [],
                error: `${source.name} API key not configured`
            };
        }

        try {
            return { name: source.name, status: 'success', names: await source.run(domain) };
        } catch (error) {
            return {
                name: source.name,
                status: 'failed',
                names: [],
                error: error.message || 'Unknown error'
            };
        }
    }));

    const sources = {};
    const discovered = new Map();

    for (const result of results) {
        sources[result.name] = {
            status: result.status,
            totalFound: result.names.length,
            ...(result.error ? { error: result.error } : {})
        };

        for (const hostname of result.names) {
            if (!discovered.has(hostname)) discovered.set(hostname, []);
            discovered.get(hostname).push(result.name);
        }

        console.log(`[TRACE] ${result.name}: ${result.status}, ${result.names.length} hostnames`);
    }

    const subdomains = [...discovered.entries()]
        .map(([hostname, foundBy]) => ({ hostname, sources: foundBy }))
        .sort((a, b) => a.hostname.localeCompare(b.hostname));

    const count = status => results.filter(item => item.status === status).length;

    return {
        subdomains,
        sources,
        successfulSources: count('success'),
        failedSources: count('failed'),
        configuredSources: results.length - count('not_configured')
    };
}
