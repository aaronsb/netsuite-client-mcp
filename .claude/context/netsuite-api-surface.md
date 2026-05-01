# NetSuite UI API surface (observed)

Captured 2026-04-22 by inspecting the live Weekly Timesheet page with chrome-devtools-mcp.

## Internal JSON-RPC: `/app/common/scripting/nlapijsonhandler.nl`

Undocumented. Used by the NetSuite UI for dynamic data fetches. Not a public API.

**Invocation:**
- POST body: `jrid={seq}&jrmethod={Object}.{method}&jrparams={url-encoded-json-array}`
- OR GET: `?jrr=T&jrid={seq}&jrmethod={Object}.{method}`
- Required header: `nsxmlhttprequest: NSXMLHttpRequest`

**Methods observed:**
- `remoteObject.getContext` → `{country, role, companyLongName, roleid, rolecenter, version, subsidiary, environment, contexttypes, name, context, company, location, department, user, email}`
- `remoteObject.getPreferences` → huge flat object of all account preferences (18KB+)

**Useful for:** reading user/company context, preferences, probably autocomplete lookups. Haven't seen write methods — sublist adds may go through form machinery rather than RPC.

## Session keepalive / CSRF: `/session-status.json`

**Simple GET.** Response:
```json
{
  "at": 43142,        // absolute session seconds remaining (~12h typical)
  "it": 10790,        // idle seconds remaining (~3h typical — NOT 5min as user originally suspected)
  "rs": [{"c":"1234567","e":99999,"r":2000,"a":true}],  // role stack (company / employee / role ids)
  "un": false,        // true = unauthenticated
  "ct": "..."         // fresh CSRF token — matches the `_csrf` hidden field in forms
}
```

**This is the cheap way to:**
- Verify auth (`un === false`)
- Refresh the CSRF token without scraping HTML
- See the active role stack

## Weekly Timesheet form

**URL:** `/app/accounting/transactions/time/weeklytimebill.nl`
- Auto-redirects to `?id={weekTimesheetId}&e=T&whence=` for the current week's existing timesheet
- `e=T` = edit mode

**Form:**
- Method: POST (application/x-www-form-urlencoded)
- Action: same URL
- ~212 inputs, most hidden
- CSRF field: `_csrf` (same value as session-status.json `ct`)
- Key identity: `employee={employee_id}, type=timesheet, id={timesheet_id}, trandate=4/20/2026`
- Submit buttons: `savesubmit` (Submit), `submitter` (Save), `submitnew` (Save & New)

**Sublist (the grid):** rows use repeating field names with line indices (NetSuite sublist convention — `timeitem{N}_{fieldname}`) plus machine-state fields. Not JSON; needs reverse-engineering per-field to POST directly.

**Columns visible on this user's form (this week):**
Customer:Project, Case/Task/Event, Service Item, Billable, Price Level, Rate, Lock This Rate, Memo, Rejection Note, **Tempo Worklog ID, Jira Account Key** (custom — Tempo/Jira integration in place), Billing Class, Department, Market Segment, Employee Team, Tempo Cloud Worklog ID, then MON/TUE/WED/THU/FRI/SAT/SUN + TOTAL.

## Bot/WAF fingerprint to respect

Observed cookies: `_abck`, `bm_sz` → **Akamai Bot Manager is in front of NetSuite.** Any non-browser HTTP client (curl, raw fetch) risks being challenged or blocked. Playwright-driven access passes the Akamai checks trivially because it IS a real browser. This is the single biggest reason to prefer Playwright over raw HTTP for write operations.

## Architectural implication

Hybrid design:
- **Login:** Playwright (Okta + MFA — unskippable)
- **Auth/CSRF check:** plain `fetch` to `/session-status.json` using cookies copied from the Playwright profile — cheap, fast, no browser needed
- **Reads (context, preferences, autocomplete):** could use `nlapijsonhandler.nl` from plain `fetch` but Akamai risk applies; safer to do inside the Playwright context
- **Writes (timesheet submit):** Playwright driving the grid. Skip raw form POST until/unless Playwright proves too slow; then attempt form POST with Akamai cookie forwarding as an optimization.
