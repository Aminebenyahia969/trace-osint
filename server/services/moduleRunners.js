// Each runner returns the module's stored data (same shape as the
// corresponding /api/investigate/* response body).

import { lookupDnsRecords } from './dnsService.js';
import { investigateIp } from './ipService.js';
import { lookupWhois } from './whoisService.js';
import { inspectCertificate } from './sslService.js';
import { enumerateSubdomains } from './subdomainService.js';
import { detectTechnologies } from './technologyService.js';
import { HttpError } from '../lib/validation.js';

export const SUBDOMAIN_NOTE =
    'These are publicly observed hostnames. Their presence does not confirm that they are currently active or reachable.';

export const TECHNOLOGY_NOTE =
    'Technology fingerprints are based on publicly observable response headers and HTML patterns. Redirects are restricted to the original domain and its subdomains. Some technologies may remain hidden by proxies, CDNs or server configuration. Detection does not confirm the complete technology stack.';

// Modules per target type; the first is the primary lookup.
export const MODULES_BY_TYPE = {
    domain: ['dns', 'whois', 'ssl', 'subdomains', 'technologies'],
    ip: ['ip']
};

export const MODULE_RUNNERS = {
    dns: async domain => ({ records: await lookupDnsRecords(domain) }),

    ip: async ip => ({ ip, ...(await investigateIp(ip)) }),

    whois: async domain => ({ information: await lookupWhois(domain) }),

    ssl: async domain => ({ certificate: await inspectCertificate(domain) }),

    subdomains: async domain => {
        const result = await enumerateSubdomains(domain);

        if (result.successfulSources === 0) {
            throw new HttpError(502, 'All configured subdomain intelligence sources failed.', {
                sources: result.sources
            });
        }

        return {
            source: 'Multi-Source Intelligence',
            totalFound: result.subdomains.length,
            ...result,
            note: SUBDOMAIN_NOTE
        };
    },

    technologies: async domain => ({
        ...(await detectTechnologies(domain)),
        note: TECHNOLOGY_NOTE
    })
};
