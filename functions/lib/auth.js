import { timingSafeEqualStr } from "./crypto.js";
import { formatSessionCookie, parseCookies } from "./http.js";

export const SESSION_COOKIE_NAME = "pp_session";
const SESSION_TTL_SEC = 60 * 60 * 24 * 30; // 30 days

export function isSecureRequest(request) {
  const url = new URL(request.url);
  if (url.protocol === "https:") return true;
  const fwdProto = String(request.headers.get("X-Forwarded-Proto") || "")
    .split(",")[0]
    .trim()
    .toLowerCase();
  return fwdProto === "https";
}

function toHex(buf) {
  const bytes = new Uint8Array(buf);
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

function fromHex(hex) {
  const clean = String(hex || "");
  const out = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function sha256Hex(text) {
  const data = new TextEncoder().encode(String(text));
  const digest = await crypto.subtle.digest("SHA-256", data);
  return toHex(digest);
}

/**
 * Hashes a user password with PBKDF2-SHA256 and a random 16-byte salt.
 */
export async function hashPassword(password) {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(String(password)),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations: 100000,
      hash: "SHA-256",
    },
    keyMaterial,
    256
  );
  return `pbkdf2_sha256$100000$${toHex(salt)}$${toHex(bits)}`;
}

export async function verifyPassword(password, storedHash) {
  const parts = String(storedHash || "").split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2_sha256") return false;
  const iterations = Number(parts[1]) || 100000;
  const salt = fromHex(parts[2]);
  const expectedHex = parts[3];

  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(String(password)),
    { name: "PBKDF2" },
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      salt,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    256
  );
  const actualHex = toHex(bits);
  return timingSafeEqualStr(actualHex, expectedHex);
}

export async function createUserSession(env, userId, request) {
  const rawBytes = new Uint8Array(32);
  crypto.getRandomValues(rawBytes);
  const rawToken = toHex(rawBytes);
  const tokenHash = await sha256Hex(rawToken);
  const now = new Date();
  const expiresAt = Math.floor(now.getTime() / 1000) + SESSION_TTL_SEC;

  await env.DB.prepare(
    "INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)"
  )
    .bind(tokenHash, userId, expiresAt, now.toISOString())
    .run();

  return formatSessionCookie(SESSION_COOKIE_NAME, rawToken, {
    maxAge: SESSION_TTL_SEC,
    secure: isSecureRequest(request),
  });
}

export async function getSessionUser(request, env) {
  if (!env?.DB) return null;
  const cookies = parseCookies(request);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) return null;

  try {
    const tokenHash = await sha256Hex(rawToken);
    const nowSec = Math.floor(Date.now() / 1000);
    const row = await env.DB.prepare(
      `SELECT u.id, u.email, u.name, u.plan, u.plan_status, u.plan_provider, u.plan_renews_at, u.cancel_at_period_end, u.canceled_at, u.age_confirmed_18_plus, u.consent_version, u.consented_at, u.created_at, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
      .bind(tokenHash)
      .first();

    if (!row) return null;
    if (row.expires_at <= nowSec) {
      await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
      return null;
    }

    return {
      id: row.id,
      email: row.email,
      name: row.name,
      plan: row.plan || "free",
      planStatus: row.plan_status || "active",
      planProvider: row.plan_provider || null,
      planRenewsAt: row.plan_renews_at || null,
      cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
      canceledAt: row.canceled_at || null,
      ageConfirmed18Plus: Boolean(row.age_confirmed_18_plus),
      consentVersion: row.consent_version || null,
      consentedAt: row.consented_at || null,
      createdAt: row.created_at,
    };
  } catch {
    return null;
  }
}

export async function destroyUserSession(request, env) {
  if (!env?.DB) return formatSessionCookie(SESSION_COOKIE_NAME, "", { maxAge: 0 });
  const cookies = parseCookies(request);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (rawToken) {
    try {
      const tokenHash = await sha256Hex(rawToken);
      await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(tokenHash).run();
    } catch {
      // Ignore cleanup error.
    }
  }
  return formatSessionCookie(SESSION_COOKIE_NAME, "", {
    maxAge: 0,
    secure: isSecureRequest(request),
  });
}
