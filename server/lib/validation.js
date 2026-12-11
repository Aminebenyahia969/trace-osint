// ======================================================
// INPUT VALIDATION
// ======================================================

const domainRegex =
    /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

export function isValidDomain(domain) {
    return typeof domain === 'string' && domainRegex.test(domain);
}

// Lower-cases and strips a trailing dot from a domain parameter.
export function normalizeDomain(value) {
    return String(value ?? '').trim().toLowerCase().replace(/\.$/, '');
}

// Returns true when hostname is the domain itself or one of its subdomains.
export function isWithinDomain(hostname, domain) {
    return hostname === domain || hostname.endsWith(`.${domain}`);
}

// Error carrying an HTTP status and optional extra response fields.
export class HttpError extends Error {
    constructor(status, message, extra = {}) {
        super(message);
        this.status = status;
        this.extra = extra;
    }
}
