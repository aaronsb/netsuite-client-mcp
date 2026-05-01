import type { TimesheetRenderer } from "./TimesheetRenderer.js";
import type { TimesheetView } from "./TimesheetView.js";

/** Flat, line-oriented, key:value output. Designed to be cheap for an LLM /
 *  agent / script to parse without a table library. Stable shape across
 *  releases so MCP tool consumers can rely on it. */
export class TimesheetPlainRenderer implements TimesheetRenderer {
  render(view: TimesheetView): string {
    const out: string[] = [];
    const { week, days, rows, dailyTotals, weekTotal } = view;

    out.push(`week: ${week.startDate} → ${week.endDate}`);
    out.push(`timesheet_id: ${week.id}`);
    out.push(`version: ${week.version}`);
    out.push(`rows: ${rows.length}`);
    out.push("");

    for (const r of rows) {
      out.push(`${r.label}:`);
      out.push(`  customer_id: ${r.customer.id}`);
      out.push(`  customer: ${r.customer.display}`);
      if (r.task) {
        out.push(`  task_id: ${r.task.id}`);
        out.push(`  task: ${r.task.display}`);
      }
      if (r.item) {
        out.push(`  item_id: ${r.item.id}`);
        out.push(`  item: ${r.item.display}`);
      }
      out.push(`  billable: ${r.billable ? "yes" : "no"}`);
      if (r.memo) out.push(`  memo: ${r.memo}`);
      for (let i = 0; i < 7; i++) {
        const day = days[i]!;
        const cell = r.cells[i]!;
        out.push(
          `  ${day.name.toLowerCase()} (${day.date}): ${cell.hours}${cell.timebillId ? ` [timebill=${cell.timebillId}]` : ""}`,
        );
      }
      out.push(`  total: ${r.total}`);
      out.push("");
    }

    out.push("daily_totals:");
    for (let i = 0; i < 7; i++) {
      const day = days[i]!;
      out.push(`  ${day.name.toLowerCase()} (${day.date}): ${dailyTotals[i]}`);
    }
    out.push(`week_total: ${weekTotal}`);

    return out.join("\n");
  }
}
