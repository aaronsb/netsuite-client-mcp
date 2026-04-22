import * as cheerio from "cheerio";
import type { Ref } from "../../domain/timesheet.js";

/**
 * Parses the HTML returned by the Weekly Timesheet autocomplete endpoint
 * (`weeklytimebill.nl?...&l=T&q=<field>&st=<query>`). Candidates are rendered
 * as `<tr uir-multiselect-id='<id>'>` with a `setTarget('<display>','<id>')`
 * onclick handler in the row's first link.
 */
export class AutocompleteParser {
  parse(html: string): Ref[] {
    const $ = cheerio.load(html);
    const out: Ref[] = [];
    $("tr[uir-multiselect-id]").each((_, el) => {
      const id = $(el).attr("uir-multiselect-id") ?? "";
      if (!id) return;
      const onclick = $(el).find("a[onclick]").first().attr("onclick") ?? "";
      const display = extractSetTargetDisplay(onclick);
      if (display === null) return;
      out.push({ id, display });
    });
    return out;
  }
}

/** Pulls the first JS string argument out of `setTarget('<display>','<id>')`. */
function extractSetTargetDisplay(onclick: string): string | null {
  const m = onclick.match(/setTarget\('((?:[^'\\]|\\.)*)'/);
  if (!m) return null;
  return m[1]!.replace(/\\'/g, "'").replace(/\\\\/g, "\\");
}
