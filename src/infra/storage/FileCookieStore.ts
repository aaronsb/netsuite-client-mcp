import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { Cookie, CookieJar, MemoryCookieStore, type SerializedCookieJar } from "tough-cookie";
import type { CookieStore } from "./CookieStore.js";

/**
 * Persists a tough-cookie jar to a JSON file on disk (mode 0600).
 * The file format is tough-cookie's native `serialize()` output so future
 * versions can deserialize it directly.
 */
export class FileCookieStore implements CookieStore {
  constructor(private readonly path: string) {}

  async load(): Promise<CookieJar> {
    try {
      const raw = await readFile(this.path, "utf8");
      const serialized = JSON.parse(raw) as SerializedCookieJar;
      return await CookieJar.deserialize(serialized, new MemoryCookieStore());
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return new CookieJar(new MemoryCookieStore());
      }
      throw err;
    }
  }

  async save(jar: CookieJar): Promise<void> {
    const serialized = await jar.serialize();
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 });
    await writeFile(this.path, JSON.stringify(serialized, null, 2), { mode: 0o600 });
  }

  async importCookieHeader(header: string, url: string): Promise<void> {
    const jar = await this.load();
    for (const pair of header.split(/;\s*/)) {
      if (!pair) continue;
      const cookie = Cookie.parse(pair.trim());
      if (!cookie) continue;
      await jar.setCookie(cookie, url);
    }
    await this.save(jar);
  }
}
