---
name: elide-setup
description: Set up or diagnose Elide's project MCP, documentation MCP, Java language server, editor sync, and optional Cloud preview in a coding agent.
---

1. Check `elide --version` in the same environment that launches the client. Launch from the intended
   project directory and check its version pin. Desktop clients may have a different PATH from a terminal.
   Explain a missing runtime;
   use the official installation guide at https://elide.help/docs/installation when installation is requested.
2. Call `project/context` on the local Elide server. Report the resolved project, available tool families,
   and missing prerequisites. An unresolved project is useful diagnostic evidence; do not invent its targets.
3. On the bundled `elide-docs` server, use `search_docs` and `get_page` for the specific facility being
   configured. This public remote connection works independently of the local runtime. Reporting uses
   `check_known_issue`, `preview_report`, `submit_report` and `report_status`; use `elide-report` when requested.
4. Use one project MCP connection. If duplicate tools appear, identify the manually registered server and
   the plugin server before recommending removal. Restart the client after installing or updating plugins.
5. Claude Code loads the bundled Java LSP for `.java` files. Use its code intelligence tools for definitions,
   references, hover and diagnostics. Elide's `lsp` CLI serves Java; do not register it for Kotlin or other
   languages. Run the project's dependency installation when needed for its classpath. Android dependencies
   and generated resources need the project's normal install/build steps. Verify with a Java definition or
   diagnostic in the workspace; a manifest entry alone does not prove the language server initialized.
6. For Codex, keep code intelligence in the editor: configure `elide lsp` in an LSP-capable editor using
   https://elide.help/docs/connect-ide, or use Elide's VS Code/IntelliJ/Zed integration. The Codex plugin
   supplies MCP and skills; it does not register an LSP client. Debugging uses the project's documented
   DAP, CDP or JDWP integration, not the LSP connection.
7. Context hooks and Claude's build-result channel are optional client capabilities. Verify support and
   trust/consent before claiming they run. Polling build and telemetry tools works independently of them.
8. Cloud is included and optional. Local project tools and public docs need no account. If the user wants Cloud,
   call `cloud_connect`, show the browser link and code, then call `cloud_auth_complete` after approval. Respect
   its polling interval. Refresh tools after the authorization completes. Saved authorization survives restarts
   and plugin updates; refresh tokens rotate automatically. Call `cloud_status` to diagnose rollout/connectivity,
   and `cloud_disconnect` to revoke authorization. Never ask the user to paste a credential into chat.

Verify by naming the runtime version, resolved project, a successful read-only project call, available
documentation tools, and the observed LSP connection when the client exposes one. Distinguish installation,
server discovery and a completed workflow; none establishes the others.
