import type { AppContext } from "../compose.js";
import { tableRenderer, type Table } from "../render/Table.js";

export type WeeksListArgs = {
  format?: "table" | "plain" | "auto";
};

export async function weeksList(
  app: AppContext,
  args: WeeksListArgs = {},
): Promise<void> {
  const weeks = await app.timesheetService.listWeeks();
  const table: Table = {
    title: "Weekly timesheets",
    columns: [
      { key: "id", header: "ID", align: "right" },
      { key: "startDate", header: "Week of" },
      { key: "hours", header: "Hours", align: "right" },
      { key: "status", header: "Status" },
    ],
    rows: weeks.map((w) => ({
      id: w.id,
      startDate: w.startDate,
      hours: w.totalHours,
      status: w.status ?? "-",
    })),
    emptyMessage: "No timesheets found.",
  };
  console.log(tableRenderer(args.format ?? "auto").render(table));
}
