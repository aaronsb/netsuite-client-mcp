import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import TOML from "@iarna/toml";

/**
 * XDG Base Directory paths.
 * CONFIG = user preferences (config.toml).
 * STATE  = session cookies, browser profile, captured account metadata —
 *          stuff that can be regenerated but shouldn't be deleted lightly.
 */
const XDG_CONFIG_HOME = process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config");
const XDG_STATE_HOME = process.env.XDG_STATE_HOME ?? join(homedir(), ".local", "state");

const APP_NAME = "netsuite-cli";

export const CONFIG_DIR = join(XDG_CONFIG_HOME, APP_NAME);
export const STATE_DIR = join(XDG_STATE_HOME, APP_NAME);

export const CONFIG_FILE = join(CONFIG_DIR, "config.toml");
export const COOKIES_FILE = join(STATE_DIR, "cookies.json");
export const RECENT_FILE = join(STATE_DIR, "recent.json");
export const CHROMIUM_PROFILE_DIR = join(STATE_DIR, "chromium-profile");

export type LoginFlow = "okta";

export type ResolvedConfig = {
  netsuite: {
    accountId: string;
    host: string;
    baseUrl: string;
  };
  auth: {
    loginFlow: LoginFlow;
  };
  okta: {
    launcherUrl: string;
  };
  browser: {
    headers: Record<string, string>;
  };
};

export class ConfigMissingError extends Error {
  constructor(public readonly path: string) {
    super(
      `No config file at ${path}. Run \`ns config init\` to create one, then edit it.`,
    );
    this.name = "ConfigMissingError";
  }
}

export class ConfigInvalidError extends Error {
  constructor(
    public readonly path: string,
    public readonly detail: string,
  ) {
    super(`Config at ${path} is invalid: ${detail}`);
    this.name = "ConfigInvalidError";
  }
}

export async function loadConfig(path: string = CONFIG_FILE): Promise<ResolvedConfig> {
  let raw: string;
  try {
    raw = await readFile(path, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      throw new ConfigMissingError(path);
    }
    throw err;
  }

  let parsed: TOML.JsonMap;
  try {
    parsed = TOML.parse(raw);
  } catch (err) {
    throw new ConfigInvalidError(path, `TOML parse failed: ${(err as Error).message}`);
  }

  return validate(parsed, path);
}

function validate(parsed: TOML.JsonMap, path: string): ResolvedConfig {
  const netsuite = expectTable(parsed, "netsuite", path);
  const accountId = expectNonEmptyString(netsuite, "netsuite.account_id", path);

  const authTable = (parsed.auth ?? {}) as TOML.JsonMap;
  const loginFlowRaw = (authTable.login_flow as string | undefined) ?? "okta";
  if (loginFlowRaw !== "okta") {
    throw new ConfigInvalidError(
      path,
      `auth.login_flow = "${loginFlowRaw}" is not supported yet. Use "okta".`,
    );
  }
  const loginFlow: LoginFlow = "okta";

  const okta = expectTable(parsed, "okta", path);
  const launcherUrl = expectNonEmptyString(okta, "okta.launcher_url", path);

  const browser = expectTable(parsed, "browser", path);
  const userAgent = expectNonEmptyString(browser, "browser.user_agent", path);
  const secChUa = expectNonEmptyString(browser, "browser.sec_ch_ua", path);
  const secChUaPlatform = expectNonEmptyString(browser, "browser.sec_ch_ua_platform", path);

  const host = `${accountId}.app.netsuite.com`;
  return {
    netsuite: {
      accountId,
      host,
      baseUrl: `https://${host}`,
    },
    auth: { loginFlow },
    okta: { launcherUrl },
    browser: {
      headers: {
        "User-Agent": userAgent,
        "Accept-Language": "en-US,en;q=0.9",
        "Sec-Ch-Ua": secChUa,
        "Sec-Ch-Ua-Mobile": "?0",
        "Sec-Ch-Ua-Platform": `"${secChUaPlatform}"`,
      },
    },
  };
}

function expectTable(parent: TOML.JsonMap, key: string, path: string): TOML.JsonMap {
  const value = parent[key];
  if (value === undefined || value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new ConfigInvalidError(path, `missing [${key}] section`);
  }
  return value as TOML.JsonMap;
}

function expectNonEmptyString(parent: TOML.JsonMap, dottedKey: string, path: string): string {
  const key = dottedKey.split(".").pop()!;
  const value = parent[key];
  if (typeof value !== "string" || value.length === 0) {
    throw new ConfigInvalidError(path, `${dottedKey} must be a non-empty string`);
  }
  return value;
}

/**
 * Template written by `ns config init`. Values are populated with sensible
 * defaults where universal; account-specific values are left blank so the
 * user has to fill them in before anything works.
 */
export const CONFIG_TEMPLATE = `# netsuite-cli config
# Fill in the blanks, then run \`ns login\` (or \`ns cookies import\`) to get started.

[netsuite]
# Your NetSuite account id — the numeric prefix in your NetSuite URL.
# For https://7577382.app.netsuite.com this is "7577382".
account_id = ""

[auth]
# Which login flow to use.
#   "okta"   — launches Playwright and navigates to your Okta app-chiclet URL.
#              Required if your company uses Okta SSO for NetSuite.
# "native" (NetSuite's built-in login form) is not yet implemented.
login_flow = "okta"

[okta]
# Your Okta NetSuite chiclet launcher URL.
# In Okta, right-click your NetSuite chiclet → Copy Link, paste here.
# It looks like: https://<company>.okta.com/home/netsuite/<appId>/<linkId>
launcher_url = ""

[browser]
# These must mirror a real Chrome on your OS for Akamai's bot-shield
# to accept cookie replay. Easiest recipe: open any NetSuite page in Chrome,
# DevTools → Network → any request → Headers → Request Headers, and copy
# the User-Agent and sec-ch-ua* values verbatim.
user_agent = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36"
sec_ch_ua = '"Google Chrome";v="147", "Not.A/Brand";v="8", "Chromium";v="147"'
sec_ch_ua_platform = "Linux"
`;
