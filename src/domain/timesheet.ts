/**
 * Pure domain types for NetSuite weekly timesheets.
 * No I/O, no framework dependencies.
 */

export type DayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export type DayName = (typeof DAY_NAMES)[number];

export function dayIndexFromName(name: string): DayIndex {
  const idx = DAY_NAMES.findIndex((d) => d.toLowerCase() === name.toLowerCase());
  if (idx < 0) throw new Error(`Unknown day name: ${name}`);
  return idx as DayIndex;
}

export type Ref = { id: string; display: string };

/**
 * Ordered field layout of a single `timeitemdata` row. Derived from the
 * server-returned `timeitemfields` hidden input, which means we never assume
 * a tenant's specific custom-form column set. Custom columns (tempo/jira,
 * `cseg_…`, `custcol_…`, etc.) are preserved positionally without the codec
 * needing to know what they are.
 *
 * The layout guarantees that the ~46 "domain-managed" names (customer,
 * casetaskevent, item, hours0..6, timebill0..6, linechanged, etc.) exist.
 * If a tenant's form is missing any of those, construction throws so we
 * fail loudly rather than silently corrupting positions.
 */
export class RowLayout {
  readonly fieldNames: readonly string[];
  readonly count: number;
  private readonly index: ReadonlyMap<string, number>;

  constructor(fieldNames: readonly string[]) {
    this.fieldNames = fieldNames;
    this.count = fieldNames.length;
    this.index = new Map(fieldNames.map((n, i) => [n, i]));
    this.validateRequired();
  }

  indexOf(name: string): number {
    const i = this.index.get(name);
    if (i === undefined) {
      throw new Error(
        `Timesheet row layout is missing required field "${name}". ` +
          `This NetSuite account's custom form may not expose it — ` +
          `fields received: ${this.fieldNames.join(", ")}`,
      );
    }
    return i;
  }

  dayFieldIndex(
    day: DayIndex,
    suffix: "hours" | "timebill" | "statushours" | "billed" | "posted",
  ): number {
    return this.indexOf(`${suffix}${day}`);
  }

  private validateRequired(): void {
    const required = [
      "id",
      "customer",
      "customer_display",
      "casetaskevent",
      "casetaskevent_display",
      "item",
      "item_display",
      "isbillable",
      "memo",
      "hourstotal",
      "linechanged",
    ];
    for (const name of required) this.indexOf(name);
    for (let d = 0; d < 7; d++) {
      const day = d as DayIndex;
      for (const suf of ["hours", "timebill", "statushours", "billed", "posted"] as const) {
        this.dayFieldIndex(day, suf);
      }
    }
  }
}

export type TimesheetSummary = {
  id: string;
  startDate: string; // ISO yyyy-mm-dd
  totalHours: string; // "H:MM"
  status: string | null; // "Open" | "Approved" | "Pending" | "Rejected" | null
};

export type TimesheetCell = {
  hours: string | null; // "H:MM" or null for empty
  timebillId: string | null;
  statusHours: string | null;
  billed: boolean;
  posted: boolean;
};

export type TimesheetRow = {
  id: string | null; // null for new row, server-assigned after save
  customer: Ref;
  task: Ref | null;
  item: Ref | null;
  billable: boolean;
  cells: TimesheetCell[]; // length 7, index 0 = Mon
  total: string; // "H:MM"
  linechanged: boolean;
  /** Free-form note attached to the row. NetSuite stores one memo per
   *  (customer, task, item, week) tuple — there is no per-day memo on the
   *  weekly form. Empty string when no memo is set. */
  memo: string;
  /** All 85 raw field values from the serialized row. Used to faithfully round-trip fields we don't explicitly model. */
  rawFields: readonly string[];
};

export type TimesheetForm = {
  id: string;
  startDate: string; // ISO yyyy-mm-dd (Monday)
  endDate: string; // ISO yyyy-mm-dd (Sunday)
  csrfToken: string;
  version: number;
  rows: TimesheetRow[];
  /** timelineidsOnLoad: all existing timebill ids at load time, server uses for delete detection. */
  timelineIdsOnLoad: string[];
  /** All top-level hidden fields from the GET form. Echoed back verbatim on POST, with overrides for mutated ones. */
  topLevelFields: Record<string, string>;
  /** Row layout derived from the server-returned `timeitemfields`. */
  layout: RowLayout;
};
