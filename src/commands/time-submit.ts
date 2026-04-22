import type { AppContext } from "../compose.js";
import type { TimesheetForm } from "../domain/timesheet.js";
import type { WeekSelector } from "../services/TimesheetService.js";

export type TimeSubmitArgs = {
  week: WeekSelector;
  confirm?: boolean;
};

export async function timeSubmit(app: AppContext, args: TimeSubmitArgs): Promise<void> {
  if (!args.confirm) {
    await printPreview(app, args.week);
    return;
  }
  // Capture status BEFORE firing; otherwise both lookups see the post-submit
  // state and we report a no-op "X → X" transition.
  const { form: preForm } = await app.timesheetService.previewSubmit(args.week);
  const beforeStatus = await lookupStatus(app, preForm.id);
  const { before, after } = await app.timesheetService.submitWeek({
    kind: "id",
    id: preForm.id,
  });
  const afterStatus = await lookupStatus(app, after.id);
  console.log(
    `Submitted week ${before.startDate} → ${before.endDate} (timesheet id=${before.id}) for approval.`,
  );
  console.log(`  status: ${beforeStatus ?? "(unknown)"} → ${afterStatus ?? "(unknown)"}`);
  console.log(`  total:  ${sumWeekTotal(after)}`);
  console.log(`Run \`ns weeks list\` to verify.`);
}

async function printPreview(app: AppContext, week: WeekSelector): Promise<void> {
  const { form, body } = await app.timesheetService.previewSubmit(week);
  const status = await lookupStatus(app, form.id);
  console.log("SUBMIT PREVIEW — no POST will be made unless you re-run with --confirm.\n");
  console.log(
    `Week:     ${form.startDate} → ${form.endDate}  (timesheet id=${form.id}, version=${form.version})`,
  );
  console.log(`Status:   ${status ?? "(unknown — not found in weeks list)"}`);
  console.log(`Total:    ${sumWeekTotal(form)} across ${form.rows.length} row(s)\n`);
  for (const r of form.rows) {
    console.log(`  ${r.customer.display} — ${r.total}`);
    if (r.task) console.log(`    task: ${r.task.display}`);
    if (r.item) console.log(`    item: ${r.item.display}`);
  }
  console.log("");
  console.log(`POST body: ${body.toString().length} bytes, savesubmit=Submit`);
  console.log("");
  console.log("Submitting will:");
  console.log("  - Flip approval status from Open to Pending Approval (or equivalent)");
  console.log("  - Initiate the approval workflow (notifies your supervisor)");
  console.log("  - CANNOT be undone from this CLI");
  console.log("");
  console.log("To proceed, re-run with --confirm.");
}

async function lookupStatus(app: AppContext, timesheetId: string): Promise<string | null> {
  const weeks = await app.timesheetService.listWeeks();
  return weeks.find((w) => w.id === timesheetId)?.status ?? null;
}

function sumWeekTotal(form: TimesheetForm): string {
  let totalMinutes = 0;
  for (const r of form.rows) {
    for (const c of r.cells) {
      if (!c.hours) continue;
      const m = c.hours.match(/^(\d+):(\d{1,2})$/);
      if (m) totalMinutes += Number(m[1]) * 60 + Number(m[2]);
    }
  }
  const h = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  return `${h}:${String(mm).padStart(2, "0")}`;
}
