import type { AppContext } from "../compose.js";

/**
 * Strategy for populating the cookie jar with a valid NetSuite session.
 * One implementation per supported entry path (Okta SSO, native NetSuite login, …).
 * Implementations are responsible for their own UX and for writing the resulting
 * cookies to `app.cookieStore` before returning.
 */
export interface LoginFlow {
  run(app: AppContext): Promise<void>;
}
