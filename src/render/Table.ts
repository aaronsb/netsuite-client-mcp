/**
 * Generic tabular view-model and renderers. Commands build a `Table`, then
 * pass it to whichever renderer the caller wants (TUI for humans, plain for
 * agents / MCP tool responses / piped output). Cells are pre-formatted strings
 * — the view layer doesn't know about numbers or dates. Specialized 2D views
 * (weekly timesheet grid) keep their own renderers; this facade covers the
 * simple "list of records with column headers" case that most CLI outputs are.
 */
import { color } from "./color.js";

export type TableAlign = "left" | "right";

export type TableColumn = {
  key: string;
  header: string;
  /** Default: left. Right-align numeric-ish columns (hours, counts, ids). */
  align?: TableAlign;
};

export type TableRow = Record<string, string>;

export type Table = {
  title?: string;
  subtitle?: string;
  columns: TableColumn[];
  rows: TableRow[];
  /** Optional totals / summary row rendered after a separator. */
  footer?: TableRow;
  /** Message to show when `rows` is empty. Default: "No rows." */
  emptyMessage?: string;
};

export interface TableRenderer {
  render(table: Table): string;
}

/**
 * Compact TUI renderer: title (bold cyan) → subtitle (dim) → column headers →
 * rule → rows → rule + footer (if present). Column widths auto-fit to content.
 * Uses light dash rules rather than heavy Unicode frame characters.
 */
export class TuiTableRenderer implements TableRenderer {
  render(table: Table): string {
    const lines: string[] = [];
    if (table.title) lines.push(color.headline(table.title));
    if (table.subtitle) lines.push(color.dim(table.subtitle));
    if (table.title || table.subtitle) lines.push("");

    if (table.rows.length === 0) {
      lines.push(color.dim(table.emptyMessage ?? "No rows."));
      return lines.join("\n");
    }

    const widths = table.columns.map((c) => {
      const cellMax = Math.max(
        ...table.rows.map((r) => (r[c.key] ?? "").length),
        table.footer ? (table.footer[c.key] ?? "").length : 0,
      );
      return Math.max(c.header.length, cellMax);
    });

    const fmt = (value: string, i: number): string => {
      const col = table.columns[i]!;
      return col.align === "right"
        ? value.padStart(widths[i]!)
        : value.padEnd(widths[i]!);
    };

    const headerRow = table.columns
      .map((c, i) => color.bold(fmt(c.header, i)))
      .join("  ");
    const rule = widths.map((w) => color.dim("─".repeat(w))).join("  ");
    lines.push(headerRow);
    lines.push(rule);
    for (const r of table.rows) {
      lines.push(
        table.columns.map((c, i) => fmt(r[c.key] ?? "", i)).join("  "),
      );
    }
    if (table.footer) {
      lines.push(rule);
      lines.push(
        table.columns
          .map((c, i) => color.bold(fmt(table.footer![c.key] ?? "", i)))
          .join("  "),
      );
    }
    return lines.join("\n");
  }
}

/**
 * Agent-friendly renderer: no frame characters, no colors, stable key:value
 * shape that an LLM or shell script can parse cheaply. One record per block,
 * blank line between records. Designed to be the text shape an MCP tool would
 * return when it isn't returning structured JSON.
 */
export class PlainTableRenderer implements TableRenderer {
  render(table: Table): string {
    const lines: string[] = [];
    if (table.title) lines.push(`# ${table.title}`);
    if (table.subtitle) lines.push(`# ${table.subtitle}`);
    if (table.title || table.subtitle) lines.push("");

    if (table.rows.length === 0) {
      lines.push(`# ${table.emptyMessage ?? "No rows."}`);
      return lines.join("\n");
    }

    const formatRow = (r: TableRow): string[] =>
      table.columns.map((c) => `${c.key}: ${r[c.key] ?? ""}`);

    table.rows.forEach((r, i) => {
      if (i > 0) lines.push("");
      lines.push(...formatRow(r));
    });
    if (table.footer) {
      lines.push("");
      lines.push("# totals");
      lines.push(...formatRow(table.footer));
    }
    return lines.join("\n");
  }
}

/** Pick a renderer based on stdout capability. TTY → TUI; everything else
 *  (pipes, MCP stdio, CI) → plain. Callers can override if they know better. */
export function tableRenderer(
  format: "table" | "plain" | "auto" = "auto",
): TableRenderer {
  const chosen = format === "auto" ? (process.stdout.isTTY ? "table" : "plain") : format;
  return chosen === "table" ? new TuiTableRenderer() : new PlainTableRenderer();
}
