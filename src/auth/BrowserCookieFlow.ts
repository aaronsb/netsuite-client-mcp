import { execFile } from "node:child_process";
import { platform } from "node:os";
import { createInterface } from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import {
  loadCookiesIntoJar,
  readChromeCookies,
} from "../infra/cookies/ChromeCookieDb.js";
import type { AppContext } from "../compose.js";
import type { LoginFlow } from "./LoginFlow.js";
import type { BrowserProfile } from "../config.js";

/** Cookie names that, when present and non-empty, indicate a live NetSuite
 *  session. JSESSIONID is the session id; NS_VER pegs the server version
 *  (its absence has bitten saves before, so check it too). Akamai bot-shield
 *  cookies (_abck, bm_sz) co-travel and are validated implicitly via the
 *  first authenticated request after extraction. */
const REQUIRED_COOKIE_NAMES = ["JSESSIONID", "NS_VER"];

/**
 * Browser-cookie login: read cookies that already exist in the user's real
 * Chrome profile and replay them. No browser automation, no Chrome restriction
 * collisions. Mirrors the slack-mcp pattern.
 *
 * Happy path (already signed in): extract → done.
 * Cold path (not signed in): open the Okta launcher in the OS default browser,
 *   prompt the user to complete sign-in, then extract.
 */
export class BrowserCookieFlow implements LoginFlow {
  async run(app: AppContext): Promise<void> {
    const profile = app.config.browser.profile;
    if (!profile) {
      throw new Error(
        "Browser-cookie login needs [browser.profile] in config. " +
          "Run `ns config browser-profile list` and `set <id>` to pick one.",
      );
    }

    console.log(
      `Reading cookies from ${profile.engine} "${profile.name}" at ${profile.userDataDir}…`,
    );

    let result = await this.extract(app, profile);
    if (result.hasSession) {
      this.report(result);
      return;
    }

    console.log(
      `No NetSuite session in that profile yet. Opening ${app.config.okta.launcherUrl} in your default browser.`,
    );
    openInDefaultBrowser(app.config.okta.launcherUrl);
    await prompt(
      `Sign in via Okta until you land on https://${app.config.netsuite.host}/, then press Enter to capture cookies…`,
    );

    result = await this.extract(app, profile);
    if (!result.hasSession) {
      throw new Error(
        `Still no NetSuite session cookies after sign-in. ` +
          `Confirm you're on https://${app.config.netsuite.host} in the "${profile.name}" profile, then re-run \`ns login\`.`,
      );
    }
    this.report(result);
  }

  private async extract(
    app: AppContext,
    profile: BrowserProfile,
  ): Promise<{ kept: number; skipped: number; encodedNames: string[]; hasSession: boolean }> {
    // host_key in Chrome's DB uses dotted suffixes for cross-subdomain cookies
    // (e.g. ".netsuite.com") and bare hosts for scoped ones. A trailing-suffix
    // LIKE pattern catches both forms.
    const cookies = await readChromeCookies(profile.userDataDir, profile.name, [
      "netsuite.com",
    ]);
    const jar = await app.cookieStore.load();
    const { kept, skipped, encodedNames } = await loadCookiesIntoJar(jar, cookies);
    await app.cookieStore.save(jar);

    const haveSession = REQUIRED_COOKIE_NAMES.every((n) =>
      cookies.some((c) => c.name === n && c.value.length > 0),
    );
    return { kept, skipped, encodedNames, hasSession: haveSession };
  }

  private report(r: { kept: number; skipped: number; encodedNames: string[] }): void {
    console.log(
      `Saved ${r.kept} NetSuite cookies${r.skipped ? ` (${r.skipped} skipped)` : ""}.`,
    );
    if (r.encodedNames.length > 0) {
      console.log(
        `  percent-encoded (binary or special chars): ${r.encodedNames.join(", ")}`,
      );
    }
  }
}

function openInDefaultBrowser(url: string): void {
  const onError = (err: Error | null): void => {
    if (!err) return;
    process.stderr.write(`Failed to launch a browser: ${err.message}\n`);
    process.stderr.write(`Open this URL manually:\n${url}\n`);
  };
  if (platform() === "win32") {
    // `start` is a cmd builtin, not a standalone executable; the empty "" is
    // start's window-title arg before the URL.
    execFile("cmd", ["/c", "start", "", url], onError);
  } else {
    const cmd = platform() === "darwin" ? "open" : "xdg-open";
    execFile(cmd, [url], onError);
  }
}

async function prompt(message: string): Promise<void> {
  const rl = createInterface({ input, output });
  try {
    await rl.question(message);
  } finally {
    rl.close();
  }
}
