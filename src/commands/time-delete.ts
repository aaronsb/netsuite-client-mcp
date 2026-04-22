import { dayIndexFromName, DAY_NAMES, type DayIndex, type Ref } from "../domain/timesheet.js";
import type { DeleteEntryInput, WeekSelector } from "../services/TimesheetService.js";
import type { AppContext } from "../compose.js";

export type TimeDeleteArgs = {
  week: WeekSelector;
  customer?: string;
  customerId?: string;
  task?: string;
  taskId?: string;
  item?: string;
  itemId?: string;
  day: string | DayIndex;
  dryRun?: boolean;
};

export async function timeDelete(app: AppContext, args: TimeDeleteArgs): Promise<void> {
  const day = typeof args.day === "number" ? args.day : dayIndexFromName(args.day);
  const customerRef = await hydrateId(app, "customer", args.customerId);
  const taskRef = await hydrateId(app, "task", args.taskId);
  const itemRef = await hydrateId(app, "item", args.itemId);

  if (!customerRef && !args.customer) {
    throw new Error("Pass either -c <query> or --customer-id <id>.");
  }
  if (!itemRef && !args.item) {
    throw new Error("Pass either -i <query> or --item-id <id>.");
  }

  const input: DeleteEntryInput = {
    week: args.week,
    customer: args.customer,
    customerRef,
    task: args.task,
    taskRef,
    item: args.item,
    itemRef,
    day,
  };

  if (args.dryRun) {
    const preview = await app.timesheetService.previewDelete(input);
    console.log("DRY RUN — no POST will be made.\n");
    console.log("Resolved refs:");
    console.log(`  customer: ${preview.refs.customer.id.padEnd(8)} ${preview.refs.customer.display}`);
    console.log(`  task:     ${preview.refs.task.id.padEnd(8)} ${preview.refs.task.display}`);
    console.log(`  item:     ${preview.refs.item.id.padEnd(8)} ${preview.refs.item.display}`);
    console.log("");
    console.log(`Target week:   ${preview.week.startDate} → ${preview.week.endDate} (id=${preview.week.id}, version=${preview.week.version})`);
    console.log(`Target cell:   ${DAY_NAMES[day]}`);
    console.log(`Clearing:      ${preview.before} → (empty)`);
    console.log(`Row total:     ${preview.rowTotalBefore} → ${preview.rowTotalAfter || "0:00"}`);
    console.log(`POST body:     ${preview.body.toString().length} bytes`);
    return;
  }

  const result = await app.timesheetService.deleteEntry(input);
  console.log(
    `Cleared ${DAY_NAMES[day]} on ${result.form.startDate}: ${result.before} → (empty)`,
  );
  if (result.row) {
    console.log(`  customer:  ${result.row.customer.display}`);
    console.log(`  row total: ${result.row.total || "0:00"}`);
  } else {
    console.log(`  row removed by server (all cells empty and no retained timebills)`);
  }
}

async function hydrateId(
  app: AppContext,
  field: "customer" | "task" | "item",
  id: string | undefined,
): Promise<Ref | undefined> {
  if (!id) return undefined;
  const ref = await app.recentStore.lookupRef(field, id);
  if (!ref) {
    throw new Error(
      `${field} id=${id} is not in the recent cache. Use \`ns find ${field}s\` or pass -${field[0]} <query> to resolve once first.`,
    );
  }
  return ref;
}
