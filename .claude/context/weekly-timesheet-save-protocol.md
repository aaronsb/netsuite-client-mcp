# Weekly Timesheet save protocol (reverse-engineered 2026-04-22)

Captured a real Save (not Submit) of a 1-hour row on Wed 4/22 of week-of 4/20/2026.

> All internal ids below (account, employee, role, customer, task, item,
> timesheet, etc.) are **placeholder/example values**. Real ids live in the
> runtime config / server state and should never be committed back into this
> document.

## Endpoint

`POST /app/accounting/transactions/time/weeklytimebill.nl`
Content-Type: `application/x-www-form-urlencoded`
Body size: ~6.2 KB (~85 sublist fields × up to 2 rows + ~100 top-level fields)
Response: `302 Location: /app/accounting/transactions/time/weeklytimebill.nl?id={id}&whence=&cmid={unique-id}`

Redirect target is the same timesheet in view mode (no `e=T`), confirming success.

## Top-level identity fields (required)

| Field | Value (this session) | Notes |
|---|---|---|
| `submitter` | `Save` | button clicked; for submit-for-approval use `savesubmit=Submit` |
| `employee` | `99999` | the signed-in employee id |
| `trandate` | `4/20/2026` | Monday of the target week |
| `type` | `timesheet` | record type |
| `id` | `80000` | existing weekly timesheet record id |
| `_csrf` | `tlisRuBKGSV...` | **matches session-status.json `ct`** — same token |
| `customform` | `466` | form layout id |
| `startdate` | `4/20/2026` | Monday |
| `enddate` | `4/26/2026` | Sunday |
| `timesheetnumdays` | `7` | |
| `subsidiary` | `3` | |
| `nluser` / `nlrole` / `nldept` / `nlloc` / `nlsub` | `99999` / `2000` / `10` / `0` / `3` | identity context |
| `baserecordtype` | `timesheet` | |
| `_eml_nkey_` | `1234567~99999~2000~N` | composite `company~employee~role~env` |
| `version` | `1` | |
| `allocatedhours` | `39.80265` | pre-calculated for the week |
| `workcalendarhours` | `40` | |
| `submittedhours` | `0` | |
| `rejectedhours` | `0` | |
| `nexttimeitemidx` | `3` | next available line index |
| `timeitemvalid` | `T` | client-side validation flag |

Plus ~30 hidden bookkeeping fields (`nsapi*`, `wf*`, `externalid`, `whence`, etc.) that appear blank but need to be echoed back.

## The sublist encoding — the critical insight

NetSuite's weekly timesheet grid (the rows) is sent as **one big flat string** with custom delimiters, not JSON:

- **`\x01` (SOH, URL-encoded `%01`)** = field separator within a row
- **`\x02` (STX, URL-encoded `%02`)** = row separator

Four parallel top-level fields describe the grid:

| Field | Content |
|---|---|
| `timeitemfields` | field names: `id\x01employeesub\x01customer_display\x01customer\x01...` |
| `timeitemdata` | values: `\x013\x012026 Acme Corp : Acme - Custom App Build\x0110001\x01...\x02\x013\x01...` |
| `timeitemtypes` | data types: `integer\x01select\x01text\x01integer\x01text\x01...` |
| `timeitemflags` | per-field bitflags: `2\x010\x018\x010\x018\x010\x01...` |
| `timeitemparents` | field hierarchy for dependent dropdowns (e.g. `customer → project task`) |
| `timeitemorigtypes`, `timeitemfieldsets`, `timeitemlabels` | additional metadata |

The data row for the 1-hour save (all ids are example placeholders):

```
(empty id)
3                                     → employeesub
2026 Acme Corp : Acme - Custom App Build  → customer_display
10001                                 → customer (INTERNAL ID — customer/project)
Consulting Engagement (Project Task)  → casetaskevent_display
500001                                → casetaskevent (task id)
Professional Services : Consulting Services  → item_display
900                                   → item (service item id)
T                                     → isbillable
(Custom)                              → price_display
-1                                    → price (-1 means custom)
100.00                                → rate (example)
T                                     → overriderate
(empty memo, rejection, approval, custcol fields)
Principal                             → billingclass
Delivery : ProServ                    → department_display
10                                    → department (id)
(empty location, team, tempo, jira, etc.)
3                                     → billingsubsidiary
(empty class, timemodified)
F                                     → outsideprojectplan
(empty supervisorapproval)
F T T                                 → isexempt isproductive isutilized
(empty hassupervisor)
(5 empty blocks for Mon hours0/timebill0/statushours0/billed0/posted0)
(5 empty for Tue)
1:00                                  → hours2 (WED hours — the entry)
(rest empty for Wed/Thu/Fri/Sat/Sun)
1:00                                  → hourstotal
T                                     → editable
700001                                → projecttaskassignment
A                                     → timetype
T                                     → isbillableenabled
(empty lastselectedbillable)
Principal                             → taskbillingclassslave
T                                     → linechanged  ← KEY: indicates row was modified
(empty internalemployee)
```

Then a `\x02` row separator and a blank template row with just employee defaults.

## Example internal IDs (shape only — real values vary per account)

| Thing | Example ID |
|---|---|
| Employee record | `99999` |
| Role (`customroleNNNN` "EMPLOYEE") | `2000` |
| Subsidiary | `3` |
| Department "Delivery : ProServ" | `10` |
| **Customer/project "2026 Acme Corp : Acme - Custom App Build"** | **`10001`** |
| **Task "Consulting Engagement (Project Task)"** | **`500001`** |
| Service item "Professional Services : Consulting Services" | `900` |
| Project task assignment | `700001` |
| Billing class "Principal" | (string, not id) |
| Form layout (Weekly Timesheet custom form) | `466` |
| Current week timesheet (week of 4/20/2026) | `80000` |

## Session state machinery

- **CSRF**: `_csrf` field === `ct` returned by `/session-status.json`. So refreshing CSRF is a simple GET.
- **Auth cookies needed**: `JSESSIONID`, `NS_VER`, `_abck`, `bm_sz`, `lastUser`, `jsid_own`. The first two are NetSuite-native; `_abck` + `bm_sz` are Akamai bot-shield.
- **Nothing else stateful** in the URL — once you have the cookies and CSRF, the form POST is self-contained.

## Account-local client script (fires during entry, not submit)

On the reference account a customer-installed client script deployment
fires during cell edits, e.g.:

`/app/common/scripting/ClientScriptHandler.nl?script=customscript_<vendor>_cs_project_customzn&deploy=customdeploy_cs_proj_customzn_timesheet`

POST body example: `jrid=4&jrmethod=remoteObject.assertValidSearchType&jrparams=["projecttask"]`

Fires 4× during entry (likely on customer, case/task, service item, hours
field changes). Appears inert — just validation asserts. An automation
client can almost certainly skip it. The script id/deploy id are
per-account and will differ (or be absent) on other accounts — no
hardcoded references in this CLI.

## Autocomplete (customer search)

`GET /app/accounting/transactions/time/weeklytimebill.nl?cf=466&e=T&q=customer&id={id}&machine=timeitem&t=timeitem:customer&optns_only=T&si_employee={employee_id}&st={searchTerm}`

Returns HTML (not JSON) — would need parsing. Useful for resolving a name
like "acme" to an internal customer id on fresh sessions.

## Implications for automation architecture

**Pure HTTP is now very tractable for writes.** The recipe:

1. Playwright login (once per session, ~hours). Export cookies.
2. `GET /session-status.json` — verify auth, get fresh CSRF.
3. `GET /app/accounting/transactions/time/weeklytimebill.nl?id={weekId}&e=T` — HTML-parse to extract current `timeitemfields`, `timeitemdata`, and all the hidden top-level fields (there are ~30 of them).
4. Mutate `timeitemdata`: append/modify rows, setting the known-ID fields for customer/task/item and the hours0..hours6 in HH:MM format.
5. `POST` back with the mutated body + fresh `_csrf`.
6. 302 redirect means success; re-GET the timesheet to verify the row appeared.

**Risk points:**
- **Akamai may flag non-browser requests.** Must mirror User-Agent + sec-ch-ua* headers exactly.
- **`linechanged=T` per row** is required to tell the server "this row was modified — save it." Forgetting this might cause silent no-op.
- **Blank/default fields must be preserved** — not omitted. The sublist string length per row is fixed at ~85 fields.
- **The custom client script** does not fire in pure-HTTP mode. If the account's admins later add real validation there (not just asserts), submits could silently drift.

**Minimum field set for a new row** (approximate):
- `customer` (id), `casetaskevent` (id), `item` (id), `isbillable`, `hours{N}` for the target day(s), `linechanged=T`. Department/billing class/etc. can probably be left empty and the server backfills from employee defaults.
