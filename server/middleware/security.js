// ======================================================
// SECURITY MIDDLEWARE
// Dependency-free security headers, rate limiting and
// JSON error handling for the TRACE API.
// ======================================================

// Removes credentials from text before it is logged (for example a
// database URL inside a driver error message).
export function redactSecrets(text) {
    return String(text ?? '')
        .replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]*@/gi, '$1<redacted>@')
        .replace(/\b(password|passwd|pwd)=([^\s&;]+)/gi, '$1=<redacted>');
}

// HSTS only makes sense once TRACE is served over HTTPS.
const httpsDeployment = () => process.env.NODE_ENV === 'production' || process.env.COOKIE_SECURE === 'true';

// Baseline security headers for a JSON-only API.
export function securityHeaders(req, res, next) {
    if (httpsDeployment()) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; frame-ancestors 'none'"
    );
    res.setHeader('Cache-Control', 'no-store');
    next();
}

// Simple in-memory fixed-window rate limiter, keyed by client IP.
// Suitable for a single server instance.
export function createRateLimiter({ windowMs, max, name }) {
    const clients = new Map();

    // Periodically drop expired windows so memory stays bounded.
    const cleanup = setInterval(() => {
        const now = Date.now();

        for (const [key, entry] of clients) {
            if (entry.resetAt <= now) clients.delete(key);
        }
    }, windowMs);

    cleanup.unref();

    return function rateLimiter(req, res, next) {
        const now = Date.now();
        const key = req.ip || req.socket.remoteAddress || 'unknown';

        let entry = clients.get(key);

        if (!entry || entry.resetAt <= now) {
            entry = { count: 0, resetAt: now + windowMs };
            clients.set(key, entry);
        }

        entry.count++;

        const remaining = Math.max(0, max - entry.count);
        const resetSeconds = Math.ceil((entry.resetAt - now) / 1000);

        res.setHeader('RateLimit-Limit', String(max));
        res.setHeader('RateLimit-Remaining', String(remaining));
        res.setHeader('RateLimit-Reset', String(resetSeconds));

        if (entry.count > max) {
            res.setHeader('Retry-After', String(resetSeconds));

            return res.status(429).json({
                success: false,
                error: `Too many ${name} requests. Try again in ${resetSeconds} seconds.`
            });
        }

        next();
    };
}

// JSON 404 for unknown API routes.
export function notFoundHandler(req, res) {
    res.status(404).json({
        success: false,
        error: 'Endpoint not found'
    });
}

// Final error handler: never leaks stack traces to clients.
// eslint-disable-next-line no-unused-vars
export function errorHandler(error, req, res, next) {
    if (error.type === 'entity.parse.failed') {
        return res.status(400).json({
            success: false,
            error: 'Request body is not valid JSON'
        });
    }

    if (error.type === 'entity.too.large') {
        return res.status(413).json({
            success: false,
            error: 'Request body is too large'
        });
    }

    console.error('[TRACE] Unhandled error:', redactSecrets(error.message));

    res.status(error.status || 500).json({
        success: false,
        error: 'Internal server error'
    });
}
