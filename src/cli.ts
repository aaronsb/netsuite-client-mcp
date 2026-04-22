#!/usr/bin/env node
import { Command } from "commander";
import { buildApp } from "./compose.js";
import { cookiesImport } from "./commands/cookies-import.js";
import { login } from "./commands/login.js";
import { status } from "./commands/status.js";
import { timeSetHours } from "./commands/time-set-hours.js";
import { timeShow } from "./commands/time-show.js";
import { weeksList } from "./commands/weeks-list.js";
import type { WeekSelector } from "./services/TimesheetService.js";

function parseWeek(input: string): WeekSelector {
  if (input === "this" || input === "last") {
    return { kind: "relative", offset: input };
  }
  if (/^\d+$/.test(input)) {
    return { kind: "id", id: input };
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    return { kind: "date", startDate: input };
  }
  throw new Error(`Unrecognized --week "${input}". Use this | last | <id> | <YYYY-MM-DD>.`);
}

const program = new Command();
const app = buildApp();

program
  .name("ns")
  .description("Per-user NetSuite time tracking. Zero admin cooperation required.")
  .version("0.1.0");

program
  .command("login")
  .description("Open a browser, log in through Okta, save cookies.")
  .action(() => login(app));

program
  .command("status")
  .description("Check whether saved cookies still work (no browser needed).")
  .action(() => status(app));

const cookies = program.command("cookies").description("Cookie store management (dev).");
cookies
  .command("import")
  .description("Seed the cookie store from a pasted `Cookie:` header (or a file containing one).")
  .option("--cookie-header <header>", "The raw Cookie header value")
  .option("--from-file <path>", "Read the Cookie header from a file")
  .action((opts) => cookiesImport(app, opts));

const weeks = program.command("weeks").description("Weekly timesheet navigation.");
weeks
  .command("list")
  .description("List all available weekly timesheets.")
  .action(() => weeksList(app));

const time = program.command("time").description("Time entry read/write.");
time
  .command("show")
  .description("Show rows and per-day hours for a week.")
  .option("-w, --week <selector>", "Week: this | last | <id> | <YYYY-MM-DD>", "this")
  .action((opts) => timeShow(app, parseWeek(opts.week)));

time
  .command("set-hours")
  .description("Update hours on a specific day for a customer's row.")
  .requiredOption("-w, --week <selector>", "Week: this | last | <id> | <YYYY-MM-DD>")
  .requiredOption("-c, --customer <query>", "Customer id or display substring (e.g. 'airbnb')")
  .requiredOption("-d, --day <day>", "Day: mon | tue | wed | thu | fri | sat | sun")
  .requiredOption("-h, --hours <h:mm>", "Hours in H:MM format (empty string clears)")
  .action((opts) =>
    timeSetHours(app, {
      week: parseWeek(opts.week),
      customer: opts.customer,
      day: opts.day,
      hours: opts.hours,
    }),
  );

program.parseAsync(process.argv).catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
