// Copyright (c) 2026 Elide Technologies, Inc.
// SPDX-License-Identifier: Apache-2.0
const LIMIT = 32768;
const clean = (value, secrets) => {
  let text = typeof value === "string" ? value : "";
  for (const secret of secrets.filter(Boolean))
    text = text.split(secret).join("[redacted]");
  return text.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 1000);
};
export function cloudError(
  data,
  status,
  headers = new Headers(),
  secrets = [],
) {
  const rpc = data?.error && typeof data.error === "object" ? data.error : {};
  const info = data?.errorInfo ?? rpc.data?.errorInfo ?? {};
  const code =
    clean(
      (typeof data?.error === "string" ? data.error : info.reason) ||
        rpc.data?.reason ||
        data?.code ||
        rpc.code?.toString(),
      secrets,
    ) || "UNKNOWN_ERROR";
  const message =
    clean(
      data?.detail || data?.error_description || rpc.message || data?.message,
      secrets,
    ) || "The service did not provide an error description.";
  const requestId = clean(
    headers.get("x-request-id") || info.metadata?.requestId,
    secrets,
  );
  const traceId = clean(info.metadata?.traceId, secrets);
  const recovery = clean(info.metadata?.recovery, secrets);
  const error = new Error(
    `Cloud ${status ? `HTTP ${status}` : "MCP"} ${code}: ${message}${recovery ? ` ${recovery}` : ""}${requestId ? ` Request: ${requestId}.` : ""}${traceId ? ` Trace: ${traceId}.` : ""}`,
  );
  error.code = code;
  error.status = status;
  error.details = {
    code,
    status,
    message,
    ...(info.reason ? { reason: clean(info.reason, secrets) } : {}),
    ...(requestId ? { requestId } : {}),
    ...(traceId ? { traceId } : {}),
    ...(recovery ? { recovery } : {}),
    dispatch:
      headers.get("x-agent-invocation") === "not-dispatched"
        ? "not-dispatched"
        : "unknown",
  };
  return error;
}
export async function cloudHttpError(response, secrets = []) {
  let data = {},
    size = 0;
  const reader = response.body?.getReader();
  const chunks = [];
  try {
    while (reader) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > LIMIT) break;
      chunks.push(value);
    }
    if (size <= LIMIT)
      data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    /* Proxy HTML, invalid JSON and body failures retain the HTTP status. */
  } finally {
    await reader?.cancel().catch(() => {});
  }
  return cloudError(data, response.status, response.headers, secrets);
}
