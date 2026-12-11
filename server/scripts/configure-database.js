// ======================================================
// Interactive local database setup for TRACE.
//
//   npm run db:configure
//
// Prompts (hidden input) for the PostgreSQL superuser password and a
// new password for the "trace" role, creates the role and the
// databases "trace" and "trace_test" if missing, and writes
// DATABASE_URL / TEST_DATABASE_URL into server/.env.
// Passwords are never printed or logged. Nothing is dropped.
// ======================================================

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { ask, askHidden } from './lib/prompt.js';

const SERVER_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENV_PATH = path.join(SERVER_DIR, '.env');
const EXAMPLE_PATH = path.join(SERVER_DIR, '.env.example');

const HOST = process.env.PGHOST || 'localhost';
const PORT = Number(process.env.PGPORT) || 5432;
const ROLE = 'trace';
const DATABASES = ['trace', 'trace_test'];

function connectionUrl(password, database) {
    return `postgresql://${ROLE}:${encodeURIComponent(password)}@${HOST}:${PORT}/${database}`;
}

// Sets KEY="value" in .env, keeping every other line unchanged.
function setEnvValue(content, key, value) {
    const line = `${key}="${value}"`;
    const pattern = new RegExp(`^#?\\s*${key}=.*$`, 'm');
    return pattern.test(content) ? content.replace(pattern, line) : `${content.replace(/\s*$/, '')}\n${line}\n`;
}

async function main() {
    console.log(`TRACE database setup (PostgreSQL at ${HOST}:${PORT})\n`);

    const existingEnv = existsSync(ENV_PATH) ? readFileSync(ENV_PATH, 'utf8') : null;

    if (existingEnv && /^DATABASE_URL=/m.test(existingEnv)) {
        const answer = await ask('server/.env already contains DATABASE_URL. Replace it? (yes/no) ');
        if (answer.toLowerCase() !== 'yes') {
            console.log('No changes made.');
            return;
        }
    }

    const adminPassword = await askHidden('Password of the PostgreSQL "postgres" superuser (set during installation): ');

    const admin = new pg.Client({ host: HOST, port: PORT, user: 'postgres', password: adminPassword, database: 'postgres' });

    try {
        await admin.connect();
    } catch (error) {
        console.error(`Could not connect as postgres: ${error.message}`);
        process.exitCode = 1;
        return;
    }

    try {
        const roleExists = (await admin.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [ROLE])).rowCount > 0;

        if (roleExists) {
            const answer = await ask(`Role "${ROLE}" already exists. Set a new password for it? (yes/no) `);
            if (answer.toLowerCase() !== 'yes') {
                console.log('No changes made.');
                return;
            }
        }

        let password = '';

        while (!password) {
            const first = await askHidden(`New password for the "${ROLE}" database role: `);
            const second = await askHidden('Repeat the password: ');

            if (first.length < 8) console.log('Use at least 8 characters.');
            else if (first !== second) console.log('The passwords do not match. Try again.');
            else password = first;
        }

        const literal = admin.escapeLiteral(password);

        if (roleExists) {
            await admin.query(`ALTER ROLE ${ROLE} WITH LOGIN CREATEDB PASSWORD ${literal}`);
            console.log(`Updated role "${ROLE}".`);
        } else {
            await admin.query(`CREATE ROLE ${ROLE} WITH LOGIN CREATEDB PASSWORD ${literal}`);
            console.log(`Created role "${ROLE}".`);
        }

        for (const database of DATABASES) {
            const exists = (await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [database])).rowCount > 0;

            if (exists) {
                console.log(`Database "${database}" already exists: left unchanged.`);
            } else {
                await admin.query(`CREATE DATABASE ${database} OWNER ${ROLE}`);
                console.log(`Created database "${database}".`);
            }
        }

        let content = existingEnv ?? (existsSync(EXAMPLE_PATH) ? readFileSync(EXAMPLE_PATH, 'utf8') : '');

        // Back up other settings, but never keep old connection strings.
        if (existingEnv) {
            const redacted = existingEnv.replace(/^((?:TEST_)?DATABASE_URL)=.*$/gm, '$1="<removed during password change>"');
            writeFileSync(`${ENV_PATH}.bak`, redacted, { encoding: 'utf8', mode: 0o600 });
        }

        content = setEnvValue(content, 'DATABASE_URL', connectionUrl(password, 'trace'));
        content = setEnvValue(content, 'TEST_DATABASE_URL', connectionUrl(password, 'trace_test'));
        writeFileSync(ENV_PATH, content, { encoding: 'utf8', mode: 0o600 });

        console.log(`\nWrote DATABASE_URL and TEST_DATABASE_URL to server/.env${existingEnv ? ' (previous settings saved as .env.bak, without the old connection strings)' : ''}.`);
        console.log('Next: npm run db:migrate');
    } finally {
        await admin.end();
    }
}

main().catch(error => {
    console.error(`Setup failed: ${error.message}`);
    process.exitCode = 1;
});
