# TRACE: Digital Intelligence Platform

TRACE is a self-hosted OSINT (open-source intelligence) investigation platform for domains and
IP addresses. It collects publicly available information about a target in one run (DNS, WHOIS,
SSL/TLS certificates, subdomains, web technologies and IP ownership), stores every run in
PostgreSQL, draws the relationships on an interactive Intelligence Map and exports PDF reports.

TRACE is a multi-user web application: each account has its own private workspace, and
administrators manage accounts from an admin dashboard.

> **Use responsibly.** Passive lookups only query public sources. The optional *active subdomain
> verification* sends traffic to the target and requires an explicit authorization confirmation.
> Only investigate systems you own or are authorized to assess.

## Contents

- [Features](#features)
- [Screenshots](#screenshots)
- [Technology stack](#technology-stack)
- [Architecture](#architecture)
- [Installation on Windows](#installation-on-windows)
- [Environment variables](#environment-variables)
- [Running TRACE](#running-trace)
- [Running the tests](#running-the-tests)
- [Security](#security)
- [Current limitations](#current-limitations)
- [Future improvements](#future-improvements)
- [Further documentation](#further-documentation)

## Features

**Investigation modules**

| Module | What it collects |
|---|---|
| DNS | A, AAAA, MX, NS and TXT records |
| WHOIS | Registrar, registration and expiry dates, name servers, domain status |
| SSL/TLS | Certificate subject, issuer, validity period, SANs and expiry warning |
| Subdomains | Passive enumeration from certificate transparency (crt.sh, Cert Spotter), HackerTarget and, with an API key, RapidDNS |
| Technologies | Web server, frameworks, CDN and other fingerprints from HTTP headers and page content |
| IP / RDAP | Network name, organization, country, address range (CIDR), abuse contact and reverse hostnames for IP targets |
| Active verification (optional) | Checks which discovered subdomains respond; needs explicit authorization |

**Workspace**

- Investigations are saved and can be renamed, deleted, searched, filtered and re-run. Each run is kept, so results can be compared over time.
- Live progress while a run is executing, with per-module status, cancellation and queueing.
- An investigation workspace with an overview and one tab per category (DNS, WHOIS, SSL, subdomains, technologies, IP).
- **Intelligence Map**: an interactive force-directed graph of domains, subdomains, IPs, name servers, mail servers, certificates and technologies. It supports search, zoom, keyboard shortcuts and drag-to-arrange, and the layout is saved per investigation. A combined map can show several investigations together.
- **PDF reports** generated on the server for any finished run.
- A dashboard with totals, a 14-day activity chart, run outcomes, top technologies and recent investigations.

**Accounts and administration**

- Registration, sign-in and sign-out with server-side sessions.
- Two roles: **USER** and **ADMIN**. Every account created on the website is a USER.
- Each user sees only their own investigations, runs, maps and reports.
- Administrators get an *Admin Overview* (platform statistics) and *User Management* (search, filter, change roles, deactivate and reactivate accounts). They can view any investigation read-only.
- Administrators are created only on the server machine with a private command-line script, never through the website.

## Screenshots

> Screenshots will be added to `docs/screenshots/`. The list of pages to capture is in
> [docs/SCREENSHOTS.md](docs/SCREENSHOTS.md).

<!--
Uncomment once the files exist:

![Dashboard](docs/screenshots/dashboard.png)
![Investigation results](docs/screenshots/investigation-results.png)
![Intelligence Map](docs/screenshots/intelligence-map.png)
![PDF report](docs/screenshots/pdf-report.png)
![Admin overview](docs/screenshots/admin-overview.png)
![User management](docs/screenshots/user-management.png)
-->

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 8, Tailwind CSS 4, React Router 7, lucide-react icons |
| Backend | Node.js 24+, Express 5 (ES modules) |
| Database | PostgreSQL 14+ (tested with 17), Prisma 7 ORM with the `pg` driver adapter |
| Authentication | Argon2id password hashing (Node's built-in `crypto`), PostgreSQL-backed sessions, HttpOnly cookies |
| Reports | PDFKit |
| Tests | Node's built-in test runner (`node --test`) |

The server has only eight runtime dependencies, and no external authentication service is needed.

## Architecture

```
Browser (React SPA)
   │  same-origin /api requests with an HttpOnly session cookie
   ▼
Express 5 API  ── security headers · CORS · Origin (CSRF) check · rate limits · 100 kB body limit
   │
   ├── /api/auth/*            register, login, logout, current user
   ├── /api/investigations/*  saved investigations, runs, map graph and layout   ┐ owner-only;
   ├── /api/runs/*            run status, cancel, verification, PDF report       │ admins read-only
   ├── /api/stats, /api/graph dashboard and combined map                         ┘
   ├── /api/admin/*           ADMIN only: statistics, users, all investigations
   └── /api/investigate/*     stateless single-module lookups
   │
   ├── Run engine (in process): queue, concurrency limit, cancellation
   │      └── module runners: DNS · WHOIS · SSL · subdomains · technologies · IP/RDAP
   │             └── outbound connections pinned to validated public IPs (SSRF protection)
   │
   └── Prisma 7 → PostgreSQL
          User · Session · Investigation · InvestigationRun · ModuleResult
          VerificationRun · Asset · Relationship · MapLayout
```

| Path | Contents |
|---|---|
| `client/` | React frontend (pages, components, API client) |
| `server/app.js` | Middleware, rate limits, routes, production static serving |
| `server/server.js` | Startup, recovery of interrupted runs, graceful shutdown |
| `server/routes/` | API routes |
| `server/services/` | Investigation modules, run engine, map graph builder, PDF reports |
| `server/lib/` | Database, sessions, passwords, access control, input validation, network safety |
| `server/middleware/` | Authentication, roles, Origin check, security headers, error handling |
| `server/prisma/` | Database schema and migrations |
| `server/scripts/` | Interactive database setup and private administrator setup |
| `server/test/` | Unit, API, authentication, authorization, persistence and security tests |
| `docs/` | API reference, database, authentication, troubleshooting, screenshots |

## Installation on Windows

### 1. Prerequisites

- **Node.js 24 or newer**: `winget install --id OpenJS.NodeJS -e`
- **PostgreSQL 14 or newer** (17 recommended): `winget install --id PostgreSQL.PostgreSQL.17 -e --interactive`.
  Remember the password you choose for the `postgres` superuser during installation.
- **Git** (optional, to clone): `winget install --id Git.Git -e`

Open a new PowerShell window after installing, so `node` and `npm` are on the PATH.

### 2. Get the code

```powershell
git clone https://github.com/Aminebenyahia969/trace-osint.git
cd trace-osint
```

### 3. Set up PostgreSQL

The setup script creates a dedicated `trace` database role and two databases: `trace` for
your data and `trace_test` for the automated tests. It writes the connection strings to
`server/.env`. Passwords are typed with hidden input and are never printed. It never drops
anything.

```powershell
cd server
npm install
npm run db:configure
```

It asks for the `postgres` superuser password, then a new password for the `trace` role.
To set PostgreSQL up by hand instead, see [docs/DATABASE.md](docs/DATABASE.md).

### 4. Apply the database migrations

```powershell
npm run db:migrate
```

To prepare the test database too, see [docs/DATABASE.md](docs/DATABASE.md#test-database).

### 5. Install the frontend

```powershell
cd ..\client
npm install
```

### 6. Create your administrator account

1. Start TRACE (see [Running TRACE](#running-trace)) and register an account on the website.
2. On the server machine, promote it:

   ```powershell
   cd server
   npm run admin:create
   ```

3. Sign out and back in. The *Administration* section appears in the sidebar.

Details: [docs/AUTHENTICATION.md](docs/AUTHENTICATION.md).

## Environment variables

The server reads `server/.env`. Copy `server/.env.example` to `server/.env` (or let
`npm run db:configure` write it) and adjust it. **Never commit `server/.env`**: it is listed in
`.gitignore`.

| Variable | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | none | PostgreSQL connection string, e.g. `postgresql://trace:<password>@localhost:5432/trace`. Required for accounts and saved investigations |
| `TEST_DATABASE_URL` | none | Disposable database for the tests. **It is emptied by the tests**, so never point it at real data |
| `PORT` | `5000` | API port |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Allowed browser origins (comma separated). Also used by the CSRF Origin check |
| `NODE_ENV` | none | `production` serves the built frontend, forces Secure cookies and uses the `__Host-` cookie prefix |
| `SERVE_CLIENT` / `CLIENT_DIST` | none | Disable (`false`) or relocate the frontend served in production |
| `TRUST_PROXY` | unset | Number of reverse-proxy hops, so rate limits see the real client IP |
| `SESSION_TTL_HOURS` | `168` | Absolute session lifetime (7 days) |
| `SESSION_IDLE_HOURS` | `24` | Sign out after this much inactivity |
| `COOKIE_SECURE` | auto | Force the Secure cookie flag (always on in production) |
| `LOGIN_RATE_LIMIT_PER_15_MIN` | `10` | Login attempts per IP |
| `LOGIN_FAILURES_PER_ACCOUNT` | `5` | Failed logins per account per 15 minutes before a temporary lock |
| `REGISTER_RATE_LIMIT_PER_HOUR` | `5` | Registrations per IP |
| `API_RATE_LIMIT_PER_MINUTE` | `300` | Workspace API requests per IP |
| `RUN_RATE_LIMIT_PER_MINUTE` | `20` | New investigations and runs per IP |
| `RATE_LIMIT_PER_MINUTE` | `60` | Stateless `/api/investigate` lookups per IP |
| `VERIFY_RATE_LIMIT_PER_10_MIN` | `20` | Active verification requests per IP |
| `MAX_CONCURRENT_RUNS` | `3` | Runs executed in parallel; the rest queue |
| `MAX_VERIFY_HOSTS` | `2000` | Maximum hostnames per active verification |
| `RAPIDDNS_API_KEY` | unset | Enables the RapidDNS subdomain source |

API keys are read only by the server and are never sent to the browser.

The frontend needs no `.env` file for local development. Two optional build-time variables exist:
`VITE_PROXY_TARGET` (where the Vite dev server proxies `/api`; default `http://127.0.0.1:5000`) and
`VITE_API_BASE_URL` (only when the frontend is hosted on a different origin from the API).

## Running TRACE

### Development (two PowerShell windows)

Backend (window 1):

```powershell
cd server
npm run dev
```

Frontend (window 2):

```powershell
cd client
npm run dev
```

Open <http://localhost:5173>. Vite proxies `/api` to the backend on port 5000.

Without `DATABASE_URL` the backend still starts and `GET /api/health` answers, but sign-in and
saved investigations are unavailable until a database is configured.

### Production build (single process)

```powershell
cd client
npm ci
npm run build
cd ..\server
npm ci
npm run db:migrate
$env:NODE_ENV = "production"
npm start
```

With `NODE_ENV=production` the server serves `client/dist` on the same origin as the API, with a
strict Content-Security-Policy. Put it behind a TLS-terminating reverse proxy and set
`TRUST_PROXY=1`. Health check: `GET /api/health` (returns `503` if the database is unreachable).

## Running the tests

```powershell
cd server
npm test
```

The plain `npm test` runs the **21** tests that need no database: unit, API, network-safety and
security tests.

The full suite of **67** tests also covers authentication, authorization, ownership isolation,
persistence and security regressions (SQL injection, IDOR, XSS, CSRF, mass assignment, session
handling). It needs `TEST_DATABASE_URL` pointing at a **disposable** database:

```powershell
cd server
node --env-file=.env --test --test-concurrency=1 test/
```

The persistence tests empty every table of the test database. As a safety guard they refuse to
run if `TEST_DATABASE_URL` equals `DATABASE_URL`, or if the database name does not contain "test".

Frontend checks:

```powershell
cd client
npm run lint
npm run build
```

## Security

- **Passwords** are hashed with Argon2id (Node's built-in implementation). Minimum 10 characters; the password may not contain your name or email.
- **Sessions** are random 256-bit tokens. Only their SHA-256 hash is stored in PostgreSQL. The browser holds the token in an `HttpOnly`, `SameSite=Lax` cookie (Secure and `__Host-` prefixed in production). Sessions expire after 7 days, or after 24 hours of inactivity. Deactivating an account signs it out everywhere.
- **CSRF**: every state-changing API request must come from an allowed Origin, on top of SameSite cookies.
- **Roles** are always read from the database on each request, never from the browser. Public registration always creates a USER, whatever the request body says.
- **Isolation**: every investigation, run, map, layout and report is checked against its owner. Other users get `404` (existence is not revealed). Administrators have read-only access, and writes return `403 READ_ONLY`.
- **Brute force**: per-IP rate limits for login and registration, plus a per-account lock after repeated failed logins. Login errors are generic, so they don't reveal whether an account exists.
- **Input handling**: strict validation of targets, IDs, names and paging. Prisma parameterised queries (no string-built SQL). A 100 kB body limit. Errors never include stack traces, and connection strings are redacted from logs.
- **SSRF protection**: outbound connections to investigated hosts are pinned to pre-validated public IP addresses. Private, loopback, link-local and reserved ranges (IPv4 and IPv6) are refused.
- **HTTP headers**: `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, COOP, a Content-Security-Policy, `Cache-Control: no-store` on the API, and HSTS over HTTPS.
- **Secrets** live only in `server/.env`, which is git-ignored. The repository contains only `server/.env.example`, with placeholders.

Found a vulnerability? Please report it privately to the repository owner rather than opening a public issue.

## Current limitations

- **Single instance**: the run queue and rate-limit counters are held in memory. Rate limits reset when the server restarts, and runs that were in progress are marked "Interrupted by a server restart".
- **Passive data quality** depends on public sources. Some domains (for example IANA-reserved ones such as `example.com`) return little or no WHOIS data, and third-party sources can rate-limit or time out.
- **No password change, password reset or email verification** yet (TRACE has no email service). An administrator can deactivate an account, but cannot reset its password.
- **No multi-factor authentication** yet.
- **Open registration**: anyone who can reach the site can create a USER account. Run TRACE on a trusted network, or put it behind a reverse proxy with access control if it is exposed.
- **Hosting the frontend separately** (not served by the API) requires your own Content-Security-Policy on that host.

## Future improvements

- Password change and reset, email verification and optional TOTP multi-factor authentication.
- An audit log of administrator actions, viewable in the admin dashboard.
- Redis or PostgreSQL-backed rate limits and job queue for multi-instance deployments.
- More modules (historical DNS, reverse IP, ASN expansion, screenshot capture) and configurable API keys per source.
- Scheduled re-runs with change detection between runs.
- Export to JSON/CSV, plus investigation sharing between users.
- Docker Compose setup for one-command installation.
- Frontend unit and end-to-end browser tests in CI.

## Further documentation

| Document | Contents |
|---|---|
| [docs/API.md](docs/API.md) | Every API endpoint, parameters, errors and access rules |
| [docs/DATABASE.md](docs/DATABASE.md) | PostgreSQL setup, migrations, test database, backups |
| [docs/AUTHENTICATION.md](docs/AUTHENTICATION.md) | Accounts, sessions, roles and administrator setup |
| [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) | Common problems and fixes |
| [docs/SCREENSHOTS.md](docs/SCREENSHOTS.md) | Screenshots to capture for this README |
| [DEVELOPMENT_STATUS.md](DEVELOPMENT_STATUS.md) | Development history, test results and phase status |

## License

TRACE is released under the [MIT License](LICENSE).

The licence covers the code only. You are responsible for using TRACE lawfully and only against systems you are authorized to investigate.
