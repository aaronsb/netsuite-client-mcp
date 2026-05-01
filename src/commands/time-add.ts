import { dayIndexFromName, DAY_NAMES, type DayIndex, type Ref } from "../domain/timesheet.js";
import type { AddEntryInput, WeekSelector } from "../services/TimesheetService.js";
import type { AppContext } from "../compose.js";
import { color } from "../render/color.js";

export type TimeAddArgs = {
  week: WeekSelector;
  customer?: string;
  customerId?: string;
  task?: string;
  taskId?: string;
  item?: string;
  itemId?: string;
  day: string | DayIndex;
  hours: string;
  billable?: boolean;
  memo?: string;
  dryRun?: boolean;
};

export async function timeAdd(app: AppContext, args: TimeAddArgs): Promise<void> {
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

  const input: AddEntryInput = {
    week: args.week,
    customer: args.customer,
    customerRef,
    task: args.task,
    taskRef,
    item: args.item,
    itemRef,
    day,
    hours: args.hours,
    billable: args.billable,
    memo: args.memo,
  };

  if (args.dryRun) {
    const preview = await app.timesheetService.previewEntry(input);
    console.log(color.info("DRY RUN — no POST will be made.\n"));
    console.log(color.bold("Resolved refs:"));
    console.log(`  ${color.label("customer:")} ${preview.refs.customer.id.padEnd(8)} ${preview.refs.customer.display}`);
    console.log(`  ${color.label("task:    ")} ${preview.refs.task.id.padEnd(8)} ${preview.refs.task.display}`);
    console.log(`  ${color.label("item:    ")} ${preview.refs.item.id.padEnd(8)} ${preview.refs.item.display}`);
    console.log("");
    console.log(`${color.label("Target week:  ")} ${preview.week.startDate} → ${preview.week.endDate} (id=${preview.week.id}, version=${preview.week.version})`);
    console.log(`${color.label("Target cell:  ")} ${DAY_NAMES[day]} = ${preview.hours}  (billable=${preview.billable ? "yes" : "no"})`);
    console.log(`${color.label("Memo:         ")} ${preview.memo === "" ? color.dim("(none)") : preview.memo}`);
    if (preview.merge === "merge") {
      console.log(`${color.label("Merge plan:   ")} ${color.info("update existing row")} (current total ${preview.existingRowTotal})`);
    } else {
      console.log(`${color.label("Merge plan:   ")} ${color.info("create NEW row")} — no existing (customer, task, item) match on this week`);
    }
    console.log(color.dim(`POST body:     ${preview.body.toString().length} bytes`));
    return;
  }

  const result = await app.timesheetService.addEntry(input);
  const action = result.merged
    ? `Merged into existing row (customer+task+item match)`
    : `Created new row`;
  console.log(
    color.ok(`${action} on ${result.form.startDate}, ${DAY_NAMES[day]} = ${args.hours}`),
  );
  console.log(`  ${color.label("customer:")}  ${result.row.customer.display}`);
  if (result.row.task) console.log(`  ${color.label("task:    ")}  ${result.row.task.display}`);
  if (result.row.item) console.log(`  ${color.label("item:    ")}  ${result.row.item.display}`);
  if (result.row.memo) console.log(`  ${color.label("memo:    ")}  ${result.row.memo}`);
  console.log(`  ${color.label("row total:")} ${color.bold(result.row.total)}`);
}

/** Look up a Ref by ID from the recent cache. Returns undefined if no ID flag
 *  was passed; throws if an ID was passed but isn't in the cache (we need a
 *  display string to build the row, and we only trust cache-backed ones). */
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
