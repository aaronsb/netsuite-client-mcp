#!/usr/bin/env node
import { Command } from "commander";
import { buildApp, type AppContext } from "./compose.js";
import { ConfigInvalidError, ConfigMissingError, loadConfig } from "./config.js";
import { AuthRequiredError, BotChallengeError } from "./errors.js";
import { color } from "./render/color.js";
import { helpStyles } from "./render/helpStyles.js";
import {
  configBrowserProfileList,
  configBrowserProfileSet,
} from "./commands/config-browser-profile.js";
import { configInit } from "./commands/config-init.js";
import { configShow } from "./commands/config-show.js";
import { cookiesImport } from "./commands/cookies-import.js";
import { findCustomers, findItems, findTasks } from "./commands/find.js";
import { login } from "./commands/login.js";
import { logout } from "./commands/logout.js";
import { recent } from "./commands/recent.js";
import { status } from "./commands/status.js";
import { timeAdd } from "./commands/time-add.js";
import { timeDelete } from "./commands/time-delete.js";
import { timeSetHours } from "./commands/time-set-hours.js";
import { timeSubmit } from "./commands/time-submit.js";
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

let _app: AppContext | undefined;
async function getApp(): Promise<AppContext> {
  if (!_app) {
    const config = await loadConfig();
    _app = buildApp(config);
  }
  return _app;
}

const program = new Command();

program
  .name("ns")
  .description("Per-user NetSuite time tracking. Zero admin cooperation required.")
  .version("0.2.0")
  .configureHelp(helpStyles);

const config = program.command("config").description("Config file management.");
config
  .command("init")
  .description("Write a template config.toml into $XDG_CONFIG_HOME/netsuite-cli/.")
  .action(() => configInit());
config
  .command("show")
  .description("Show the resolved config (path, key values, and raw TOML).")
  .action(() => configShow());

const browserProfile = config
  .command("browser-profile")
  .description("Pick which OS browser profile `ns login` should reuse.");
browserProfile
  .command("list")
  .description("List browser profiles detected on this machine (Chrome only today).")
  .option("--user-data-dir <path>", "Override the browser user-data dir to scan")
  .action(async (opts) =>
    configBrowserProfileList({ userDataDir: opts.userDataDir }),
  );
browserProfile
  .command("set")
  .description(
    "Pin [browser.profile] in config.toml. <id> is a 1-based index from `list` or a profile-directory name.",
  )
  .argument("<id>", "Profile index (e.g. 2) or directory name (e.g. 'Profile 1')")
  .option("--user-data-dir <path>", "Override the browser user-data dir to scan")
  .action(async (id, opts) =>
    configBrowserProfileSet({ selector: id, userDataDir: opts.userDataDir }),
  );

program
  .command("login")
  .description("Log in through the configured flow (skips if existing cookies still work).")
  .option("--force", "Launch the login flow even if saved cookies are still valid")
  .action(async (opts) => login(await getApp(), { force: opts.force }));

program
  .command("logout")
  .description("Clear saved cookies. Next `ns login` re-extracts from your browser profile.")
  .action(async () => logout(await getApp()));

program
  .command("status")
  .description("Check whether saved cookies still work (no browser needed).")
  .action(async () => status(await getApp()));

const cookies = program.command("cookies").description("Cookie store management (dev).");
cookies
  .command("import")
  .description("Seed the cookie store from a pasted `Cookie:` header (or a file containing one).")
  .option("--cookie-header <header>", "The raw Cookie header value")
  .option("--from-file <path>", "Read the Cookie header from a file")
  .action(async (opts) => cookiesImport(await getApp(), opts));

const weeks = program.command("weeks").description("Weekly timesheet navigation.");
weeks
  .command("list")
  .description("List all available weekly timesheets.")
  .option("--format <format>", "Output format: auto | table | plain", "auto")
  .action(async (opts) => weeksList(await getApp(), { format: opts.format }));

const time = program.command("time").description("Time entry read/write.");
time
  .command("show")
  .description("Show rows and per-day hours for a week.")
  .option("-w, --week <selector>", "Week: this | last | <id> | <YYYY-MM-DD>", "this")
  .option("--format <format>", "Output format: auto | table | plain", "auto")
  .action(async (opts) =>
    timeShow(await getApp(), {
      week: parseWeek(opts.week),
      format: opts.format,
    }),
  );

time
  .command("add")
  .description("Create a new row (or merge into an existing customer+task+item row) and set a day's hours.")
  .requiredOption("-w, --week <selector>", "Week: this | last | <id> | <YYYY-MM-DD>")
  .option("-c, --customer <query>", "Customer search term (alternative to --customer-id)")
  .option("--customer-id <id>", "Customer id from `ns recent` — skips autocomplete")
  .option("-t, --task <query>", "Task search term (defaults to the customer's only task)")
  .option("--task-id <id>", "Task id from `ns recent` — skips autocomplete")
  .option("-i, --item <query>", "Service item search term (alternative to --item-id)")
  .option("--item-id <id>", "Item id from `ns recent` — skips autocomplete")
  .requiredOption("-d, --day <day>", "Day: mon | tue | wed | thu | fri | sat | sun")
  .requiredOption("-h, --hours <h:mm>", "Hours in H:MM format")
  .option("--no-billable", "Mark the row non-billable (default: billable)")
  .option("-m, --memo <text>", "Comment/memo for the row (one per customer+task+item per week)")
  .option("--dry-run", "Resolve refs and build the POST body, but do not submit")
  .action(async (opts) =>
    timeAdd(await getApp(), {
      week: parseWeek(opts.week),
      customer: opts.customer,
      customerId: opts.customerId,
      task: opts.task,
      taskId: opts.taskId,
      item: opts.item,
      itemId: opts.itemId,
      day: opts.day,
      hours: opts.hours,
      billable: opts.billable,
      memo: opts.memo,
      dryRun: opts.dryRun,
    }),
  );

program
  .command("recent")
  .description("List recently-used (customer, task, item) tuples — for quick copy into `ns time add --…-id`.")
  .option("--format <format>", "Output format: auto | table | plain", "auto")
  .action(async (opts) => recent(await getApp(), { format: opts.format }));

const find = program.command("find").description("Search NetSuite for customers, tasks, or items (discovery).");
find
  .command("customers")
  .description("List customer projects matching a query (blank = list all).")
  .argument("[query]", "Search term — typically the company name prefix (e.g. 'acme')")
  .option("--format <format>", "Output format: auto | table | plain", "auto")
  .action(async (query, opts) =>
    findCustomers(await getApp(), query, { format: opts.format }),
  );

find
  .command("tasks")
  .description("List tasks (cases/events) for a customer.")
  .requiredOption("-c, --customer <idOrQuery>", "Customer id or search term")
  .argument("[query]", "Optional task search term")
  .option("--format <format>", "Output format: auto | table | plain", "auto")
  .action(async (query, opts) =>
    findTasks(await getApp(), {
      customer: opts.customer,
      query,
      format: opts.format,
    }),
  );

find
  .command("items")
  .description("List service items available for a customer.")
  .requiredOption("-c, --customer <idOrQuery>", "Customer id or search term")
  .argument("[query]", "Optional item search term")
  .option("--format <format>", "Output format: auto | table | plain", "auto")
  .action(async (query, opts) =>
    findItems(await getApp(), {
      customer: opts.customer,
      query,
      format: opts.format,
    }),
  );

time
  .command("delete")
  .description("Clear a day's hours on an existing (customer, task, item) row.")
  .requiredOption("-w, --week <selector>", "Week: this | last | <id> | <YYYY-MM-DD>")
  .option("-c, --customer <query>", "Customer search term (alternative to --customer-id)")
  .option("--customer-id <id>", "Customer id from `ns recent` — skips autocomplete")
  .option("-t, --task <query>", "Task search term (defaults to the customer's only task)")
  .option("--task-id <id>", "Task id from `ns recent` — skips autocomplete")
  .option("-i, --item <query>", "Service item search term (alternative to --item-id)")
  .option("--item-id <id>", "Item id from `ns recent` — skips autocomplete")
  .requiredOption("-d, --day <day>", "Day: mon | tue | wed | thu | fri | sat | sun")
  .option("--dry-run", "Resolve refs and build the POST body, but do not submit")
  .action(async (opts) =>
    timeDelete(await getApp(), {
      week: parseWeek(opts.week),
      customer: opts.customer,
      customerId: opts.customerId,
      task: opts.task,
      taskId: opts.taskId,
      item: opts.item,
      itemId: opts.itemId,
      day: opts.day,
      dryRun: opts.dryRun,
    }),
  );

time
  .command("submit")
  .description("Submit a week's timesheet for approval. Defaults to preview; pass --confirm to fire.")
  .requiredOption("-w, --week <selector>", "Week: this | last | <id> | <YYYY-MM-DD>")
  .option("--confirm", "Actually POST the submit. Without this, prints a preview and exits.")
  .action(async (opts) =>
    timeSubmit(await getApp(), {
      week: parseWeek(opts.week),
      confirm: opts.confirm,
    }),
  );

time
  .command("set-hours")
  .description("Update hours on a specific day for a customer's row.")
  .requiredOption("-w, --week <selector>", "Week: this | last | <id> | <YYYY-MM-DD>")
  .requiredOption("-c, --customer <query>", "Customer id or display substring (e.g. 'acme')")
  .requiredOption("-d, --day <day>", "Day: mon | tue | wed | thu | fri | sat | sun")
  .requiredOption("-h, --hours <h:mm>", "Hours in H:MM format (empty string clears)")
  .option("-m, --memo <text>", "Replace the row's memo (pass an empty string to clear)")
  .action(async (opts) =>
    timeSetHours(await getApp(), {
      week: parseWeek(opts.week),
      customer: opts.customer,
      day: opts.day,
      hours: opts.hours,
      memo: opts.memo,
    }),
  );

program.parseAsync(process.argv).catch((err) => {
  if (err instanceof AuthRequiredError) {
    console.error(color.err(err.message));
    process.exit(3);
  }
  if (err instanceof BotChallengeError) {
    console.error(color.err(err.message));
    process.exit(3);
  }
  if (err instanceof ConfigMissingError || err instanceof ConfigInvalidError) {
    console.error(color.err(err.message));
    process.exit(2);
  }
  console.error(color.err(err instanceof Error ? err.message : String(err)));
  // Walk the cause chain — undici's `fetch failed` keeps the real reason
  // (DNS, ECONNRESET, certificate error, …) one or two levels deep.
  let cause: unknown = err instanceof Error ? err.cause : undefined;
  let depth = 0;
  while (cause && depth < 5) {
    const msg = cause instanceof Error ? cause.message : String(cause);
    const code = (cause as { code?: string }).code;
    console.error(color.err(`  caused by: ${msg}${code ? ` (${code})` : ""}`));
    cause = cause instanceof Error ? cause.cause : undefined;
    depth++;
  }
  if (process.env.NS_DEBUG && err instanceof Error && err.stack) {
    console.error(color.dim(err.stack));
  }
  process.exit(1);
});
