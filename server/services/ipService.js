import dns from 'node:dns/promises';
import { isIP } from 'node:net';
import { isPublicIP, fetchWithTimeout, USER_AGENT } from '../lib/network.js';

// Finds the first entity (recursively) holding one of the given roles.
function findEntity(entities, roles) {
    for (const entity of entities || []) {
        if (entity.roles?.some(role => roles.includes(role))) {
            return entity;
        }

        const nested = findEntity(entity.entities, roles);
        if (nested) return nested;
    }

    return null;
}

function vcardValue(entity, field) {
    const properties = entity?.vcardArray?.[1];
    if (!Array.isArray(properties)) return null;

    const property = properties.find(item => item[0] === field);
    const value = property?.[3];

    if (Array.isArray(value)) return value.filter(Boolean).join(', ') || null;
    return value || null;
}

function eventDate(events, action) {
    return events?.find(event => event.eventAction === action)?.eventDate || null;
}

// Network ownership via RDAP (the structured successor to WHOIS).
// rdap.org redirects to the responsible regional internet registry.
export async function lookupIpRdap(ip) {
    const response = await fetchWithTimeout(
        `https://rdap.org/ip/${encodeURIComponent(ip)}`,
        {
            headers: {
                'Accept': 'application/rdap+json, application/json',
                'User-Agent': USER_AGENT
            }
        },
        15000
    );

    if (!response.ok) {
        throw new Error(`RDAP lookup failed (HTTP ${response.status})`);
    }

    const data = await response.json();

    const registrant = findEntity(data.entities, ['registrant']) ||
        findEntity(data.entities, ['administrative', 'technical']);

    const abuse = findEntity(data.entities, ['abuse']);

    const cidrs = (data.cidr0_cidrs || [])
        .map(item => {
            const prefix = item.v4prefix || item.v6prefix;
            return prefix ? `${prefix}/${item.length}` : null;
        })
        .filter(Boolean);

    return {
        networkName: data.name || null,
        handle: data.handle || null,
        type: data.type || null,
        startAddress: data.startAddress || null,
        endAddress: data.endAddress || null,
        cidrs,
        country: data.country || null,
        organization: vcardValue(registrant, 'fn'),
        abuseEmail: vcardValue(abuse, 'email'),
        registered: eventDate(data.events, 'registration'),
        lastChanged: eventDate(data.events, 'last changed'),
        registry: data.port43 || new URL(response.url).hostname
    };
}

export async function investigateIp(ip) {
    const isPublic = isPublicIP(ip);

    const [hostnames, rdapResult] = await Promise.all([
        dns.reverse(ip).catch(() => []),

        // Never query registries about private/reserved space.
        isPublic
            ? lookupIpRdap(ip).then(
                rdap => ({ rdap, rdapError: null }),
                error => ({ rdap: null, rdapError: error.message })
            )
            : Promise.resolve({
                rdap: null,
                rdapError: 'Private or reserved address: no public registration data.'
            })
    ]);

    return {
        version: isIP(ip) === 4 ? 'IPv4' : 'IPv6',
        isPublic,
        hostnames,
        hostnameFound: hostnames.length > 0,
        ...rdapResult
    };
}
