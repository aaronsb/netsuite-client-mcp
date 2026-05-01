import type { Ref, TimesheetForm } from "../domain/timesheet.js";

/** Presentation-layer view-model of a weekly timesheet. Purely data — no ANSI,
 *  no layout. Renderers turn this into a string. Agents can read the plain
 *  renderer; humans get the table renderer. Same view, two surfaces. */
export type TimesheetView = {
  week: {
    id: string;
    startDate: string;
    endDate: string;
    version: number;
  };
  /** Exactly 7 entries, Mon..Sun. */
  days: Array<{ name: string; date: string }>;
  rows: Array<{
    /** 1-based label shown to the user ("R1", "R2", …). */
    label: string;
    customer: Ref;
    task: Ref | null;
    item: Ref | null;
    billable: boolean;
    /** Exactly 7 entries; `hours` is "H:MM" or "-" for empty. */
    cells: Array<{ hours: string; timebillId: string | null }>;
    total: string;
    /** Empty string when no memo is set. */
    memo: string;
  }>;
  /** Exactly 7 entries — sum across all rows for each day. */
  dailyTotals: string[];
  weekTotal: string;
};

export function viewFromForm(form: TimesheetForm): TimesheetView {
  const days = buildDayHeaders(form.startDate);
  const rows = form.rows.map((r, i) => ({
    label: `R${i + 1}`,
    customer: r.customer,
    task: r.task,
    item: r.item,
    billable: r.billable,
    cells: r.cells.map((c) => ({
      hours: c.hours ?? "-",
      timebillId: c.timebillId ?? null,
    })),
    total: r.total || "0:00",
    memo: r.memo,
  }));
  const dailyTotals = Array.from({ length: 7 }, (_, i) =>
    formatMinutes(
      form.rows.reduce((sum, r) => sum + minutesOf(r.cells[i]?.hours ?? null), 0),
    ),
  );
  const weekTotal = formatMinutes(
    form.rows.reduce(
      (sum, r) => sum + r.cells.reduce((s, c) => s + minutesOf(c.hours), 0),
      0,
    ),
  );
  return {
    week: {
      id: form.id,
      startDate: form.startDate,
      endDate: form.endDate,
      version: form.version,
    },
    days,
    rows,
    dailyTotals,
    weekTotal,
  };
}

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;

function buildDayHeaders(startDateIso: string): TimesheetView["days"] {
  const start = new Date(`${startDateIso}T00:00:00Z`);
  return DAY_NAMES.map((name, i) => {
    const d = new Date(start);
    d.setUTCDate(start.getUTCDate() + i);
    return { name, date: `${d.getUTCMonth() + 1}/${d.getUTCDate()}` };
  });
}

function minutesOf(hhmm: string | null): number {
  if (!hhmm || hhmm === "-") return 0;
  const m = hhmm.match(/^(\d+):(\d{1,2})$/);
  if (!m) return 0;
  return Number(m[1]) * 60 + Number(m[2]);
}

function formatMinutes(total: number): string {
  if (total === 0) return "-";
  const h = Math.floor(total / 60);
  const mm = total % 60;
  return `${h}:${String(mm).padStart(2, "0")}`;
}
