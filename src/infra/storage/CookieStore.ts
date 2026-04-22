import type { CookieJar } from "tough-cookie";

/**
 * Abstraction over persistence of HTTP cookies for NetSuite auth.
 * The jar survives silent session rotation (new JSESSIONID, new _abck on every write)
 * by being re-saved after each authenticated request.
 */
export interface CookieStore {
  /** Return a fresh CookieJar seeded with persisted cookies. */
  load(): Promise<CookieJar>;

  /** Persist the jar's current state. Called after every authenticated request. */
  save(jar: CookieJar): Promise<void>;

  /**
   * Seed the store from a raw `Cookie:` header string paired with the origin URL
   * those cookies were captured from. Dev helper for bootstrapping without running
   * the full Playwright login. The header format is `name1=val1; name2=val2`.
   */
  importCookieHeader(header: string, url: string): Promise<void>;
}
