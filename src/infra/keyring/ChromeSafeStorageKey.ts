import { execFile } from "node:child_process";
import { platform } from "node:os";
import { promisify } from "node:util";

const exec = promisify(execFile);

/** Chrome's hardcoded fallback when no OS keyring is available — see Chromium
 *  source: components/os_crypt/sync/os_crypt_linux.cc. Cookies encrypted with
 *  this default never use the v11 prefix. */
const PEANUTS_FALLBACK = "peanuts";

/**
 * Retrieve Chrome's "Safe Storage" password — the per-OS secret that's
 * stretched (PBKDF2-SHA1, salt="saltysalt", 1 iteration, 16 bytes) into the
 * AES-128-CBC key Chrome uses to encrypt cookie/password values.
 *
 * Mirrors aaronsb/slack-mcp/pkg/setup/keyring_*.go.
 */
export async function getChromeSafeStorageKey(): Promise<string> {
  switch (platform()) {
    case "linux":
      return getLinuxKey();
    case "darwin":
      return getDarwinKey();
    case "win32":
      throw new Error(
        "Automatic cookie extraction is not yet supported on Windows. " +
          "Use `ns cookies import --cookie-header '...'` after copying the header from Chrome DevTools.",
      );
    default:
      throw new Error(`Unsupported platform for cookie extraction: ${platform()}`);
  }
}

/** Linux key resolution mirrors Chrome's own backend probe order:
 *  libsecret (Secret Service) → KWallet → "peanuts" fallback. */
async function getLinuxKey(): Promise<string> {
  const viaSecretTool = await trySecretTool();
  if (viaSecretTool) return viaSecretTool;

  const viaKWallet = await tryKWallet();
  if (viaKWallet) return viaKWallet;

  return PEANUTS_FALLBACK;
}

async function trySecretTool(): Promise<string | null> {
  for (const app of ["chrome", "chromium"] as const) {
    try {
      const { stdout } = await exec("secret-tool", ["lookup", "application", app]);
      const key = stdout.trim();
      if (key) return key;
    } catch {
      /* secret-tool missing or no entry — try next */
    }
  }
  return null;
}

async function tryKWallet(): Promise<string | null> {
  for (const folder of ["Chrome Keys", "Chromium Keys"] as const) {
    const label = folder.replace("Keys", "Safe Storage");
    try {
      const { stdout } = await exec("kwallet-query", ["-r", label, "-f", folder, "kdewallet"]);
      const key = stdout.trim();
      if (key) return key;
    } catch {
      /* kwallet-query missing or no entry — try next */
    }
  }
  return null;
}

async function getDarwinKey(): Promise<string> {
  for (const service of ["Chrome Safe Storage", "Chromium Safe Storage"]) {
    try {
      const { stdout } = await exec("security", [
        "find-generic-password",
        "-s",
        service,
        "-w",
      ]);
      const key = stdout.trim();
      if (key) return key;
    } catch {
      /* not in keychain — try next service */
    }
  }
  throw new Error(
    "No Chrome safe-storage password found in macOS Keychain. " +
      "If you've never opened Chrome, launch it once so it provisions the key.",
  );
}
