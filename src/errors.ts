/**
 * Friendly error types the top-level CLI catch (and eventually MCP tool errors)
 * map to human-readable messages with actionable next steps. Every throw site
 * that raises one of these is a place where we have enough context to give the
 * user a concrete "do this next" instead of a stack trace.
 */

/** Session is missing or expired; the user needs to re-auth. */
export class AuthRequiredError extends Error {
  constructor(public readonly reason: string = "session expired") {
    super(
      `Not authenticated (${reason}). Run \`ns login\` for browser auth, or \`ns cookies import --cookie-header '…'\` to piggyback on an existing Chrome session.`,
    );
    this.name = "AuthRequiredError";
  }
}

/** Akamai bot-shield returned a challenge HTML instead of our expected page.
 *  Distinct from AuthRequired because the fix is "run login again" rather
 *  than "your session simply expired" — the device fingerprint may have
 *  drifted out of what Akamai will accept. */
export class BotChallengeError extends Error {
  constructor() {
    super(
      `Akamai challenged the request (likely a bot-shield trigger). Re-run \`ns login\`; if that doesn't help, check that config.toml's browser.user_agent / sec_ch_ua still match the Chrome you copy cookies from.`,
    );
    this.name = "BotChallengeError";
  }
}
