import * as cheerio from "cheerio";
import { RowLayout, type TimesheetForm } from "../../domain/timesheet.js";
import { netSuiteDateToIso } from "./dates.js";
import type { SublistCodec } from "./SublistCodec.js";

const FIELD_SEP = "\x01";

/**
 * Parses the HTML of a Weekly Timesheet edit page (`...?id=X&e=T`) into a domain
 * TimesheetForm we can mutate and POST back.
 *
 * Key insight: NetSuite server-renders the already-serialized `timeitemdata`
 * flat string as a hidden input, so we don't have to reconstruct it from the
 * rendered table — we just read it, decode, mutate, re-encode.
 */
export class TimesheetFormParser {
  constructor(private readonly codec: SublistCodec) {}

  parse(html: string): TimesheetForm {
    const $ = cheerio.load(html);

    // NetSuite renders multiple <form> elements on the page (main, sublist editor,
    // workflow history, etc.) and some share field names (e.g. both main_form and
    // timeitem_form have an input named "id"). Scope extraction to main_form only.
    const mainForm = $("form#main_form");
    if (mainForm.length === 0) {
      throw new Error("No <form id='main_form'> found on timesheet page — layout may have changed.");
    }

    const topLevelFields: Record<string, string> = {};
    mainForm.find("input[type='hidden']").each((_, el) => {
      const name = $(el).attr("name");
      if (!name) return;
      topLevelFields[name] = $(el).attr("value") ?? "";
    });
    // The trandate and week-of text box is a text input, not hidden — grab it too.
    const trandate = mainForm.find("input[name='trandate']").attr("value");
    if (trandate) topLevelFields["trandate"] = trandate;

    const id = requireField(topLevelFields, "id");
    const csrfToken = requireField(topLevelFields, "_csrf");
    const startDateRaw = requireField(topLevelFields, "startdate");
    const endDateRaw = requireField(topLevelFields, "enddate");
    const versionRaw = requireField(topLevelFields, "version");
    const timeitemfields = requireField(topLevelFields, "timeitemfields");
    const timeitemdata = topLevelFields["timeitemdata"] ?? "";
    const timelineidsRaw = topLevelFields["timelineidsOnLoad"] ?? "";

    const layout = new RowLayout(timeitemfields.split(FIELD_SEP));

    return {
      id,
      startDate: netSuiteDateToIso(startDateRaw),
      endDate: netSuiteDateToIso(endDateRaw),
      csrfToken,
      version: Number.parseInt(versionRaw, 10),
      rows: this.codec.decodeTimeitemData(timeitemdata, layout),
      timelineIdsOnLoad: this.codec.decodeTimelineIds(timelineidsRaw),
      topLevelFields,
      layout,
    };
  }
}

function requireField(fields: Record<string, string>, name: string): string {
  const v = fields[name];
  if (v === undefined || v === "") {
    throw new Error(`Expected '${name}' field missing from timesheet form HTML`);
  }
  return v;
}
