import { access, mkdir, writeFile } from "node:fs/promises";
import { CONFIG_DIR, CONFIG_FILE, CONFIG_TEMPLATE } from "../config.js";

export async function configInit(): Promise<void> {
  await mkdir(CONFIG_DIR, { recursive: true, mode: 0o700 });

  try {
    await access(CONFIG_FILE);
    console.log(`Config already exists at ${CONFIG_FILE} — not overwriting.`);
    console.log(`Edit it directly, or delete it and re-run \`ns config init\` to regenerate.`);
    return;
  } catch {
    // fall through to write
  }

  await writeFile(CONFIG_FILE, CONFIG_TEMPLATE, { mode: 0o600 });
  console.log(`Wrote template config to ${CONFIG_FILE}.`);
  console.log(`Edit it to set netsuite.account_id and okta.launcher_url, then run \`ns login\`.`);
}
