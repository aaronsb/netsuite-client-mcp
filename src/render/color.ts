import pc from "picocolors";

/**
 * Centralized color vocabulary so every command renders the same concept the
 * same way, and swapping the underlying library later (picocolors → chalk, etc.)
 * is a single-file change. picocolors already respects NO_COLOR and auto-disables
 * when stdout isn't a TTY, so these are safe under pipes and MCP stdio.
 *
 * Semantic naming over color names: call sites shouldn't know whether "ok" is
 * green or cyan — only that it's the styling for a successful-state value.
 */
export const color = {
  ok: (s: string): string => pc.green(s),
  err: (s: string): string => pc.red(s),
  warn: (s: string): string => pc.yellow(s),
  info: (s: string): string => pc.cyan(s),
  dim: (s: string): string => pc.dim(s),
  bold: (s: string): string => pc.bold(s),
  muted: (s: string): string => pc.gray(s),
  /** For headers / titles above tables or sections. */
  headline: (s: string): string => pc.bold(pc.cyan(s)),
  /** For inline `command` or <flag> references in help/error text. */
  kbd: (s: string): string => pc.magenta(s),
  /** Label for a key in a key:value row — subtle but present. */
  label: (s: string): string => pc.dim(s),
};
