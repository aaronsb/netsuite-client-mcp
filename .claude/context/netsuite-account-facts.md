# NetSuite account facts (target deployment)

## Account

> Examples below use a placeholder account id of `1234567`. At runtime the
> real id comes from `$XDG_CONFIG_HOME/netsuite-cli/config.toml`
> (`netsuite.account_id`) and is never hardcoded.

- **Account ID / subdomain:** `1234567` (example)
- **Base host:** `1234567.app.netsuite.com`
- **Post-login landing URL:** `https://1234567.app.netsuite.com/app/center/card.nl?sc=-46&whence=`
  - `/app/center/card.nl` is the dashboard/"center" page
  - `sc=-46` is the standard center-card parameter for the default dashboard
  - Successful detection of this URL (or any URL on `{account_id}.app.netsuite.com` that isn't the login page) is the signal login is complete

## Session behavior

- **Idle timeout: ~5 minutes.** After ~5 minutes of inactivity, NetSuite invalidates the session and shows a re-login prompt. This is aggressive — likely admin-configured, not default.
- **Re-auth experience:** user sees a "login button" to click — confirm whether this just re-establishes via cached SSO cookies or actually prompts for a password (affects whether headless Playwright can auto-recover or not).

## Implications for the Playwright flow

- Do *not* build keepalive-ping architecture. With a 5-min idle window, pings would need to fire every 3-4 minutes indefinitely — too invasive, and we don't need it.
- Treat each CLI invocation as a fresh session: open browser → restore cookies from persistent profile → check if still valid → if not, trigger interactive re-auth → do the work → close.
- The full "submit weekly timesheet" flow must complete within 5 minutes of activity (each click/nav resets the idle timer, so this is essentially "don't pause for a coffee mid-submit").
- If re-auth is silent-SSO (just a click to restore), the CLI can recover from an expired session without user presence — big usability win. If re-auth requires password entry, any expired-session condition must surface to the user as "run `netsuite login` again."
