# TRACE — Development Status

Last updated: 2026-12-11 · API version 3.0.0 · TRACE 1.0

## Portfolio release plan (started 2026-12-11)

| Phase | Scope | Status |
|---|---|---|
| 1 | Final audit | Done; findings below |
| 2 | Authentication (register, login, logout, sessions, auth rate limits) | Done; see below. The exposed database password was changed on 2026-12-11 |
| 3 | Roles (ADMIN/USER), private admin setup, admin dashboard | Done; see below. The owner's account was promoted to ADMIN and the existing investigations assigned to it on 2026-12-11 |
| 4 | Final security and ownership review | Done; see below |
| 5 | UI/UX polish and responsive review | Done; see below |
| 6 | Testing (auth, permissions, ownership, regressions) | Done; see below |
| 7 | GitHub preparation (docs, screenshots, licence, .gitignore) | Done; see below. Waiting for the owner: screenshots (optional), Git identity, approval of the initial commit |
| 8 | Clean initial commit; no push until the user approves | Final review done 2026-12-11: 121 files, secret scan clean. Waiting for the owner's approval before `git init` and the first commit |

### Phase 7: GitHub preparation (done, 2026-12-11; nothing committed)

**Documentation**
- `README.md` rewritten. It covers: overview, features, screenshots placeholder, technology stack, architecture diagram, Windows installation, PostgreSQL setup, every environment variable (placeholders only), running dev and production, tests (21 without a DB, 67 with one), security model, limitations, future improvements and a licence note.
- New `docs/API.md`: every endpoint, with parameters, error codes and access rules. Checked against the route code; status values are lower-case in responses.
- New `docs/DATABASE.md`: automatic and manual setup, migrations, test database, backups and data model.
- New `docs/AUTHENTICATION.md`: accounts, roles, sessions, brute-force limits, first administrator and recovery.
- New `docs/TROUBLESHOOTING.md`, which quotes the real UI and API messages.
- New `docs/SCREENSHOTS.md`: six screenshots to capture by hand, with a privacy checklist. No screenshots were generated.
- This file now points to `docs/API.md`; the outdated API table and the "no user accounts" limitation were removed.

**Repository hygiene**
- The root `.gitignore` was extended to cover:
  - all `.env*` except `.env.example`, plus `*.bak`, keys and certificates;
  - `node_modules`, `server/generated`, `dist`, coverage;
  - logs and temporary files;
  - database dumps and backups (`*.dump`, `*.backup`, `backups/`);
  - exported `*.pdf`, editor and OS files, and `.claude/`.
- New `.gitattributes` normalises line endings.
- `server/package.json`: name `trace-server`, `private: true` (prevents accidental npm publishing), a description, and `main: server.js` (was the missing `index.js`). `client/package.json` name is now `trace-client`; both lockfile names were updated to match. The `license` field is unchanged until a licence is chosen.
- The Vite logo favicon was replaced by a TRACE radar icon. `index.html` gained a meta description and a theme colour.
- Unused Vite template files were deleted with the owner's approval: `client/README.md`, `client/src/App.css`, `client/src/assets/{hero.png,react.svg,vite.svg}` (the empty folder too) and `client/public/icons.svg`. Nothing referenced them; lint and build pass afterwards. The commit now has 121 files, including `LICENSE`.

**Security review of what would be published** (dry-run `git add` with a scratch Git directory; no `.git` was created in the project)
- `server/.env` and `server/.env.bak` (it contains real connection strings) are ignored. Only `server/.env.example` is included, and it contains only `CHANGE_ME` placeholders.
- The 125 included files were scanned. Results:
  - no credentials in connection strings (the hits are placeholders, a template that URL-encodes the password, and a fake string in the log-redaction test);
  - no private keys, cloud or API tokens, or real session cookies;
  - no owner email and no local user paths;
  - the password strings in `server/test/` are throwaway fixtures, used only against `trace_test`.
- No logs, database dumps, backups, PDFs, build output, `node_modules` or generated Prisma client are included. The largest files are the two lockfiles (100 kB and 140 kB); the whole commit is about 0.8 MB.
- Real data stays in PostgreSQL and is never in the repository.
- Git has no global `user.name` / `user.email` yet. Set them before committing. The email becomes public, so a GitHub "noreply" address is recommended.

**Checks after the changes**: 67/67 backend tests with the test database, 21/21 without, lint clean, production build OK.

**Licence**: the owner chose MIT. `LICENSE` is the standard MIT text with the line `Copyright (c) 2026 Aminebenyahia969`, the holder the owner gave. The README licence section and both `package.json` files say MIT.

**Waiting for the owner before Phase 8**: screenshots (optional for the first commit), set the Git identity, and approve the initial commit.

### Phase 6: testing and quality assurance (done, 2026-12-11)

All destructive and integration testing ran against `trace_test` through a separate test backend (port 5055) and test front end (port 5174), using throwaway accounts with random passwords. The real `trace` database was only read, to confirm it was unchanged.

**Automated tests**: 67/67 pass with the test database (58 existing plus 9 new); 21/21 pass without a database. The new `server/test/regression.test.js` covers:
- session cookie flags (HttpOnly, SameSite=Lax), and no session token, password hash or session hash in any response;
- SQL-injection strings in every search and filter parameter (treated as plain text; row counts unchanged);
- malformed, traversal-style and unknown IDs on every `:id` route (404, never 500);
- mass assignment (`ownerId`, `id`, `role`, `target` in request bodies are ignored);
- stored XSS payloads (returned as JSON with `nosniff`; PDF still generated, served as an attachment);
- body limit (413), malformed JSON (400, no stack trace), page-size clamping, name length;
- cross-origin POST, logout and admin changes refused (403, session survives);
- forged and logged-out cookies rejected.

**Live end-to-end workflow** (real lookups of example.com, 39 checks, all passed): register three users, logout (old session rejected), wrong-password login refused, login, create an investigation (all 5 modules succeeded), reopen from history, download the PDF (valid `%PDF`, attachment), save and reopen a map layout. A second user got 404 on all 7 routes for someone else's investigation, run, report and layout, and an empty dashboard. A regular user got 403 on every admin endpoint and anonymous requests got 401. A user promoted to ADMIN had access immediately, could view other users' data read-only (403 `READ_ONLY` on writes), could deactivate a user (that user's session revoked, sign-in refused) and reactivate them, and could not change their own role.

**Restart persistence** (7 checks, all passed): after the test backend restarted, the session, investigation, run with all module results, map layout and PDF were still available, the revoked session stayed revoked, and isolation still held for a newly registered user.

**Browser checks** (test front end): registration (mismatched-password validation, successful sign-up), the regular user's sidebar has no admin items, `/admin/users` shows "Access denied", invalid-target validation, an HTML payload as an investigation name shown as text (no element created), live progress until completion, all seven result tabs, map node drag saved to the server and kept after reload, PDF download from Reports, the Settings account section, sign out through the account menu, protected-page redirect, wrong-password message, sign in returning to the requested page, dashboard and combined map with data, the admin overview, user management, the read-only owner banner (no Run again, Delete or rename), and deactivate/reactivate through the confirmation dialog. No JavaScript errors in the console (only expected 401s while signed out). Requests shown as aborted are React development-mode double-mount cancellations.

**Security checks**: registration rate limiting was observed live (429 after repeated sign-ups from one address). The test-suite output and backend logs contain no connection strings, cookies, password hashes or test passwords. `npm audit`: client 0; server production dependencies 0; 2 moderate findings remain in a dev-only tool (`nodemon` → `minimatch`), accepted. Every declared dependency is used.

**Bugs found and fixed**
1. *Data-safety risk in the test suite*: `persistence.test.js` empties every table of the database named by `TEST_DATABASE_URL`, with no check. A misconfigured variable could have wiped real data. It now refuses to run when `TEST_DATABASE_URL` equals `DATABASE_URL`, or when the database name does not contain "test". Verified with a non-connecting URL; the real database was never targeted.
2. *WHOIS domain status* listed ICANN reference URLs and duplicate codes in one long string; it now shows de-duplicated status chips (front end; checked by lint and build only).

No security vulnerabilities were found in the application code.

**Remaining limitations**
- Unused template files `client/src/App.css`, `client/src/assets/*` and `client/public/icons.svg` are to be removed in Phase 7.
- The README test counts are out of date (Phase 7).
- `persistence.test.js` empties `trace_test` by design, so test fixtures there do not survive a suite run.
- Rate-limit and lockout counters are in memory: they reset on restart and are not shared between instances.
- The Content-Security-Policy is set on API responses. A production host for the built front end would need its own CSP; there is no deployment.
- WHOIS data for IANA-reserved domains (such as example.com) is sparse; that comes from the registry, not a bug.

**Readiness**: TRACE is functionally ready for GitHub publication once the Phase 7 clean-up and documentation are done.

### Phase 5: UI/UX polish (done, 2026-12-11)

Front-end only. No API, database, authentication or authorization code changed, and no data was modified.

- **Design system** (`client/src/index.css`): Tailwind `@theme` tokens for surfaces (`canvas`, `surface`, `surface-raised`, `sidebar`), system font stacks (no web-font download), fade/rise animations, focus-visible outlines, thin scrollbars and `prefers-reduced-motion` support. Hard-coded hex backgrounds were replaced with the tokens across 24 components.
- **Primitives**: `Panel` draws no frame inside a page that already frames it (`PanelFlushContext`), so cards no longer sit three deep. Accent colour is limited to the icon chip. `Field` formats ISO and certificate dates, numbers get thousands separators, and missing values read "Not available". New `ExpiryBadge` and `CountChip` components.
- **Layout**: sticky header with a breadcrumb and an account menu (name, role, email, account details, sign out). The sidebar footer no longer overlaps the menu on short screens. Each page has an eyebrow, a title and a description.
- **Dashboard**: the stat cards link to their pages, there is a runs-by-status strip, the activity chart shows total and failed runs, technology bars, a getting-started guide for an empty workspace, and loading placeholders. "New investigation" focuses the search box. Recent investigations show type, run count and time, plus quick map and PDF buttons.
- **Investigation results**: the section tabs stay at the top while scrolling and show result counts. DNS is grouped by record type, MX is a priority table and TXT records get the full width. WHOIS and SSL show an expiry countdown (green, amber at 30 days or less, red when expired). Technical values use a monospace font. The subdomain list is compact, can be sorted A–Z and renders in pages (Show more / Show all), so a 3,471-host result stays responsive. Accent colours are unified.
- **Intelligence Map**: an asset search highlights matches and centres the map on one (Enter). Keyboard: + and − zoom, F fits the view, Esc clears the selection. Button zoom and fit animate, there is a zoom percentage and an all-labels toggle, and the map height adapts to the screen. Saved layouts and read-only admin mode are unchanged.
- **Settings**: a new Account section (`/settings#account`) shows name, email, role, member since, last sign-in and session expiry. The storage figures are labelled as the user's own.
- **Reports, sign-in, admin**: report rows are labelled for accessibility and targets use a monospace font. Sign-in and register have a show/hide password toggle and a quieter background. The admin pages carry an Administration eyebrow and breadcrumb, and admin navigation is still shown only to administrators.
- **Responsive**: checked at 375 px (mobile), 768 px (tablet), 1024–1280 px and wide desktop. No page scrolls sideways.

Results: client lint clean; production build OK (420 kB JS, 123 kB gzip); backend tests 58/58 against `trace_test`. Screens were checked in a browser against the test database only.

Remaining (minor): the map has no minimap; very large DNS TXT sets scroll inside their card; the README test counts are outdated and will be fixed in Phase 7.

### Phase 4: final security and ownership review (done, 2026-12-11)

I reviewed the whole backend and the security-relevant frontend code. No working features were rebuilt and no data was changed in the real `trace` database.

**Reviewed and confirmed sound:**
- **Authentication and sessions:**
  - Argon2id, with timing-safe comparison and a dummy hash for unknown emails.
  - 256-bit session tokens stored only as SHA-256 hashes. HttpOnly + SameSite=Lax cookies, Secure + `__Host-` prefix in production.
  - Absolute and idle expiry; expired sessions are purged. Session fixation is prevented on login.
  - Disabled users are rejected on every request, and deactivation deletes their sessions.
  - Generic login errors; per-IP and per-account limits.
- **Authorization:**
  - Roles are read from the database on every request; registration ignores any submitted role.
  - `/api/admin/*` sits behind `requireRole('ADMIN')`. No self-change; the last active admin is protected.
- **Ownership:**
  - All routes that use an investigation ID or a run ID go through `assertAccess`: detail, rename, delete, runs, run detail, cancel, verification, PDF report, graph and map layout.
  - The run graph is restricted to runs of the checked investigation.
  - The dashboard and combined map are filtered by owner, and requested IDs are intersected with the caller's own records.
  - Other users' records return 404; administrators can view them but not change them.
- **API surface:** every endpoint except `/api/health` and `/api/auth/*` needs a session. State-changing requests pass the Origin/Referer check. CORS uses an allowlist with credentials. JSON bodies are capped at 100 kB. Unknown routes return JSON 404, and stack traces are never sent to clients.
- **Outbound requests (SSRF):** connections to investigated hosts resolve to public IPs only and are pinned to the validated address, redirects included. Private, loopback, link-local, metadata, CGNAT and embedded-IPv4 IPv6 ranges are blocked.
- **Injection and XSS:** all queries use Prisma with parameters; the only raw SQL is the fixed health check `SELECT 1`. No `dangerouslySetInnerHTML`, `eval` or data-driven `href`s in the frontend. The PDF filename is sanitized.
- **Database:** 3 migrations, applied to `trace` and `trace_test`, with no schema drift (checked with `prisma migrate diff`).
  - Integrity queries found no orphaned runs, no missing owners, no stuck runs, no non-lowercase emails, and exactly 1 active admin.
  - Foreign keys cascade from runs to their data. `Investigation.ownerId` is `SET NULL`, so deleting a user would never delete investigations.

**Fixed:**
1. **Dependency vulnerability (high):** `effect` ≤3.22.0 (ReDoS), pulled in by the Prisma CLI. npm's own fix was a downgrade to Prisma 6. Instead, `overrides.effect = ^3.22.6` in `server/package.json`. Prisma validate, generate and migrate status were checked afterwards.
2. **Secrets in logs:** database or driver error messages are now passed through `redactSecrets()` before logging (unhandled errors, startup database check, run and verification failures). This guarantees a connection string can never reach the console.
3. **HSTS:** `Strict-Transport-Security` is sent when running over HTTPS (`NODE_ENV=production` or `COOKIE_SECURE=true`).
4. **Session hygiene:** registering while signed in now ends the previously presented session, the same as login.

**Tests:** 58/58 with `trace_test` (new: registration session cleanup, log redaction, HSTS), 21/21 without a database. Frontend lint and production build pass. Client `npm audit`: 0.

**Accepted risks and notes:**
- **nodemon:** `npm audit` reports 2 moderate findings in `minimatch`, via `nodemon`. It's development-only (`npm run dev`) and never handles requests; npm's suggested fix is a nodemon downgrade.
- **Registration reveals existing emails:** registering with an email that's already taken returns 409. This is standard and limited to 5 registrations per hour per IP.
- **Account lockout:** 5 failed logins lock that account for 15 minutes. That's protection against password guessing, but someone could deliberately lock a known account.
- **Single-instance limiters:** rate limits and lockouts are kept in memory for one server instance. They would need a shared store if TRACE ever runs on several instances.
- **Behind a reverse proxy:** set `TRUST_PROXY` and include the public origin in `CORS_ORIGINS`.
- **No password change or reset yet:** there is no self-service password change or reset. Administrators can deactivate accounts but can't set passwords. This is a candidate for a later release.

### Phase 3: roles, administration and data isolation (done)

- **Roles:** `ADMIN` and `USER`, read from the database on every request. Registration always creates `USER`. Only `/api/admin/*` changes roles or status; it requires `ADMIN`. Administrators cannot change their own account there, and the last active administrator can't be demoted or deactivated (checked in a serializable transaction).
- **Ownership:** migration `20261211180000_ownership` adds a nullable `Investigation.ownerId` (index plus foreign key, `ON DELETE SET NULL`). It only adds; no data was changed. New investigations always get the creator as owner.
- **Access rules (`server/lib/access.js`):**
  - Owners have full access to their own data.
  - Administrators have **read-only** access to everything, for oversight: detail, runs, maps and PDF reports. Edits return 403 `READ_ONLY`.
  - Everyone else gets **404**, so other users' records are never confirmed to exist.
  - These rules are applied to investigation detail, rename, delete, new run, graph, map layout save and reset, run detail, cancel, verification start and cancel, the PDF report, dashboard `/api/stats` and the combined map `/api/graph`. Requested IDs are intersected with the caller's own records.
- **Existing records:** the existing investigations in `trace` were assigned to the owner's admin account with `npm run admin:create` (all runs, findings, assets and map layouts preserved). `npm run admin:create` offers to assign unowned investigations to the administrator. It only fills empty `ownerId` values and never changes an owned record.
- **Admin setup:** `npm run admin:create` runs only on the server (it needs shell access and `server/.env`). It promotes an existing account (recommended; the script never handles your password) or creates one with a hidden prompt. If active administrators already exist, the email must be typed twice. Role changes made from the website are logged to the server console with user IDs.
- **Admin API:** `GET /api/admin/stats`, `GET /api/admin/users` (search, role and status filters), `PATCH /api/admin/users/:id` (`role` and/or `status` only; deactivation ends all of that user's sessions), and `GET /api/admin/investigations` (all owners, read-only, filterable by "no owner"). Rate-limited like the rest of the API.
- **Frontend:**
  - The sidebar's **Administration** section is shown only to admins.
  - *Admin Overview* shows user totals, active and deactivated accounts, total investigations, newest accounts, a notice about unowned records and a table of all investigations.
  - *User Management* has search and filters, grant or remove admin, and deactivate or reactivate, each with a confirmation dialog.
  - Non-admins get an "Access denied" panel.
  - An administrator viewing someone else's investigation sees a read-only banner, and edit, run, delete, verify and layout-save are hidden.
- **Tests:** 55/55 with `trace_test` (12 new authorization tests), 19/19 without a database. Lint and build pass. In the browser, against `trace_test` on separate ports:
  - A user sees no admin navigation and gets "access denied" on admin pages.
  - The admin overview and user list work.
  - Deactivating and reactivating an account works, with confirmation.
  - The read-only investigation view works.
- **Dev convenience:** `client/vite.config.js` reads `VITE_PROXY_TARGET` (default `http://127.0.0.1:5000`).

### Phase 2: authentication (done)

- **Passwords:** Argon2id via Node's built-in `crypto.argon2` (m=19 MiB, t=2, p=1; PHC strings, transparent rehash). Policy: 10–128 characters, rejects common passwords, a repeated single character, and the user's name or email name.
- **Sessions:** PostgreSQL table `Session`. The cookie carries a random 256-bit token; only its SHA-256 hash is stored. HttpOnly, SameSite=Lax, Path=/; Secure plus the `__Host-` prefix in production. 7-day absolute lifetime, 24-hour idle timeout, expired sessions purged hourly. Logging in replaces any session the client sent (session fixation). Logout deletes the session.
- **API:** `POST /api/auth/register` (always role USER; any `role`/`status` in the body is ignored), `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`.
- **Abuse protection:** login limited to 10 per 15 min per IP; 5 failures per account per 15 min cause a temporary lock; registration limited to 5 per hour per IP. Logins give one generic error and always run one Argon2 verification, so they don't reveal whether an account exists. Every state-changing `/api` request passes an Origin/Referer check (CSRF). Request bodies are validated by type.
- **Protected routes:** everything except `/api/health` and `/api/auth/*` returns 401 without a valid session, including the stateless `/api/investigate/*`. The frontend has `/login` and `/register` pages and a route guard; when a session expires, the next request returns to sign-in with a message.
- **Private admin setup (for Phase 3):** `npm run admin:create` asks for input with hidden prompts, creates an ADMIN or promotes an existing account after confirmation. The website can never create administrators.
- **Migration** `20261211120000_auth` only adds `User` and `Session`. Applied to `trace` and `trace_test`; existing investigations were preserved.
- **Tests:** 43/43 with `trace_test` (13 auth, 2 password, 14 persistence, 14 others), 19/19 without a database. Lint and build pass. In the browser: registration, mismatch validation, wrong password, sign-in redirect, sign-out, expired session and mobile layout.
- Until Phase 4, every signed-in user still sees all investigations. Ownership comes in Phase 4.

### Phase 1 audit findings

- Baseline: 30/30 backend tests on `trace_test`, lint and build clean, Prisma schema matches the database (no drift).
- Not a git repository yet. `.env` is covered by the root and server `.gitignore` files.
- No authentication: every endpoint is public, and runs, reports and graphs are reachable by ID alone. Phases 2–4 address this.
- `/api/stats` and `/api/graph` aggregate across all data and must become per-user.
- The stateless `/api/investigate/*` endpoints are no longer used by the frontend but are still public.
- Placeholder UI: the header shows a fixed "Administrator / Personal Workspace" label and a bell button that does nothing.
- Unused template files: `client/src/App.css`, `client/src/assets/{hero.png,react.svg,vite.svg}`, `client/public/icons.svg`, `client/README.md` (Vite template), an empty `client/.vscode/settings.json`.
- Package metadata: `server` has `main: index.js` (missing file), an empty description and `ISC` licence; `client` is version 0.0.0.
- `npm audit`: 3 high findings in `effect`, pulled in through the Prisma CLI tooling (`@prisma/config`). Client: 0.
- Existing investigations have no owner. The ownership migration must assign them to the first administrator without deleting anything.
- No CSRF protection is needed today. Cookie sessions will need SameSite cookies plus an Origin check.
- The PDF layout has only been checked automatically, not visually.

## Phase overview

| Phase | Scope | Status |
|---|---|---|
| 0 | Security fixes, cleanup | Done |
| 1 | Modular backend/frontend, module stabilization | Done |
| 2 | Intelligence Map | Done (now built and stored on the server) |
| 3 | PostgreSQL + Prisma persistence, migrations | Done; running on local PostgreSQL 17.12 |
| 4 | Investigation management: create, rename, delete, history, search, pagination, multiple runs | Done |
| 5 | Workspace `/investigations/:id`: overview, category sections, run selector, live progress, persisted map layout | Done |
| 6 | PDF reports (`GET /api/runs/:runId/report.pdf`, pdfkit) | Done |
| 7 | Dashboard from `/api/stats`: totals, 14-day activity, top technologies, recent investigations | Done |
| 8 | Settings (database status), loading/empty/error states, confirmation dialogs, mobile layouts | Done |
| 9 | Testing | Done: 30/30 backend tests on real PostgreSQL (`trace_test`), lint and build, browser end-to-end on the dev and production builds, save/restart/reload check on `trace` |
| 10 | Deployment: Express serves `client/dist` (CSP, SPA fallback), `prisma migrate deploy`, env docs, README | Done |

## Local setup (done on this PC, 2026-12-11)

- PostgreSQL 17.12 installed as the Windows service `postgresql-x64-17` on port 5432.
- `npm run db:configure` created the `trace` role and the `trace` and `trace_test` databases, and wrote `server/.env` (git-ignored). The passwords were entered privately.
- Migrations are applied to both databases. `node --env-file=.env --test --test-concurrency=1 test/` in `server/` runs all 67 tests (`npm test` alone runs the 21 that need no database).

## Next step

Phase 8: `git init`, then a clean initial commit once the owner has reviewed the Phase 7 results. No GitHub repository is created and nothing is pushed without approval.

## Architecture

- `server/`: Express 5 (ES modules), Node >= 24.
  - `app.js` holds middleware, rate limits, routes and production static serving.
  - `server.js` starts the listener, recovers interrupted runs at startup and shuts down gracefully.
  - `routes/investigate.js` holds the stateless lookups (`/api/investigate/*`, unchanged).
  - `routes/investigations.js`, `routes/runs.js` and `routes/workspace.js` hold the persistent API.
  - `services/runService.js` is the in-process run engine: queue, `MAX_CONCURRENT_RUNS`, cancel via AbortController, verification in batches of 100.
  - `services/moduleRunners.js`: one runner per module.
  - `services/graphService.js` builds, stores and merges the map graph.
  - `services/reportService.js` produces the PDF.
  - `prisma/schema.prisma` defines Investigation, InvestigationRun, ModuleResult, VerificationRun, Asset, Relationship and MapLayout. Migration: `20261211000000_init`.
  - The Prisma client is generated to `server/generated/prisma`, which is git-ignored; `postinstall` runs `prisma generate`. Node imports the generated TypeScript directly.
- `client/`: React 19, Vite, Tailwind 4, react-router 7.
  - `hooks/useApi.js` handles fetching and polling.
  - Pages: Dashboard, Investigations (history), InvestigationWorkspace, Map (combined or per investigation), Reports, Settings.
  - Browser-only preferences (`maxVerifyHosts`, `mapSubdomainLimit`) live in localStorage.

## API

The full, current API reference is in [docs/API.md](docs/API.md).

## Known limitations

- Single-instance design: jobs and rate limits are held in memory.
- Open registration: anyone who can reach TRACE can create a USER account. Keep it on a trusted network, or behind a proxy with access control.
- No password change or reset, no email verification and no multi-factor authentication yet.
- See the README for the full list.
