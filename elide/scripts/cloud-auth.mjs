// Copyright (c) 2026 Elide Technologies, Inc.
// SPDX-License-Identifier: Apache-2.0

import { cloudHttpError } from "./cloud-errors.mjs";
import {
  constants,
  closeSync,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const CLIENT = "agent-plugin";
const secret = (value) =>
  typeof value === "string" && value.length > 0 && value.length <= 16384;
const error = (code) =>
  Object.assign(new Error(`Cloud authorization: ${code}.`), { code });
export function authOrigin(value) {
  const url = new URL(value);
  if (
    (url.protocol !== "https:" &&
      !(
        url.protocol === "http:" &&
        ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
      )) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw error("invalid_endpoint");
  return url.origin;
}

// Credentials live outside projects and versioned plugin caches. Never follow a credential symlink.
export function credentialStore(
  root = join(
    process.env.XDG_CONFIG_HOME || join(homedir(), ".config"),
    "elide",
    "agent-auth",
  ),
) {
  const path = join(root, "session.json");
  function directory() {
    mkdirSync(root, { recursive: true, mode: 0o700 });
    const stat = lstatSync(root);
    if (!stat.isDirectory() || stat.isSymbolicLink() || stat.mode & 0o077)
      throw error("unsafe_credential_directory");
  }
  return {
    read() {
      if (!existsSync(root)) return {};
      directory();
      let fd;
      try {
        fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
        const stat = fstatSync(fd);
        if (!stat.isFile() || stat.size > 65536 || stat.mode & 0o077)
          throw error("unsafe_credential_file");
        return JSON.parse(readFileSync(fd, "utf8"));
      } catch (e) {
        if (e.code === "ENOENT") return {};
        throw error("unreadable_credentials");
      } finally {
        if (fd !== undefined) closeSync(fd);
      }
    },
    write(value) {
      directory();
      const temp = join(root, `session-${crypto.randomUUID()}.tmp`);
      try {
        writeFileSync(temp, JSON.stringify(value), { flag: "wx", mode: 0o600 });
        renameSync(temp, path);
      } finally {
        if (existsSync(temp)) unlinkSync(temp);
      }
    },
    async lock(operation) {
      directory();
      const lock = join(root, "session.lock");
      let fd;
      try {
        fd = openSync(lock, "wx", 0o600);
      } catch {
        // Only recover a lock whose owning process is gone; never steal a live refresh operation.
        try {
          const metadata = lstatSync(lock);
          if (
            !metadata.isFile() ||
            metadata.isSymbolicLink() ||
            metadata.size > 16
          )
            throw error("authorization_busy_retry");
          const pid = Number(readFileSync(lock, "utf8"));
          if (!Number.isSafeInteger(pid) || pid <= 0)
            throw error("authorization_busy_retry");
          try {
            process.kill(pid, 0);
            throw error("authorization_busy_retry");
          } catch (e) {
            if (e.code !== "ESRCH") throw error("authorization_busy_retry");
          }
          if (lstatSync(lock).ino !== metadata.ino)
            throw error("authorization_busy_retry");
          unlinkSync(lock);
          fd = openSync(lock, "wx", 0o600);
        } catch {
          throw error("authorization_busy_retry");
        }
      }
      writeFileSync(fd, String(process.pid));
      try {
        return await operation();
      } finally {
        closeSync(fd);
        unlinkSync(lock);
      }
    },
  };
}

export function cloudAuth(
  env = process.env,
  fetcher = fetch,
  store = credentialStore(),
  now = Date.now,
) {
  const issuer = authOrigin(
    env.ELIDE_CLOUD_AUTH_ENDPOINT || "https://auth.elide.cloud",
  );
  const api = authOrigin(env.ELIDE_CLOUD_ENDPOINT || "https://api.elide.cloud");
  async function request(path, body, token) {
    const form = body instanceof URLSearchParams;
    const response = await fetcher(`${token ? api : issuer}${path}`, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: {
        "content-type": form
          ? "application/x-www-form-urlencoded"
          : "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: form ? body.toString() : JSON.stringify(body),
    });
    if (!response.ok) {
      throw await cloudHttpError(response, [
        token,
        ...(body instanceof URLSearchParams
          ? [
              body.get("refresh_token"),
              body.get("device_code"),
              body.get("token"),
            ]
          : []),
      ]);
    }
    const reader = response.body?.getReader();
    let bytes = 0;
    const chunks = [];
    try {
      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.length;
        if (bytes > 65536) throw error("oversized_response");
        chunks.push(value);
      }
    } finally {
      await reader?.cancel();
    }
    if (!bytes) return {};
    try {
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      // A SyntaxError quotes the body, which may hold tokens.
      throw error("invalid_response");
    }
  }
  const read = () => {
    const data = store.read();
    if (data.issuer && (data.issuer !== issuer || data.api !== api))
      throw error("account_endpoint_mismatch");
    return data;
  };
  const state = (data) => ({
    authorized: !!data.refreshToken,
    pending: !!data.pending,
    ...(data.identity ? { identity: data.identity } : {}),
  });
  async function saveTokens(data, tokens) {
    if (
      !secret(tokens.access_token) ||
      !secret(tokens.refresh_token) ||
      !Number.isFinite(tokens.expires_in) ||
      tokens.expires_in <= 0 ||
      tokens.expires_in > 86400
    )
      throw error("invalid_token_response");
    const next = {
      ...data,
      issuer,
      api,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt: now() + tokens.expires_in * 1000,
    };
    delete next.pending;
    // Save rotation before the identity lookup; a failed profile request must not lose the replacement token.
    store.write(next);
    return next;
  }
  async function profile(data) {
    if (data.identity) return data;
    const result = await request(
      "/rpc/elide.cloud.v1.CloudAccountService/Get",
      {},
      data.accessToken,
    );
    const user = result.identity?.user;
    if (!user || typeof user.id !== "string" || typeof user.email !== "string")
      throw error("identity_unavailable");
    data.identity = {
      id: user.id,
      email: user.email,
      organization: result.identity?.org?.displayName || "",
    };
    store.write(data);
    return data;
  }
  return {
    status() {
      try {
        return state(read());
      } catch {
        return {
          authorized: false,
          attention: "Saved authorization is unavailable for this endpoint.",
        };
      }
    },
    async connect() {
      return store.lock(async () => {
        const data = read();
        if (data.refreshToken)
          return {
            ...state(data),
            message: "Already connected. Disconnect to switch accounts.",
          };
        if (data.pending?.expiresAt > now()) return data.pending.public;
        // Cloud's device contract uses a 26-character Crockford installation identifier.
        const alphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
        const installation =
          data.installation ||
          "0" +
            Array.from(
              crypto.getRandomValues(new Uint8Array(25)),
              (b) => alphabet[b & 31],
            ).join("");
        const response = await request("/device/authorize", {
          client: CLIENT,
          installation_id: installation,
          device_label:
            env.ELIDE_CLOUD_DEVICE_LABEL?.slice(0, 128) ||
            `Elide ${env.ELIDE_AGENT_HARNESS === "claude-code" ? "Claude Code" : "Codex"} plugin`,
        });
        const url = new URL(response.verification_uri_complete);
        if (
          url.origin !== issuer ||
          url.pathname !== "/device/verify" ||
          !secret(response.device_code) ||
          typeof response.user_code !== "string" ||
          !Number.isFinite(response.expires_in) ||
          response.expires_in <= 0 ||
          response.expires_in > 1800 ||
          !Number.isFinite(response.interval) ||
          response.interval < 1 ||
          response.interval > 60
        )
          throw error("invalid_authorization_response");
        const visible = {
          authorized: false,
          verificationUrl: url.href,
          userCode: response.user_code,
          expiresIn: response.expires_in,
          pollAfterSeconds: response.interval,
          message:
            "Open this link, review the code and organization, and approve. Then call cloud_auth_complete. Local Elide tools work without signing in.",
        };
        store.write({
          issuer,
          api,
          installation,
          pending: {
            deviceCode: response.device_code,
            expiresAt: now() + response.expires_in * 1000,
            nextPoll: now() + response.interval * 1000,
            interval: response.interval,
            public: visible,
          },
        });
        return visible;
      });
    },
    async complete() {
      return store.lock(async () => {
        let data = read();
        if (data.refreshToken) return state(await profile(data));
        const pending = data.pending;
        if (!pending || pending.expiresAt <= now())
          throw error("start_sign_in_again");
        if (pending.nextPoll > now())
          return {
            authorized: false,
            pollAfterSeconds: Math.ceil((pending.nextPoll - now()) / 1000),
          };
        pending.nextPoll = now() + pending.interval * 1000;
        store.write(data);
        try {
          const tokens = await request(
            "/token",
            new URLSearchParams({
              grant_type: "urn:ietf:params:oauth:grant-type:device_code",
              device_code: pending.deviceCode,
              client: CLIENT,
            }),
          );
          data = await saveTokens(data, tokens);
          return state(await profile(data));
        } catch (e) {
          if (["authorization_pending", "slow_down"].includes(e.code)) {
            if (e.code === "slow_down") pending.interval += 5;
            pending.nextPoll = now() + pending.interval * 1000;
            store.write(data);
            return { authorized: false, pollAfterSeconds: pending.interval };
          }
          if (["access_denied", "expired_token"].includes(e.code)) {
            delete data.pending;
            store.write(data);
          }
          throw e;
        }
      });
    },
    async credentials({ rejectedToken } = {}) {
      let data = read();
      if (!data.refreshToken) return null;
      if (
        data.expiresAt <= now() + 60000 ||
        !data.identity ||
        (rejectedToken && rejectedToken === data.accessToken)
      ) {
        data = await store.lock(async () => {
          let current = read();
          if (!current.refreshToken) return {};
          if (
            current.expiresAt <= now() + 60000 ||
            (rejectedToken && rejectedToken === current.accessToken)
          ) {
            try {
              current = await saveTokens(
                current,
                await request(
                  "/token",
                  new URLSearchParams({
                    grant_type: "refresh_token",
                    refresh_token: current.refreshToken,
                    client: CLIENT,
                  }),
                ),
              );
            } catch (e) {
              if (e.code === "invalid_grant")
                store.write({
                  issuer,
                  api,
                  installation: current.installation,
                });
              throw e;
            }
          }
          return profile(current);
        });
      }
      return data.accessToken
        ? { token: data.accessToken, identity: data.identity }
        : null;
    },
    async disconnect() {
      return store.lock(async () => {
        const data = read();
        if (data.refreshToken)
          await request(
            "/revoke",
            new URLSearchParams({
              token: data.refreshToken,
              token_type_hint: "refresh_token",
            }),
          );
        store.write({ issuer, api, installation: data.installation });
        return {
          authorized: false,
          message:
            "Disconnected. Local tools and public documentation remain available.",
        };
      });
    },
  };
}
