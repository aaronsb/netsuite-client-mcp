import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { RecentEntry } from "../../domain/recent.js";
import type { Ref } from "../../domain/timesheet.js";

const SCHEMA_VERSION = 1;
const MAX_ENTRIES = 20;

type FileShape = {
  version: number;
  entries: RecentEntry[];
};

/** Persists the LRU list of (customer, task, item) tuples the user has logged
 *  time against. Used by `ns recent` for browse UX and by `time add --…-id`
 *  flags to resolve IDs back to display names without another autocomplete
 *  round-trip. Also the shape we intend the MCP server to return to an LLM. */
export class RecentStore {
  constructor(private readonly path: string) {}

  async list(): Promise<RecentEntry[]> {
    const file = await this.read();
    return [...file.entries].sort((a, b) =>
      b.lastUsedAt.localeCompare(a.lastUsedAt),
    );
  }

  /** Write-through after a successful save. Dedupes on tuple identity
   *  (customer.id + task.id + item.id), bumping lastUsedAt and useCount. */
  async record(tuple: { customer: Ref; task: Ref; item: Ref }): Promise<void> {
    const file = await this.read();
    const key = tupleKey(tuple);
    const idx = file.entries.findIndex((e) => tupleKey(e) === key);
    const now = new Date().toISOString();
    if (idx >= 0) {
      const existing = file.entries[idx]!;
      file.entries[idx] = {
        ...existing,
        // Refresh display strings in case they changed server-side.
        customer: tuple.customer,
        task: tuple.task,
        item: tuple.item,
        lastUsedAt: now,
        useCount: existing.useCount + 1,
      };
    } else {
      file.entries.push({
        customer: tuple.customer,
        task: tuple.task,
        item: tuple.item,
        lastUsedAt: now,
        useCount: 1,
      });
    }
    // Cap by keeping the most recently used.
    file.entries.sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt));
    if (file.entries.length > MAX_ENTRIES) {
      file.entries.length = MAX_ENTRIES;
    }
    await this.write(file);
  }

  /** Returns the most recent tuple containing each given ID, or null when
   *  no cached entry references that ID. Used by the ID fast-path on
   *  `time add` to hydrate display strings. */
  async lookupRef(
    field: "customer" | "task" | "item",
    id: string,
  ): Promise<Ref | null> {
    const entries = await this.list();
    for (const e of entries) {
      const ref = e[field];
      if (ref.id === id) return ref;
    }
    return null;
  }

  private async read(): Promise<FileShape> {
    try {
      const raw = await readFile(this.path, "utf8");
      const parsed = JSON.parse(raw) as Partial<FileShape>;
      if (parsed.version !== SCHEMA_VERSION) {
        return { version: SCHEMA_VERSION, entries: [] };
      }
      return { version: SCHEMA_VERSION, entries: parsed.entries ?? [] };
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        return { version: SCHEMA_VERSION, entries: [] };
      }
      throw err;
    }
  }

  private async write(file: FileShape): Promise<void> {
    await mkdir(dirname(this.path), { recursive: true, mode: 0o700 });
    await writeFile(this.path, JSON.stringify(file, null, 2), { mode: 0o600 });
  }
}

function tupleKey(t: { customer: Ref; task: Ref; item: Ref }): string {
  return `${t.customer.id}|${t.task.id}|${t.item.id}`;
}
