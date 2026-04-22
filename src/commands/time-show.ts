import type { AppContext } from "../compose.js";
import { resolveFormat, type RenderFormat } from "../render/TimesheetRenderer.js";
import { TimesheetPlainRenderer } from "../render/TimesheetPlainRenderer.js";
import { TimesheetTableRenderer } from "../render/TimesheetTableRenderer.js";
import { viewFromForm } from "../render/TimesheetView.js";
import type { WeekSelector } from "../services/TimesheetService.js";

export type TimeShowArgs = {
  week: WeekSelector;
  format?: RenderFormat | "auto";
};

export async function timeShow(app: AppContext, args: TimeShowArgs): Promise<void> {
  const form = await app.timesheetService.showWeek(args.week);
  const view = viewFromForm(form);
  const renderer =
    resolveFormat(args.format ?? "auto") === "plain"
      ? new TimesheetPlainRenderer()
      : new TimesheetTableRenderer();
  console.log(renderer.render(view));
}
