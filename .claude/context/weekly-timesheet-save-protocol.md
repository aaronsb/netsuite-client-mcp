# Weekly Timesheet save protocol (reverse-engineered 2026-04-22)

Captured a real Save (not Submit) of a 1-hour Airbnb row on Wed 4/22 of week-of 4/20/2026.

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
| `employee` | `17663` | Aaron's employee id |
| `trandate` | `4/20/2026` | Monday of the target week |
| `type` | `timesheet` | record type |
| `id` | `84727` | existing weekly timesheet record id |
| `_csrf` | `tlisRuBKGSV...` | **matches session-status.json `ct`** — same token |
| `customform` | `466` | form layout id |
| `startdate` | `4/20/2026` | Monday |
| `enddate` | `4/26/2026` | Sunday |
| `timesheetnumdays` | `7` | |
| `subsidiary` | `3` | |
| `nluser` / `nlrole` / `nldept` / `nlloc` / `nlsub` | `17663` / `2125` / `17` / `0` / `3` | identity context |
| `baserecordtype` | `timesheet` | |
| `_eml_nkey_` | `7577382~17663~2125~N` | composite `company~employee~role~env` |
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
| `timeitemdata` | values: `\x013\x012026 Airbnb, Inc. : Airbnb - Custom App Build\x0118377\x01...\x02\x013\x01...` |
| `timeitemtypes` | data types: `integer\x01select\x01text\x01integer\x01text\x01...` |
| `timeitemflags` | per-field bitflags: `2\x010\x018\x010\x018\x010\x01...` |
| `timeitemparents` | field hierarchy for dependent dropdowns (e.g. `customer → project task`) |
| `timeitemorigtypes`, `timeitemfieldsets`, `timeitemlabels` | additional metadata |

The data row for the 1-hour Airbnb save:

```
(empty id)
3                                     → employeesub
2026 Airbnb, Inc. : Airbnb - Custom App Build  → customer_display
18377                                 → customer (INTERNAL ID — Airbnb project)
Consulting Engagement (Project Task)  → casetaskevent_display
1077851                               → casetaskevent (task id)
Professional Services : Consulting Services  → item_display
944                                   → item (service item id)
T                                     → isbillable
(Custom)                              → price_display
-1                                    → price (-1 means custom)
131.33                                → rate
T                                     → overriderate
(empty memo, rejection, approval, custcol fields)
Principal                             → billingclass
Delivery : ProServ                    → department_display
17                                    → department (id)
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
1193491                               → projecttaskassignment
A                                     → timetype
T                                     → isbillableenabled
(empty lastselectedbillable)
Principal                             → taskbillingclassslave
T                                     → linechanged  ← KEY: indicates row was modified
(empty internalemployee)
```

Then a `\x02` row separator and a blank template row with just employee defaults.

## Key internal IDs captured from this session

| Thing | Internal ID |
|---|---|
| Aaron's employee record | `17663` |
| Aaron's role (customrole2125 "EMPLOYEE") | `2125` |
| Subsidiary (Praecipio Consulting) | `3` |
| Department "Delivery : ProServ" | `17` |
| **Customer/project "2026 Airbnb, Inc. : Airbnb - Custom App Build"** | **`18377`** |
| **Task "Consulting Engagement (Project Task)"** | **`1077851`** |
| Service item "Professional Services : Consulting Services" | `944` |
| Project task assignment | `1193491` |
| Billing class "Principal" | (string, not id) |
| Form layout (Weekly Timesheet custom form) | `466` |
| Current week timesheet (week of 4/20/2026) | `84727` |

## Session state machinery

- **CSRF**: `_csrf` field === `ct` returned by `/session-status.json`. So refreshing CSRF is a simple GET.
- **Auth cookies needed**: `JSESSIONID`, `NS_VER`, `_abck`, `bm_sz`, `lastUser`, `jsid_own`. The first two are NetSuite-native; `_abck` + `bm_sz` are Akamai bot-shield.
- **Nothing else stateful** in the URL — once you have the cookies and CSRF, the form POST is self-contained.

## Custom Praecipio client script (fires during entry, not submit)

`/app/common/scripting/ClientScriptHandler.nl?script=customscript_sna_prc_cs_project_customzn&deploy=customdeploy_cs_proj_customzn_timesheet`

POST body example: `jrid=4&jrmethod=remoteObject.assertValidSearchType&jrparams=["projecttask"]`

Fires 4× during entry (likely on customer, case/task, service item, hours field changes). Appears inert — just validation asserts. An automation client can almost certainly skip it.

## Autocomplete (customer search)

`GET /app/accounting/transactions/time/weeklytimebill.nl?cf=466&e=T&q=customer&id={id}&machine=timeitem&t=timeitem:customer&optns_only=T&si_employee=17663&st={searchTerm}`

Returns HTML (not JSON) — would need parsing. Useful for resolving a name like "airbnb" to the internal ID 18377 on fresh sessions.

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
- **The custom client script** does not fire in pure-HTTP mode. If Praecipio later adds real validation there (not just asserts), submits could silently drift.

**Minimum field set for a new row** (approximate):
- `customer` (id), `casetaskevent` (id), `item` (id), `isbillable`, `hours{N}` for the target day(s), `linechanged=T`. Department/billing class/etc. can probably be left empty and the server backfills from employee defaults.
