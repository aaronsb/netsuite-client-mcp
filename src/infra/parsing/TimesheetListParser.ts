import * as cheerio from "cheerio";
import type { TimesheetSummary } from "../../domain/timesheet.js";
import { netSuiteDateToIso } from "./dates.js";

/**
 * Parses the HTML of `/app/accounting/transactions/weeklytimelist.nl` into
 * a list of timesheet summaries, one per week.
 */
export class TimesheetListParser {
  parse(html: string): TimesheetSummary[] {
    const $ = cheerio.load(html);
    const summaries: TimesheetSummary[] = [];

    // Each timesheet row has an Edit link with `?id=...&e=T`. Use these as anchors.
    $('a[href*="weeklytimebill.nl"][href*="e=T"]').each((_, el) => {
      const href = $(el).attr("href");
      if (!href) return;
      const id = extractId(href);
      if (!id) return;
      const tr = $(el).closest("tr");
      const cellTexts = tr
        .find("td")
        .map((_i, td) => $(td).text().replace(/\s+/g, " ").trim())
        .get();

      // Expected columns (observed on the reference account):
      // 0: "Edit | View" 1: id 2: employee name 3: start date 4: total hours 5: status
      const startDateRaw = cellTexts[3];
      const totalHoursRaw = cellTexts[4];
      const statusRaw = cellTexts[5];

      if (!startDateRaw || !totalHoursRaw) return;

      summaries.push({
        id,
        startDate: netSuiteDateToIso(startDateRaw),
        totalHours: totalHoursRaw,
        status: statusRaw && statusRaw !== "" ? statusRaw : null,
      });
    });

    return summaries;
  }
}

function extractId(href: string): string | null {
  const match = href.match(/[?&]id=(\d+)/);
  return match ? (match[1] ?? null) : null;
}
