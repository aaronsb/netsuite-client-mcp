# Session and cookie rotation (observed 2026-04-22)

Captured across two consecutive timesheet saves separated by a few minutes.

## What rotates

| Cookie | Rotates? | When |
|---|---|---|
| `JSESSIONID` | **Yes** | Silently re-issued when NetSuite decides. Observed between saves. |
| `_abck` (Akamai) | **Yes** | Rotated on every write (Set-Cookie on the 302 response from form POSTs). |
| `bm_sz` (Akamai) | Yes | Rotated periodically. |
| `au_lls` | No (1-year TTL) | The SAML-backed "last login state" token. This is what survives and enables silent re-auth. |
| `lastUser` | No (7-day TTL) | Just a UI affordance. |
| `NS_VER` | No | Version marker. |
| `jsid_own` | Yes | Sometimes rotates with JSESSIONID. |

## The silent re-auth flow

When NetSuite detects a stale session during SSO-backed usage:

1. Any request → redirect to `/app/login/secure/authenticaterole.nl?src_dc=iad-na10`
2. NetSuite POSTs to that endpoint with a giant `ls=...` body parameter (appears to be a SAML assertion or equivalent derived from `au_lls`)
3. Server returns 302 to the originally-requested URL with **new `JSESSIONID`, new `_abck`, fresh `base_t`**
4. Client continues as normal — user sees nothing

The user does NOT have to re-enter credentials or MFA. This is pure cookie-driven re-auth, backed by the long-lived `au_lls` SAML token.

## Implications for the CLI

**Our HTTP client must:**

1. **Follow redirects automatically** — otherwise we'll stall at 302s pointing to `authenticaterole.nl`.
2. **Update the cookie jar from every `Set-Cookie`** — `JSESSIONID`, `_abck`, `bm_sz`, `base_t` all rotate under us. A static cookie replay becomes stale within minutes.
3. **Persist the updated cookies after each operation** — so a CLI invocation at T+5min uses the latest-rotated values, not the ones from login time.

**Node's built-in `fetch` does not persist cookies.** It follows redirects, but the cookie jar has to be user-managed. Two options:

- **`fetch-cookie` package** (~5KB) + `tough-cookie`: drop-in wrapper that gives `fetch` a persistent jar. Simple.
- **Roll our own**: parse `Set-Cookie` headers after each response, merge into our JSON cookie store. ~40 lines of code, no deps, but more maintenance.

The `fetch-cookie` approach is the pragmatic default. Add it to `package.json`.

## What this means for session longevity

The user's actual session TTL is governed by the `au_lls` cookie (1 year). Between that and automatic silent re-auth, **the CLI can plausibly keep working for weeks** on a single Okta login — NetSuite will rotate the short-lived cookies silently, we'll keep updating our jar, and the long-lived SAML token survives.

**This is a much better outcome than the "re-auth monthly" worst case I projected earlier.** The Okta-MFA step only matters for the *first-time* setup and when `au_lls` actually expires (nominally a year).

## Remaining unknowns

- Does `_abck` ever get "flagged" by Akamai (indicating bot detection) during the CLI's normal pattern of 1-2 ops per week? Probably not at that rate, but worth watching.
- What triggers the silent re-auth specifically? Idle time? Request count? Unknown and might vary by account settings.
- Does the re-auth flow work if we're already on a `/session-status.json` request (AJAX) vs. a document navigation? Unclear — the observed example was on a document navigation.
