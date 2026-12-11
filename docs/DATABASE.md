# Database setup and migrations

TRACE stores accounts, sessions, investigations, runs, findings, map graphs and layouts in
PostgreSQL (14 or newer; tested with 17). The schema is managed by Prisma migrations in
`server/prisma/migrations/`.

## Databases

| Database | Used by | Notes |
|---|---|---|
| `trace` | The application (`DATABASE_URL`) | Your real data |
| `trace_test` | The automated tests (`TEST_DATABASE_URL`) | **Disposable.** The persistence tests empty every table in it |

Both belong to a dedicated, non-superuser role named `trace`.

## Option A: automatic setup (recommended)

```powershell
cd server
npm install
npm run db:configure
```

The script:

1. Asks for the PostgreSQL superuser (`postgres`) password, with hidden input.
2. Asks for a new password for the `trace` role, typed twice and hidden.
3. Creates the `trace` role and the `trace` and `trace_test` databases if they are missing.
4. Writes `DATABASE_URL` and `TEST_DATABASE_URL` into `server/.env`.

It never drops or overwrites databases and never prints passwords. It honours `PGHOST` and
`PGPORT` if PostgreSQL is not on `localhost:5432`.

## Option B: manual setup

Open **SQL Shell (psql)** from the Start menu, or run
`& "C:\Program Files\PostgreSQL\17\bin\psql.exe" -U postgres`, and run (replace the placeholder):

```sql
CREATE ROLE trace WITH LOGIN PASSWORD '<choose-a-strong-password>';
CREATE DATABASE trace OWNER trace;
CREATE DATABASE trace_test OWNER trace;
```

Then create `server/.env` from the example:

```powershell
cd server
Copy-Item .env.example .env
notepad .env
```

and set (without the leading `#`):

```
DATABASE_URL="postgresql://trace:<password>@localhost:5432/trace"
TEST_DATABASE_URL="postgresql://trace:<password>@localhost:5432/trace_test"
```

If the password contains special characters (`@ : / ? # % &`), URL-encode them, e.g. `@` becomes `%40`.

## Migrations

| Command (in `server/`) | What it does |
|---|---|
| `npm run db:migrate` | `prisma migrate deploy`: applies pending migrations only. Safe for existing data. Use this for installs and upgrades |
| `npm run db:status` | Shows which migrations are applied |
| `npm run db:generate` | Regenerates the Prisma client in `server/generated/` (also runs automatically after `npm install`) |
| `npm run db:migrate:dev` | `prisma migrate dev`: **development only**, creates a new migration after editing `schema.prisma`. It can offer to reset a database, so never run it against real data |

Current migrations:

| Migration | Adds |
|---|---|
| `20261211000000_init` | Investigations, runs, module results, verification, assets, relationships, map layouts |
| `20261211120000_auth` | Users and sessions |
| `20261211180000_ownership` | Investigation owner, so each investigation belongs to a user |

Investigations created before accounts existed have no owner. `npm run admin:create` offers to
assign them to an administrator (see [AUTHENTICATION.md](AUTHENTICATION.md)).

## Test database

Apply the migrations to `trace_test` once (and again after new migrations). This PowerShell line
points Prisma at the test database for one command, without printing the connection string:

```powershell
cd server
$env:DATABASE_URL = ((Select-String -Path .env -Pattern '^TEST_DATABASE_URL=(.*)$').Matches[0].Groups[1].Value).Trim('"'); npx prisma migrate deploy; Remove-Item Env:DATABASE_URL
```

Then run the full test suite:

```powershell
node --env-file=.env --test --test-concurrency=1 test/
```

The persistence tests refuse to run if `TEST_DATABASE_URL` equals `DATABASE_URL`, or if the
database name does not contain "test".

## Backups

Back up the real database with `pg_dump`. It asks for the `trace` password:

```powershell
& "C:\Program Files\PostgreSQL\17\bin\pg_dump.exe" -U trace -h localhost -F c -f "$HOME\Documents\trace-backup.dump" trace
```

Restore into an empty database:

```powershell
& "C:\Program Files\PostgreSQL\17\bin\pg_restore.exe" -U trace -h localhost -d trace "$HOME\Documents\trace-backup.dump"
```

Keep backups **outside** the project folder. They contain account emails, password hashes and
investigation data. `*.dump` and `*.backup` files are git-ignored as a second line of defence.

## Data model (summary)

```
User 1─* Session
User 1─* Investigation 1─* InvestigationRun 1─* ModuleResult
                       │                    ├─1 VerificationRun
                       │                    ├─* Asset ─* Relationship (map graph)
                       └─1 MapLayout (saved node positions)
```

Deleting an investigation deletes its runs, results, assets, relationships and layout.
Deleting a user deletes their sessions; their investigations keep existing without an owner.
