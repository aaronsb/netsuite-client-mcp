# MCP direction sketch (reference, not a spec)

Captured 2026-04-22 as a record of *why* the current rendering facade is shaped the way it is. The MCP server itself is out of scope for this session; this doc just pins the intent so future sessions don't re-derive it.

## The target shape

`ns mcp` will eventually launch a local-scoped MCP server over stdio, exposing the same operations the CLI does as MCP tools:

- `time.show`, `time.add`, `time.delete`, `time.submit`, `time.set_hours`
- `weeks.list`
- `find.customers`, `find.tasks`, `find.items`
- `recent.list`
- `status`
- `config.init`

The MCP server and the CLI share:

1. **Auth state.** Both load the same `cookies.json` + `recent.json` via the same `AppContext`. One login, both surfaces benefit. No separate token plumbing — keeps the security scope narrow and auditable (cookie jar is the credential, file perms are the trust boundary).
2. **Config.** Same `loadConfig()` → same `ResolvedConfig` → same base URL + headers. MCP picks up the user's existing config.toml without extra steps.
3. **Services.** `TimesheetService`, `TimesheetAutocomplete`, `SessionService` are all pure — they don't know whether a CLI command or an MCP tool is calling them.
4. **Data shapes.** Every MCP tool returns structured results the SDK serializes as JSON. Where tool responses also want a human-readable body (e.g. an assistant will display what happened), they use the same view-models + `PlainTableRenderer` the CLI uses in non-TTY mode. No special "agent renderer" branch.

## Why the facades look like this

- `TimesheetView` and `Table` are **view-models, not strings.** Both CLI and MCP build the view-model; CLI passes it to a renderer for stdout, MCP either returns it structured or renders it to text. The model stays single-source.
- `TuiTableRenderer` uses colors + light rules; `PlainTableRenderer` is YAML-ish key:value blocks. Both share `Table`. An MCP server can trivially pick `plain` (or implement a JSON formatter that emits the same cells without chrome).
- The `resolveFormat("auto")` helper checks `process.stdout.isTTY`; MCP's stdio transport isn't a TTY, so MCP invocations naturally get the agent-friendly rendering. No special casing.
- Errors (`AuthRequiredError`, `BotChallengeError`, `ConfigMissingError`, `ConfigInvalidError`) are distinct types so the MCP server can map them to MCP error codes cleanly, while the CLI maps them to colored friendly messages. One source of truth for the failure taxonomy.

## What the MCP server itself will add

- Stdio transport handling (`@modelcontextprotocol/sdk` or equivalent).
- Per-tool input schema declarations (parameter names + types that already match the service-method inputs — zod or the equivalent can generate them from existing TS types).
- Response shaping: either return structured data + an optional text block, or just the text block for display-only tools like `status`.
- Tool annotations for read-only vs. write-capable vs. destructive (mirrors the CLI's dry-run/--confirm distinctions — `time.submit` gets the `destructive` annotation so clients can surface a confirm UX).

That's it. The existing service/render split carries most of the weight; the MCP layer is mostly boilerplate around schemas and transport.

## What the MCP server will explicitly NOT do

- Open a network-listening port. Stdio-only; no localhost HTTP; no WebSocket. Keeps the attack surface identical to "a user running a CLI."
- Manage its own credentials. It reads the same cookie jar and same config as the CLI.
- Offer any operation the CLI doesn't. The CLI stays the superset; MCP is a subset exposed over a different transport.
