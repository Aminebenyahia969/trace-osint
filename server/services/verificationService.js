// ======================================================
// ACTIVE SUBDOMAIN VERIFICATION
// DNS resolution + HEAD/GET connectivity, pinned to public IPs.
// ======================================================

import { resolvePublicAddresses, pinnedRequest } from '../lib/network.js';

const VERIFY_USER_AGENT = 'TRACE-Security-Research/2.4';

function probe(hostname, address, protocol, method) {
    return pinnedRequest({
        hostname,
        address: address.address,
        family: address.family,
        protocol,
        method,
        readBody: false,
        idleTimeout: 6000,
        deadline: 10000,
        userAgent: VERIFY_USER_AGENT
    });
}

export async function verifyHostname(hostname) {
    const started = Date.now();

    const result = {
        hostname,
        status: 'Unknown',
        ipAddresses: [],
        httpStatus: null,
        protocol: null,
        responseTime: null,
        error: null,
        addressChecks: { IPv4: [], IPv6: [] }
    };

    try {
        const resolved = await resolvePublicAddresses(hostname);

        if (resolved.public.length === 0) {
            result.error = resolved.all.length > 0
                ? 'No public IP addresses found'
                : 'DNS resolution failed';
            result.responseTime = Date.now() - started;
            return result;
        }

        result.ipAddresses = resolved.public.map(item => item.address);

        let successfulResponse = null;
        const errors = [];

        for (const address of resolved.public) {
            const familyName = address.family === 4 ? 'IPv4' : 'IPv6';

            const check = {
                ip: address.address,
                status: 'Unreachable',
                httpStatus: null,
                protocol: null,
                responseTime: null,
                error: null
            };

            for (const protocol of ['https:', 'http:']) {
                try {
                    let response;

                    try {
                        response = await probe(hostname, address, protocol, 'HEAD');
                    } catch (error) {
                        if (protocol === 'https:') {
                            check.error = error.message;
                            continue;
                        }

                        throw error;
                    }

                    // Some servers reject HEAD; retry with GET.
                    if (response.statusCode === 405 || response.statusCode === 501) {
                        response = await probe(hostname, address, protocol, 'GET');
                    }

                    check.status = 'Active';
                    check.httpStatus = response.statusCode;
                    check.protocol = response.protocol;
                    check.responseTime = response.responseTime;
                    check.error = null;

                    successfulResponse = response;
                    break;

                } catch (error) {
                    check.error = error.message;
                    errors.push(`${address.address}: ${error.message}`);
                }
            }

            result.addressChecks[familyName].push(check);
        }

        if (successfulResponse) {
            result.status = 'Active';
            result.httpStatus = successfulResponse.statusCode;
            result.protocol = successfulResponse.protocol;
            result.responseTime = successfulResponse.responseTime;
            result.location = successfulResponse.location;
            result.error = null;
        } else {
            result.status = 'Unreachable';
            result.responseTime = Date.now() - started;
            result.error = errors.length > 0
                ? errors.join(' | ')
                : 'No successful HTTP or HTTPS response';
        }

        return result;

    } catch (error) {
        result.status = 'Unknown';
        result.error = error.message;
        result.responseTime = Date.now() - started;
        return result;
    }
}
