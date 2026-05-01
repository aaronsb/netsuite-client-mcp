import { copyFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  createDecipheriv,
  pbkdf2Sync,
  type CipherKey,
} from "node:crypto";
import { Cookie, CookieJar } from "tough-cookie";
import { getChromeSafeStorageKey } from "../keyring/ChromeSafeStorageKey.js";

/** Chrome encrypts cookie values with AES-128-CBC. The key is derived from
 *  the OS-stored Safe Storage password via PBKDF2-SHA1 with these constants —
 *  same across every platform; only the password retrieval differs. */
const PBKDF2_SALT = "saltysalt";
const PBKDF2_ITERATIONS = 1;
const KEY_LENGTH_BYTES = 16;

/** Recent Chrome (M-110+, cookie DB schema version 24+) prefixes decrypted
 *  plaintext with a 32-byte hash. Upstream Chrome's input is the cookie's
 *  `host_key`, but a verify-then-strip attempt against `sha256(host_key)`
 *  matched zero cookies in practice — Chromium forks (or our specific
 *  Chrome build) appear to hash a different shape. Until we have time to
 *  pin down the exact recipe per build, the schema-version gate is a
 *  safe over-strip: if the prefix is there we drop it, if it isn't the
 *  pre-M-110 paths don't reach this branch. Matches what slack-mcp does. */
const SCHEMA_VERSION_WITH_HASH_PREFIX = 24;
const HASH_PREFIX_BYTES = 32;

/** A single decrypted cookie pulled from Chrome's store. Ready to feed into
 *  tough-cookie's `Cookie` constructor. */
export type ChromeCookie = {
  hostKey: string; // ".netsuite.com" or "7577382.app.netsuite.com"
  name: string;
  value: string;
  path: string;
  expiresUtc: number; // Chrome epoch (microseconds since 1601-01-01 UTC); 0 = session
  isSecure: boolean;
  isHttpOnly: boolean;
  sameSite: "Strict" | "Lax" | "None" | "no-restriction" | undefined;
};

/** Read and decrypt all cookies from a Chrome profile whose `host_key`
 *  matches one of the supplied domain suffixes. The profile dir is
 *  `<userDataDir>/<profileName>` (e.g. ".../google-chrome/Default"). */
export async function readChromeCookies(
  userDataDir: string,
  profileName: string,
  hostSuffixes: readonly string[],
): Promise<ChromeCookie[]> {
  const cookiesPath = join(userDataDir, profileName, "Cookies");

  // Chrome holds an exclusive write lock on the live DB while the browser
  // runs. Copying first lets us read regardless of Chrome's state.
  const tmpDir = await mkdtemp(join(tmpdir(), "ns-cookies-"));
  const tmpDb = join(tmpDir, "Cookies");
  try {
    await copyFile(cookiesPath, tmpDb);
    return await readFromCopy(tmpDb, hostSuffixes);
  } finally {
    await rm(tmpDir, { recursive: true, force: true });
  }
}

async function readFromCopy(
  dbPath: string,
  hostSuffixes: readonly string[],
): Promise<ChromeCookie[]> {
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    const schemaVersion = readSchemaVersion(db);
    if (process.env.NS_DEBUG_COOKIES) {
      console.error(`[ns-cookies] Chrome cookie DB schema version: ${schemaVersion}`);
    }
    const rows = readRowsForHosts(db, hostSuffixes);
    if (rows.length === 0) return [];

    const password = await getChromeSafeStorageKey();
    const key = pbkdf2Sync(password, PBKDF2_SALT, PBKDF2_ITERATIONS, KEY_LENGTH_BYTES, "sha1");

    const out: ChromeCookie[] = [];
    for (const row of rows) {
      const value = decryptCookieValue(row.encryptedValue, row.plaintextValue, key, schemaVersion);
      if (value === null) continue; // unknown encryption prefix; skip rather than corrupt
      out.push({
        hostKey: row.hostKey,
        name: row.name,
        value,
        path: row.path,
        expiresUtc: row.expiresUtc,
        isSecure: row.isSecure,
        isHttpOnly: row.isHttpOnly,
        sameSite: chromeSameSiteToToughCookie(row.sameSite),
      });
    }
    return out;
  } finally {
    db.close();
  }
}

type RawCookieRow = {
  hostKey: string;
  name: string;
  plaintextValue: string;
  encryptedValue: Buffer;
  path: string;
  expiresUtc: number;
  isSecure: boolean;
  isHttpOnly: boolean;
  sameSite: number;
};

function readSchemaVersion(db: DatabaseSync): number {
  try {
    const row = db.prepare("SELECT value FROM meta WHERE key = 'version'").get() as
      | { value: string | number }
      | undefined;
    if (!row) return 0;
    return typeof row.value === "number" ? row.value : Number.parseInt(row.value, 10);
  } catch {
    return 0;
  }
}

function readRowsForHosts(db: DatabaseSync, hostSuffixes: readonly string[]): RawCookieRow[] {
  const clauses = hostSuffixes.map(() => "host_key LIKE ?").join(" OR ");
  // Cast expires_utc to TEXT in SQL: Chrome's "no expiry" sentinel
  // (~13453657337548380 — microseconds for year 2426) overflows
  // Number.MAX_SAFE_INTEGER, and node:sqlite's default coercion throws
  // rather than silently truncate. We parse it ourselves where precision
  // beyond ~2^53 microseconds is irrelevant anyway.
  const stmt = db.prepare(
    `SELECT host_key, name, value, encrypted_value, path,
            CAST(expires_utc AS TEXT) AS expires_utc_text,
            is_secure, is_httponly, samesite
     FROM cookies
     WHERE ${clauses}
     ORDER BY host_key, name`,
  );
  const params = hostSuffixes.map((s) => `%${s}`);
  const rows = stmt.all(...params) as Array<{
    host_key: string;
    name: string;
    value: string;
    encrypted_value: Uint8Array;
    path: string;
    expires_utc_text: string;
    is_secure: number;
    is_httponly: number;
    samesite: number;
  }>;
  return rows.map((r) => ({
    hostKey: r.host_key,
    name: r.name,
    plaintextValue: r.value,
    encryptedValue: Buffer.from(r.encrypted_value),
    path: r.path,
    expiresUtc: parseExpiresUtc(r.expires_utc_text),
    isSecure: r.is_secure === 1,
    isHttpOnly: r.is_httponly === 1,
    sameSite: r.samesite,
  }));
}

/** Parse Chrome's `expires_utc` (microseconds since 1601-01-01 UTC) from
 *  text. Anything beyond JS safe-integer range collapses to a far-future
 *  sentinel — those cookies are "session/never expires" in practice and
 *  tough-cookie will treat the resulting Date as Infinity-equivalent. */
function parseExpiresUtc(text: string): number {
  if (text === "0" || text === "") return 0;
  const n = Number(text);
  if (!Number.isFinite(n)) return Number.MAX_SAFE_INTEGER;
  return n;
}

/** Decrypt a single cookie's encrypted_value. If the prefix is `v10` or `v11`
 *  we run AES-128-CBC with a fixed all-zero IV. Anything else (no prefix,
 *  unknown prefix) means Chrome stored it unencrypted in the `value` column —
 *  return that. Returns null when the prefix is recognized but ciphertext is
 *  malformed; callers skip those rather than poison the jar. */
function decryptCookieValue(
  encrypted: Buffer,
  plaintextValue: string,
  key: CipherKey,
  schemaVersion: number,
): string | null {
  if (encrypted.length === 0) {
    return plaintextValue ?? "";
  }
  const prefix = encrypted.subarray(0, 3).toString("utf8");
  if (prefix !== "v10" && prefix !== "v11") {
    // Older Chrome versions or platforms (Windows DPAPI) — fall back to the
    // unencrypted `value` column if it's populated; otherwise we can't help.
    return plaintextValue || null;
  }

  const ciphertext = encrypted.subarray(3);
  if (ciphertext.length === 0 || ciphertext.length % 16 !== 0) return null;

  const iv = Buffer.alloc(16, 0);
  const decipher = createDecipheriv("aes-128-cbc", key, iv);
  // Chrome's writer pads with PKCS#7; Node's decipher will strip it via final()
  // unless we disable autoPadding. Leaving autoPadding on keeps us simple.
  let plain: Buffer;
  try {
    plain = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    return null;
  }

  if (schemaVersion >= SCHEMA_VERSION_WITH_HASH_PREFIX && plain.length > HASH_PREFIX_BYTES) {
    plain = plain.subarray(HASH_PREFIX_BYTES);
  }
  // HTTP cookies are ByteString (Latin-1) per RFC 6265 / WHATWG Fetch — not
  // UTF-8. Decoding as utf-8 silently corrupts bytes >= 0x80 into U+FFFD,
  // which then crashes undici when it serializes the Cookie header. Latin-1
  // round-trips every byte 0..255 unchanged.
  return plain.toString("latin1");
}

/** Chrome's `samesite` column → tough-cookie's `sameSite`.
 *  -1 unspecified | 0 None | 1 Lax | 2 Strict.
 *  tough-cookie uses lowercase strings; "no-restriction" maps to None. */
function chromeSameSiteToToughCookie(
  v: number,
): ChromeCookie["sameSite"] {
  switch (v) {
    case 0:
      return "None";
    case 1:
      return "Lax";
    case 2:
      return "Strict";
    default:
      return undefined;
  }
}

/** Chrome stores `expires_utc` as microseconds since the Windows epoch
 *  (1601-01-01 UTC). Convert to a JS Date, or return "Infinity" for session
 *  cookies (expires_utc=0 means "session" in Chrome). */
function chromeEpochToDate(microsSince1601: number): Date | "Infinity" {
  if (microsSince1601 === 0) return "Infinity";
  const WINDOWS_TO_UNIX_EPOCH_MS = 11_644_473_600_000;
  const unixMs = microsSince1601 / 1000 - WINDOWS_TO_UNIX_EPOCH_MS;
  return new Date(unixMs);
}

/** Stuff extracted Chrome cookies into a tough-cookie jar. Cookie values
 *  that aren't RFC 6265 cookie-octet-clean get percent-encoded byte-by-byte
 *  — the same shape Chrome DevTools shows in its Cookie header view, and the
 *  shape that flows through undici without rejection. NetSuite's HttpOnly
 *  write-auth tokens (e.g. `base_t`) need this round-trip to make POSTs
 *  authoritative. */
export async function loadCookiesIntoJar(
  jar: CookieJar,
  cookies: readonly ChromeCookie[],
): Promise<{ kept: number; skipped: number; encodedNames: string[] }> {
  let kept = 0;
  let skipped = 0;
  const encodedNames: string[] = [];
  for (const c of cookies) {
    let value = c.value;
    if (!isValidCookieOctetString(value)) {
      value = percentEncodeForCookie(value);
      encodedNames.push(c.name);
    }
    const hostNoDot = c.hostKey.replace(/^\./, "");
    const cookie = new Cookie({
      key: c.name,
      value,
      domain: hostNoDot,
      path: c.path || "/",
      expires: chromeEpochToDate(c.expiresUtc),
      httpOnly: c.isHttpOnly,
      secure: c.isSecure,
      sameSite: c.sameSite,
    });
    const url = `${c.isSecure ? "https" : "http"}://${hostNoDot}${cookie.path}`;
    try {
      await jar.setCookie(cookie, url);
      kept++;
    } catch (err) {
      skipped++;
      if (process.env.NS_DEBUG_COOKIES) {
        console.error(
          `[ns-cookies] dropped ${c.name} for ${hostNoDot}${cookie.path}: ${(err as Error).message}`,
        );
      }
    }
  }
  return { kept, skipped, encodedNames };
}

/** RFC 6265 cookie-octet: %x21, %x23-2B, %x2D-3A, %x3C-5B, %x5D-7E.
 *  Excludes CTLs, whitespace, double-quote, comma, semicolon, backslash,
 *  DEL, and bytes ≥ 0x80. Matches what undici enforces in the cookie
 *  validator before serializing the Cookie header. */
function isValidCookieOctetString(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    if (!isCookieOctet(value.charCodeAt(i))) return false;
  }
  return true;
}

function isCookieOctet(c: number): boolean {
  if (c === 0x21) return true;
  if (c >= 0x23 && c <= 0x2b) return true;
  if (c >= 0x2d && c <= 0x3a) return true;
  if (c >= 0x3c && c <= 0x5b) return true;
  if (c >= 0x5d && c <= 0x7e) return true;
  return false;
}

/** Percent-encode any byte that isn't a valid RFC 6265 cookie-octet,
 *  including the percent sign itself so the encoding is reversible.
 *  Values come in via Latin-1 decode so charCode == byte. */
function percentEncodeForCookie(value: string): string {
  const out: string[] = [];
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c === 0x25 /* % */ || !isCookieOctet(c)) {
      out.push("%" + c.toString(16).toUpperCase().padStart(2, "0"));
    } else {
      out.push(value[i]!);
    }
  }
  return out.join("");
}
