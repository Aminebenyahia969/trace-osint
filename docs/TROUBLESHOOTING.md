# Troubleshooting

## Installation

**`node` or `npm` is not recognized**
Open a new PowerShell window after installing Node.js. Check with `node --version`; it must be 24 or newer.

**`npm run ...` fails with "running scripts is disabled on this system"**
PowerShell is blocking `npm.ps1`. Allow local scripts for your account only:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

**`npm install` in `server/` fails at `prisma generate`**
Make sure you are in the `server` folder and have a network connection (Prisma downloads its engine
on first install). Then run `npm run db:generate`.

## Database

**`/api/health` shows `"configured": false`**
`server/.env` has no `DATABASE_URL`. Run `npm run db:configure`, or see [DATABASE.md](DATABASE.md).

**`/api/health` answers 503 or `"connected": false`**
PostgreSQL is not running or refuses the connection.

- Check the service: `Get-Service postgresql*`. Start it with `Start-Service postgresql-x64-17` (in an administrator PowerShell).
- Check the port: `Test-NetConnection localhost -Port 5432`.
- A wrong password in `DATABASE_URL` shows up in the backend window as an authentication error. The connection string itself is redacted from the logs. Run `npm run db:configure` again and answer **yes** to setting a new password for the role.

**Sign-in or registration answers "Authentication requires a configured database" (503)**
Same as above: the backend has no working database connection.

**Errors mentioning a missing table or column (e.g. `relation "User" does not exist`)**
Migrations are not applied: run `npm run db:migrate` in `server/`, then restart the backend.

**`npm run db:configure` cannot connect as `postgres`**
Use the superuser password you chose when installing PostgreSQL. If PostgreSQL is on another host
or port, set `$env:PGHOST` / `$env:PGPORT` first.

## Running

**The page stays on "Loading TRACE..." or the sidebar shows "Backend unreachable"**
The backend is not running, or not on port 5000. Start it with `cd server; npm run dev` and check
`http://localhost:5000/api/health`. If you changed `PORT`, start Vite with
`$env:VITE_PROXY_TARGET="http://127.0.0.1:<port>"`.

**Port 5000 or 5173 is already in use**
Find the process with `Get-NetTCPConnection -LocalPort 5000 | Select-Object OwningProcess`, then stop
it if it is an old TRACE window. Or change `PORT` in `server/.env`. Vite automatically picks the
next free port, but then add that address (e.g. `http://localhost:5174`) to `CORS_ORIGINS`, or form submissions are blocked as cross-site.

**Every form submission fails with "Cross-site request blocked" (403 BAD_ORIGIN)**
The address in the browser is not in `CORS_ORIGINS`. Open TRACE at `http://localhost:5173`, or add
the origin you use (e.g. `http://127.0.0.1:5173`, or your production URL) to `CORS_ORIGINS` and
restart the backend.

**"Too many requests" when signing in or registering (429)**
The rate limit for your IP was reached. Wait for the time shown, or restart the backend in
development (the counters are in memory).

**Signed out unexpectedly**
Sessions expire after 24 hours without activity or 7 days in total. An administrator may also
have deactivated your account.

**The Administration menu is missing**
Your account is a USER. Promote it on the server with `npm run admin:create` (see
[AUTHENTICATION.md](AUTHENTICATION.md)), then sign out and back in.

## Investigations

**A module shows an error or "Not available"**
Lookups depend on public sources that may time out or rate-limit, so try *Run again* later.
Reserved domains such as `example.com` have little or no WHOIS data, which is expected.

**"Enter a valid domain, IP address or URL."**
The target could not be parsed. Enter a bare domain (`example.org`), an IP address or a URL.

**Modules report "Domain does not resolve to a publicly routable IP address" or "Private or reserved address"**
TRACE never connects to private, loopback, link-local or reserved addresses (`10.x`, `192.168.x`,
`127.0.0.1`, …). This SSRF protection is intentional; investigate public targets only.

**A run says "Interrupted by a server restart"**
The backend stopped while the run was in progress. Start a new run.

**"Run again" or "Delete" are missing on an investigation**
You are an administrator viewing another user's investigation, which is read-only.

**The PDF report cannot be downloaded yet (409)**
Reports are available once a run has finished.

## Tests

**`npm test` passes only 21 tests**
That is expected without `TEST_DATABASE_URL`. To run all 67, see [DATABASE.md](DATABASE.md#test-database).

**"TEST_DATABASE_URL must not be the same as DATABASE_URL" or "Refusing to empty database"**
A safety guard stopped the tests from wiping real data. Point `TEST_DATABASE_URL` at a separate
database whose name contains "test" (e.g. `trace_test`).

**Tests fail with missing tables**
Apply the migrations to the test database (see [DATABASE.md](DATABASE.md#test-database)).
