import type { AppContext } from "../compose.js";

export async function weeksList(app: AppContext): Promise<void> {
  const weeks = await app.timesheetService.listWeeks();
  if (weeks.length === 0) {
    console.log("No timesheets found.");
    return;
  }
  const pad = (s: string, n: number) => s.padEnd(n, " ");
  console.log(
    `${pad("ID", 8)}  ${pad("WEEK OF", 12)}  ${pad("HOURS", 7)}  ${pad("STATUS", 10)}`,
  );
  for (const w of weeks) {
    console.log(
      `${pad(w.id, 8)}  ${pad(w.startDate, 12)}  ${pad(w.totalHours, 7)}  ${pad(w.status ?? "-", 10)}`,
    );
  }
}
