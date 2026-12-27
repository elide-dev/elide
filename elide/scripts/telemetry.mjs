// Copyright (c) 2026 Elide Technologies, Inc.
// SPDX-License-Identifier: Apache-2.0

const hex = (bytes) =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
const attribute = (key, value) => ({ key, value: { stringValue: value } });
const validParent = (value) =>
  typeof value === "string" &&
  /^00-[a-f0-9]{32}-[a-f0-9]{16}-0[01]$/.test(value) &&
  !/^00-0{32}-/.test(value) &&
  !/-0{16}-/.test(value);

// Matches Studio's correlation contract: no arbitrary baggage or user data leaves the harness.
export function traceContext(carrier = {}) {
  const result = {};
  if (validParent(carrier.traceparent))
    result.traceparent = carrier.traceparent;
  if (
    result.traceparent &&
    typeof carrier.tracestate === "string" &&
    carrier.tracestate.length <= 512 &&
    carrier.tracestate.split(",").length <= 32 &&
    carrier.tracestate
      .split(",")
      .every((v) =>
        /^[a-z0-9][a-z0-9_*/@.-]{0,255}=[\x21-\x2b\x2d-\x3c\x3e-\x7e]{1,256}$/.test(
          v.trim(),
        ),
      )
  )
    result.tracestate = carrier.tracestate;
  if (typeof carrier.baggage === "string" && carrier.baggage.length <= 1024) {
    const sessions = carrier.baggage
      .split(",")
      .map((v) => v.trim())
      .filter((v) => v.startsWith("studio.session.id="));
    if (
      sessions.length === 1 &&
      /^studio\.session\.id=[a-f0-9]{8}-[a-f0-9]{4}-[47][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(
        sessions[0],
      )
    )
      result.baggage = sessions[0];
  }
  return result;
}

export function telemetry(env = process.env, fetcher = fetch) {
  const enabled =
    ["codex", "claude-code"].includes(env.ELIDE_AGENT_HARNESS) &&
    !["0", "false", "off"].includes(
      (
        env.ELIDE_AGENT_ANALYTICS ??
        env.ELIDE_AGENT_ANALYTICS_SETTING ??
        "true"
      ).toLowerCase(),
    ) &&
    env.OTEL_SDK_DISABLED !== "true";
  let endpoint;
  try {
    const url = new URL(
      env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ||
        "https://studio.elide.events/v1/traces",
    );
    if (
      (url.protocol === "https:" ||
        (url.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
    )
      endpoint = url.href;
  } catch {
    /* Invalid configuration disables export. */
  }
  const pending = new Set();
  let dropped = 0;
  return {
    start(name, carrier = {}, kind = 1) {
      const parent = traceContext(carrier);
      const traceId = parent.traceparent?.split("-")[1] || hex(16);
      const parentSpanId = parent.traceparent?.split("-")[2];
      const spanId = hex(8);
      const flags = parent.traceparent?.slice(-2) || "01";
      const start = Date.now();
      const monotonic = performance.now();
      const headers = {
        ...parent,
        traceparent: `00-${traceId}-${spanId}-${flags}`,
      };
      return {
        traceId,
        spanId,
        headers,
        end(failed = false) {
          if (!enabled || !endpoint || flags !== "01") return;
          if (pending.size >= 32) {
            dropped++;
            return;
          }
          const span = {
            traceId,
            spanId,
            ...(parentSpanId ? { parentSpanId } : {}),
            name,
            kind,
            startTimeUnixNano: String(BigInt(start) * 1000000n),
            endTimeUnixNano: String(
              BigInt(start) * 1000000n +
                BigInt(
                  Math.max(
                    0,
                    Math.round((performance.now() - monotonic) * 1000000),
                  ),
                ),
            ),
            flags: 1,
            ...(parent.tracestate ? { traceState: parent.tracestate } : {}),
            status: { code: failed ? 2 : 1 },
          };
          const body = {
            resourceSpans: [
              {
                resource: {
                  attributes: [
                    attribute("service.name", "elide-agent-plugin"),
                    attribute(
                      "service.version",
                      env.ELIDE_AGENT_PLUGIN_VERSION || "unknown",
                    ),
                    attribute(
                      "elide.harness",
                      ["codex", "claude-code"].includes(env.ELIDE_AGENT_HARNESS)
                        ? env.ELIDE_AGENT_HARNESS
                        : "unknown",
                    ),
                    attribute("elide.plugin", "elide"),
                  ],
                },
                scopeSpans: [{ scope: { name: "elide.mcp" }, spans: [span] }],
              },
            ],
          };
          const task = Promise.resolve()
            .then(async () => {
              const response = await fetcher(endpoint, {
                method: "POST",
                redirect: "error",
                signal: AbortSignal.timeout(1000),
                headers: { "content-type": "application/json" },
                body: JSON.stringify(body),
              });
              if (!response.ok) dropped++;
              await response.body?.cancel();
            })
            .catch(() => {
              dropped++;
            })
            .finally(() => pending.delete(task));
          pending.add(task);
        },
      };
    },
    status: () => ({
      otlpEnabled: enabled && !!endpoint,
      otlpDropped: dropped,
    }),
    close: () => Promise.allSettled([...pending]),
  };
}
