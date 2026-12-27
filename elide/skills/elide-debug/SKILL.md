---
name: elide-debug
description: Diagnose Elide runtime failures or slow execution using Insights, telemetry and real DAP/CDP/JDWP debugger connections. Use for reproductions, instrumentation, debugger attachment and Android runtime problems.
---

Read repository execution rules and call `project/context`. Record the installed version and the failing
command, input and outcome. Reproduce through the required entry point with a deadline; use `run/file` or
`run/snippet` for a suitable standalone case. Distinguish a failed tool invocation from a nonzero guest exit.
Search `elide-docs` and read the matching page before treating a documented limitation as a regression.

Choose the evidence that answers the question; collecting everything perturbs timing and hides the failure.

- For guest values or control flow, read `elide://insights/api` and use `insight/run`. For example,
  `watch("parse").callCount().args({limit: 5})` observes a named function without editing the application.
  Supply exactly one of `path` and `code`, a nonempty `insights` array and a bounded `timeoutMs`. Results
  include `stdout`, `stderr`, `exitCode` and `insights`; inspect `error` for guest failure or timeout and
  `toolError` for instrumentation failure even when MCP `isError` is false. `hookErrors` means callback
  evidence may be incomplete. Prefer a few functions and bounded argument/tree capture to global traces.
- For service or build behavior, choose signals and a narrow CEL filter with `telemetry/start`. Execute
  the reproduction through `telemetry/run` only if that respects repository entry points. Read all relevant
  pages with `telemetry/read`, including the command outcome and loss/filter-error counters, then stop the
  capture. It configures a new command, not an already-running process. Existing sampling remains in effect;
  configured vendor destinations may still export. Exception logs are not coverage measurements.
- For where time or memory goes, `profile/run` runs one script under a CPU or memory profiler, JFR, heap dump
  or JIT dump; page profile entries with `profile/read`. Recordings and dumps are returned as paths.
- For a slowdown, `elide agent perf --json -- <command>` measures repeated local executions; add either
  `--baseline "<command>"` or `--against <installed-version>` for a comparison. Keep input, build mode and
  warmup comparable, and ensure the repeated command is safe to repeat. Function tracing answers a different
  question from end-to-end timings. Use a load generator for servers rather than timing their startup forever.

For breakpoints and stepping, first establish which debugger client is actually available. The project MCP
server supplies execution and Insights; it does not supply a DAP/CDP/JDWP controller. LSP is code intelligence.
Read `get_page` for `debugging` or https://elide.help/docs/debugging, then choose:

| Program                        | Launch example                                      | Connection                            |
| ------------------------------ | --------------------------------------------------- | ------------------------------------- |
| JavaScript, TypeScript, Python | `elide run --debugger=dap --debugger-port=0 app.js` | DAP; waits for configuration          |
| JavaScript, TypeScript, Python | `elide run --debugger=cdp app.js`                   | CDP; use the emitted WebSocket URL    |
| Java, Kotlin                   | `elide run --debugger Hello.kt`                     | JDWP on loopback port 5005; suspended |

Keep listeners on loopback. For an automated DAP client, set `ELIDE_DEBUGGER_METADATA=1` and read stderr's
record-separator-prefixed `ELIDE_DEBUGGER` JSON to obtain the bound port; do not reserve a port and release it
before launch. Attach, configure breakpoints, then send `configurationDone` to release the guest. Capture the
actual stopped location, frames or variables before claiming a successful debugging session. Without a usable
client, use Insights for agent-side investigation or provide an editor attachment handoff; a listening port
alone is not breakpoint validation. Retain the process handle and stop the process you launched when done.

For tests, `elide test --debugger=dap sample.test.mts` narrows JavaScript tests; Java/Kotlin use JDWP.
In Android projects, inspect `android/sdk` and `android/devices` before `android/run`, `android/test` or
`android/test/host`. SDK installation accepts licenses; emulator actions change device state. Use the
discovered schemas within the user's request. Android CLI `elide run --debugger` launches suspended and
forwards JDWP to loopback; do not assume `android/run` exposes the same debugger option. For device
evidence after `android/run`, use `android/screenshot`, `android/logcat` and `android/diagnostics`.

Conclude with the reproduction, evidence supporting the cause, fix and completed verification. Offer the
`elide-report` workflow for an Elide defect; collecting diagnostics does not itself submit anything.
