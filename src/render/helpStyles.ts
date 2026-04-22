import type { HelpConfiguration } from "commander";
import { color } from "./color.js";

/**
 * Help-output styling for Commander. Every hook is funneled through our
 * semantic `color` vocabulary so the help text matches the rest of the CLI.
 * Commander 13 already tracks `outputHasColors` (honors NO_COLOR, non-TTY,
 * --no-color) and calls these only when colors are enabled — picocolors
 * no-ops when colors are disabled as a belt-and-suspenders.
 *
 * Attach once to the root program via `program.configureHelp(helpStyles)` —
 * subcommands inherit the configuration.
 */
export const helpStyles: HelpConfiguration = {
  styleTitle: (title) => color.headline(title),
  styleUsage: (str) => color.info(str),
  styleCommandText: (str) => color.bold(str),
  styleSubcommandTerm: (str) => color.kbd(str),
  styleOptionTerm: (str) => color.kbd(str),
  styleArgumentTerm: (str) => color.dim(str),
  styleDescriptionText: (str) => str,
};
