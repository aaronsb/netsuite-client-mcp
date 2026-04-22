import type { AppContext } from "../compose.js";
import { tableRenderer, type Table } from "../render/Table.js";

export type RecentArgs = {
  format?: "table" | "plain" | "auto";
};

export async function recent(app: AppContext, args: RecentArgs = {}): Promise<void> {
  const entries = await app.recentStore.list();
  const table: Table = {
    title: "Recent (customer · task · item) tuples",
    subtitle:
      entries.length > 0
        ? "Copy any ID column into `ns time add --…-id` or `ns time delete --…-id`."
        : undefined,
    columns: [
      { key: "customerId", header: "Cust ID", align: "right" },
      { key: "customer", header: "Customer" },
      { key: "taskId", header: "Task ID", align: "right" },
      { key: "task", header: "Task" },
      { key: "itemId", header: "Item ID", align: "right" },
      { key: "item", header: "Item" },
      { key: "usage", header: "Use", align: "right" },
      { key: "lastUsed", header: "Last used" },
    ],
    rows: entries.map((e) => ({
      customerId: e.customer.id,
      customer: e.customer.display,
      taskId: e.task.id,
      task: e.task.display,
      itemId: e.item.id,
      item: e.item.display,
      usage: String(e.useCount),
      lastUsed: e.lastUsedAt.replace("T", " ").replace(/\.\d+Z$/, "Z"),
    })),
    emptyMessage:
      "No recent entries yet. Run `ns time add` or `ns time set-hours` to populate.",
  };
  console.log(tableRenderer(args.format ?? "auto").render(table));
}
