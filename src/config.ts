import { readFile } from "node:fs/promises";
import { homedir, platform } from "node:os";
import { join } from "node:path";
import TOML from "@iarna/toml";

/**
 * XDG Base Directory paths.
 * CONFIG = user preferences (config.toml).
 * STATE  = session cookies + recent-store metadata (regenerable).
 */
const XDG_CONFIG_HOME = process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config");
const XDG_STATE_HOME = process.env.XDG_STATE_HOME ?? join(homedir(), ".local", "state");

const APP_NAME = "netsuite-cli";

export const CONFIG_DIR = join(XDG_CONFIG_HOME, APP_NAME);
export const STATE_DIR = join(XDG_STATE_HOME, APP_NAME);

export const CONFIG_FILE = join(CONFIG_DIR, "config.toml");
export const COOKIES_FILE = join(STATE_DIR, "cookies.json");
export const RECENT_FILE = join(STATE_DIR, "recent.json");
/** Dedicated Playwright-owned Chrome profile, separate from the user's real
 *  Chrome. Keeping it isolated avoids the one-instance-per-profile lock and
 *  preserves whatever NetSuite session the user has open in their main
 *  browser. */
export const CHROMIUM_PROFILE_DIR = join(STATE_DIR, "chromium-profile");

export type LoginFlow = "okta";

/** Browser engine the login flow drives. Only "chrome" is wired up today;
 *  the type is open so config can declare a preference now and we can plug
 *  Edge/Firefox in without a config migration. */
export type BrowserEngine = "chrome" | "edge" | "firefox";

export type BrowserProfile = {
  engine: BrowserEngine;
  /** Profile-directory name within `userDataDir` (Chrome/Edge) — e.g.
   *  "Default", "Profile 1". For Firefox this is the profile name shown
   *  by `about:profiles`. */
  name: string;
  /** Absolute path to the browser's user-data root. When empty, defaults
   *  to the OS-standard location for the engine. */
  userDataDir: string;
};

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
    /** Optional. The OS browser profile the legacy `cookies import` /
     *  BrowserCookieFlow path reads NetSuite cookies from. The default
     *  `ns login` (Okta) flow does not use this — it drives its own
     *  isolated Chrome profile. Configure via `ns config browser-profile`. */
    profile?: BrowserProfile;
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
  const profile = parseBrowserProfile(browser, path);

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
      ...(profile ? { profile } : {}),
    },
  };
}

const SUPPORTED_ENGINES: readonly BrowserEngine[] = ["chrome"]; // edge/firefox: not wired up yet

function parseBrowserProfile(browser: TOML.JsonMap, path: string): BrowserProfile | undefined {
  const raw = browser["profile"];
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "object" || Array.isArray(raw)) {
    throw new ConfigInvalidError(path, "browser.profile must be a TOML table");
  }
  const table = raw as TOML.JsonMap;
  const engineStr = (table["engine"] ?? "chrome") as string;
  if (!SUPPORTED_ENGINES.includes(engineStr as BrowserEngine)) {
    throw new ConfigInvalidError(
      path,
      `browser.profile.engine = "${engineStr}" is not supported yet. Use one of: ${SUPPORTED_ENGINES.join(", ")}.`,
    );
  }
  const engine = engineStr as BrowserEngine;
  const nameRaw = table["name"];
  if (typeof nameRaw !== "string" || nameRaw.length === 0) {
    throw new ConfigInvalidError(
      path,
      "browser.profile.name must be a non-empty string (e.g. \"Default\" or \"Profile 1\").",
    );
  }
  const userDataDirRaw = table["user_data_dir"];
  let userDataDir: string;
  if (userDataDirRaw === undefined || userDataDirRaw === "") {
    userDataDir = defaultUserDataDir(engine);
  } else if (typeof userDataDirRaw === "string") {
    userDataDir = expandHome(userDataDirRaw);
  } else {
    throw new ConfigInvalidError(path, "browser.profile.user_data_dir must be a string");
  }
  return { engine, name: nameRaw, userDataDir };
}

/** Best-effort default location of the browser's user-data root, by OS.
 *  Picked to match what Chrome/Chromium write by default; users with custom
 *  paths can override via `browser.profile.user_data_dir`. */
export function defaultUserDataDir(engine: BrowserEngine): string {
  const home = homedir();
  switch (engine) {
    case "chrome":
      switch (platform()) {
        case "linux":
          return join(home, ".config", "google-chrome");
        case "darwin":
          return join(home, "Library", "Application Support", "Google", "Chrome");
        case "win32":
          return join(home, "AppData", "Local", "Google", "Chrome", "User Data");
        default:
          return join(home, ".config", "google-chrome");
      }
    case "edge":
    case "firefox":
      return ""; // not wired up; parser rejects these engines today.
  }
}

function expandHome(p: string): string {
  if (p.startsWith("~/") || p === "~") {
    return join(homedir(), p.slice(1));
  }
  return p;
}

/** Splice a `[browser.profile]` section into raw config TOML text, replacing
 *  any existing one. Surgical to preserve hand-written comments elsewhere in
 *  the file — round-tripping through @iarna/toml would strip them.
 *
 *  Idempotent against three starting states:
 *    1. Live `[browser.profile]` already present — replace its body.
 *    2. Only the commented template stanza (`# [browser.profile]` plus
 *       commented field lines) is present — replace the stanza in place
 *       so we don't end up with both a confusing comment and a contradicting
 *       live block.
 *    3. Neither — append at end. */
export function writeBrowserProfileSection(
  raw: string,
  profile: BrowserProfile,
): string {
  const body =
    `[browser.profile]\n` +
    `engine = "${profile.engine}"\n` +
    `name = "${escapeTomlString(profile.name)}"\n` +
    `user_data_dir = "${escapeTomlString(profile.userDataDir)}"`;

  const lines = raw.split("\n");

  // (1) Live section.
  const liveHead = lines.findIndex((l) => l.trimStart().startsWith("[browser.profile]"));
  if (liveHead >= 0) {
    let endIdx = lines.length;
    for (let i = liveHead + 1; i < lines.length; i++) {
      if ((lines[i] ?? "").startsWith("[")) {
        endIdx = i;
        break;
      }
    }
    while (endIdx > liveHead + 1 && (lines[endIdx - 1] ?? "").trim() === "") endIdx--;
    return [...lines.slice(0, liveHead), body, ...lines.slice(endIdx)].join("\n");
  }

  // (2) Commented template stanza: `# [browser.profile]` plus subsequent
  //     comment/blank lines, ending at the first non-comment-non-blank
  //     line. Legacy: `CONFIG_TEMPLATE` no longer emits this stanza, so
  //     this branch only fires on configs from older `ns config init`
  //     runs. Keep it as a no-cost forward-migration path; do not delete
  //     as "dead" without first checking that all known config templates
  //     are clear of commented `[browser.profile]` blocks.
  const commentedHead = lines.findIndex((l) => /^\s*#\s*\[browser\.profile\]/.test(l));
  if (commentedHead >= 0) {
    let endIdx = commentedHead + 1;
    while (endIdx < lines.length) {
      const line = lines[endIdx] ?? "";
      const trimmed = line.trim();
      if (trimmed === "" || trimmed.startsWith("#")) {
        endIdx++;
        continue;
      }
      break;
    }
    while (endIdx > commentedHead + 1 && (lines[endIdx - 1] ?? "").trim() === "") endIdx--;
    return [...lines.slice(0, commentedHead), body, ...lines.slice(endIdx)].join("\n");
  }

  // (3) Append.
  const trimmed = raw.replace(/\s*$/, "");
  return `${trimmed}\n\n${body}\n`;
}

function escapeTomlString(s: string): string {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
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
# Replace the placeholder values below, then run \`ns login\`
# (or \`ns cookies import\`) to get started. Use \`ns config show\` to
# double-check what the CLI is resolving.

[netsuite]
# Your NetSuite account id — the numeric prefix in your NetSuite URL.
# For https://1234567.app.netsuite.com this is "1234567".
account_id = "1234567"

[auth]
# Login flow. "okta" launches Chrome via Playwright, walks you through the
# Okta sign-in, and captures the resulting NetSuite session cookies.
login_flow = "okta"

[okta]
# Your Okta NetSuite chiclet launcher URL.
# In Okta, right-click your NetSuite chiclet → Copy Link, paste here.
# It looks like: https://<company>.okta.com/home/netsuite/<appId>/<linkId>
launcher_url = "https://your-company.okta.com/home/netsuite/REPLACE_APPID/REPLACE_LINKID"

[browser]
# These must mirror a real Chrome on your OS for Akamai's bot-shield
# to accept cookie replay. Easiest recipe: open any NetSuite page in Chrome,
# DevTools → Network → any request → Headers → Request Headers, and copy
# the User-Agent and sec-ch-ua* values verbatim.
user_agent = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36"
sec_ch_ua = '"Google Chrome";v="147", "Not.A/Brand";v="8", "Chromium";v="147"'
sec_ch_ua_platform = "Linux"

# [browser.profile] — optional. Only the legacy \`ns cookies import\` path
# reads cookies out of an OS browser profile; the default Okta \`ns login\`
# flow does not need this. If you do use it, the easiest path is
# \`ns config browser-profile list\` then \`set <#>\`. Hand-editing is fine
# if you know the exact profile-directory name.
#
# engine            "chrome" today. "edge" / "firefox" reserved for future use.
# name              Profile-directory name. In Chrome, see chrome://version
#                   → "Profile Path"; the last segment is the name (e.g.
#                   "Default", "Profile 1", "Profile 7").
# user_data_dir     Optional. Defaults to the OS-standard path:
#                     linux:   ~/.config/google-chrome
#                     macos:   ~/Library/Application Support/Google/Chrome
#                     windows: %LOCALAPPDATA%\\Google\\Chrome\\User Data
`;
