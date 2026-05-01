import type { TimesheetRenderer } from "./TimesheetRenderer.js";
import type { TimesheetView } from "./TimesheetView.js";

const COL_HOURS = 5; // fits "H:MM"
const COL_LABEL = 4; // fits "R99" / "  Σ"

/** Compact TUI table renderer for humans. Light weight — uses dashes and
 *  alignment, no heavy Unicode box characters. Row labels are short (R1, R2,
 *  …) with full customer/task/item details printed below the grid. */
export class TimesheetTableRenderer implements TimesheetRenderer {
  render(view: TimesheetView): string {
    const out: string[] = [];
    const { week, days, rows, dailyTotals, weekTotal } = view;

    out.push(
      `Week ${week.startDate} → ${week.endDate}  ·  timesheet ${week.id}  ·  v${week.version}  ·  ${rows.length} row${rows.length === 1 ? "" : "s"}`,
    );
    out.push("");

    // Header: day names on line 1, dates on line 2.
    const pad = (s: string, w: number): string => s.padStart(w);
    const hoursCols = (values: string[]): string =>
      values.map((v) => pad(v, COL_HOURS)).join("  ");

    const totalHeader = pad("Total", COL_HOURS);
    out.push(
      `${pad("", COL_LABEL)}  ${hoursCols(days.map((d) => d.name))}   ${totalHeader}`,
    );
    out.push(
      `${pad("", COL_LABEL)}  ${hoursCols(days.map((d) => d.date))}   ${pad("", COL_HOURS)}`,
    );
    const rule = `${"─".repeat(COL_LABEL)}  ${days
      .map(() => "─".repeat(COL_HOURS))
      .join("  ")}   ${"─".repeat(COL_HOURS)}`;
    out.push(rule);

    for (const r of rows) {
      out.push(
        `${pad(r.label, COL_LABEL)}  ${hoursCols(r.cells.map((c) => c.hours))}   ${pad(r.total, COL_HOURS)}`,
      );
    }
    out.push(rule);
    out.push(
      `${pad("Σ", COL_LABEL)}  ${hoursCols(dailyTotals)}   ${pad(weekTotal, COL_HOURS)}`,
    );
    out.push("");

    // Details block below the grid.
    for (const r of rows) {
      const flags = r.billable ? " [billable]" : "";
      out.push(`${r.label}  ${r.customer.display}${flags}`);
      if (r.task) out.push(`      task: ${r.task.display}`);
      if (r.item) out.push(`      item: ${r.item.display}`);
      if (r.memo) out.push(`      memo: ${r.memo}`);
    }

    return out.join("\n");
  }
}
