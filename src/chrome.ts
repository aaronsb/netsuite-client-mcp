import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { platform } from "node:os";

const CANDIDATES_BY_PLATFORM: Record<string, string[]> = {
  linux: [
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/snap/bin/chromium",
  ],
  darwin: [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
  ],
  win32: [
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  ],
};

export function findChromeExecutable(): string {
  if (process.env.NS_CHROME_PATH) return process.env.NS_CHROME_PATH;

  const candidates = CANDIDATES_BY_PLATFORM[platform()] ?? [];
  for (const path of candidates) {
    if (existsSync(path)) return path;
  }

  if (platform() !== "win32") {
    for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
      try {
        const out = execFileSync("which", [name], { encoding: "utf8" }).trim();
        if (out) return out;
      } catch {
        /* not on PATH */
      }
    }
  }

  throw new Error(
    "Chrome or Chromium not found. Install Google Chrome or set NS_CHROME_PATH to an executable.",
  );
}
