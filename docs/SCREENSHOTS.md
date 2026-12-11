# Screenshots to capture

The README has a screenshots section that is commented out until these files exist. Capture
them yourself from your running TRACE. No screenshot in this repository is generated or mocked.

Save each as PNG in `docs/screenshots/` with the file name below, then remove the `<!--` and `-->`
around the image list in the README.

## Before capturing: privacy checklist

Screenshots become public. Use a **demo account and public demo targets**, not your real account
or real investigations.

- Register a demo account such as "Demo Analyst" / `demo@example.com`, so your real name and email do not appear in the header, account menu or user list.
- For the admin screenshots, use a demo administrator and a few demo users. Hide or crop real email addresses.
- Investigate well-known public domains that are fine to show, e.g. `github.com`, `cloudflare.com`, `wikipedia.org`. Do not show targets from your real investigations.
- Close other browser tabs and crop out the address bar, bookmarks and taskbar.
- Use a desktop window about 1440×900 at 100% zoom, for crisp images.

## List

| # | File | Page (URL) | What to show |
|---|---|---|---|
| 1 | `dashboard.png` | Dashboard (`/`) | Stat cards, 14-day activity chart, run outcomes, top technologies and recent investigations, with 3–5 demo investigations so the charts have data |
| 2 | `investigation-results.png` | An investigation (`/investigations/<id>`) | Overview tab of a completed run of e.g. `github.com`: module status, key findings and the tab bar with counts. Optional extra: `investigation-dns.png` showing the DNS or Subdomains tab |
| 3 | `intelligence-map.png` | The **Map** tab of an investigation (`/investigations/<id>`), or the combined Map page (`/map`) | The graph spread out and readable, labels on, one node selected so the details panel is visible |
| 4 | `pdf-report.png` | Reports (`/reports`), then open the downloaded PDF | First page of the PDF report in a PDF viewer (cover, summary and findings). Do not commit the PDF itself |
| 5 | `admin-overview.png` | Administration → Admin Overview (`/admin`) | Platform statistics and recent sign-ups, demo users only |
| 6 | `user-management.png` | Administration → User Management (`/admin/users`) | User list with role and status badges and the filter bar, demo users only. Optional: the deactivate confirmation dialog |

Optional extras: `login.png` (sign-in page) and `mobile.png` (dashboard at phone width, using the
browser's device toolbar).
