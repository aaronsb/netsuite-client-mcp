import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  CONFIG_FILE,
  ConfigMissingError,
  defaultUserDataDir,
  loadConfig,
  writeBrowserProfileSection,
  type BrowserEngine,
  type BrowserProfile,
} from "../config.js";
import { color } from "../render/color.js";

/** What we surface to the user for each detectable profile. The directory
 *  name (e.g. "Default", "Profile 1") is the identifier Chrome cares about;
 *  display name and account email are pulled from Chrome's Local State JSON
 *  to make the list legible. */
type ProfileEntry = {
  /** Filesystem directory name within `user_data_dir`. */
  directory: string;
  /** Chrome's user-given profile label (`profile.info_cache.<dir>.name`). */
  displayName: string;
  /** Signed-in Google account email, if any. */
  accountEmail: string;
};

type LocalState = {
  profile?: {
    info_cache?: Record<
      string,
      {
        name?: string;
        user_name?: string;
        gaia_name?: string;
      }
    >;
  };
};

export type ListArgs = {
  engine?: BrowserEngine;
  userDataDir?: string;
};

export async function configBrowserProfileList(args: ListArgs = {}): Promise<void> {
  const engine: BrowserEngine = args.engine ?? "chrome";
  const userDataDir = args.userDataDir ?? defaultUserDataDir(engine);
  const profiles = await enumerateProfiles(engine, userDataDir);

  console.log(`${color.label("engine:")}        ${engine}`);
  console.log(`${color.label("user_data_dir:")} ${userDataDir}`);
  console.log("");

  if (profiles.length === 0) {
    console.log(color.dim("No profiles found."));
    return;
  }

  const dirWidth = Math.max(9, ...profiles.map((p) => p.directory.length));
  const nameWidth = Math.max(4, ...profiles.map((p) => p.displayName.length));
  console.log(
    `  ${"#".padStart(2)}  ${"id".padEnd(dirWidth)}  ${"name".padEnd(nameWidth)}  account`,
  );
  console.log(
    `  ${"-".repeat(2)}  ${"-".repeat(dirWidth)}  ${"-".repeat(nameWidth)}  -------`,
  );
  profiles.forEach((p, i) => {
    console.log(
      `  ${String(i + 1).padStart(2)}  ${p.directory.padEnd(dirWidth)}  ${p.displayName.padEnd(nameWidth)}  ${color.dim(p.accountEmail)}`,
    );
  });
  console.log("");
  console.log(
    color.dim(
      `Pick one with \`ns config browser-profile set <#>\` (or \`set <id>\` to use the directory name).`,
    ),
  );
}

export type SetArgs = {
  /** 1-based index from `list`, or a profile-directory name like "Default" / "Profile 1". */
  selector: string;
  engine?: BrowserEngine;
  userDataDir?: string;
};

export async function configBrowserProfileSet(args: SetArgs): Promise<void> {
  const engine: BrowserEngine = args.engine ?? "chrome";
  const userDataDir = args.userDataDir ?? defaultUserDataDir(engine);

  // Make sure the user has a config file before we try to splice into it —
  // `loadConfig` throws ConfigMissingError otherwise, but we want a clean
  // error path here too in case they edited it after init.
  await loadConfig(CONFIG_FILE);

  const profiles = await enumerateProfiles(engine, userDataDir);
  const chosen = pickProfile(profiles, args.selector);

  const profile: BrowserProfile = {
    engine,
    name: chosen.directory,
    userDataDir,
  };

  let raw: string;
  try {
    raw = await readFile(CONFIG_FILE, "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      throw new ConfigMissingError(CONFIG_FILE);
    }
    throw err;
  }

  const next = writeBrowserProfileSection(raw, profile);
  await writeFile(CONFIG_FILE, next, "utf8");

  console.log(
    color.ok(
      `Set login profile → ${profile.engine} "${profile.name}" (${chosen.displayName}${chosen.accountEmail ? ` · ${chosen.accountEmail}` : ""}).`,
    ),
  );
  console.log(color.dim(`Wrote [browser.profile] to ${CONFIG_FILE}.`));
  console.log(
    color.dim(
      `\`ns login\` will now read NetSuite cookies straight out of this Chrome profile — no browser automation, no need to close Chrome.`,
    ),
  );
}

function pickProfile(profiles: ProfileEntry[], selector: string): ProfileEntry {
  if (profiles.length === 0) {
    throw new Error("No browser profiles to choose from.");
  }
  if (/^\d+$/.test(selector)) {
    const idx = Number.parseInt(selector, 10) - 1;
    const hit = profiles[idx];
    if (!hit) {
      throw new Error(
        `Profile #${selector} is out of range (1..${profiles.length}). Run \`ns config browser-profile list\`.`,
      );
    }
    return hit;
  }
  const byName = profiles.find((p) => p.directory === selector);
  if (byName) return byName;
  throw new Error(
    `No profile with id "${selector}". Available: ${profiles.map((p) => p.directory).join(", ")}.`,
  );
}

async function enumerateProfiles(
  engine: BrowserEngine,
  userDataDir: string,
): Promise<ProfileEntry[]> {
  if (engine !== "chrome") {
    throw new Error(`Listing profiles for engine "${engine}" is not implemented yet.`);
  }
  if (!existsSync(userDataDir)) {
    throw new Error(
      `user_data_dir does not exist: ${userDataDir}\nIs Chrome installed? Pass --user-data-dir <path> if it lives somewhere unusual.`,
    );
  }
  const localStatePath = join(userDataDir, "Local State");
  if (!existsSync(localStatePath)) {
    throw new Error(
      `Cannot find "${localStatePath}". Either Chrome has never been launched, or this isn't a Chrome user-data dir.`,
    );
  }
  const raw = await readFile(localStatePath, "utf8");
  let parsed: LocalState;
  try {
    parsed = JSON.parse(raw) as LocalState;
  } catch (err) {
    throw new Error(`Failed to parse Chrome Local State JSON: ${(err as Error).message}`);
  }
  const cache = parsed.profile?.info_cache ?? {};
  return Object.entries(cache)
    .map(([directory, info]) => ({
      directory,
      displayName: info.name ?? "(unnamed)",
      accountEmail: info.user_name ?? "",
    }))
    .sort((a, b) => naturalCompare(a.directory, b.directory));
}

/** Sort "Default" first, then "Profile 1", "Profile 2", … "Profile 10" in a
 *  numerically-sane order rather than lexicographic ("Profile 10" < "Profile 2"). */
function naturalCompare(a: string, b: string): number {
  if (a === "Default") return -1;
  if (b === "Default") return 1;
  const re = /^(\D*)(\d+)?(.*)$/;
  const ma = a.match(re);
  const mb = b.match(re);
  if (ma && mb && ma[1] === mb[1] && ma[2] && mb[2]) {
    const diff = Number(ma[2]) - Number(mb[2]);
    if (diff !== 0) return diff;
  }
  return a.localeCompare(b);
}
