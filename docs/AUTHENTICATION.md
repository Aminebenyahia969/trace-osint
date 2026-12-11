# Authentication, roles and administrator setup

## Accounts

- Anyone who can reach TRACE can register at `/register` with a name, email and password.
- Every account created on the website gets the **USER** role. The API ignores any `role`, `status` or `isAdmin` field sent during registration.
- Passwords must be 10 to 128 characters and must not contain your name or the part of your email before the `@`.
- Passwords are hashed with **Argon2id** (Node's built-in `crypto.argon2`, random salt per password). Hashes are never returned by any endpoint.
- Emails are stored in lower case and are unique.

## Roles

| Capability | USER | ADMIN |
|---|---|---|
| Create, run, rename and delete own investigations | Yes | Yes |
| Own dashboard, maps and PDF reports | Yes | Yes |
| See other users' investigations | No (`404`) | Read-only |
| Change other users' investigations | No | No (`403 READ_ONLY`) |
| Admin Overview and User Management | No (`403`) | Yes |
| Change roles, deactivate or reactivate accounts | No | Yes, except their own account |

The role and status are loaded from the database on **every request**. Changing a role takes
effect immediately, and deactivating an account deletes all of its sessions at once.
TRACE always keeps at least one active administrator: the last one cannot be demoted or disabled.

## Sessions

- Signing in creates a random 256-bit token. The browser receives it in an **HttpOnly** cookie, so JavaScript cannot read it. The database stores only its SHA-256 hash, which means a database leak does not expose usable sessions.
- The cookie is `SameSite=Lax`. In production (`NODE_ENV=production`) it is also `Secure` and named `__Host-trace_session`, which binds it to the exact host over HTTPS.
- Sessions end after **7 days** (`SESSION_TTL_HOURS`), or after **24 hours** without activity (`SESSION_IDLE_HOURS`).
- Signing out deletes the session on the server, so a copied cookie stops working.
- State-changing requests must come from an allowed origin (`CORS_ORIGINS`), which protects against CSRF.

## Brute-force protection

| Limit | Default | Variable |
|---|---|---|
| Login attempts per IP | 10 per 15 min | `LOGIN_RATE_LIMIT_PER_15_MIN` |
| Failed logins per account (temporary lock) | 5 per 15 min | `LOGIN_FAILURES_PER_ACCOUNT` |
| Registrations per IP | 5 per hour | `REGISTER_RATE_LIMIT_PER_HOUR` |

Login failures always return the same generic message, so they don't reveal whether an email is
registered. The counters are held in memory and reset when the server restarts.

## Creating the first administrator

The website and the API can **never** create administrators. Administrator setup needs shell
access to the server machine and the database credentials in `server/.env`, and that is the
security boundary.

**Recommended: promote your own account.** This way the script never handles your password.

1. Start TRACE and register your account on the website.
2. On the server machine, run:

   ```powershell
   cd server
   npm run admin:create
   ```

3. Enter the email you registered with and confirm the promotion.
4. If investigations exist that were created before accounts existed, the script offers to assign them to you. Investigations that already have an owner are never changed.
5. Sign out and back in. *Administration* (Admin Overview, User Management) appears in the sidebar.

**Alternative: create a new administrator account.** Enter an email that is not registered yet;
the script then asks for a display name and a password (hidden input, typed twice).

**Adding more administrators.** Either run the script again (when administrators already exist,
it asks you to type the email twice), or promote a user on the *User Management* page.

## Managing users (website)

*Administration → User Management* lets administrators:

- search by name or email, and filter by role and status;
- promote a user to ADMIN, or demote an ADMIN to USER;
- deactivate an account, which signs it out everywhere and blocks login, and reactivate it.

Each change asks for confirmation and is logged on the server console with user IDs only.

## Recovering access

- **Forgot your password**: there is no reset flow yet. Register a new account and ask an administrator to promote it if needed. If you were the only administrator, run `npm run admin:create` on the server with a new email to create a new administrator, then deactivate the old account. Your old account's investigations stay with the old account.
- **The only administrator was locked out by rate limiting**: wait 15 minutes, or restart the backend (the counters are in memory).
