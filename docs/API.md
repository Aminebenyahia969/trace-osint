# TRACE API reference

Base path: `/api`. All requests and responses are JSON, except the PDF report.

## Conventions

- **Authentication**: a session cookie (`trace_session`, or `__Host-trace_session` in production) is set by register and login. Browsers send it automatically; for scripts, keep the cookie between requests. Everything except `/api/health` and the public `/api/auth/*` endpoints needs a signed-in user.
- **CSRF**: `POST`, `PUT`, `PATCH` and `DELETE` requests must carry an `Origin` header listed in `CORS_ORIGINS`. Otherwise they get `403 BAD_ORIGIN`.
- **Body limit**: 100 kB. Larger bodies get `413`; malformed JSON gets `400`.
- **IDs** are UUIDs. A malformed ID is treated as not found (`404`).
- **Errors** have the shape `{ "success": false, "error": "Human-readable message", "code": "OPTIONAL_CODE" }`, and never contain stack traces.
- **Rate limits** answer `429` with a retry time in the message (limits are listed in the README).

### Access rules for saved data

| Caller | Own investigations | Someone else's investigations |
|---|---|---|
| USER | Full access | `404 NOT_FOUND`, as if it did not exist |
| ADMIN | Full access | Read-only. Writes return `403 READ_ONLY` |

These rules apply to investigations, runs, map graphs, map layouts, verification and PDF reports.

### Common status codes

| Status | Code | Meaning |
|---|---|---|
| 400 | (varies) | Invalid input; `field` may name the offending field |
| 401 | `UNAUTHENTICATED` | Not signed in, or the session expired or was revoked |
| 403 | `FORBIDDEN` | Signed in, but the role is not allowed (e.g. a USER calling `/api/admin`) |
| 403 | `READ_ONLY` | An administrator tried to change another user's data |
| 403 | `BAD_ORIGIN` | Cross-site request blocked |
| 404 | `NOT_FOUND` | Missing, or not visible to you |
| 409 | (varies) | Conflict, e.g. a run is already active |
| 429 | (none) | Rate limit reached |
| 503 | (none) | Database not configured or unreachable |

## System

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/health` | none | `{status, service, version, database: {configured, connected}}`. `503` if the database is unreachable |
| GET | `/api/config` | user | Version, verification limits, whether a database is configured. Never contains secret values |

## Authentication: `/api/auth`

| Method | Path | Body | Description |
|---|---|---|---|
| POST | `/api/auth/register` | `{name, email, password}` | Creates a **USER** account and signs it in (`201`). Any `role` or `status` in the body is ignored. `409` if the email exists. Rate limited per IP |
| POST | `/api/auth/login` | `{email, password}` | Signs in and sets the session cookie. Errors are generic (`401`), so they don't reveal whether an account exists. Rate limited per IP and per account |
| POST | `/api/auth/logout` | none | Deletes the session on the server and clears the cookie |
| GET | `/api/auth/me` | none | The current user `{id, name, email, role, status, ...}` and the session expiry |

The password must be 10 to 128 characters and must not contain your name or the part of your
email before the `@`. Session tokens are never returned in response bodies.

## Investigations: `/api/investigations`

| Method | Path | Description |
|---|---|---|
| GET | `/api/investigations?q=&type=&page=&pageSize=` | Your investigations, newest first. `q` searches name and target; `type` is `domain` or `ip`; `pageSize` is 1 to 100 (default 20) |
| POST | `/api/investigations` | Body `{target, name?}`. Creates an investigation and starts its first run (`201`). `target` is a public domain name or IP address |
| GET | `/api/investigations/:id` | Detail with all runs. The response includes `access`: `"owner"`, or `"admin"` for an administrator viewing someone else's investigation (read-only, with an `owner` field) |
| PATCH | `/api/investigations/:id` | Body `{name}`. Rename |
| DELETE | `/api/investigations/:id` | Delete with all runs, assets and the map layout. `409` while a run is active |
| POST | `/api/investigations/:id/runs` | Start a new run (`201`). `409` if one is already queued or running |
| GET | `/api/investigations/:id/graph?runId=&subdomainLimit=` | Map graph (nodes and edges) of the latest finished run, or of `runId`, plus saved node positions |
| PUT | `/api/investigations/:id/map-layout` | Body `{positions: {nodeId: {x, y}}}`. Save node positions |
| DELETE | `/api/investigations/:id/map-layout` | Reset to the automatic layout |

## Runs: `/api/runs`

| Method | Path | Description |
|---|---|---|
| GET | `/api/runs/:runId` | Run status with every module result and the verification state. The UI polls this every 1.5 s while a run is active |
| POST | `/api/runs/:runId/cancel` | Cancel a queued or running run |
| GET | `/api/runs/:runId/report.pdf` | PDF report, sent as an attachment. `409` while the run is still active |
| POST | `/api/runs/:runId/verification` | Body `{authorizationConfirmed: true, limit?}`. Actively checks the stored subdomains of this run. **Sends traffic to the target**; refused without the confirmation. Rate limited |
| POST | `/api/runs/:runId/verification/cancel` | Stop a running verification |

Run statuses: `queued`, `running`, `completed`, `failed`, `cancelled`.
Module statuses: `pending`, `running`, `success`, `error`, `cancelled`, `skipped`.

## Workspace

| Method | Path | Description |
|---|---|---|
| GET | `/api/stats` | Dashboard data for your own investigations: totals, 14-day activity, run outcomes, top technologies, recent investigations |
| GET | `/api/graph?investigationIds=id1,id2&subdomainLimit=` | Combined map of the latest finished runs of the given investigations (all of yours if omitted) |

## Administration: `/api/admin` (ADMIN only)

Every endpoint returns `403 FORBIDDEN` for USER accounts and `401` without a session. The role
is read from the database on every request.

| Method | Path | Description |
|---|---|---|
| GET | `/api/admin/stats` | Platform totals (users total/active/disabled/admins/new in 30 days, investigations, unassigned investigations, runs) and recent sign-ups |
| GET | `/api/admin/users?q=&role=&status=&page=` | Users, 25 per page. `role` is `admin` or `user`; `status` is `active` or `disabled`. Password hashes are never included |
| PATCH | `/api/admin/users/:id` | Body `{role?: "admin" \| "user", status?: "active" \| "disabled"}`. Other fields give `400 BAD_FIELD`. Disabling signs the user out everywhere. You cannot change your own account (`403 SELF_CHANGE`), and the last active administrator cannot be demoted or disabled (`409 LAST_ADMIN`) |
| GET | `/api/admin/investigations?q=&owner=&page=` | Every user's investigations with their owner, for read-only oversight |

Administrator changes are logged on the server console with user IDs only (no names, emails or secrets).

## Stateless lookups: `/api/investigate`

Single-module lookups that are not saved. They need a signed-in user and are rate limited.

| Method | Path |
|---|---|
| GET | `/api/investigate/domain/:domain` (DNS) |
| GET | `/api/investigate/whois/:domain` |
| GET | `/api/investigate/ssl/:domain` |
| GET | `/api/investigate/subdomains/:domain` |
| GET | `/api/investigate/technologies/:domain` |
| GET | `/api/investigate/ip/:ip` |
| POST | `/api/investigate/verify-subdomains` with body `{domain, subdomains, authorizationConfirmed: true}` |

## Example (PowerShell)

```powershell
$base = "http://localhost:5000"
$s = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$headers = @{ Origin = "http://localhost:5173" }
$cred = Get-Credential -Message "TRACE account"   # prompts; nothing is stored

$body = @{ email = $cred.UserName; password = $cred.GetNetworkCredential().Password } | ConvertTo-Json
Invoke-RestMethod "$base/api/auth/login" -Method Post -Body $body -ContentType "application/json" -Headers $headers -WebSession $s

Invoke-RestMethod "$base/api/investigations" -WebSession $s
```
