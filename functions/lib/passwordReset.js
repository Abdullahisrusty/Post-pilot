import {
  SESSION_COOKIE_NAME,
  hashPassword,
  isSecureRequest,
  sha256Hex,
} from "./auth.js";
import { BRAND_NAME, SITE_ORIGIN, buildAllowedOriginsSet } from "./brand.js";
import { invalidateUserCaches } from "./cache.js";
import { timingSafeEqualStr } from "./crypto.js";
import { ensureD1Schema } from "./db.js";
import {
  checkBurstAndRateLimit,
  cleanupExpiredRows,
  formatSessionCookie,
  getClientIp,
  isTrustedOrigin,
  jsonResponse,
  parseJsonBody,
  rateLimitHeaders,
} from "./http.js";
import { logSecurityEvent } from "./logger.js";

const GENERIC_FORGOT_MSG =
  "If an account exists for that email, we sent a password reset link (valid for 60 minutes).";
const EMAIL_UNAVAILABLE_MSG =
  "Password reset emails aren't switched on yet — use Continue with Google or contact support.";

function normalizeEmail(raw) {
  return String(raw || "").trim().toLowerCase();
}

function generateBase64UrlToken(byteLen = 32) {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function resolveResetOrigin(request, env) {
  const url = new URL(request.url);
  const allowed = buildAllowedOriginsSet(url, env);
  const originHdr = request.headers.get("Origin");
  if (originHdr && allowed.has(originHdr)) return originHdr;
  if (url?.origin && allowed.has(url.origin)) return url.origin;
  return SITE_ORIGIN;
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function handleForgotPassword({ request, env }) {
  if (!isTrustedOrigin(request, env)) {
    return jsonResponse({ error: "Cross-origin request rejected." }, 403);
  }
  if (!env?.DB) {
    return jsonResponse({ error: "Database binding (DB) is not configured." }, 503);
  }
  await ensureD1Schema(env);
  await cleanupExpiredRows(env);

  const ip = getClientIp(request, env);
  const ipRl = await checkBurstAndRateLimit(env, `forgot_ip:${ip}`, {
    maxRequests: 15,
    windowSeconds: 300,
    burstMax: 4,
    burstSeconds: 10,
  });
  if (!ipRl.allowed) {
    await logSecurityEvent(env, {
      request,
      eventType: "rate_limit_hit",
      ip,
      route: "/api/auth/forgot-password",
      outcome: "blocked",
    });
    return jsonResponse(
      { error: "Too many reset requests. Wait a few minutes and try again." },
      429,
      rateLimitHeaders(ipRl)
    );
  }

  const body = await parseJsonBody(request, 32 * 1024);
  if (!body) return jsonResponse({ error: "Invalid JSON body." }, 400);

  const email = normalizeEmail(body.email);
  if (!email || !email.includes("@") || email.length > 160) {
    return jsonResponse({ error: "Enter a valid email address." }, 400);
  }

  const emailRl = await checkBurstAndRateLimit(env, `forgot_email:${email}`, {
    maxRequests: 5,
    windowSeconds: 900,
    burstMax: 2,
    burstSeconds: 30,
  });
  if (!emailRl.allowed) {
    return jsonResponse(
      { error: "Too many reset requests for this email. Wait a few minutes." },
      429,
      rateLimitHeaders(emailRl)
    );
  }

  const resendKey = String(env?.RESEND_API_KEY || "").trim();
  if (!resendKey) {
    return jsonResponse({
      ok: true,
      emailConfigured: false,
      message: EMAIL_UNAVAILABLE_MSG,
    });
  }

  const userRow = await env.DB.prepare("SELECT id, name FROM users WHERE email = ?")
    .bind(email)
    .first();

  if (userRow?.id) {
    const rawToken = generateBase64UrlToken(32);
    const tokenHash = await sha256Hex(rawToken);
    const nowIso = new Date().toISOString();
    const expiresAt = Math.floor(Date.now() / 1000) + 3600; // 60 minutes

    await env.DB.batch([
      env.DB.prepare(
        "DELETE FROM password_reset_tokens WHERE user_id = ? AND used_at IS NULL"
      ).bind(userRow.id),
      env.DB.prepare(
        `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, used_at, created_at)
         VALUES (?, ?, ?, ?, NULL, ?)`
      ).bind(`prt_${crypto.randomUUID()}`, userRow.id, tokenHash, expiresAt, nowIso),
    ]);

    const resetOrigin = resolveResetOrigin(request, env);
    const resetLink = `${resetOrigin}/reset-password?reset_token=${encodeURIComponent(rawToken)}`;
    const fromAddr =
      String(env?.EMAIL_FROM || "").trim() || `${BRAND_NAME} <onboarding@resend.dev>`;

    const emailRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddr,
        to: [email],
        subject: `Reset your ${BRAND_NAME} password`,
        text: `Hi ${userRow.name || "Creator"},\n\nUse this link within 60 minutes to reset your ${BRAND_NAME} password:\n${resetLink}\n\nIf you didn't request this, you can safely ignore this email.`,
        html: `<div style="font-family:Inter,Arial,sans-serif;color:#14181F;line-height:1.6;max-width:520px;margin:0 auto;padding:24px;">
  <h2 style="margin:0 0 12px;font-size:18px;">Reset your ${escapeHtml(BRAND_NAME)} password</h2>
  <p style="margin:0 0 16px;color:#475569;">Click below within 60 minutes to choose a new password:</p>
  <p style="margin:0 0 20px;">
    <a href="${escapeHtml(resetLink)}" style="display:inline-block;background:#14181F;color:#F6F5F1;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:700;">Reset Password</a>
  </p>
  <p style="margin:0;font-size:12px;color:#64748B;">If you didn't request this reset, you can safely ignore this email.</p>
</div>`,
      }),
    }).catch(() => null);

    await logSecurityEvent(env, {
      request,
      eventType: "password_reset_requested",
      userId: userRow.id,
      ip,
      route: "/api/auth/forgot-password",
      outcome: emailRes && emailRes.ok ? "sent" : "email_error",
    });
  }

  return jsonResponse({
    ok: true,
    emailConfigured: true,
    message: GENERIC_FORGOT_MSG,
  });
}

export async function handleResetPassword({ request, env }) {
  if (!isTrustedOrigin(request, env)) {
    return jsonResponse({ error: "Cross-origin request rejected." }, 403);
  }
  if (!env?.DB) {
    return jsonResponse({ error: "Database binding (DB) is not configured." }, 503);
  }
  await ensureD1Schema(env);
  await cleanupExpiredRows(env);

  const ip = getClientIp(request, env);
  const rl = await checkBurstAndRateLimit(env, `reset_ip:${ip}`, {
    maxRequests: 15,
    windowSeconds: 300,
    burstMax: 5,
    burstSeconds: 10,
  });
  if (!rl.allowed) {
    await logSecurityEvent(env, {
      request,
      eventType: "rate_limit_hit",
      ip,
      route: "/api/auth/reset-password",
      outcome: "blocked",
    });
    return jsonResponse(
      { error: "Too many reset attempts. Wait a few minutes." },
      429,
      rateLimitHeaders(rl)
    );
  }

  const body = await parseJsonBody(request, 32 * 1024);
  if (!body) return jsonResponse({ error: "Invalid JSON body." }, 400);

  const rawToken = String(body.token || "").trim();
  const password = String(body.password || "");

  if (!rawToken || rawToken.length > 256) {
    return jsonResponse({ error: "Invalid or missing reset link." }, 400);
  }
  if (password.length < 6 || password.length > 256) {
    return jsonResponse({ error: "Password must be 6 to 256 characters." }, 400);
  }

  const tokenHash = await sha256Hex(rawToken);
  const row = await env.DB.prepare(
    `SELECT id, user_id, token_hash, expires_at, used_at
     FROM password_reset_tokens WHERE token_hash = ?`
  )
    .bind(tokenHash)
    .first();

  const nowSec = Math.floor(Date.now() / 1000);
  const hashMatches = row ? await timingSafeEqualStr(row.token_hash, tokenHash) : false;

  if (!row || !hashMatches || row.used_at !== null || Number(row.expires_at) <= nowSec) {
    return jsonResponse(
      { error: "This reset link is invalid or has expired. Request a new one." },
      400
    );
  }

  const nextHash = await hashPassword(password);
  await env.DB.batch([
    env.DB.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(
      nextHash,
      row.user_id
    ),
    env.DB.prepare(
      "UPDATE password_reset_tokens SET used_at = ? WHERE id = ? AND used_at IS NULL"
    ).bind(nowSec, row.id),
    env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(row.user_id),
  ]);

  await invalidateUserCaches(env, row.user_id);

  await logSecurityEvent(env, {
    request,
    eventType: "password_reset_completed",
    userId: row.user_id,
    ip,
    route: "/api/auth/reset-password",
    outcome: "success",
  });

  const clearedCookie = formatSessionCookie(SESSION_COOKIE_NAME, "", {
    maxAge: 0,
    secure: isSecureRequest(request),
  });

  return jsonResponse(
    { ok: true, message: "Password updated. Sign in with your new password." },
    200,
    { "Set-Cookie": clearedCookie }
  );
}
