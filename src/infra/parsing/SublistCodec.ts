import type { DayIndex, RowLayout, TimesheetCell, TimesheetRow } from "../../domain/timesheet.js";

/** NetSuite uses control characters as sublist delimiters. */
const FIELD_SEP = "\x01"; // SOH — between fields of a row
const ROW_SEP = "\x02"; // STX — between rows
const LIST_SEP = "\x05"; // ENQ — e.g. timelineidsOnLoad

/**
 * Pure-function codec for the control-character-delimited sublist format used
 * by NetSuite's Weekly Timesheet form. The per-tenant column set (order and
 * custom columns) is supplied via a `RowLayout` built from the server's
 * `timeitemfields` hidden input — the codec itself is layout-agnostic.
 */
export class SublistCodec {
  /** Decode `timeitemdata` into structured rows against the given layout. */
  decodeTimeitemData(raw: string, layout: RowLayout): TimesheetRow[] {
    if (raw === "") return [];
    const rowStrings = raw.split(ROW_SEP);
    const rows: TimesheetRow[] = [];
    for (const rowString of rowStrings) {
      // An empty trailing row separator ("...\x02") yields a final empty string — skip.
      if (rowString === "") continue;
      const fields = rowString.split(FIELD_SEP);
      // Pad short rows to the canonical length so indexing is always safe.
      while (fields.length < layout.count) fields.push("");
      rows.push(this.rowFromFields(fields, layout));
    }
    return rows;
  }

  /** Encode rows back into a `timeitemdata` string, echoing rawFields verbatim with domain overrides applied. */
  encodeTimeitemData(rows: readonly TimesheetRow[], layout: RowLayout): string {
    return rows.map((row) => this.fieldsFromRow(row, layout).join(FIELD_SEP)).join(ROW_SEP);
  }

  /** `timelineidsOnLoad` is a %05-separated list of timebill ids. */
  decodeTimelineIds(raw: string): string[] {
    if (raw === "") return [];
    return raw.split(LIST_SEP).filter((x) => x !== "");
  }

  encodeTimelineIds(ids: readonly string[]): string {
    return ids.join(LIST_SEP);
  }

  private rowFromFields(fields: string[], layout: RowLayout): TimesheetRow {
    const get = (name: string): string => fields[layout.indexOf(name)] ?? "";
    const cells: TimesheetCell[] = [];
    for (let d = 0; d < 7; d++) {
      const day = d as DayIndex;
      const hoursRaw = fields[layout.dayFieldIndex(day, "hours")] ?? "";
      cells.push({
        hours: hoursRaw === "" ? null : hoursRaw,
        timebillId: fields[layout.dayFieldIndex(day, "timebill")] || null,
        statusHours: fields[layout.dayFieldIndex(day, "statushours")] || null,
        billed: fields[layout.dayFieldIndex(day, "billed")] === "T",
        posted: fields[layout.dayFieldIndex(day, "posted")] === "T",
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
      memo: get("memo"),
      rawFields: Object.freeze([...fields]),
    };
  }

  private fieldsFromRow(row: TimesheetRow, layout: RowLayout): string[] {
    const fields = [...row.rawFields];
    // If the row was constructed fresh (empty rawFields), size it to the layout.
    while (fields.length < layout.count) fields.push("");
    // Overwrite domain-managed fields. Anything not listed here is echoed from rawFields.
    fields[layout.indexOf("id")] = row.id ?? "";
    fields[layout.indexOf("customer_display")] = row.customer.display;
    fields[layout.indexOf("customer")] = row.customer.id;
    fields[layout.indexOf("casetaskevent_display")] = row.task?.display ?? "";
    fields[layout.indexOf("casetaskevent")] = row.task?.id ?? "";
    fields[layout.indexOf("item_display")] = row.item?.display ?? "";
    fields[layout.indexOf("item")] = row.item?.id ?? "";
    fields[layout.indexOf("isbillable")] = row.billable ? "T" : "F";
    fields[layout.indexOf("memo")] = row.memo;
    fields[layout.indexOf("linechanged")] = row.linechanged ? "T" : "F";
    fields[layout.indexOf("hourstotal")] = row.total;
    // `editable` from a template row may be F (locked/Approved week) — that
    // tells the server "skip this row". Force T on every encoded row; the
    // server flips it back to F when it later locks the week.
    const editableIdx = layout.fieldNames.indexOf("editable");
    if (editableIdx >= 0) fields[editableIdx] = "T";
    for (let d = 0; d < 7; d++) {
      const day = d as DayIndex;
      const cell = row.cells[d];
      if (!cell) continue;
      fields[layout.dayFieldIndex(day, "hours")] = cell.hours ?? "";
      fields[layout.dayFieldIndex(day, "timebill")] = cell.timebillId ?? "";
      fields[layout.dayFieldIndex(day, "statushours")] = cell.statusHours ?? "";
      fields[layout.dayFieldIndex(day, "billed")] = cell.billed ? "T" : "F";
      fields[layout.dayFieldIndex(day, "posted")] = cell.posted ? "T" : "F";
    }
    return fields;
  }
}
