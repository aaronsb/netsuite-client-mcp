# Auth durability — daemon decision (2026-04-22)

## Decision

**No keepalive daemon for now.** Use detect-and-reprompt via an idempotent `ns login` that checks `/session-status.json` and only relaunches the Playwright/Okta flow if the session is actually stale. All commands should surface a uniform "run `ns login`" message when cookies go bad, rather than stack traces.

## Why YAGNI for now

- `au_lls` cookie TTL is 1 year at the cookie level, but the *session it unlocks* has only been empirically observed to silently re-auth once, between captures minutes apart. Actual sustained duration is unknown — the project doc's honest phrasing is "plausibly weeks."
- Expiry mechanism is unknown. Could be idle-based (daemon might help), absolute wall-clock (daemon can't help), or policy-based from Okta / IT (daemon can't help). Two of three cases make a daemon pure cost.
- Daemon cost is real: ~288 requests/day vs the current 1–2/week user pattern. That's exactly the ratio change `_abck` is designed to flag. The project's `constraint-zero-admin.md` is explicit: "stay within the operational envelope of what a human user already does in the browser" — a background pinger fails that test.
- Daemon complexity (PID files, signal handling, crash recovery, upgrade discipline, concurrent-CLI race conditions) is a full session of work, not an afternoon. Expensive to build pre-emptively when we don't even know whether it would accomplish anything.

## What to do instead

- `ns login` is idempotent: session-status check → skip if healthy → else launch browser.
- `ns logout` clears the jar.
- One `AuthRequiredError` type, one catch site in `cli.ts`, uniform re-login prompt across every command.
- Log a timestamp each time re-auth is needed, so after a few weeks of real use we have actual data on the expiry window.

## Observations log

- 2026-04-22, ~14:00 local: cookies imported from Chrome; first `ns status` showed idle 2.69h / absolute 11.12h.
- 2026-04-22, ~16:00 local (≈2h later, no intervening activity): `ns login` short-circuited via `isAuthenticated()` → "already logged in"; `ns status` authenticated; `ns weeks list` fetched 6 weeks. Zero user-visible re-auth. Silent re-auth via `au_lls` clearly working for the 2h idle case.
- 2026-04-22, ~16:15 local: cold test — `ns logout` (cookies only, profile preserved) → `ns login` still **required full Okta SSO auth** (not silent). So preserved Chromium profile ≠ silent re-auth in this account — Okta's policy re-challenges even with the profile's own cookies intact. Implication: `ns logout` without `--full` is effectively the same as `ns logout --full` for Okta-gated accounts; the `--full` flag mainly matters to clean up profile state, not to force re-auth. Cookie extraction: 16 cookies, 0 skipped — Playwright → tough-cookie mapping is sound on real data.
- 2026-04-22, ~17:55 local: Playwright session dead ~80 min after login with no CLI activity. Initially suspected idle timeout. User reports (self-described as observational, not authoritative): "if I open NetSuite in a new browser window or computer and leave it on an old one, the other window gets invalidated ('log in' button), which I just click and then causes the OTHER session to invalidate." If accurate, this points at a single-active-session-per-user policy rather than an idle-timer, and is consistent with what we observed (Playwright session died while Chrome session kept working).

## Working hypothesis: session-slot contention

Based on one observation + the user's lay account of normal-use behavior. Not verified. Worth designing *toward* because the failure mode is cheap (we just re-auth) but worth verifying before we commit architectural weight to it.

**If the hypothesis holds, the implications are:**

1. `ns login` (Playwright) becomes disruptive by design — each login displaces whatever session the user's primary Chrome has, forcing them to re-auth Chrome later. For a weekly tool, that's a lot of collateral friction.
2. `ns cookies import` becomes the preferred default auth path — importing the Cookie header doesn't create a new session, it piggybacks on Chrome's (same JSESSIONID, one session, two clients). CLI activity keeps Chrome's session warm rather than displacing it.
3. No background daemon can paper over this. The real "keepalive" is the user's own Chrome activity, not any CLI-side pinger.
4. Practical pattern: keep NetSuite open in Chrome → `ns cookies import` → don't touch NetSuite elsewhere during the CLI run → Chrome session is still live when CLI exits.
5. Playwright `ns login` remains useful for first-time setup on a fresh machine or deliberately isolated sessions.

**How to verify cheaply, next time we're curious:**

- Fresh Chrome login to NetSuite (no other windows active).
- `ns cookies import` from that session.
- Hit `ns status` repeatedly over 10–15 minutes without touching NetSuite anywhere else. If the session dies mid-window with nothing else happening → idle timeout is real.
- Then: open NetSuite in a second browser profile / incognito / another computer. Observe whether the first session shows "Log in" banner and whether `ns status` reports un-authenticated. If yes → hypothesis confirmed.

## When to revisit

Build some form of idle station-keeping *only if*:

1. Real-world use shows the session dies faster than tolerable (more than once every few days, say), AND
2. Instrumentation confirms the failure mode is *idle-based* (so keeping it warm would actually help), AND
3. We have a design that mirrors normal browser-tab cadence rather than machine-scale pinging (e.g., opportunistic refresh on CLI invocation, not a background daemon).

Revisiting is cheap — the detect-and-reprompt flow produces exactly the data needed to decide.
