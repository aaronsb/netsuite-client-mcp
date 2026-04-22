import { readFile } from "node:fs/promises";
import { NETSUITE_BASE } from "../config.js";
import type { AppContext } from "../compose.js";

/**
 * Dev helper: seeds the cookie store from a pasted `Cookie:` header string.
 * Use to bootstrap without running the full Playwright login — grab the header
 * from any authenticated NetSuite request in Chrome DevTools → Network → request → Cookie.
 */
export async function cookiesImport(
  app: AppContext,
  opts: { cookieHeader?: string; fromFile?: string },
): Promise<void> {
  let header: string;
  if (opts.cookieHeader) {
    header = opts.cookieHeader;
  } else if (opts.fromFile) {
    header = (await readFile(opts.fromFile, "utf8")).trim();
  } else {
    throw new Error("Pass --cookie-header or --from-file");
  }

  await app.cookieStore.importCookieHeader(header, NETSUITE_BASE);
  const jar = await app.cookieStore.load();
  const cookies = await jar.getCookies(NETSUITE_BASE);
  console.log(`Imported ${cookies.length} cookies for ${NETSUITE_BASE}`);
  for (const c of cookies) {
    console.log(`  ${c.key} (len=${c.value.length})`);
  }
}
