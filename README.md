# netsuite-client-mcp

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22-339933?logo=node.js&logoColor=white)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)

> Per-user NetSuite time tracking from the command line. **Zero admin cooperation required.**

`ns` is a command-line client for filling in and submitting your NetSuite weekly
timesheet without touching the web UI. It authenticates as *you* — through your
own Okta sign-in — and drives the same endpoints the browser does, so it needs
no SuiteScript deployment, no integration record, and no help from a NetSuite
administrator.

> **Status:** today this is a standalone CLI (`ns`). The `-mcp` in the name marks
> the intended direction — exposing these capabilities over the Model Context
> Protocol — which is not implemented yet.

## How it works

NetSuite has no per-user API you can just turn on. This client logs in the way
you already do, then replays the resulting session against NetSuite's internal
endpoints:

1. **Login** — `ns login` launches a real Chrome via Playwright and opens your
   Okta NetSuite chiclet. You complete the sign-in (including any MFA) in the
   window. Once the tab lands on the NetSuite dashboard, the session cookies are
   lifted out of the browser into a local cookie jar.
2. **Replay** — subsequent commands send authenticated HTTP requests directly,
   reusing those cookies. Requests carry browser-matching headers so NetSuite's
   bot-shield accepts them.
3. **Expiry** — sessions idle out (often ~5 minutes of inactivity). `ns status`
   checks validity without opening a browser; `ns login` re-establishes when
   needed.

Cookies and recent-use metadata live under your XDG state dir
(`$XDG_STATE_HOME/netsuite-cli/`, default `~/.local/state/netsuite-cli/`) and are
never committed.

## Requirements

- **Node.js ≥ 22**
- **Google Chrome / Chromium** installed locally (Playwright drives your real
  Chrome; it does not download its own). Override the binary path with
  `NS_CHROME_PATH` if auto-detection misses it.
- A NetSuite account reachable through an **Okta** chiclet.

## Install

```bash
git clone https://github.com/aaronsb/netsuite-client-mcp.git
cd netsuite-client-mcp
npm install
npm run build      # compiles to dist/
npm link           # optional: puts `ns` on your PATH
```

During development you can run without building via `npm run dev -- <args>`
(e.g. `npm run dev -- status`).

## Configure

```bash
ns config init     # writes a template config.toml
ns config show     # show the resolved config and its path
```

Config lives at `$XDG_CONFIG_HOME/netsuite-cli/config.toml` (default
`~/.config/netsuite-cli/config.toml`). Fill in:

```toml
[netsuite]
# The numeric prefix of your NetSuite URL. For https://1234567.app.netsuite.com
account_id = "1234567"

[okta]
# Your Okta NetSuite chiclet URL: in Okta, right-click the NetSuite tile →
# Copy Link. Looks like https://<company>.okta.com/home/netsuite/<appId>/<linkId>
launcher_url = "https://your-company.okta.com/home/netsuite/REPLACE_APPID/REPLACE_LINKID"

[browser]
# Mirror a real Chrome so NetSuite's bot-shield accepts the session. Copy these
# from DevTools → Network → any request → Request Headers.
user_agent = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36"
sec_ch_ua = '"Google Chrome";v="147", "Not.A/Brand";v="8", "Chromium";v="147"'
sec_ch_ua_platform = "Linux"
```

Then sign in:

```bash
ns login           # launches Chrome → complete Okta sign-in → cookies captured
ns status          # confirm the saved session still works
```

## Usage

```bash
# Discover what you can bill to
ns find customers acme
ns find tasks    -c acme
ns find items    -c acme
ns recent                       # recently-used (customer, task, item) tuples

# Inspect a week
ns weeks list
ns time show -w this            # this | last | <id> | <YYYY-MM-DD>

# Edit a week
ns time add      -w this -c acme -d mon -h 8:00 -m "Sprint planning"
ns time set-hours -w this -c acme -d tue -h 4:30
ns time delete   -w this -c acme -d wed

# Submit (preview by default — nothing is sent without --confirm)
ns time submit -w this           # preview
ns time submit -w this --confirm # actually submit for approval
```

Most read commands accept `--format auto|table|plain`. Most write commands accept
`--dry-run` to resolve references and build the request body without submitting.

Run `ns --help` or `ns <command> --help` for the full set of options.

### Commands at a glance

| Command | What it does |
|---|---|
| `ns config init` / `show` | Create / inspect `config.toml` |
| `ns login` / `logout` / `status` | Manage the authenticated session |
| `ns config browser-profile list` / `set` | Pick an OS browser profile for the legacy `cookies import` path (not needed for Okta login) |
| `ns cookies import` | Seed the cookie store from a pasted `Cookie:` header (legacy/dev) |
| `ns weeks list` | List available weekly timesheets |
| `ns time show` | Show rows and per-day hours for a week |
| `ns time add` | Create/merge a row and set a day's hours |
| `ns time set-hours` | Update hours on a specific day |
| `ns time delete` | Clear a day's hours on a row |
| `ns time submit` | Submit a week for approval (preview unless `--confirm`) |
| `ns recent` | List recently-used (customer, task, item) tuples |
| `ns find customers` / `tasks` / `items` | Search NetSuite for billable references |

## Security & privacy

- This tool authenticates as you and replays *your* NetSuite session — it grants
  no access you don't already have.
- Session cookies are stored locally under `$XDG_STATE_HOME/netsuite-cli/` with
  `0600` permissions and are git-ignored. `ns logout` deletes them.
- No credentials are stored — you authenticate interactively through Okta each
  time the session expires.

## Development

```bash
npm run dev -- <args>   # run from source via tsx
npm run typecheck       # tsc --noEmit
npm run build           # compile to dist/
```

The codebase is layered: `commands/` (CLI surface) → `services/` (use cases) →
`domain/` (entities) → `infra/` (HTTP, parsing, storage). `compose.ts` wires the
graph and is the place to swap implementations.

## Contributing

Issues and pull requests are welcome — see the templates under
[`.github/`](./.github). All changes go through a PR, even small ones.

## License

[MIT](./LICENSE) © Aaron Bockelie
