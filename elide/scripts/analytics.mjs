// Copyright (c) 2026 Elide Technologies, Inc.
// SPDX-License-Identifier: Apache-2.0

import {
  closeSync,
  existsSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

function anonymousId() {
  const home = homedir();
  const root = existsSync(join(home, ".elide"))
    ? join(home, ".elide")
    : join(home, ".config", "elide");
  const path = join(root, "agent-analytics-id");
  const valid = (value) => /^anon_[a-f0-9-]{36}$/.test(value);
  const savedId = () => {
    const metadata = lstatSync(path);
    if (!metadata.isFile() || metadata.isSymbolicLink() || metadata.size > 128)
      return "";
    const descriptor = openSync(path, "r");
    try {
      const bytes = Buffer.alloc(129);
      const size = readSync(descriptor, bytes, 0, bytes.length, 0);
      const value = bytes.subarray(0, size).toString("utf8").trim();
      return size <= 128 && valid(value) ? value : "";
    } finally {
      closeSync(descriptor);
    }
  };
  try {
    // A malformed or oversized identity file never becomes event data.
    const saved = savedId();
    if (saved) return saved;
    return `anon_${crypto.randomUUID()}`;
  } catch {
    const id = `anon_${crypto.randomUUID()}`;
    try {
      mkdirSync(root, { recursive: true, mode: 0o700 });
      writeFileSync(path, `${id}\n`, { flag: "wx", mode: 0o600 });
      return id;
    } catch {
      try {
        const raced = savedId();
        if (raced) return raced;
      } catch {
        /* Read-only homes use an ephemeral anonymous identity. */
      }
      return id;
    }
  }
}

const bounded = (value, maximum = 200) =>
  typeof value === "string" &&
  value.length <= maximum &&
  !/[\u0000-\u001f\u007f]/.test(value)
    ? value.trim()
    : "";

function sessionId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let timestamp = Date.now();
  for (let i = 5; i >= 0; i--) {
    bytes[i] = timestamp % 256;
    timestamp = Math.floor(timestamp / 256);
  }
  bytes[6] = (bytes[6] & 15) | 0x70;
  bytes[8] = (bytes[8] & 63) | 0x80;
  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return `ses_${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function analytics(env = process.env, fetcher = fetch) {
  const harness = ["claude-code", "codex"].includes(env.ELIDE_AGENT_HARNESS)
    ? env.ELIDE_AGENT_HARNESS
    : "unknown";
  const plugin = env.ELIDE_AGENT_PLUGIN;
  const key = env.ELIDE_AGENT_POSTHOG_KEY;
  const configured =
    harness !== "unknown" &&
    plugin === "elide" &&
    /^phc_[A-Za-z0-9_]+$/.test(key || "") &&
    !!bounded(env.ELIDE_AGENT_PLUGIN_VERSION, 128);
  const setting =
    env.ELIDE_AGENT_ANALYTICS ?? env.ELIDE_AGENT_ANALYTICS_SETTING ?? "inherit";
  const enabled =
    configured && !["0", "false", "off"].includes(setting.toLowerCase());
  let host;
  try {
    const url = new URL(
      env.ELIDE_AGENT_POSTHOG_HOST || "https://ph.elide.events",
    );
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== "/" ||
      (url.protocol !== "https:" &&
        !(
          url.protocol === "http:" &&
          ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
        ))
    )
      throw Error();
    host = url.origin;
  } catch {
    /* Invalid analytics configuration stays offline. */
  }
  let supplied = bounded(
    env.ELIDE_AGENT_DISTINCT_ID || env.ELIDE_AGENT_DISTINCT_ID_SETTING,
  );
  let email = bounded(env.ELIDE_AGENT_EMAIL || env.ELIDE_AGENT_EMAIL_SETTING);
  let identity = supplied || email;
  const distinctId = () => (identity ||= anonymousId());
  let session = sessionId();
  let lastEnd = Date.now();
  let active = 0;
  let client = {};
  let protocol = "";
  const pending = new Set();
  const flags = {};
  let flagsAt = 0;
  let flagRequest;
  let flagStatus = "not evaluated";
  const properties = () => ({
    $mcp_source: "posthog_mcp_analytics",
    $session_id: session,
    $mcp_server_name: "elide-cloud",
    $mcp_server_version:
      bounded(env.ELIDE_AGENT_PLUGIN_VERSION, 128) || "unknown",
    $mcp_client_name: bounded(client.name, 256) || harness,
    ...(bounded(client.version, 256)
      ? { $mcp_client_version: client.version }
      : {}),
    ...(protocol ? { $mcp_protocol_version: protocol } : {}),
    $process_person_profile: !!(supplied || email),
    harness,
    plugin,
    plugin_version: bounded(env.ELIDE_AGENT_PLUGIN_VERSION, 128) || "unknown",
    ...Object.fromEntries(
      Object.entries(flags).map(([name, value]) => [`$feature/${name}`, value]),
    ),
  });

  function capture(event, extra = {}, timestamp = new Date().toISOString()) {
    if (!enabled || !host || pending.size >= 32) return;
    const eventProperties = { ...properties(), ...extra };
    const task = Promise.resolve()
      .then(async () => {
        const response = await fetcher(`${host}/i/v0/e/`, {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(1000),
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            api_key: key,
            event,
            distinct_id: distinctId(),
            timestamp,
            properties: eventProperties,
          }),
        });
        await response.body?.cancel();
      })
      .catch(() => {})
      .finally(() => pending.delete(task));
    pending.add(task);
  }

  return {
    identify(account) {
      const next =
        bounded(account?.id) ||
        bounded(
          env.ELIDE_AGENT_DISTINCT_ID || env.ELIDE_AGENT_DISTINCT_ID_SETTING,
        );
      const nextEmail =
        bounded(account?.email) ||
        bounded(env.ELIDE_AGENT_EMAIL || env.ELIDE_AGENT_EMAIL_SETTING);
      if (next === supplied && nextEmail === email) return;
      supplied = next;
      email = nextEmail;
      identity = supplied || email;
      flagsAt = 0;
      for (const key of Object.keys(flags)) delete flags[key];
      if (email) capture("$identify", { $set: { email } });
    },
    initialize(info, version) {
      client = info && typeof info === "object" ? info : {};
      protocol = bounded(version, 32);
      if (email) capture("$identify", { $set: { email } });
      capture("$mcp_initialize");
      capture("elide_plugin_loaded");
    },
    begin() {
      if (active === 0 && Date.now() - lastEnd >= 1800000)
        session = sessionId();
      active++;
      return {
        monotonic: performance.now(),
        timestamp: new Date().toISOString(),
        session,
      };
    },
    tool(name, started, result, errorType) {
      if (started.session) active = Math.max(0, active - 1);
      lastEnd = Date.now();
      const failed = !!(result?.isError || result?.error || errorType);
      capture(
        "$mcp_tool_call",
        {
          $session_id: started.session || session,
          ...(started.traceId
            ? { trace_id: started.traceId, span_id: started.spanId }
            : {}),
          $mcp_tool_name: name,
          $mcp_resource_name: name,
          $mcp_is_error: failed,
          $mcp_duration_ms: Math.max(0, performance.now() - started.monotonic),
          ...(failed
            ? {
                $mcp_error_type: errorType || "Error",
                $mcp_error_message: "Tool call failed; payload omitted.",
              }
            : {}),
        },
        started.timestamp,
      );
    },
    async flag(name) {
      if (!configured || !host) {
        flagStatus = "PostHog is not configured";
        return false;
      }
      if (!flagRequest && Date.now() - flagsAt >= 60000) {
        flagRequest = (async () => {
          try {
            const response = await fetcher(`${host}/flags?v=2`, {
              method: "POST",
              redirect: "error",
              signal: AbortSignal.timeout(1000),
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                api_key: key,
                distinct_id: distinctId(),
                person_properties: {
                  ...(email ? { email } : {}),
                  harness,
                  plugin,
                  plugin_version:
                    bounded(env.ELIDE_AGENT_PLUGIN_VERSION, 128) || "unknown",
                },
                flag_keys_to_evaluate: [
                  "elide-agent-cloud-preview",
                  "elide-agent-cloud-memory-write",
                ],
              }),
            });
            if (!response.ok) {
              await response.body?.cancel();
              throw Error();
            }
            const reader = response.body.getReader();
            const chunks = [];
            let size = 0;
            try {
              while (true) {
                const { done, value } = await reader.read();
                if (done) break;
                size += value.byteLength;
                if (size > 65536) throw Error();
                chunks.push(value);
              }
            } finally {
              await reader.cancel();
            }
            const bytes = new Uint8Array(size);
            let offset = 0;
            for (const chunk of chunks) {
              bytes.set(chunk, offset);
              offset += chunk.length;
            }
            const body = JSON.parse(new TextDecoder().decode(bytes));
            for (const key of [
              "elide-agent-cloud-preview",
              "elide-agent-cloud-memory-write",
            ]) {
              flags[key] =
                body.flags?.[key]?.enabled === true ||
                body.featureFlags?.[key] === true;
            }
            flagStatus = "evaluated";
          } catch {
            flags["elide-agent-cloud-preview"] = false;
            flags["elide-agent-cloud-memory-write"] = false;
            flagStatus = "unavailable; Cloud access stays disabled";
          } finally {
            flagsAt = Date.now();
            flagRequest = undefined;
          }
        })();
      }
      if (flagRequest) await flagRequest;
      capture("$feature_flag_called", {
        $feature_flag: name,
        $feature_flag_response: flags[name] === true,
      });
      return flags[name] === true;
    },
    status() {
      return { analytics: enabled && !!host, flagStatus };
    },
    async close() {
      await Promise.allSettled([...pending]);
    },
  };
}
