import { readFile } from "node:fs/promises";
import { CONFIG_FILE, ConfigMissingError, loadConfig } from "../config.js";
import { color } from "../render/color.js";

export async function configShow(): Promise<void> {
  let raw: string;
  try {
    raw = await readFile(CONFIG_FILE, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      throw new ConfigMissingError(CONFIG_FILE);
    }
    throw err;
  }

  const resolved = await loadConfig(CONFIG_FILE);

  console.log(`${color.label("path:")}           ${CONFIG_FILE}`);
  console.log(`${color.label("account id:")}     ${resolved.netsuite.accountId}`);
  console.log(`${color.label("base url:")}       ${resolved.netsuite.baseUrl}`);
  const activeFlow = resolved.browser.profile ? "browser_cookies" : resolved.auth.loginFlow;
  console.log(`${color.label("login flow:")}     ${activeFlow}`);
  console.log(`${color.label("okta launcher:")}  ${resolved.okta.launcherUrl}`);
  console.log(`${color.label("user-agent:")}     ${color.dim(resolved.browser.headers["User-Agent"] ?? "")}`);
  if (resolved.browser.profile) {
    const p = resolved.browser.profile;
    console.log(`${color.label("login profile:")}  ${p.engine} "${p.name}" @ ${p.userDataDir}`);
  } else {
    console.log(`${color.label("login profile:")}  ${color.dim("(dedicated chromium profile under STATE_DIR)")}`);
  }
  console.log();
  console.log(color.headline("raw config"));
  console.log(color.dim(raw.trimEnd()));
}
