import { BROWSER_HEADERS, COOKIES_FILE, NETSUITE_BASE } from "./config.js";
import { HttpNetSuiteClient } from "./infra/http/HttpNetSuiteClient.js";
import type { NetSuiteClient } from "./infra/http/NetSuiteClient.js";
import { SublistCodec } from "./infra/parsing/SublistCodec.js";
import { TimesheetFormParser } from "./infra/parsing/TimesheetFormParser.js";
import { TimesheetListParser } from "./infra/parsing/TimesheetListParser.js";
import type { CookieStore } from "./infra/storage/CookieStore.js";
import { FileCookieStore } from "./infra/storage/FileCookieStore.js";
import { SessionService } from "./services/SessionService.js";
import { TimesheetService } from "./services/TimesheetService.js";

export type AppContext = {
  cookieStore: CookieStore;
  client: NetSuiteClient;
  sessionService: SessionService;
  timesheetService: TimesheetService;
};

/** Composition root. Swap any impl here for tests or alternative backends. */
export function buildApp(): AppContext {
  const cookieStore: CookieStore = new FileCookieStore(COOKIES_FILE);
  const client: NetSuiteClient = new HttpNetSuiteClient({
    baseUrl: NETSUITE_BASE,
    cookieStore,
    defaultHeaders: { ...BROWSER_HEADERS },
  });
  const codec = new SublistCodec();
  const listParser = new TimesheetListParser();
  const formParser = new TimesheetFormParser(codec);

  return {
    cookieStore,
    client,
    sessionService: new SessionService(client),
    timesheetService: new TimesheetService(client, listParser, formParser, codec),
  };
}
