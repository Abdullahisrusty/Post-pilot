const REDACT_KEYS = new Set([
  "token",
  "accesstoken",
  "access_token",
  "refreshtoken",
  "refresh_token",
  "pageaccesstoken",
  "page_access_token",
  "password",
  "passwordhash",
  "password_hash",
  "cookie",
  "cookies",
  "authorization",
  "apikey",
  "api_key",
  "secret",
  "email",
  "prompt",
  "transcript",
  "spokenaudiotranscript",
  "body",
  "raw",
]);

function sanitizeLogValue(val, depth = 0) {
  if (val === null || val === undefined) return val;
  if (depth > 2) return "[truncated]";
  if (typeof val === "number" || typeof val === "boolean") return val;
  if (typeof val === "string") {
    if (val.includes("@") && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim())) {
      return "[redacted_email]";
    }
    if (/^(Bearer\s+|gh[pousr]_|gsk_|AIza|enc:v1:)/i.test(val.trim())) {
      return "[redacted_secret]";
    }
    return val.slice(0, 140);
  }
  if (Array.isArray(val)) {
    return val.slice(0, 8).map((v) => sanitizeLogValue(v, depth + 1));
  }
  if (typeof val === "object") {
    const out = {};
    for (const [k, v] of Object.entries(val)) {
      const lowerKey = k.toLowerCase();
      if (REDACT_KEYS.has(lowerKey) || /token|secret|password|cookie|key|email|auth/i.test(lowerKey)) {
        out[k] = "[redacted]";
      } else {
        out[k] = sanitizeLogValue(v, depth + 1);
      }
    }
    return out;
  }
  return String(val).slice(0, 80);
}

/**
 * Emits structured JSON log lines with sensitive tokens, cookies, headers, emails, and prompt bodies redacted.
 */
export function logStructured(level, { route = "", event = "request", requestId = "", status = 200, durationMs = 0, meta = null } = {}) {
  const payload = {
    ts: new Date().toISOString(),
    level,
    route,
    event,
    requestId,
    status,
    durationMs: Math.max(0, Math.round(Number(durationMs) || 0)),
  };
  if (meta && typeof meta === "object") {
    const { error, stack, ...rest } = meta;
    if (error) {
      payload.error = sanitizeLogValue(String(error).slice(0, 320));
    }
    if (stack && level === "error") {
      payload.stack = String(stack)
        .replace(/Bearer\s+\S+/gi, "Bearer [redacted]")
        .replace(/enc:v1:\S+/gi, "[redacted_secret]")
        .slice(0, 900);
    }
    if (Object.keys(rest).length > 0) {
      payload.meta = sanitizeLogValue(rest);
    }
  }
  const line = JSON.stringify(payload);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export function createRequestLogger(request, routeOverride = "") {
  const startedAt = Date.now();
  const url = new URL(request.url);
  const route = routeOverride || url.pathname;
  const requestId = request.headers.get("CF-Ray") || crypto.randomUUID().slice(0, 12);

  return {
    requestId,
    done(status, event = "http_response", meta = null) {
      logStructured(status >= 500 ? "error" : status >= 400 ? "warn" : "info", {
        route,
        event,
        requestId,
        status,
        durationMs: Date.now() - startedAt,
        meta,
      });
    },
  };
}

/**
 * Produces a keyed non-PII SHA-256 hash prefix for security audit trails.
 */
export async function hashAuditValue(env, rawValue) {
  const clean = String(rawValue || "").trim();
  if (!clean) return "";
  const salt = String(env?.TOKEN_ENCRYPTION_KEY || "pp-audit-local-salt").slice(0, 32);
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${salt}:${clean}`)
  );
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < 12; i += 1) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

/**
 * Writes a non-PII security event to D1 `security_logs` (DPDP Rules 2025 1-year retention).
 */
export async function logSecurityEvent(
  env,
  { request = null, eventType, userId = "", ip = "", route = "", outcome = "ok", meta = {} } = {}
) {
  if (!env?.DB || !eventType) return;
  try {
    const resolvedRoute =
      route || (request ? new URL(request.url).pathname : "");
    const resolvedIp =
      ip ||
      (request ? request.headers.get("CF-Connecting-IP") || "" : "");
    const [actorHash, ipHash] = await Promise.all([
      hashAuditValue(env, userId),
      hashAuditValue(env, resolvedIp),
    ]);
    const cleanMeta = JSON.stringify(sanitizeLogValue(meta || {}));

    await env.DB.prepare(
      `INSERT INTO security_logs (id, event_type, actor_hash, ip_hash, route, outcome, meta_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        `sec_${crypto.randomUUID()}`,
        String(eventType).slice(0, 64),
        actorHash,
        ipHash,
        String(resolvedRoute).slice(0, 120),
        String(outcome).slice(0, 32),
        cleanMeta.slice(0, 512),
        new Date().toISOString()
      )
      .run();
  } catch {
    // Audit logging must remain non-blocking if D1 is briefly unavailable.
  }
}

/**
 * Retains security_logs for at least 365 days per DPDP Rules 2025 (Rules 6(1)(e) & 8(3))
 * before pruning older records.
 */
export async function pruneOldSecurityLogs(env) {
  if (!env?.DB) return;
  const cutoffIso = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000).toISOString();
  try {
    await env.DB.prepare("DELETE FROM security_logs WHERE created_at < ?")
      .bind(cutoffIso)
      .run();
  } catch {
    // Non-fatal maintenance cleanup.
  }
}
