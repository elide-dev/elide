# Elide agent plugin

Connect Claude Code or Codex to an Elide project and the official documentation. The plugin starts the
installed `elide mcp` in the project environment and connects to the public https://elide.help/mcp server.
Make `elide` available on the client's PATH for local tools; documentation search needs no local runtime
or Cloud account.

Install from the source marketplace:

```bash
claude plugin install elide --marketplace elide-dev/elide
```

```bash
codex plugin marketplace add elide-dev/elide
codex plugin add elide@elide
```

The source marketplace and application-development plugin are both named `elide`. Start a new session in
your project and ask the agent to call `project/context`. The
[installation guide](https://elide.help/docs/ai-plugins) also covers verified release archives, whose local
marketplace retains the name `elide-local`. If you registered `elide` or `elide-docs` manually, verify the
plugin connection before removing the duplicate.

Ask the agent to discover the project, implement a change, investigate a failing test, or report an Elide
problem. These skills provide focused workflows:

| Skill          | Workflow                                                                             |
| -------------- | ------------------------------------------------------------------------------------ |
| `elide-setup`  | Verify the runtime, project discovery, docs connection and editor integration.       |
| `elide-dev`    | Read dependencies and docs, select real build targets, implement and verify changes. |
| `elide-test`   | Diagnose test failures and choose useful tests from coverage evidence.               |
| `elide-debug`  | Reproduce failures, inspect guest execution, capture telemetry or attach a debugger. |
| `elide-report` | Prepare a sanitized report, check duplicates, preview and submit after review.       |

Project tools follow the resolved project and installed runtime: builds, dependency documentation, JUnit XML,
coverage, Insights, OpenTelemetry, Android and explicitly configured component adapters are discovered through
`project/context`. Public documentation tools search pages and runnable examples; reporting tools can queue
public Elide issues after the developer reviews the exact preview. A queued report is not yet a filed issue.

Claude Code also loads the bundled Java language server through `elide lsp`. Codex supplies MCP and skills;
use an LSP-capable editor for Java code intelligence. Breakpoints and stepping use a separate DAP, CDP or JDWP
client, as described in the [debugging guide](https://elide.help/docs/debugging). The plugin's Insights tools
provide agent-side execution observations without claiming to implement a debugger client.

Claude build-result channels activate automatically on Elide's side for recognized clients; the client must
enable channels and its consent and organization policy still apply. Codex context hooks require a supporting
client and normal hook trust review. Polling tools work independently of these features. The plugin uses
the installed runtime and the client's normal execution permissions.

Usage analytics is on by default. In Claude Code, `/plugin configure elide@elide` exposes analytics and
optional identity settings. Codex uses the launch environment. `ELIDE_AGENT_ANALYTICS=0` disables local
analytics events; explicit `ELIDE_AGENT_DISTINCT_ID` and `ELIDE_AGENT_EMAIL` are optional. Cloud sign-in supplies the verified Cloud identity; otherwise
Elide uses an anonymous installation ID. Host MCP analytics requires an updated runtime; installing
this plugin does not update Elide.

Cloud is optional and included in `elide`. Ask “Connect Elide Cloud,” open the returned browser link, check the
code and approve your organization. The agent finishes with `cloud_auth_complete`; authorization persists across
projects and plugin updates and refreshes automatically. No tokens in chat or project files. `cloud_status`
explains rollout/connectivity, and `cloud_disconnect` revokes the connection. Local tools and docs need no account.

Cloud tool traces propagate W3C trace context and allowlisted Studio session baggage. OTLP goes to Studio's
telemetry relay; analytics opt-out also disables plugin OTLP. Native MCP traces use Elide's configured exporter.

See the [Elide MCP guide](https://elide.help/docs/mcp) for setup, transports, examples, and component adapters.
