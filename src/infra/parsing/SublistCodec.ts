import type { DayIndex, TimesheetCell, TimesheetRow } from "../../domain/timesheet.js";

/** NetSuite uses control characters as sublist delimiters. */
const FIELD_SEP = "\x01"; // SOH — between fields of a row
const ROW_SEP = "\x02"; // STX — between rows
const LIST_SEP = "\x05"; // ENQ — e.g. timelineidsOnLoad

/**
 * Canonical order of fields within a `timeitemdata` row for a Weekly Timesheet.
 * Verified by capturing 3 live save POSTs on 2026-04-22.
 * 82 fields total: 38 row-level + 35 daily (5 × 7 days) + 9 trailing.
 * The Praecipio-specific custom columns (tempo/jira/sna_*) appear here because they
 * exist on this account's custom form (customform=466). Other accounts may differ.
 */
export const ROW_FIELD_NAMES = [
  "id",
  "employeesub",
  "customer_display",
  "customer",
  "casetaskevent_display",
  "casetaskevent",
  "item_display",
  "item",
  "isbillable",
  "price_display",
  "price",
  "rate",
  "overriderate",
  "memo",
  "rejectionnote",
  "approvalstatus",
  "custcol_timebill_tempo_worklog_id",
  "custcol_sna_acct_key",
  "billingclass",
  "department_display",
  "department",
  "location_display",
  "location",
  "custcol_sna_emp_team",
  "custcol_timebill_tempo_cloud_wrklg_id",
  "cseg_paactivitycode",
  "custcol_sna_billing_rate",
  "custcol_timebill_issue_id",
  "billingsubsidiary",
  "custcol_sna_team",
  "class",
  "timemodified",
  "outsideprojectplan",
  "supervisorapproval",
  "isexempt",
  "isproductive",
  "isutilized",
  "hassupervisor",
  "hours0",
  "timebill0",
  "statushours0",
  "billed0",
  "posted0",
  "hours1",
  "timebill1",
  "statushours1",
  "billed1",
  "posted1",
  "hours2",
  "timebill2",
  "statushours2",
  "billed2",
  "posted2",
  "hours3",
  "timebill3",
  "statushours3",
  "billed3",
  "posted3",
  "hours4",
  "timebill4",
  "statushours4",
  "billed4",
  "posted4",
  "hours5",
  "timebill5",
  "statushours5",
  "billed5",
  "posted5",
  "hours6",
  "timebill6",
  "statushours6",
  "billed6",
  "posted6",
  "hourstotal",
  "editable",
  "projecttaskassignment",
  "timetype",
  "isbillableenabled",
  "lastselectedbillable",
  "taskbillingclassslave",
  "linechanged",
  "internalemployee",
] as const;

export type RowFieldName = (typeof ROW_FIELD_NAMES)[number];

export const ROW_FIELD_INDEX: Readonly<Record<RowFieldName, number>> =
  Object.freeze(
    Object.fromEntries(ROW_FIELD_NAMES.map((n, i) => [n, i])) as Record<RowFieldName, number>,
  );

export const FIELD_COUNT = ROW_FIELD_NAMES.length;

function dayFieldIndex(day: DayIndex, suffix: "hours" | "timebill" | "statushours" | "billed" | "posted"): number {
  return ROW_FIELD_INDEX[`${suffix}${day}` as RowFieldName];
}

/**
 * Pure-function codec for the control-character-delimited sublist format
 * used by NetSuite's Weekly Timesheet form (customform=466).
 */
export class SublistCodec {
  /** Decode `timeitemdata` into structured rows, preserving all raw field values. */
  decodeTimeitemData(raw: string): TimesheetRow[] {
    if (raw === "") return [];
    const rowStrings = raw.split(ROW_SEP);
    const rows: TimesheetRow[] = [];
    for (const rowString of rowStrings) {
      // An empty trailing row separator ("...\x02") yields a final empty string — skip.
      if (rowString === "") continue;
      const fields = rowString.split(FIELD_SEP);
      // Pad short rows to the canonical length so indexing is always safe.
      while (fields.length < FIELD_COUNT) fields.push("");
      rows.push(this.rowFromFields(fields));
    }
    return rows;
  }

  /** Encode rows back into a `timeitemdata` string, echoing rawFields verbatim with domain overrides applied. */
  encodeTimeitemData(rows: readonly TimesheetRow[]): string {
    return rows.map((row) => this.fieldsFromRow(row).join(FIELD_SEP)).join(ROW_SEP);
  }

  /** `timelineidsOnLoad` is a %05-separated list of timebill ids. */
  decodeTimelineIds(raw: string): string[] {
    if (raw === "") return [];
    return raw.split(LIST_SEP).filter((x) => x !== "");
  }

  encodeTimelineIds(ids: readonly string[]): string {
    return ids.join(LIST_SEP);
  }

  private rowFromFields(fields: string[]): TimesheetRow {
    const get = (name: RowFieldName): string => fields[ROW_FIELD_INDEX[name]] ?? "";
    const cells: TimesheetCell[] = [];
    for (let d = 0; d < 7; d++) {
      const day = d as DayIndex;
      const hoursRaw = get(`hours${day}` as RowFieldName);
      cells.push({
        hours: hoursRaw === "" ? null : hoursRaw,
        timebillId: get(`timebill${day}` as RowFieldName) || null,
        statusHours: get(`statushours${day}` as RowFieldName) || null,
        billed: get(`billed${day}` as RowFieldName) === "T",
        posted: get(`posted${day}` as RowFieldName) === "T",
      });
    }
    return {
      id: get("id") || null,
      customer: { id: get("customer"), display: get("customer_display") },
      task:
        get("casetaskevent") === ""
          ? null
          : { id: get("casetaskevent"), display: get("casetaskevent_display") },
      item: get("item") === "" ? null : { id: get("item"), display: get("item_display") },
      billable: get("isbillable") === "T",
      cells,
      total: get("hourstotal"),
      linechanged: get("linechanged") === "T",
      rawFields: Object.freeze([...fields]),
    };
  }

  private fieldsFromRow(row: TimesheetRow): string[] {
    const fields = [...row.rawFields];
    // Overwrite domain-managed fields. Anything not listed here is echoed from rawFields.
    fields[ROW_FIELD_INDEX["id"]] = row.id ?? "";
    fields[ROW_FIELD_INDEX["customer_display"]] = row.customer.display;
    fields[ROW_FIELD_INDEX["customer"]] = row.customer.id;
    fields[ROW_FIELD_INDEX["casetaskevent_display"]] = row.task?.display ?? "";
    fields[ROW_FIELD_INDEX["casetaskevent"]] = row.task?.id ?? "";
    fields[ROW_FIELD_INDEX["item_display"]] = row.item?.display ?? "";
    fields[ROW_FIELD_INDEX["item"]] = row.item?.id ?? "";
    fields[ROW_FIELD_INDEX["isbillable"]] = row.billable ? "T" : "F";
    fields[ROW_FIELD_INDEX["linechanged"]] = row.linechanged ? "T" : "F";
    fields[ROW_FIELD_INDEX["hourstotal"]] = row.total;
    for (let d = 0; d < 7; d++) {
      const day = d as DayIndex;
      const cell = row.cells[d];
      if (!cell) continue;
      fields[dayFieldIndex(day, "hours")] = cell.hours ?? "";
      fields[dayFieldIndex(day, "timebill")] = cell.timebillId ?? "";
      fields[dayFieldIndex(day, "statushours")] = cell.statusHours ?? "";
      fields[dayFieldIndex(day, "billed")] = cell.billed ? "T" : "F";
      fields[dayFieldIndex(day, "posted")] = cell.posted ? "T" : "F";
    }
    return fields;
  }
}
