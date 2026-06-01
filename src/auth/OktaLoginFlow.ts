import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { Cookie } from "tough-cookie";
import { findChromeExecutable } from "../chrome.js";
import type { AppContext } from "../compose.js";
import { CHROMIUM_PROFILE_DIR, STATE_DIR } from "../config.js";
import type { LoginFlow } from "./LoginFlow.js";

const LOGIN_TIMEOUT_MS = 10 * 60 * 1000;

/** Launches a real Chrome via Playwright, navigates to the Okta app-chiclet URL,
 *  and waits for the tab to land on the NetSuite dashboard. Then lifts cookies
 *  out of the browser context into our tough-cookie jar. */
export class OktaLoginFlow implements LoginFlow {
  async run(app: AppContext): Promise<void> {
    await mkdir(STATE_DIR, { recursive: true, mode: 0o700 });
    await mkdir(CHROMIUM_PROFILE_DIR, { recursive: true, mode: 0o700 });

    const executablePath = findChromeExecutable();
    console.log(`Launching ${executablePath}. Log in through Okta when prompted.`);
    console.log(
      `Waiting up to ${LOGIN_TIMEOUT_MS / 60000} minutes to land on the NetSuite dashboard.`,
    );

    const context = await chromium.launchPersistentContext(CHROMIUM_PROFILE_DIR, {
      executablePath,
      channel: "chrome",
      headless: false,
      viewport: { width: 1280, height: 900 },
    });

    try {
      const page = context.pages()[0] ?? (await context.newPage());
      await page.goto(app.config.okta.launcherUrl);
      await page.waitForURL(
        (url) => url.host === app.config.netsuite.host && url.pathname.startsWith("/app/"),
        { timeout: LOGIN_TIMEOUT_MS },
      );

      const playwrightCookies = await context.cookies();
      const jar = await app.cookieStore.load();
      let skipped = 0;
      for (const pc of playwrightCookies) {
        const cookie = new Cookie({
          key: pc.name,
          value: pc.value,
          domain: pc.domain.replace(/^\./, ""),
          path: pc.path,
          expires: pc.expires > 0 ? new Date(pc.expires * 1000) : "Infinity",
          httpOnly: pc.httpOnly,
          secure: pc.secure,
          // Playwright emits "Strict"|"Lax"|"None"; tough-cookie compares
          // against lowercase canonical values, so normalize.
          sameSite: pc.sameSite.toLowerCase(),
        });
        const scheme = pc.secure ? "https" : "http";
        const url = `${scheme}://${cookie.domain}${cookie.path}`;
        try {
          await jar.setCookie(cookie, url);
        } catch (err) {
          skipped++;
          console.warn(`Skipping cookie ${pc.name}: ${(err as Error).message}`);
        }
      }
      await app.cookieStore.save(jar);
      const kept = playwrightCookies.length - skipped;
      console.log(`Saved ${kept} cookies (${skipped} skipped). Landed on ${page.url()}.`);
    } finally {
      await context.close();
    }
  }
}
