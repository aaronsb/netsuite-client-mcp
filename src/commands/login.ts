import { mkdir } from "node:fs/promises";
import { chromium } from "playwright-core";
import { Cookie } from "tough-cookie";
import { findChromeExecutable } from "../chrome.js";
import type { AppContext } from "../compose.js";
import {
  CHROMIUM_PROFILE_DIR,
  NETSUITE_HOST,
  OKTA_LAUNCHER_URL,
  STATE_DIR,
} from "../config.js";

const LOGIN_TIMEOUT_MS = 10 * 60 * 1000;

export async function login(app: AppContext): Promise<void> {
  await mkdir(STATE_DIR, { recursive: true });
  await mkdir(CHROMIUM_PROFILE_DIR, { recursive: true });

  const executablePath = findChromeExecutable();
  console.log(`Launching ${executablePath}. Log in through Okta when prompted.`);
  console.log(`Waiting up to ${LOGIN_TIMEOUT_MS / 60000} minutes to land on the NetSuite dashboard.`);

  const context = await chromium.launchPersistentContext(CHROMIUM_PROFILE_DIR, {
    executablePath,
    channel: "chrome",
    headless: false,
    viewport: { width: 1280, height: 900 },
  });

  const page = context.pages()[0] ?? (await context.newPage());
  await page.goto(OKTA_LAUNCHER_URL);
  await page.waitForURL(
    (url) => url.host === NETSUITE_HOST && url.pathname.startsWith("/app/"),
    { timeout: LOGIN_TIMEOUT_MS },
  );

  const playwrightCookies = await context.cookies();
  const jar = await app.cookieStore.load();
  for (const pc of playwrightCookies) {
    const cookie = new Cookie({
      key: pc.name,
      value: pc.value,
      domain: pc.domain.replace(/^\./, ""),
      path: pc.path,
      expires: pc.expires > 0 ? new Date(pc.expires * 1000) : "Infinity",
      httpOnly: pc.httpOnly,
      secure: pc.secure,
      sameSite: pc.sameSite,
    });
    const scheme = pc.secure ? "https" : "http";
    const url = `${scheme}://${cookie.domain}${cookie.path}`;
    try {
      await jar.setCookie(cookie, url);
    } catch (err) {
      console.warn(`Skipping cookie ${pc.name}: ${(err as Error).message}`);
    }
  }
  await app.cookieStore.save(jar);
  console.log(`Saved ${playwrightCookies.length} cookies. Logged in as role on ${page.url()}.`);
  await context.close();
}
