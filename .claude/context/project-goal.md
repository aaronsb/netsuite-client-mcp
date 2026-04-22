# Project goal

`netsuite-client-mcp` is a greenfield project (empty repo as of 2026-04-22). Despite the `-mcp` suffix, the first deliverable is a CLI, not an MCP server — MCP wrapper comes only if the CLI earns it.

## The real use case

The user is tired of the weekly time-log ritual. The pain has two halves:

1. **"What did I do this week?"** — the dominant time cost. Context-switching, calendar archaeology, Slack scrolling, git log reconstruction. Often 30–60 minutes of reconstruction ending in "I guess I worked on X."
2. **"Type it into NetSuite."** — 10–15 minutes of mechanical tedium.

Claude can do (1) "about 10x faster and better" by pulling calendar, Slack, git/gh, and Claude Code session history, then synthesizing a structured weekly time summary. (2) is optional automation on top.

## Two loosely-coupled halves

**Summary generator (high value, low code, cross-use):**
Pull from existing signals — Google Calendar, Slack, git/gh, Claude Code sessions. Produce a structured weekly time log (date, hours, customer, project, memo). Mostly achievable today as a prompt + tool orchestration. Useful even without the NetSuite submitter (status reports, standups, reviews).

**NetSuite submitter (lower value, more code, NetSuite-only):**
CLI that takes the structured log and submits via Playwright-driven web UI. Build only if the summary proves trustworthy AND typing is still the bottleneck.

## Sequencing

- **Phase 0** — prove the summarization with Claude on a real week. No code.
- **Phase 1** — Playwright CLI for submission. Only if Phase 0 earns it. Probably a weekend.
- **Phase 2** — MCP wrapper. Only if Phase 1 earns it.

Narrow initial scope is timesheets / timebill records. Don't expand feature surface until the core is solid.
