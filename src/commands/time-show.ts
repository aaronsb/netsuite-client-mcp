import { DAY_NAMES } from "../domain/timesheet.js";
import type { WeekSelector } from "../services/TimesheetService.js";
import type { AppContext } from "../compose.js";

export async function timeShow(app: AppContext, week: WeekSelector): Promise<void> {
  const form = await app.timesheetService.showWeek(week);
  console.log(`Week of ${form.startDate} → ${form.endDate}  (timesheet id=${form.id}, version=${form.version})`);
  console.log(`  ${form.rows.length} row(s), ${form.timelineIdsOnLoad.length} existing timebill id(s)`);

  for (const row of form.rows) {
    const customer = row.customer.display || `(id ${row.customer.id})`;
    console.log(`\n  ${customer}`);
    if (row.task) console.log(`    task: ${row.task.display}`);
    if (row.item) console.log(`    item: ${row.item.display}`);
    console.log(`    billable: ${row.billable ? "yes" : "no"}   total: ${row.total || "0:00"}`);
    const cells = row.cells
      .map((c, i) => {
        const name = DAY_NAMES[i];
        const h = c.hours ?? "-";
        const t = c.timebillId ? ` [id=${c.timebillId}]` : "";
        return `${name}=${h}${t}`;
      })
      .join("  ");
    console.log(`    ${cells}`);
  }
}
