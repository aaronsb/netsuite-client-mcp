import type {
  DayIndex,
  TimesheetCell,
  TimesheetForm,
  TimesheetRow,
  TimesheetSummary,
  Ref,
} from "../domain/timesheet.js";
import type { NetSuiteClient } from "../infra/http/NetSuiteClient.js";
import { FIELD_COUNT, type SublistCodec } from "../infra/parsing/SublistCodec.js";
import type { TimesheetFormParser } from "../infra/parsing/TimesheetFormParser.js";
import type { TimesheetListParser } from "../infra/parsing/TimesheetListParser.js";
import type { RecentStore } from "../infra/storage/RecentStore.js";
import type { ResolveContext, TimesheetAutocomplete } from "./TimesheetAutocomplete.js";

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

export type AddEntryInput = {
  week: WeekSelector;
  /** Customer search term — passed to autocomplete. Ignored when `customerRef`
   *  is provided. */
  customer?: string;
  /** Pre-resolved customer Ref (skips autocomplete). One of `customer` or
   *  `customerRef` must be provided. */
  customerRef?: Ref;
  task?: string;
  taskRef?: Ref;
  item?: string;
  itemRef?: Ref;
  day: DayIndex;
  /** "H:MM". */
  hours: string;
  /** Defaults to true. */
  billable?: boolean;
};

export type AddEntryResult = {
  /** Timesheet state after the write. */
  form: TimesheetForm;
  /** True when the entry merged into an existing (customer, task, item) row. */
  merged: boolean;
  /** The row affected, as it exists after the save. */
  row: TimesheetRow;
};

export type DeleteEntryInput = {
  week: WeekSelector;
  customer?: string;
  customerRef?: Ref;
  task?: string;
  taskRef?: Ref;
  item?: string;
  itemRef?: Ref;
  day: DayIndex;
};

export type DeleteEntryResult = {
  form: TimesheetForm;
  /** The row after the write, or null if the server removed the row
   *  entirely (can happen when all cells are cleared and no timebills
   *  remain to keep it alive). */
  row: TimesheetRow | null;
  /** The hours that were cleared from the target cell. */
  before: string;
};

export type DeleteEntryPreview = {
  refs: { customer: Ref; task: Ref; item: Ref };
  week: { id: string; startDate: string; endDate: string; version: number };
  day: DayIndex;
  before: string;
  rowTotalBefore: string;
  rowTotalAfter: string;
  body: URLSearchParams;
};

export type AddEntryPreview = {
  refs: { customer: Ref; task: Ref; item: Ref };
  week: { id: string; startDate: string; endDate: string; version: number };
  day: DayIndex;
  hours: string;
  billable: boolean;
  /** Whether this would merge into an existing row or create a new one. */
  merge: "merge" | "new";
  /** For merges, the affected row's current total before the write. */
  existingRowTotal: string | null;
  /** Encoded body that *would* be POSTed (useful for deep inspection). */
  body: URLSearchParams;
};

export class TimesheetService {
  constructor(
    private readonly client: NetSuiteClient,
    private readonly listParser: TimesheetListParser,
    private readonly formParser: TimesheetFormParser,
    private readonly codec: SublistCodec,
    private readonly autocomplete: TimesheetAutocomplete,
    private readonly recentStore: RecentStore,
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

  /** Resolve refs, compute the mutation, and return a preview — without POSTing.
   *  Used both by `addEntry` (which then POSTs) and by `previewEntry` (dry run). */
  private async prepareEntry(input: AddEntryInput): Promise<{
    preview: AddEntryPreview;
    form: TimesheetForm;
    mutatedRows: TimesheetRow[];
  }> {
    const form = await this.showWeek(input.week);
    const ctx: ResolveContext = {
      cf: form.topLevelFields["customform"] ?? "",
      weekId: form.id,
      employee: form.topLevelFields["employee"] ?? "",
    };
    const customer =
      input.customerRef ??
      (await this.autocomplete.resolveOne(ctx, "customer", requireQuery(input.customer, "customer")));
    const task =
      input.taskRef ??
      (await this.autocomplete.resolveOne(ctx, "task", input.task ?? "", {
        customerId: customer.id,
      }));
    const item =
      input.itemRef ??
      (await this.autocomplete.resolveOne(ctx, "item", requireQuery(input.item, "item"), {
        customerId: customer.id,
      }));

    const existing = form.rows.find(
      (r) =>
        r.customer.id === customer.id &&
        (r.task?.id ?? "") === task.id &&
        (r.item?.id ?? "") === item.id,
    );

    const billable = input.billable ?? true;
    let mutatedRows: TimesheetRow[];
    let merge: "merge" | "new";
    let existingRowTotal: string | null;
    if (existing) {
      const currentCell = existing.cells[input.day];
      if (!currentCell) throw new Error(`Day index ${input.day} out of range`);
      if (currentCell.hours && currentCell.hours !== "") {
        throw new Error(
          `Row "${existing.customer.display}" already has ${currentCell.hours} on that day — use \`ns time set-hours\` to overwrite.`,
        );
      }
      const mutatedCells = existing.cells.map((c, i) =>
        i === input.day ? { ...c, hours: input.hours } : c,
      );
      mutatedRows = form.rows.map((r) =>
        r === existing
          ? {
              ...existing,
              cells: mutatedCells,
              total: sumHours(mutatedCells.map((c) => c.hours ?? "")),
              linechanged: true,
            }
          : r,
      );
      merge = "merge";
      existingRowTotal = existing.total;
    } else {
      mutatedRows = [
        ...form.rows,
        buildNewRow({ customer, task, item, day: input.day, hours: input.hours, billable }),
      ];
      merge = "new";
      existingRowTotal = null;
    }

    const body = this.encodePostBody(form, mutatedRows);
    const preview: AddEntryPreview = {
      refs: { customer, task, item },
      week: { id: form.id, startDate: form.startDate, endDate: form.endDate, version: form.version },
      day: input.day,
      hours: input.hours,
      billable,
      merge,
      existingRowTotal,
      body,
    };
    return { preview, form, mutatedRows };
  }

  async previewEntry(input: AddEntryInput): Promise<AddEntryPreview> {
    const { preview } = await this.prepareEntry(input);
    return preview;
  }

  async addEntry(input: AddEntryInput): Promise<AddEntryResult> {
    const { preview, form } = await this.prepareEntry(input);
    const res = await this.client.post(FORM_PATH, preview.body);
    if (!res.ok) {
      throw new Error(`Save POST returned HTTP ${res.status}`);
    }
    const afterForm = await this.showWeek({ kind: "id", id: form.id });
    const { customer, task, item } = preview.refs;
    const affected =
      afterForm.rows.find(
        (r) =>
          r.customer.id === customer.id &&
          (r.task?.id ?? "") === task.id &&
          (r.item?.id ?? "") === item.id,
      ) ?? null;
    if (!affected) {
      throw new Error(
        `Save POST returned 2xx but no row for customer=${customer.id} task=${task.id} item=${item.id} after reload.`,
      );
    }
    await this.recentStore.record({ customer, task, item });
    return { form: afterForm, merged: preview.merge === "merge", row: affected };
  }

  private async prepareDelete(input: DeleteEntryInput): Promise<{
    preview: DeleteEntryPreview;
    form: TimesheetForm;
    mutatedRows: TimesheetRow[];
    targetRow: TimesheetRow;
  }> {
    const form = await this.showWeek(input.week);
    const ctx: ResolveContext = {
      cf: form.topLevelFields["customform"] ?? "",
      weekId: form.id,
      employee: form.topLevelFields["employee"] ?? "",
    };
    const customer =
      input.customerRef ??
      (await this.autocomplete.resolveOne(ctx, "customer", requireQuery(input.customer, "customer")));
    const task =
      input.taskRef ??
      (await this.autocomplete.resolveOne(ctx, "task", input.task ?? "", {
        customerId: customer.id,
      }));
    const item =
      input.itemRef ??
      (await this.autocomplete.resolveOne(ctx, "item", requireQuery(input.item, "item"), {
        customerId: customer.id,
      }));

    const targetRow = form.rows.find(
      (r) =>
        r.customer.id === customer.id &&
        (r.task?.id ?? "") === task.id &&
        (r.item?.id ?? "") === item.id,
    );
    if (!targetRow) {
      throw new Error(
        `No row on ${form.startDate} matches (customer=${customer.id}, task=${task.id}, item=${item.id}).`,
      );
    }
    const currentCell = targetRow.cells[input.day];
    if (!currentCell) throw new Error(`Day index ${input.day} out of range`);
    const before = currentCell.hours ?? "";
    if (!before) {
      throw new Error(
        `Day already empty on row "${targetRow.customer.display}" — nothing to delete.`,
      );
    }

    const mutatedCells = targetRow.cells.map((c, i) =>
      i === input.day ? { ...c, hours: null } : c,
    );
    const rowTotalAfter = sumHours(mutatedCells.map((c) => c.hours ?? ""));
    const mutatedRow: TimesheetRow = {
      ...targetRow,
      cells: mutatedCells,
      total: rowTotalAfter,
      linechanged: true,
    };
    const mutatedRows = form.rows.map((r) => (r === targetRow ? mutatedRow : r));
    const body = this.encodePostBody(form, mutatedRows);

    const preview: DeleteEntryPreview = {
      refs: { customer, task, item },
      week: { id: form.id, startDate: form.startDate, endDate: form.endDate, version: form.version },
      day: input.day,
      before,
      rowTotalBefore: targetRow.total,
      rowTotalAfter,
      body,
    };
    return { preview, form, mutatedRows, targetRow };
  }

  async previewDelete(input: DeleteEntryInput): Promise<DeleteEntryPreview> {
    const { preview } = await this.prepareDelete(input);
    return preview;
  }

  async deleteEntry(input: DeleteEntryInput): Promise<DeleteEntryResult> {
    const { preview, form } = await this.prepareDelete(input);
    const res = await this.client.post(FORM_PATH, preview.body);
    if (!res.ok) {
      throw new Error(`Delete POST returned HTTP ${res.status}`);
    }
    const afterForm = await this.showWeek({ kind: "id", id: form.id });
    const { customer, task, item } = preview.refs;
    const afterRow =
      afterForm.rows.find(
        (r) =>
          r.customer.id === customer.id &&
          (r.task?.id ?? "") === task.id &&
          (r.item?.id ?? "") === item.id,
      ) ?? null;
    await this.recentStore.record({ customer, task, item });
    return { form: afterForm, row: afterRow, before: preview.before };
  }

  /** Build the POST body for a submit-for-approval without firing it. Used
   *  by `previewSubmit`; `submitWeek` uses the same body and then POSTs. */
  private async buildSubmitBody(
    selector: WeekSelector,
  ): Promise<{ form: TimesheetForm; body: URLSearchParams }> {
    const form = await this.showWeek(selector);
    // Echo every row with linechanged=F so the server treats the POST as a pure
    // submit, not a re-save. Row-merge model doc describes linechanged=F as
    // "row present but not modified, skip server write."
    const echoed = form.rows.map((r) => ({ ...r, linechanged: false }));
    const body = this.encodePostBody(form, echoed, "submit");
    return { form, body };
  }

  async previewSubmit(
    selector: WeekSelector,
  ): Promise<{ form: TimesheetForm; body: URLSearchParams }> {
    return this.buildSubmitBody(selector);
  }

  async submitWeek(
    selector: WeekSelector,
  ): Promise<{ before: TimesheetForm; after: TimesheetForm }> {
    const { form, body } = await this.buildSubmitBody(selector);
    const res = await this.client.post(FORM_PATH, body);
    if (!res.ok) {
      throw new Error(`Submit POST returned HTTP ${res.status}`);
    }
    const after = await this.showWeek({ kind: "id", id: form.id });
    return { before: form, after };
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
    if (row.task && row.item) {
      await this.recentStore.record({
        customer: row.customer,
        task: row.task,
        item: row.item,
      });
    }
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

  private encodePostBody(
    form: TimesheetForm,
    rows: readonly TimesheetRow[],
    action: "save" | "submit" = "save",
  ): URLSearchParams {
    const body = new URLSearchParams();
    // Start with every hidden field from the original form.
    for (const [k, v] of Object.entries(form.topLevelFields)) {
      body.set(k, v);
    }
    // Override the ones that need to change.
    body.set("timeitemdata", this.codec.encodeTimeitemData(rows));
    body.set("totalhours", sumHours(rows.flatMap((r) => r.cells.map((c) => c.hours ?? ""))));
    if (action === "save") {
      body.set("submitter", "Save");
      body.delete("savesubmit");
    } else {
      body.set("savesubmit", "Submit");
      body.delete("submitter");
    }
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

function requireQuery(value: string | undefined, label: string): string {
  if (value === undefined) {
    throw new Error(
      `No ${label} provided. Pass -${label[0]} <query> or --${label}-id <id>.`,
    );
  }
  return value;
}

/** Build a fresh TimesheetRow with empty rawFields. `SublistCodec.fieldsFromRow`
 *  will overlay the domain-managed fields at encode time; remaining fields stay
 *  blank, which lets the server backfill billingclass/department/rate from
 *  the employee profile. */
function buildNewRow(input: {
  customer: Ref;
  task: Ref;
  item: Ref;
  day: DayIndex;
  hours: string;
  billable: boolean;
}): TimesheetRow {
  const cells: TimesheetCell[] = [];
  for (let d = 0; d < 7; d++) {
    cells.push({
      hours: d === input.day ? input.hours : null,
      timebillId: null,
      statusHours: null,
      billed: false,
      posted: false,
    });
  }
  return {
    id: null,
    customer: input.customer,
    task: input.task,
    item: input.item,
    billable: input.billable,
    cells,
    total: sumHours(cells.map((c) => c.hours ?? "")),
    linechanged: true,
    rawFields: Object.freeze(Array.from({ length: FIELD_COUNT }, () => "")),
  };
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
