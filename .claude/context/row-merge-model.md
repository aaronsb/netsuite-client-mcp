# Weekly Timesheet row-merge model (observed 2026-04-22)

## Surprise: rows are keyed by (customer, task, item), not by time entry

When we captured three saves of the same Weekly Timesheet (example id=80000):

- **Save 1** — added Wed 1h for a customer → 1 row in `timeitemdata`
- **Save 2** — added Tue 1h for the same customer/task/item → 2 rows in `timeitemdata` (the browser submitted them as separate rows)
- **Save 3** — loaded the saved sheet for editing → **only 1 row in `timeitemdata`** with hours populated across multiple day columns

The server collapsed save 2's two rows into one because they share the same `(customer, task, item)` tuple. On reload, the browser renders one logical row with per-day cells, and on next Save that's what gets re-serialized.

**Implication:** one visual row per `(customer, task, item)` per week. Adding time for the same customer on a different day = set `hours{N}` on the same row, not append a new row. The CLI must match by `(customer, task, item)` when deciding whether to edit-in-place or append.

## Per-day cell structure inside a row

Each row has 7 daily cell groups. Each group is 5 fields:

```
hours{N}       string "H:MM" or empty
timebill{N}    the per-cell TimeBill record id (server-assigned)
statushours{N} string ("1" = booked)
billed{N}      T/F
posted{N}      T/F
```

Where N is 0..6 for Mon..Sun.

- Empty day: `hours{N}` empty, `timebill{N}` empty
- Filled day: `hours{N}` = "H:MM", `timebill{N}` = server-assigned id (preserve it on edits)

## Phantom timebills

Save 3 showed **`timebill3=3063048` with `hours3=(empty)`** — a TimeBill record that exists but has 0 hours. Happens when a user fills a cell and later clears it. The TimeBill shell persists.

Not a blocker for the happy path (the row still saves cleanly). But worth knowing — don't assume "timebill present = hours present." And when deleting a day's hours programmatically, be prepared for a phantom to linger.

## timelineidsOnLoad — the form's in-flight ID list

A top-level form field that lists **every currently-existing TimeBill id** on the sheet, separated by `%05` (ASCII ENQ, 0x05):

```
timelineidsOnLoad=3062845%053063046%053063048
```

Increments as rows get saved. Used by the server to track what was known at form load time vs. what's being submitted, for optimistic locking / delete detection.

## linechanged flag

Per-row field at position 79 of the 85-field row.

- `T` — "this row was modified this session, save changes"
- `F` — "row present but not modified, skip server write"

The CLI must set `T` for rows it actually modifies, `F` for rows it's just echoing back unchanged. Get this wrong and either: (a) edits silently don't save, or (b) unchanged rows get treated as modified (triggering pointless approval-workflow churn).

## Version field (optimistic locking)

Top-level `version` field increments on every successful save. Must be preserved and echoed back in POST (client doesn't increment; server does). Between save 2 and save 3 on the same sheet, version went 2 → 4 — so two silent saves happened between our captures (probably page reloads triggering server-side state writes).

Practical rule for CLI: always GET the form fresh immediately before a POST; never cache `version` across commands.

## Timesheet list discovery

`GET /app/accounting/transactions/weeklytimelist.nl` returns an HTML table. Each row has:

- Edit link → `/app/accounting/transactions/time/weeklytimebill.nl?id={id}&e=T`
- View link → `/app/accounting/transactions/time/weeklytimebill.nl?id={id}`
- Start Date column (Monday of the week)
- Total Hours column
- Approval Status column

On the reference account, 6 timesheets were returned — one per week Mon 3/16 through Mon 4/20/2026. So it's roughly a 6-week rolling window (probably per NetSuite's retention setting for this role).

**CLI navigation pattern:** GET list → parse HTML → find row by `startDate` → follow Edit link.

## Minimum row payload for CLI writes

Not yet empirically verified, but inferred from captures. Probably-required fields for a new row (ids shown are placeholders):

- `id=` (empty for new)
- `customer=10001`, `customer_display=...` (required by schema)
- `casetaskevent=500001`, `casetaskevent_display=...`
- `item=900`, `item_display=...`
- `isbillable=T`
- `hours{N}="H:MM"` for the target day; empty for others
- `linechanged=T`

Server backfills defaults (billingclass, department, rate) from employee profile.

For an EDIT (modifying existing row): preserve `id`, preserve all `timebill{N}` for days you're not touching, modify just the target day's `hours{N}`, set `linechanged=T`.
