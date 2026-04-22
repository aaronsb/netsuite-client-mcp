import { rm } from "node:fs/promises";
import type { AppContext } from "../compose.js";
import { CHROMIUM_PROFILE_DIR, COOKIES_FILE } from "../config.js";

export async function logout(
  _app: AppContext,
  opts: { full?: boolean } = {},
): Promise<void> {
  await rm(COOKIES_FILE, { force: true });
  console.log(`Cleared cookie jar at ${COOKIES_FILE}.`);

  if (opts.full) {
    await rm(CHROMIUM_PROFILE_DIR, { recursive: true, force: true });
    console.log(`Removed browser profile at ${CHROMIUM_PROFILE_DIR}.`);
  } else {
    console.log(
      `Browser profile preserved at ${CHROMIUM_PROFILE_DIR}. Next \`ns login\` may`,
    );
    console.log(
      `silently re-auth through cached SSO; pass \`--full\` to wipe the profile too.`,
    );
  }
}
