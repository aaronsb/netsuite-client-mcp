# Zero-admin-cooperation constraint

The project must work for a user who has *only* normal end-user access to NetSuite — no admin help, no "ask your admin to enable X," no integration records, no TBA token permission, no OAuth 2.0 feature toggle.

## Why

User explicitly scoped it this way on 2026-04-22. The whole point is that an individual employee can install and run this without going through IT/NetSuite-admin channels. Any dependency on admin action defeats the purpose. See also `org-access-posture.md` — this isn't a preference, it's a real business constraint.

## What this rules out

- OAuth 2.0 authorization code grant (needs integration record)
- TBA tokens (gated by "User Access Token" permission and TBA feature being enabled)
- RESTlets (need deployment)
- SuiteTalk REST/SOAP entirely if OAuth/TBA features aren't enabled in the account

## What's left

The only viable path is borrowing the user's authenticated web-UI session (JSESSIONID cookie) — either by having the user log in once through a controlled browser (Playwright with persistent profile) or by asking them to paste cookies.

All design should assume session-cookie reuse against the web UI, not the SuiteTalk REST API. Be explicit about the brittleness this entails:

- NetSuite UI changes twice-yearly (2026.1, 2026.2) may break selectors
- Session timeouts force periodic re-auth
- 2FA/SSO re-auth must be user-driven, not automated
