import type { AppContext } from "../compose.js";

export async function recent(app: AppContext): Promise<void> {
  const entries = await app.recentStore.list();
  if (entries.length === 0) {
    console.log("No recent entries yet. Run `ns time add` or `ns time set-hours` to populate.");
    return;
  }
  console.log(`${entries.length} recent (customer, task, item) tuple${entries.length === 1 ? "" : "s"}:\n`);
  for (const e of entries) {
    console.log(`  customer: ${e.customer.id.padEnd(8)} ${e.customer.display}`);
    console.log(`  task:     ${e.task.id.padEnd(8)} ${e.task.display}`);
    console.log(`  item:     ${e.item.id.padEnd(8)} ${e.item.display}`);
    console.log(`  usage:    ${e.useCount}× (last ${e.lastUsedAt})`);
    console.log("");
  }
}
