import { homedir } from "node:os";
import { join } from "node:path";

/**
 * XDG Base Directory paths.
 * CONFIG = user preferences (config.toml — not yet implemented).
 * STATE  = session cookies, browser profile, captured account metadata —
 *          stuff that can be regenerated but shouldn't be deleted lightly.
 */
const XDG_CONFIG_HOME = process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config");
const XDG_STATE_HOME = process.env.XDG_STATE_HOME ?? join(homedir(), ".local", "state");

const APP_NAME = "netsuite-cli";

export const CONFIG_DIR = join(XDG_CONFIG_HOME, APP_NAME);
export const STATE_DIR = join(XDG_STATE_HOME, APP_NAME);

export const COOKIES_FILE = join(STATE_DIR, "cookies.json");
export const PROFILE_FILE = join(STATE_DIR, "profile.json");
export const CHROMIUM_PROFILE_DIR = join(STATE_DIR, "chromium-profile");

export const NETSUITE_ACCOUNT_ID = "7577382";
export const NETSUITE_HOST = `${NETSUITE_ACCOUNT_ID}.app.netsuite.com`;
export const NETSUITE_BASE = `https://${NETSUITE_HOST}`;

export const DASHBOARD_URL = `${NETSUITE_BASE}/app/center/card.nl?sc=-46&whence=`;
export const OKTA_LAUNCHER_URL =
  "https://praecipio.okta.com/home/netsuite/0oapcw12yrXhJDqqO357/82";
export const SESSION_STATUS_URL = `${NETSUITE_BASE}/session-status.json`;
export const WEEKLY_TIMESHEET_URL = `${NETSUITE_BASE}/app/accounting/transactions/time/weeklytimebill.nl`;
export const WEEKLY_TIMESHEET_LIST_URL = `${NETSUITE_BASE}/app/accounting/transactions/weeklytimelist.nl`;

/** Headers that must mirror the browser exactly for Akamai cookie replay to work. */
export const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36",
  "Accept-Language": "en-US,en;q=0.9",
  "Sec-Ch-Ua": '"Google Chrome";v="147", "Not.A/Brand";v="8", "Chromium";v="147"',
  "Sec-Ch-Ua-Mobile": "?0",
  "Sec-Ch-Ua-Platform": '"Linux"',
} as const;
