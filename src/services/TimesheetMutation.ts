import type {
  DayIndex,
  Ref,
  RowLayout,
  TimesheetCell,
  TimesheetForm,
  TimesheetRow,
} from "../domain/timesheet.js";
import type { SublistCodec } from "../infra/parsing/SublistCodec.js";

/**
 * Pure mutation + encoding logic for weekly timesheet rows. Splits the
 * "what bytes to send" concern out of `TimesheetService` (which handles
 * orchestration and HTTP). Hold no state beyond the codec dependency.
 */
export class TimesheetMutation {
  constructor(private readonly codec: SublistCodec) {}

  /** Encode the full POST body NetSuite expects for a Save or Submit.
   *
   *  Two non-obvious top-level fields the server is picky about:
   *    - `nexttimeitemidx` must equal `rowCount + 1`. Echoing the form's
   *      load-time value (often 1 on a fresh week) makes the server silently
   *      drop new rows. Confirmed empirically against captured saves.
   *    - `submitter=Save` vs `savesubmit=Submit` are mutually exclusive
   *      buttons; sending the wrong one (or both) flips between save and
   *      approval-submit semantics. */
  encodePostBody(
    form: TimesheetForm,
    rows: readonly TimesheetRow[],
    action: "save" | "submit" = "save",
  ): URLSearchParams {
    // `editable` on rows inherited from Approved/locked weeks comes through
    // as F and tells the server "skip this row". Force T at encode time so
    // every save-time row is treated as writable; the server flips it back
    // to F when it locks the week.
    const editableIdx = form.layout.fieldNames.indexOf("editable");
    const writable: TimesheetRow[] =
      editableIdx >= 0
        ? rows.map((r) => {
            if (r.rawFields[editableIdx] === "T") return r;
            const next = [...r.rawFields];
            next[editableIdx] = "T";
            return { ...r, rawFields: Object.freeze(next) };
          })
        : [...rows];

    const body = new URLSearchParams();
    for (const [k, v] of Object.entries(form.topLevelFields)) {
      body.set(k, v);
    }
    body.set("timeitemdata", this.codec.encodeTimeitemData(writable, form.layout));
    body.set("totalhours", sumHours(writable.flatMap((r) => r.cells.map((c) => c.hours ?? ""))));
    body.set("nexttimeitemidx", String(writable.length + 1));
    if (action === "save") {
      body.set("submitter", "Save");
      body.delete("savesubmit");
    } else {
      body.set("savesubmit", "Submit");
      body.delete("submitter");
    }
    return body;
  }

  /** Build a fresh TimesheetRow seeded from a template row's employee-level
   *  defaults (billingclass, billingsubsidiary, employeesub, internalemployee,
   *  timetype, isbillableenabled, taskbillingclassslave). The template is
   *  required — saving a new row with empty rawFields hits NetSuite's silent-
   *  drop failure mode. Callers locate one via `findTemplateRow`. */
  buildNewRow(input: BuildNewRowInput): TimesheetRow {
    const cells: TimesheetCell[] = [];
    for (let d = 0; d < 7; d++) {
      cells.push({
        hours: d === input.day ? input.hours : null,
        timebillId: null,
        statusHours: null,
        billed: false,
        posted: false,
      });
    }
    const seed = makeRawFields(input.rowWidth, input.template, input.layout);
    return {
      id: null,
      customer: input.customer,
      task: input.task,
      item: input.item,
      billable: input.billable,
      cells,
      total: sumHours(cells.map((c) => c.hours ?? "")),
      linechanged: true,
      memo: input.memo,
      rawFields: Object.freeze(seed),
    };
  }
}

export type BuildNewRowInput = {
  customer: Ref;
  task: Ref;
  item: Ref;
  day: DayIndex;
  hours: string;
  billable: boolean;
  memo: string;
  rowWidth: number;
  /** Source for employee-level defaults (billingclass, department, …). */
  template: TimesheetRow;
  layout: RowLayout;
};

/** Stock NetSuite fields cleared when seeding a new row from a template
 *  row's rawFields. Two categories:
 *   1. Per-(customer, task, item) state — must come from the new refs, not
 *      leak from the template (price/rate/projecttaskassignment).
 *   2. Per-row lifecycle state that's invalid to inherit — `editable=F`
 *      on rows from Approved/locked weeks, lifecycle flags, and `id`.
 *
 *  Tenant-specific custom columns (`custcol_…`, `cseg_…`) are matched by
 *  prefix in `makeRawFields` rather than enumerated here, because each
 *  account's custom form has a different set and the old hardcoded list
 *  was Praecipio-specific. Anything else (employee defaults like
 *  billingclass, department, billingsubsidiary, internalemployee,
 *  timetype, isbillableenabled, taskbillingclassslave) is intentionally
 *  inherited so the new row carries the same employee context. */
const PER_ROW_FIELDS: ReadonlySet<string> = new Set([
  "id",
  "casetaskevent",
  "casetaskevent_display",
  "customer",
  "customer_display",
  "item",
  "item_display",
  "price_display",
  "price",
  "rate",
  "overriderate",
  "memo",
  "rejectionnote",
  "approvalstatus",
  "projecttaskassignment",
  "linechanged",
  "hourstotal",
  "editable",
  "outsideprojectplan",
  "supervisorapproval",
  "lastselectedbillable",
]);

function makeRawFields(
  width: number,
  template: TimesheetRow,
  layout: RowLayout,
): string[] {
  const fields = [...template.rawFields];
  while (fields.length < width) fields.push("");

  // Clear known per-row state explicitly named in PER_ROW_FIELDS, plus any
  // tenant-specific column whose name starts with `custcol_` or `cseg_`.
  // Default-deny on customs reverses the failure mode from "silently leak
  // a stale per-task value across customer+task+item lines" to "the server-
  // side cascade fills it correctly from the new task's assignment record".
  for (let i = 0; i < layout.fieldNames.length; i++) {
    const name = layout.fieldNames[i]!;
    if (PER_ROW_FIELDS.has(name) || name.startsWith("custcol_") || name.startsWith("cseg_")) {
      fields[i] = "";
    }
  }
  // Per-day cell groups: the codec rewrites these from `cells`, but blanking
  // them here ensures a partially-filled template doesn't bleed stale day
  // data through any field the codec doesn't explicitly touch.
  for (let d = 0; d < 7; d++) {
    for (const suf of ["hours", "timebill", "statushours", "billed", "posted"] as const) {
      const idx = layout.fieldNames.indexOf(`${suf}${d}`);
      if (idx >= 0) fields[idx] = "";
    }
  }
  return fields;
}

/** Match a row by exact customer id, then case-insensitive substring on
 *  display name. Returns undefined for no match. */
export function findRow(
  rows: readonly TimesheetRow[],
  customerQuery: string,
): TimesheetRow | undefined {
  const byId = rows.find((r) => r.customer.id === customerQuery);
  if (byId) return byId;
  const q = customerQuery.toLowerCase();
  return rows.find((r) => r.customer.display.toLowerCase().includes(q));
}

/** Sum "H:MM" strings into a single "H:MM" total. Empty strings treated as 0. */
export function sumHours(hourStrings: readonly string[]): string {
  let totalMinutes = 0;
  for (const s of hourStrings) {
    if (!s) continue;
    const m = s.match(/^(\d+):(\d{1,2})$/);
    if (!m) continue;
    totalMinutes += Number(m[1]) * 60 + Number(m[2]);
  }
  const h = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  return `${h}:${String(mm).padStart(2, "0")}`;
}
