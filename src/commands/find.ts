import type { AppContext } from "../compose.js";
import type { Ref } from "../domain/timesheet.js";
import type { ResolveContext } from "../services/TimesheetAutocomplete.js";
import { tableRenderer, type Table } from "../render/Table.js";

export type FindArgs = {
  format?: "table" | "plain" | "auto";
};

/** Resolve the form-level context (cf, weekId, employee) needed to build
 *  autocomplete URLs. We pull it from *this* week's form because every
 *  autocomplete request needs a valid weekId; the choice of week doesn't
 *  affect what candidates are returned. */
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

function refsTable(title: string, subtitle: string | undefined, refs: Ref[]): Table {
  return {
    title,
    subtitle,
    columns: [
      { key: "id", header: "ID", align: "right" },
      { key: "display", header: "Display" },
    ],
    rows: refs.map((r) => ({ id: r.id, display: r.display })),
    emptyMessage: "No matches.",
  };
}

export async function findCustomers(
  app: AppContext,
  query: string | undefined,
  args: FindArgs = {},
): Promise<void> {
  const ctx = await currentCtx(app);
  const refs = await app.timesheetAutocomplete.query(ctx, "customer", query ?? "");
  const title = query
    ? `Customers matching "${query}"`
    : "All customers";
  console.log(
    tableRenderer(args.format ?? "auto").render(refsTable(title, undefined, refs)),
  );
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
  args: { customer: string; query?: string; format?: "table" | "plain" | "auto" },
): Promise<void> {
  const ctx = await currentCtx(app);
  const customer = await resolveCustomerArg(app, ctx, args.customer);
  const refs = await app.timesheetAutocomplete.query(ctx, "task", args.query ?? "", {
    customerId: customer.id,
  });
  const subtitle = customer.display
    ? `Customer: ${customer.display} (id=${customer.id})`
    : `Customer id: ${customer.id}`;
  const title = args.query
    ? `Tasks matching "${args.query}"`
    : "All tasks for customer";
  console.log(
    tableRenderer(args.format ?? "auto").render(refsTable(title, subtitle, refs)),
  );
}

export async function findItems(
  app: AppContext,
  args: { customer: string; query?: string; format?: "table" | "plain" | "auto" },
): Promise<void> {
  const ctx = await currentCtx(app);
  const customer = await resolveCustomerArg(app, ctx, args.customer);
  const refs = await app.timesheetAutocomplete.query(ctx, "item", args.query ?? "", {
    customerId: customer.id,
  });
  const subtitle = customer.display
    ? `Customer: ${customer.display} (id=${customer.id})`
    : `Customer id: ${customer.id}`;
  const title = args.query
    ? `Items matching "${args.query}"`
    : "All items for customer";
  console.log(
    tableRenderer(args.format ?? "auto").render(refsTable(title, subtitle, refs)),
  );
}
