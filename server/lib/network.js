// ======================================================
// NETWORK HELPERS
// Public-IP enforcement and IP-pinned HTTP requests.
// Every outbound connection to an investigated host must
// go through resolvePublicAddresses + pinnedRequest so it
// cannot be pointed at internal infrastructure.
// ======================================================

import dns from 'node:dns/promises';
import { isIP, BlockList } from 'node:net';
import http from 'node:http';
import https from 'node:https';

export const USER_AGENT = 'TRACE-OSINT-Platform/2.4';

// Separate lists: Node's BlockList also matches IPv4 against
// IPv4-mapped IPv6 rules, so a shared list would block all IPv4.
const NON_PUBLIC_IPV4 = new BlockList();
const NON_PUBLIC_IPV6 = new BlockList();

for (const [network, prefix] of [
    ['0.0.0.0', 8],         // "this" network
    ['10.0.0.0', 8],        // private
    ['100.64.0.0', 10],     // carrier-grade NAT
    ['127.0.0.0', 8],       // loopback
    ['169.254.0.0', 16],    // link-local / cloud metadata
    ['172.16.0.0', 12],     // private
    ['192.0.0.0', 24],      // IETF protocol assignments
    ['192.0.2.0', 24],      // TEST-NET-1
    ['192.88.99.0', 24],    // 6to4 relay anycast
    ['192.168.0.0', 16],    // private
    ['198.18.0.0', 15],     // benchmarking
    ['198.51.100.0', 24],   // TEST-NET-2
    ['203.0.113.0', 24],    // TEST-NET-3
    ['224.0.0.0', 4],       // multicast
    ['240.0.0.0', 4]        // reserved + broadcast
]) {
    NON_PUBLIC_IPV4.addSubnet(network, prefix, 'ipv4');
}

for (const [network, prefix] of [
    ['::', 128],            // unspecified
    ['::1', 128],           // loopback
    ['::ffff:0:0', 96],     // IPv4-mapped
    ['64:ff9b::', 96],      // NAT64 (can embed private IPv4)
    ['64:ff9b:1::', 48],    // local-use NAT64
    ['100::', 64],          // discard-only
    ['2001::', 23],         // IETF protocol assignments (incl. Teredo)
    ['2001:db8::', 32],     // documentation
    ['2002::', 16],         // 6to4 (can embed private IPv4)
    ['fc00::', 7],          // unique local
    ['fe80::', 10],         // link-local
    ['ff00::', 8]           // multicast
]) {
    NON_PUBLIC_IPV6.addSubnet(network, prefix, 'ipv6');
}

// Only global unicast IPv6 space is considered public.
const IPV6_GLOBAL_UNICAST = new BlockList();
IPV6_GLOBAL_UNICAST.addSubnet('2000::', 3, 'ipv6');

export function isPublicIP(ip) {
    const version = isIP(ip);

    if (version === 4) {
        return !NON_PUBLIC_IPV4.check(ip, 'ipv4');
    }

    if (version === 6) {
        return (
            IPV6_GLOBAL_UNICAST.check(ip, 'ipv6') &&
            !NON_PUBLIC_IPV6.check(ip, 'ipv6')
        );
    }

    return false;
}

// Resolves a hostname and splits its addresses into all / public.
export async function resolvePublicAddresses(hostname) {
    const [ipv4, ipv6] = await Promise.all([
        dns.resolve4(hostname).catch(() => []),
        dns.resolve6(hostname).catch(() => [])
    ]);

    const all = [
        ...ipv4.map(address => ({ address, family: 4 })),
        ...ipv6.map(address => ({ address, family: 6 }))
    ];

    return {
        all,
        public: all.filter(item => isPublicIP(item.address))
    };
}

export function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

// fetch() for fixed, trusted third-party APIs only (never user-supplied hosts).
export function fetchWithTimeout(url, options = {}, timeout = 20000) {
    return fetch(url, {
        ...options,
        signal: AbortSignal.timeout(timeout)
    });
}

// HTTP(S) request to a pre-validated IP, sending the real hostname for
// Host/SNI. With readBody=false the response is discarded after headers.
export function pinnedRequest({
    hostname,
    address,
    family,
    protocol,
    path = '/',
    method = 'GET',
    readBody = false,
    maxBodySize = 256 * 1024,
    idleTimeout = 6000,
    deadline = 15000,
    userAgent = USER_AGENT,
    accept = '*/*'
}) {
    return new Promise((resolve, reject) => {
        const transport = protocol === 'https:' ? https : http;
        const started = Date.now();
        let settled = false;
        let request;

        // Hard deadline: idle timeouts alone do not stop a slow drip.
        const deadlineTimer = setTimeout(() => {
            request?.destroy(new Error('Request exceeded the time limit'));
        }, deadline);

        const settle = (callback, value) => {
            if (settled) return;
            settled = true;
            clearTimeout(deadlineTimer);
            callback(value);
        };

        const options = {
            hostname,
            port: protocol === 'https:' ? 443 : 80,
            path,
            method,
            timeout: idleTimeout,
            family,

            // Force the connection to the validated address.
            lookup: (requestedHostname, lookupOptions, callback) => {
                if (typeof lookupOptions === 'function') {
                    callback = lookupOptions;
                    lookupOptions = {};
                }

                if (lookupOptions?.all) {
                    callback(null, [{ address, family }]);
                } else {
                    callback(null, address, family);
                }
            },

            headers: {
                'User-Agent': userAgent,
                'Accept': accept,
                'Connection': 'close'
            }
        };

        if (protocol === 'https:') {
            options.servername = hostname;
            options.rejectUnauthorized = false;
        }

        request = transport.request(options, response => {
            const base = {
                statusCode: response.statusCode,
                headers: response.headers,
                responseTime: Date.now() - started,
                protocol: protocol.replace(':', ''),
                location: response.headers.location || null
            };

            if (!readBody) {
                response.destroy();
                return settle(resolve, base);
            }

            const chunks = [];
            let size = 0;

            const finish = () => {
                settle(resolve, {
                    ...base,
                    body: Buffer.concat(chunks).toString('utf8')
                });
            };

            response.on('data', chunk => {
                const accepted = chunk.subarray(0, maxBodySize - size);

                chunks.push(accepted);
                size += accepted.length;

                // Stop reading once the cap is reached.
                if (size >= maxBodySize) {
                    finish();
                    response.destroy();
                }
            });

            response.on('end', finish);
            response.on('error', error => settle(reject, error));
        });

        request.on('timeout', () => {
            request.destroy(new Error('Connection timed out'));
        });

        request.on('error', error => settle(reject, error));
        request.end();
    });
}
