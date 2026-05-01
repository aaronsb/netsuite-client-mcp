import type { DayIndex } from "../domain/timesheet.js";
import { dayIndexFromName } from "../domain/timesheet.js";
import type { WeekSelector } from "../services/TimesheetService.js";
import type { AppContext } from "../compose.js";

export type TimeSetHoursArgs = {
  week: WeekSelector;
  customer: string;
  day: string | DayIndex;
  hours: string;
  memo?: string;
};

export async function timeSetHours(app: AppContext, args: TimeSetHoursArgs): Promise<void> {
  const day = typeof args.day === "number" ? args.day : dayIndexFromName(args.day);
  const result = await app.timesheetService.setHours({
    week: args.week,
    customer: args.customer,
    day,
    hours: args.hours,
    memo: args.memo,
  });
  console.log(
    `Updated ${result.week.startDate} / "${args.customer}" / day ${day}: ` +
      `${result.before || "(empty)"} → ${result.after || "(empty)"}`,
  );
  console.log(`New week total: ${sumAll(result.week.rows)}`);
}

function sumAll(rows: { cells: { hours: string | null }[] }[]): string {
  let total = 0;
  for (const row of rows) {
    for (const c of row.cells) {
      if (!c.hours) continue;
      const m = c.hours.match(/^(\d+):(\d{1,2})$/);
      if (m) total += Number(m[1]) * 60 + Number(m[2]);
    }
  }
  const h = Math.floor(total / 60);
  const mm = total % 60;
  return `${h}:${String(mm).padStart(2, "0")}`;
}
