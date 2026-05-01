import { BrowserCookieFlow } from "./auth/BrowserCookieFlow.js";
import type { LoginFlow } from "./auth/LoginFlow.js";
import { COOKIES_FILE, RECENT_FILE, type ResolvedConfig } from "./config.js";
import { HttpNetSuiteClient } from "./infra/http/HttpNetSuiteClient.js";
import type { NetSuiteClient } from "./infra/http/NetSuiteClient.js";
import { AutocompleteParser } from "./infra/parsing/AutocompleteParser.js";
import { SublistCodec } from "./infra/parsing/SublistCodec.js";
import { TimesheetFormParser } from "./infra/parsing/TimesheetFormParser.js";
import { TimesheetListParser } from "./infra/parsing/TimesheetListParser.js";
import type { CookieStore } from "./infra/storage/CookieStore.js";
import { FileCookieStore } from "./infra/storage/FileCookieStore.js";
import { RecentStore } from "./infra/storage/RecentStore.js";
import { SessionService } from "./services/SessionService.js";
import { TimesheetAutocomplete } from "./services/TimesheetAutocomplete.js";
import { TimesheetMutation } from "./services/TimesheetMutation.js";
import { TimesheetService } from "./services/TimesheetService.js";

export type AppContext = {
  config: ResolvedConfig;
  cookieStore: CookieStore;
  recentStore: RecentStore;
  client: NetSuiteClient;
  sessionService: SessionService;
  timesheetService: TimesheetService;
  timesheetAutocomplete: TimesheetAutocomplete;
  loginFlow: LoginFlow;
};

/** Composition root. Swap any impl here for tests or alternative backends. */
export function buildApp(config: ResolvedConfig): AppContext {
  const cookieStore: CookieStore = new FileCookieStore(COOKIES_FILE);
  const recentStore = new RecentStore(RECENT_FILE);
  const client: NetSuiteClient = new HttpNetSuiteClient({
    baseUrl: config.netsuite.baseUrl,
    cookieStore,
    defaultHeaders: { ...config.browser.headers },
  });
  const codec = new SublistCodec();
  const mutation = new TimesheetMutation(codec);
  const listParser = new TimesheetListParser();
  const formParser = new TimesheetFormParser(codec);
  const autocompleteParser = new AutocompleteParser();
  const autocomplete = new TimesheetAutocomplete(client, autocompleteParser);

  return {
    config,
    cookieStore,
    recentStore,
    client,
    sessionService: new SessionService(client),
    timesheetService: new TimesheetService(client, listParser, formParser, mutation, autocomplete, recentStore),
    timesheetAutocomplete: autocomplete,
    loginFlow: buildLoginFlow(config),
  };
}

function buildLoginFlow(config: ResolvedConfig): LoginFlow {
  // Login = read NetSuite cookies straight out of the user's real browser
  // profile and replay them. Requires [browser.profile] in config; configure
  // with `ns config browser-profile list` and `set <id>`.
  if (!config.browser.profile) {
    throw new Error(
      "[browser.profile] is not configured. Run `ns config browser-profile list` to see your browsers, " +
        "then `ns config browser-profile set <#>` to pin one. " +
        `(auth.login_flow="${config.auth.loginFlow}" was honored before but no longer applies — cookie extraction is the only login path.)`,
    );
  }
  return new BrowserCookieFlow();
}
