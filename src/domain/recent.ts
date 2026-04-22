import type { Ref } from "./timesheet.js";

/** One recently-used (customer, task, item) tuple. Lives in recent.json and
 *  doubles as the shape an MCP tool would surface back to the LLM so it can
 *  pick by ID without re-searching. */
export type RecentEntry = {
  customer: Ref;
  task: Ref;
  item: Ref;
  /** ISO 8601 timestamp of the last save that touched this tuple. */
  lastUsedAt: string;
  /** How many times this tuple has been saved to — useful signal for ranking. */
  useCount: number;
};
