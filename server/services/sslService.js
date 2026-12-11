import tls from 'node:tls';
import { resolvePublicAddresses } from '../lib/network.js';
import { HttpError } from '../lib/validation.js';

// Reads the certificate from one pre-validated public address. SNI and
// hostname verification still use the requested domain.
function fetchCertificate(domain, address) {
    return new Promise((resolve, reject) => {
        const socket = tls.connect({
            host: address.address,
            family: address.family,
            port: 443,
            servername: domain,
            rejectUnauthorized: false
        });

        let completed = false;

        const finish = (callback, value) => {
            if (completed) return;

            completed = true;
            socket.destroy();
            callback(value);
        };

        socket.setTimeout(12000);

        socket.once('secureConnect', () => {
            const certificate = socket.getPeerCertificate();

            if (!certificate || Object.keys(certificate).length === 0) {
                return finish(
                    reject,
                    new Error('No SSL certificate was provided by this server')
                );
            }

            const validFrom = certificate.valid_from || null;
            const validTo = certificate.valid_to || null;
            const now = Date.now();

            const dateValid =
                validFrom &&
                validTo &&
                now >= new Date(validFrom).getTime() &&
                now <= new Date(validTo).getTime();

            finish(resolve, {
                subject: certificate.subject || {},
                issuer: certificate.issuer || {},
                subjectAltNames: certificate.subjectaltname
                    ? certificate.subjectaltname
                        .split(',')
                        .map(name => name.trim().replace(/^DNS:/, ''))
                        .filter(Boolean)
                    : [],
                validFrom,
                validUntil: validTo,
                serialNumber: certificate.serialNumber || 'Not available',
                fingerprint: certificate.fingerprint256 || 'Not available',
                protocol: socket.getProtocol() || 'Not available',
                authorized: socket.authorized,
                authorizationError: socket.authorizationError || null,
                dateValid: Boolean(dateValid),
                certificateValid: Boolean(socket.authorized && dateValid)
            });
        });

        socket.once('error', error => finish(reject, error));

        socket.once('timeout', () => {
            finish(reject, new Error('SSL connection timed out'));
        });
    });
}

export async function inspectCertificate(domain) {
    const resolved = await resolvePublicAddresses(domain);

    if (resolved.public.length === 0) {
        throw new HttpError(
            400,
            resolved.all.length > 0
                ? 'Domain does not resolve to a publicly routable IP address.'
                : 'DNS resolution failed.'
        );
    }

    let lastError = null;

    // Try up to three public addresses before giving up.
    for (const address of resolved.public.slice(0, 3)) {
        try {
            const certificate = await fetchCertificate(domain, address);
            return { ...certificate, ipAddress: address.address };
        } catch (error) {
            lastError = error;
        }
    }

    throw lastError || new Error('SSL connection failed');
}
