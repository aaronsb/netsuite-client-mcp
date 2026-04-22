import type { TimesheetView } from "./TimesheetView.js";

/** One renderer per output surface. Table = human-readable TUI; plain =
 *  structured text cheap to parse for agents / MCP tool output. Same data,
 *  different shape. */
export interface TimesheetRenderer {
  render(view: TimesheetView): string;
}

export type RenderFormat = "table" | "plain";

/** Pick a renderer; "auto" chooses table when stdout is a TTY, plain otherwise
 *  (so piped output, MCP tool invocations, and CI logs are agent-friendly by
 *  default). */
export function resolveFormat(requested: RenderFormat | "auto"): RenderFormat {
  if (requested !== "auto") return requested;
  return process.stdout.isTTY ? "table" : "plain";
}
