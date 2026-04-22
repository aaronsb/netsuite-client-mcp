import type { AppContext } from "../compose.js";
import type { Ref } from "../domain/timesheet.js";
import type { ResolveContext } from "../services/TimesheetAutocomplete.js";

/** Resolve the form-level context (cf, weekId, employee) needed to build
 *  autocomplete URLs. We pull it from *this* week's form because every
 *  autocomplete request needs a valid weekId; the form is shared across
 *  customers anyway so the choice of week doesn't affect what candidates
 *  are returned. */
async function currentCtx(app: AppContext): Promise<ResolveContext> {
  const weeks = await app.timesheetService.listWeeks();
  const latest = [...weeks].sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  if (!latest) throw new Error("No timesheets available — cannot derive autocomplete context.");
  const form = await app.timesheetService.showWeek({ kind: "id", id: latest.id });
  return {
    cf: form.topLevelFields["customform"] ?? "",
    weekId: form.id,
    employee: form.topLevelFields["employee"] ?? "",
  };
}

function printRefs(label: string, refs: Ref[]): void {
  console.log(`${refs.length} ${label}${refs.length === 1 ? "" : "s"}:`);
  for (const r of refs) console.log(`  ${r.id.padEnd(10)} ${r.display}`);
}

export async function findCustomers(
  app: AppContext,
  query: string | undefined,
): Promise<void> {
  const ctx = await currentCtx(app);
  const refs = await app.timesheetAutocomplete.query(
    ctx,
    "customer",
    query ?? "",
  );
  printRefs("matching customer", refs);
}

/** Resolve a customer id either from a bare integer string or by searching. */
async function resolveCustomerArg(
  app: AppContext,
  ctx: ResolveContext,
  customerArg: string,
): Promise<Ref> {
  if (/^\d+$/.test(customerArg)) {
    return { id: customerArg, display: "" };
  }
  return app.timesheetAutocomplete.resolveOne(ctx, "customer", customerArg);
}

export async function findTasks(
  app: AppContext,
  args: { customer: string; query?: string },
): Promise<void> {
  const ctx = await currentCtx(app);
  const customer = await resolveCustomerArg(app, ctx, args.customer);
  console.log(formatCustomerHeader(customer));
  const refs = await app.timesheetAutocomplete.query(
    ctx,
    "task",
    args.query ?? "",
    { customerId: customer.id },
  );
  printRefs("matching task", refs);
}

export async function findItems(
  app: AppContext,
  args: { customer: string; query?: string },
): Promise<void> {
  const ctx = await currentCtx(app);
  const customer = await resolveCustomerArg(app, ctx, args.customer);
  console.log(formatCustomerHeader(customer));
  const refs = await app.timesheetAutocomplete.query(
    ctx,
    "item",
    args.query ?? "",
    { customerId: customer.id },
  );
  printRefs("matching item", refs);
}

function formatCustomerHeader(customer: Ref): string {
  return customer.display
    ? `Customer: ${customer.display} (id=${customer.id})`
    : `Customer: id=${customer.id}`;
}
