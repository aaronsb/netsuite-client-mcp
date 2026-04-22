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
};
