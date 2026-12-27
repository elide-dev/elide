---
name: elide-report
description: Prepare and submit an Elide bug, performance, expectation or feature report through the public documentation MCP server. Use when the user wants to report a problem or follow an existing report.
---

Use the bundled `elide-docs` connection at https://elide.help/mcp. Reporting works without a local project or
a working Elide installation. Read the advertised reporting schemas; the local `elide` MCP connection and
`elide agent bug` do not submit issues. For a status request, call `report_status` with the existing report ID.

Prepare evidence locally before making a public report:

- `bug`: exact command, minimal reproduction, expected/actual behavior and relevant output.
- `perf`: comparable measurements; `elide agent perf --json -- <command>` produces structured timings.
  Add either `--baseline "<command>"` or `--against <installed-version>` when useful. The command runs
  repeatedly; do not benchmark an operation with destructive or external side effects.
- `expectation`: expected/actual behavior and its basis, such as a documentation URL.
- `feature`: the missing capability and a concrete use case.

When available, `elide agent diagnostics --json` supplies version/platform and the crash-report location;
`elide agent bug --kind <kind> --json` supplies an `elide.report/1` skeleton. Only kind, title and summary are
required. Missing diagnostics are evidence gaps, not a reason to invent values or block a failed-install report.
Remove secrets, personal data and private source from the evidence before any remote call. Even
`preview_report` sends its input to the server for processing; its read-only designation means it stores
no report, not that the input stays local. Do not rely on server redaction to protect sensitive information.

1. Call `check_known_issue` with a short, sanitized symptom, kind and known version. Read matching issue
   details before choosing a duplicate; similarity alone does not establish the same root cause.
2. Call `preview_report` with the prepared report fields directly. Review `preview_markdown`, redactions,
   duplicate candidates and missing evidence. `needs_evidence` can still be submitted. Improve evidence when
   practical, without changing the user's task into an open-ended investigation.
3. Show the exact preview and its public destination, including whether it will be a new issue or a +1.
   The [reporting protocol](https://elide.help/docs/agentic-reporting) requires the developer to review and
   agree to this preview before submission. Obtain that agreement unless it already covers this exact
   preview; an initial request to investigate is not consent to publish. Headless agents cannot approve on
   the user's behalf.
4. Call `submit_report` with `report` and the preview's `confirm_token`, plus `duplicate_of` only for the
   chosen existing issue and attribution only when provided by the user. The token is valid for 15 minutes
   and binds the exact report: preserve that payload. If it expires, preview again; seek renewed agreement
   only if the public content or destination changes. Do not submit after a declined preview.
5. Check `stored`, `report_id` and `status`. A preview-only reply is not a submission, and `queued` is not
   a filed GitHub issue. Retain the report ID and status link; use `report_status` for the eventual issue URL.
   A dry-run deployment does not file issues. If submission times out, retry the same report rather than
   rewriting it; identical submissions are deduplicated. Respect rate-limit retry timing.

Report the resulting ID/status and any returned issue URL. If the docs MCP is unavailable, provide the
sanitized draft and https://github.com/elide-dev/elide/issues as a handoff, clearly stating it was not sent.
