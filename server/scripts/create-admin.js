// ======================================================
// Private administrator setup for TRACE.
//
//   npm run admin:create
//
// Runs only on the server machine: it needs shell access and the
// database credentials in server/.env, which is the authorization
// boundary. The website and API can never create administrators.
//
// Recommended: register your account on the website first, then run
// this to promote it (the script never handles your password).
// It can also create a new ADMIN account (hidden password prompt).
// When administrators already exist, the email must be typed twice.
// Afterwards it offers to assign investigations that have no owner
// (created before accounts existed) to this administrator; records
// that already have an owner are never changed.
// ======================================================

import 'dotenv/config';
import { getDb, disconnectDb, isDatabaseConfigured } from '../lib/db.js';
import { hashPassword, checkPasswordPolicy } from '../lib/password.js';
import { destroyUserSessions } from '../lib/sessions.js';
import { ask, askHidden } from './lib/prompt.js';

const EMAIL_PATTERN = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[a-z]{2,}$/i;

async function main() {
    if (!isDatabaseConfigured()) {
        console.error('DATABASE_URL is not set. Run npm run db:configure first.');
        process.exitCode = 1;
        return;
    }

    console.log('TRACE administrator setup\n');

    const email = (await ask('Administrator email: ')).toLowerCase();

    if (!EMAIL_PATTERN.test(email) || email.length > 254) {
        console.error('That is not a valid email address. No changes made.');
        process.exitCode = 1;
        return;
    }

    const db = getDb();
    const existing = await db.user.findUnique({ where: { email } });
    const otherAdmins = await db.user.count({ where: { role: 'ADMIN', status: 'ACTIVE', NOT: { email } } });

    if (otherAdmins > 0 && existing?.role !== 'ADMIN') {
        console.log(`TRACE already has ${otherAdmins} active administrator(s).`);
        const again = (await ask('Type the email again to confirm adding another administrator: ')).toLowerCase();

        if (again !== email) {
            console.log('The emails do not match. No changes made.');
            return;
        }
    }

    if (existing) {
        if (existing.role === 'ADMIN') {
            console.log('This account is already an administrator. Its role was not changed.');
            await offerUnownedAssignment(db, existing.id);
            return;
        }

        const answer = await ask(`An account with this email exists (role ${existing.role}). Promote it to ADMIN? (yes/no) `);
        if (answer.toLowerCase() !== 'yes') {
            console.log('No changes made.');
            return;
        }

        await db.user.update({ where: { id: existing.id }, data: { role: 'ADMIN', status: 'ACTIVE' } });
        // Existing sessions keep working; roles are read from the database on every request.
        console.log('Account promoted to ADMIN. Its password was not changed.');
        await offerUnownedAssignment(db, existing.id);
        return;
    }

    const name = (await ask('Display name: ')).trim().replace(/\s+/g, ' ');

    if (!name || name.length > 80) {
        console.error('Name must be 1-80 characters. No changes made.');
        process.exitCode = 1;
        return;
    }

    let password = '';

    while (!password) {
        const first = await askHidden('Password (hidden): ');
        const policyError = checkPasswordPolicy(first, { email, name });

        if (policyError) {
            console.log(policyError);
            continue;
        }

        const second = await askHidden('Repeat the password: ');
        if (first !== second) console.log('The passwords do not match. Try again.');
        else password = first;
    }

    const user = await db.user.create({
        data: { email, name, passwordHash: await hashPassword(password), role: 'ADMIN' }
    });

    await destroyUserSessions(user.id);
    console.log('\nAdministrator account created. Sign in to TRACE with this email.');
    await offerUnownedAssignment(db, user.id);
}

// Investigations created before accounts existed have no owner and are
// visible only to administrators. Assigning them changes only ownerId on
// those rows; nothing is deleted and owned records are never touched.
async function offerUnownedAssignment(db, adminId) {
    const unowned = await db.investigation.count({ where: { ownerId: null } });
    if (unowned === 0) return;

    const answer = await ask(`\n${unowned} existing investigation(s) have no owner. Assign them to this administrator? (yes/no) `);

    if (answer.toLowerCase() !== 'yes') {
        console.log('Left without an owner (administrators can still view them).');
        return;
    }

    const result = await db.investigation.updateMany({ where: { ownerId: null }, data: { ownerId: adminId } });
    console.log(`Assigned ${result.count} investigation(s).`);
}

main()
    .catch(error => {
        console.error(`Administrator setup failed: ${error.message}`);
        process.exitCode = 1;
    })
    .finally(() => disconnectDb());
