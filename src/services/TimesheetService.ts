import type {
  DayIndex,
  TimesheetForm,
  TimesheetRow,
  TimesheetSummary,
} from "../domain/timesheet.js";
import type { NetSuiteClient } from "../infra/http/NetSuiteClient.js";
import type { SublistCodec } from "../infra/parsing/SublistCodec.js";
import type { TimesheetFormParser } from "../infra/parsing/TimesheetFormParser.js";
import type { TimesheetListParser } from "../infra/parsing/TimesheetListParser.js";

const LIST_PATH = "/app/accounting/transactions/weeklytimelist.nl";
const FORM_PATH = "/app/accounting/transactions/time/weeklytimebill.nl";

export type WeekSelector =
  | { kind: "id"; id: string }
  | { kind: "date"; startDate: string }
  | { kind: "relative"; offset: "this" | "last" };

export type SetHoursInput = {
  week: WeekSelector;
  /** Match a row by customer id (exact) or display substring (case-insensitive). */
  customer: string;
  day: DayIndex;
  /** "H:MM" or empty string to clear. */
  hours: string;
};

export class TimesheetService {
  constructor(
    private readonly client: NetSuiteClient,
    private readonly listParser: TimesheetListParser,
    private readonly formParser: TimesheetFormParser,
    private readonly codec: SublistCodec,
  ) {}

  async listWeeks(): Promise<TimesheetSummary[]> {
    const res = await this.client.get(LIST_PATH);
    if (!res.ok) {
      throw new Error(`weeklytimelist.nl returned HTTP ${res.status}`);
    }
    return this.listParser.parse(await res.text());
  }

  async showWeek(selector: WeekSelector): Promise<TimesheetForm> {
    const id = await this.resolveWeekId(selector);
    const res = await this.client.get(`${FORM_PATH}?id=${id}&e=T`);
    if (!res.ok) {
      throw new Error(`weeklytimebill.nl returned HTTP ${res.status}`);
    }
    return this.formParser.parse(await res.text());
  }

  async setHours(input: SetHoursInput): Promise<{ before: string; after: string; week: TimesheetForm }> {
    const form = await this.showWeek(input.week);
    const row = findRow(form.rows, input.customer);
    if (!row) {
      throw new Error(
        `No row in week ${form.startDate} matches customer "${input.customer}". Available: ${form.rows.map((r) => r.customer.display).join(" | ")}`,
      );
    }
    const currentCell = row.cells[input.day];
    if (!currentCell) throw new Error(`Day index ${input.day} out of range`);
    const before = currentCell.hours ?? "";
    const after = input.hours;

    const mutatedRow: TimesheetRow = {
      ...row,
      cells: row.cells.map((c, i) =>
        i === input.day ? { ...c, hours: after === "" ? null : after } : c,
      ),
      total: sumHours(row.cells.map((c, i) => (i === input.day ? after : c.hours ?? ""))),
      linechanged: true,
    };
    const mutatedRows = form.rows.map((r) => (r === row ? mutatedRow : r));

    const body = this.encodePostBody(form, mutatedRows);
    const res = await this.client.post(FORM_PATH, body);
    if (!res.ok) {
      throw new Error(`Save POST returned HTTP ${res.status}`);
    }
    // Re-read to show the user the new state.
    const after_form = await this.showWeek({ kind: "id", id: form.id });
    return { before, after, week: after_form };
  }

  private async resolveWeekId(selector: WeekSelector): Promise<string> {
    if (selector.kind === "id") return selector.id;
    const weeks = await this.listWeeks();
    if (selector.kind === "date") {
      const match = weeks.find((w) => w.startDate === selector.startDate);
      if (!match) throw new Error(`No timesheet for week starting ${selector.startDate}`);
      return match.id;
    }
    // relative "this" or "last"
    const sorted = [...weeks].sort((a, b) => b.startDate.localeCompare(a.startDate));
    const idx = selector.offset === "this" ? 0 : 1;
    const target = sorted[idx];
    if (!target) throw new Error(`Cannot resolve relative week "${selector.offset}"`);
    return target.id;
  }

  private encodePostBody(form: TimesheetForm, rows: readonly TimesheetRow[]): URLSearchParams {
    const body = new URLSearchParams();
    // Start with every hidden field from the original form.
    for (const [k, v] of Object.entries(form.topLevelFields)) {
      body.set(k, v);
    }
    // Override the ones that need to change.
    body.set("timeitemdata", this.codec.encodeTimeitemData(rows));
    body.set("totalhours", sumHours(rows.flatMap((r) => r.cells.map((c) => c.hours ?? ""))));
    body.set("submitter", "Save");
    // Ensure we're not accidentally re-submitting for approval.
    body.delete("savesubmit");
    return body;
  }
}

function findRow(rows: readonly TimesheetRow[], customerQuery: string): TimesheetRow | undefined {
  // Exact id match first.
  const byId = rows.find((r) => r.customer.id === customerQuery);
  if (byId) return byId;
  // Case-insensitive substring match on display.
  const q = customerQuery.toLowerCase();
  return rows.find((r) => r.customer.display.toLowerCase().includes(q));
}

/** Sum "H:MM" strings and return "H:MM". Empty strings treated as 0. */
function sumHours(hourStrings: readonly string[]): string {
  let totalMinutes = 0;
  for (const s of hourStrings) {
    if (!s) continue;
    const m = s.match(/^(\d+):(\d{1,2})$/);
    if (!m) continue;
    totalMinutes += Number(m[1]) * 60 + Number(m[2]);
  }
  const h = Math.floor(totalMinutes / 60);
  const mm = totalMinutes % 60;
  return `${h}:${String(mm).padStart(2, "0")}`;
}
