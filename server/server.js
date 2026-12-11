// ======================================================
// TRACE API — server entry point
// ======================================================

import app, { VERSION, SERVE_CLIENT } from './app.js';
import { isDatabaseConfigured, checkDatabase, disconnectDb } from './lib/db.js';
import { recoverInterruptedRuns } from './services/runService.js';
import { purgeExpiredSessions } from './lib/sessions.js';
import { redactSecrets } from './middleware/security.js';

const PORT = process.env.PORT || 5000;

if (isDatabaseConfigured()) {
    const database = await checkDatabase();

    if (database.connected) {
        await recoverInterruptedRuns();
        await purgeExpiredSessions();

        // Remove expired sessions hourly.
        setInterval(() => purgeExpiredSessions().catch(() => {}), 60 * 60 * 1000).unref();
    } else {
        console.error(`[TRACE] Database connection failed: ${redactSecrets(database.error)}`);
    }
} else {
    console.warn('[TRACE] DATABASE_URL is not set: investigation history is disabled.');
}

const server = app.listen(PORT, () => {
    console.log(`TRACE Backend v${VERSION} running at http://localhost:${PORT}`);
    if (SERVE_CLIENT) console.log('[TRACE] Serving the web application from client/dist.');
});

// Graceful shutdown so connections close cleanly.
for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
        server.close(async () => {
            await disconnectDb();
            process.exit(0);
        });
        setTimeout(() => process.exit(1), 10000).unref();
    });
}
