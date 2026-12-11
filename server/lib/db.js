// ======================================================
// DATABASE CLIENT (PostgreSQL via Prisma + node-postgres)
// ======================================================

import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.ts';

let prisma = null;

export function isDatabaseConfigured() {
    return Boolean(process.env.DATABASE_URL);
}

// Lazily created so the stateless /api/investigate endpoints keep
// working (and tests can run) when no database is configured.
export function getDb() {
    if (!isDatabaseConfigured()) {
        const error = new Error('Database is not configured. Set DATABASE_URL on the server.');
        error.status = 503;
        throw error;
    }

    if (!prisma) {
        const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
        prisma = new PrismaClient({ adapter });
    }

    return prisma;
}

// Express middleware: 503 when persistence is unavailable.
export function requireDatabase(req, res, next) {
    if (!isDatabaseConfigured()) {
        return res.status(503).json({
            success: false,
            error: 'Database is not configured. Set DATABASE_URL on the server.'
        });
    }
    next();
}

export async function checkDatabase() {
    if (!isDatabaseConfigured()) return { configured: false, connected: false };

    try {
        await getDb().$queryRaw`SELECT 1`;
        return { configured: true, connected: true };
    } catch (error) {
        return { configured: true, connected: false, error: error.message };
    }
}

export async function disconnectDb() {
    if (prisma) {
        await prisma.$disconnect();
        prisma = null;
    }
}
