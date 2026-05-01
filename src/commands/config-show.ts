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
  console.log(`${color.label("login flow:")}     ${resolved.browser.profile ? "browser_cookies" : color.err("(unset)")}`);
  console.log(`${color.label("okta launcher:")}  ${resolved.okta.launcherUrl}`);
  console.log(`${color.label("user-agent:")}     ${color.dim(resolved.browser.headers["User-Agent"] ?? "")}`);
  if (resolved.browser.profile) {
    const p = resolved.browser.profile;
    console.log(`${color.label("login profile:")}  ${p.engine} "${p.name}" @ ${p.userDataDir}`);
  } else {
    console.log(
      `${color.label("login profile:")}  ${color.err("unset")} — run \`ns config browser-profile list\` then \`set <#>\``,
    );
  }
  console.log();
  console.log(color.headline("raw config"));
  console.log(color.dim(raw.trimEnd()));
}
