// ======================================================
// TRACE API — Express application (no network listener)
// ======================================================

import 'dotenv/config';
import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import {
    securityHeaders,
    createRateLimiter,
    notFoundHandler,
    errorHandler
} from './middleware/security.js';
import investigateRouter, { MAX_VERIFY_PER_REQUEST } from './routes/investigate.js';
import investigationsRouter from './routes/investigations.js';
import runsRouter from './routes/runs.js';
import workspaceRouter from './routes/workspace.js';
import { checkDatabase, isDatabaseConfigured, requireDatabase } from './lib/db.js';
import { MAX_VERIFY_HOSTS } from './services/runService.js';
import authRouter from './routes/auth.js';
import adminRouter from './routes/admin.js';
import { authenticate, requireAuth, requireRole, createOriginCheck } from './middleware/auth.js';

export const VERSION = '3.0.0';

const app = express();

function envNumber(name, fallback) {
    const value = Number(process.env[name]);
    return Number.isFinite(value) && value > 0 ? value : fallback;
}

app.disable('x-powered-by');

// Set TRUST_PROXY (e.g. "1") only when running behind a reverse proxy,
// so rate limiting sees the real client IP.
if (process.env.TRUST_PROXY) {
    const hops = Number(process.env.TRUST_PROXY);
    app.set('trust proxy', Number.isFinite(hops) ? hops : process.env.TRUST_PROXY);
}

// Comma-separated list of allowed browser origins.
const allowedOrigins = (
    process.env.CORS_ORIGINS ||
    'http://localhost:5173,http://127.0.0.1:5173'
)
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean);

app.use(securityHeaders);
// credentials: true lets a separately hosted frontend send the session cookie.
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: '100kb' }));

// CSRF defence for every state-changing API request.
app.use('/api', createOriginCheck(allowedOrigins));

// Everything except /api/health and /api/auth/* requires a signed-in user.
const protect = [authenticate, requireAuth];

// General limit for all investigation endpoints.
app.use('/api/investigate', createRateLimiter({
    name: 'investigation',
    windowMs: 60 * 1000,
    max: envNumber('RATE_LIMIT_PER_MINUTE', 60)
}));

// Stricter limit for active verification (each request probes up to 100 hosts).
app.use('/api/investigate/verify-subdomains', createRateLimiter({
    name: 'verification',
    windowMs: 10 * 60 * 1000,
    max: envNumber('VERIFY_RATE_LIMIT_PER_10_MIN', 20)
}));

// Reads (including progress polling) are generous; creating runs and
// active verification are limited much more tightly.
const apiLimiter = createRateLimiter({
    name: 'API',
    windowMs: 60 * 1000,
    max: envNumber('API_RATE_LIMIT_PER_MINUTE', 300)
});

const runCreationLimiter = createRateLimiter({
    name: 'investigation start',
    windowMs: 60 * 1000,
    max: envNumber('RUN_RATE_LIMIT_PER_MINUTE', 20)
});

const verificationLimiter = createRateLimiter({
    name: 'verification',
    windowMs: 10 * 60 * 1000,
    max: envNumber('VERIFY_RATE_LIMIT_PER_10_MIN', 20)
});

function onlyPost(limiter) {
    return (req, res, next) => (req.method === 'POST' ? limiter(req, res, next) : next());
}

for (const path of ['/api/investigations', '/api/runs', '/api/stats', '/api/graph', '/api/admin']) {
    app.use(path, apiLimiter);
}

app.post('/api/investigations', runCreationLimiter);
app.post('/api/investigations/:id/runs', runCreationLimiter);
app.use('/api/runs/:runId/verification', onlyPost(verificationLimiter));

// ---------------- STATUS ----------------

// In production the built frontend (client/dist) is served by this
// server; otherwise / reports API status (Vite serves the UI in dev).
const CLIENT_DIST = process.env.CLIENT_DIST
    || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../client/dist');

const SERVE_CLIENT = (process.env.SERVE_CLIENT === 'true' || process.env.NODE_ENV === 'production')
    && process.env.SERVE_CLIENT !== 'false'
    && existsSync(path.join(CLIENT_DIST, 'index.html'));

if (!SERVE_CLIENT) {
    app.get('/', (req, res) => {
        res.json({ message: 'TRACE API is running', status: 'Online', version: VERSION });
    });
}

app.get('/api/health', async (req, res) => {
    const database = await checkDatabase();
    const healthy = !database.configured || database.connected;

    res.status(healthy ? 200 : 503).json({
        status: healthy ? 'healthy' : 'degraded',
        service: 'TRACE Backend',
        version: VERSION,
        database: {
            configured: database.configured,
            connected: database.connected
        }
    });
});

// Non-secret capabilities the UI needs (never expose key values).
app.use('/api/auth', authenticate, authRouter);

app.get('/api/config', protect, (req, res) => {
    res.json({
        version: VERSION,
        limits: { maxVerifyPerRequest: MAX_VERIFY_PER_REQUEST, maxVerifyHosts: MAX_VERIFY_HOSTS },
        database: { configured: isDatabaseConfigured() },
        sources: { rapidDnsConfigured: Boolean(process.env.RAPIDDNS_API_KEY) }
    });
});

// ---------------- INVESTIGATIONS ----------------

app.use('/api/investigate', protect, investigateRouter);

// ---------------- PERSISTENT WORKSPACE ----------------

app.use('/api/investigations', requireDatabase, protect, investigationsRouter);
app.use('/api/runs', requireDatabase, protect, runsRouter);
app.use('/api/admin', requireDatabase, protect, requireRole('ADMIN'), adminRouter);
app.use(['/api/stats', '/api/graph'], protect);
app.use('/api', workspaceRouter);

// ---------------- FRONTEND (production) ----------------

if (SERVE_CLIENT) {
    const APP_CSP = [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        "font-src 'self' data:",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'"
    ].join('; ');

    const appHeaders = (res, cache) => {
        res.setHeader('Content-Security-Policy', APP_CSP);
        res.setHeader('Cache-Control', cache);
    };

    // Hashed build assets can be cached for a long time.
    app.use(express.static(CLIENT_DIST, {
        index: false,
        setHeaders: (res, filePath) => appHeaders(
            res,
            filePath.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache'
        )
    }));

    // SPA fallback: client-side routes get index.html; /api stays JSON.
    app.get(/^(?!\/api(\/|$)).*/, (req, res) => {
        appHeaders(res, 'no-cache');
        res.sendFile(path.join(CLIENT_DIST, 'index.html'));
    });
}

// ---------------- FALLBACKS ----------------

app.use(notFoundHandler);
app.use(errorHandler);

export { SERVE_CLIENT };
export default app;
