# NetSuite API access is license-tier-gated

NetSuite has two user license tiers that matter for API access:

- **Full Access** ("full user" / "standard user"): Can be granted web services permissions by admin. API path is available if admin enables features + grants permissions.
- **Employee Center**: Cannot have web services permissions at all. Licensing-tier restriction, not a permission toggle. Oracle docs explicitly state external roles (Employee Center, Customer Center, Vendor Center, Partner Center) cannot be customized to have Web Services Only permissions.

## Why this matters

Employee Center seats are the cheap self-service license used for time-entry-only employees — exactly the audience for this project. For these users, no admin cooperation unlocks API access; only a license upgrade to Full Access does, which is a procurement decision.

## Implication for design

The browser-session approach (Playwright + persistent profile driving the web UI) is the only path that works across *both* license tiers — license tier restricts the API surface but not the web UI. This reinforces the zero-admin-cooperation direction independently: even if admin help were available, the licensing gate may make API access literally unpurchaseable for the target user without seat upgrades.

## Note on SuiteCloud Plus

SuiteCloud Plus is a separate paid add-on but only affects API *concurrency limits*, not whether APIs work at all. Not relevant to the license-gate question.
