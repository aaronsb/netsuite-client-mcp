import { rm } from "node:fs/promises";
import type { AppContext } from "../compose.js";
import { COOKIES_FILE } from "../config.js";

export async function logout(_app: AppContext): Promise<void> {
  await rm(COOKIES_FILE, { force: true });
  console.log(`Cleared cookie jar at ${COOKIES_FILE}.`);
  console.log(
    `Next \`ns login\` re-extracts cookies from your configured browser profile.`,
  );
}
