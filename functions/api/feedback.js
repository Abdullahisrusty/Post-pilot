import { ensureD1Schema } from "../lib/db.js";
import {
  checkBurstAndRateLimit,
  getClientIp,
  isTrustedOrigin,
  jsonResponse,
  normalizeText,
  parseJsonBody,
  rateLimitHeaders,
} from "../lib/http.js";
import { logSecurityEvent } from "../lib/logger.js";

const ALLOWED_EVENT_TYPES = new Set([
  "account_delete",
  "subscription_cancel",
  "bug_report",
  "feature_request",
  "contact_us",
]);

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function sendSupportEmail(env, { id, eventType, reason, comment, createdAt }) {
  const resendKey = String(env?.RESEND_API_KEY || "").trim();
  if (!resendKey) return false;
  const toAddr = String(env?.SUPPORT_EMAIL || "").trim() || "atom@gritreach.online";
  const fromAddr =
    String(env?.EMAIL_FROM || "").trim() || "GritReach <onboarding@resend.dev>";
  const subject = `[GritReach] ${reason || eventType}`;
  const text = `New GritReach submission\n\nType: ${eventType}\nCategory: ${reason || "General"}\nTime: ${createdAt}\nID: ${id}\n\nMessage:\n${comment || "(empty)"}`;
  const html = `<div style="font-family:Inter,Arial,sans-serif;color:#14181F;line-height:1.6;max-width:540px;margin:0 auto;padding:20px;">
  <h2 style="margin:0 0 8px;font-size:17px;">New GritReach Message</h2>
  <p style="margin:0 0 14px;font-size:13px;color:#52525b;"><strong>Type:</strong> ${escapeHtml(eventType)} · <strong>Category:</strong> ${escapeHtml(reason || "General")}</p>
  <div style="padding:14px 16px;border-radius:12px;background:#f4f4f5;border:1px solid #e4e4e7;white-space:pre-wrap;font-size:14px;color:#111111;">${escapeHtml(comment || "(empty)")}</div>
  <p style="margin:14px 0 0;font-size:11px;color:#71717a;">ID: ${escapeHtml(id)} · ${escapeHtml(createdAt)}</p>
</div>`;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddr,
        to: [toAddr],
        subject,
        text,
        html,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * POST /api/feedback — Anonymized, DPDP-safe exit feedback and in-app bug/feature reports.
 * Stores NO PII (no user_id, email, or IP address).
 */
export async function onRequestPost({ request, env }) {
  if (!isTrustedOrigin(request, env)) {
    return jsonResponse({ error: "Origin check failed.", code: "csrf_rejected" }, 403);
  }
  if (!env?.DB) {
    return jsonResponse({ error: "Database binding (DB) is not configured." }, 503);
  }

  const ip = getClientIp(request, env);
  const rl = await checkBurstAndRateLimit(env, `feedback:${ip}`, {
    maxRequests: 20,
    windowSeconds: 300,
    burstMax: 5,
    burstSeconds: 15,
  });
  if (!rl.allowed) {
    await logSecurityEvent(env, {
      request,
      eventType: "rate_limit_hit",
      ip,
      route: "/api/feedback",
      outcome: "blocked",
    });
    return jsonResponse(
      { error: "Too many feedback submissions. Please wait a moment." },
      429,
      rateLimitHeaders(rl)
    );
  }

  const body = await parseJsonBody(request, 16 * 1024);
  if (!body) {
    return jsonResponse({ error: "Invalid JSON payload." }, 400);
  }

  const eventType = String(body.eventType || "").trim();
  if (!ALLOWED_EVENT_TYPES.has(eventType)) {
    return jsonResponse({ error: "Unsupported feedback eventType." }, 400);
  }

  const reason = normalizeText(body.reason || "", 120);
  const comment = normalizeText(body.comment || "", 500);

  if (
    (eventType === "bug_report" ||
      eventType === "feature_request" ||
      eventType === "contact_us") &&
    !comment &&
    !reason
  ) {
    return jsonResponse({ error: "Please enter a brief note before submitting." }, 400);
  }

  // Exit feedback is optional: if both reason and comment are blank, succeed without writing an empty row.
  if (!reason && !comment) {
    return jsonResponse({ ok: true, skipped: true });
  }

  await ensureD1Schema(env);

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO exit_feedback (id, event_type, reason, comment, created_at)
     VALUES (?, ?, ?, ?, ?)`
  )
    .bind(id, eventType, reason, comment, createdAt)
    .run();

  const emailed = await sendSupportEmail(env, {
    id,
    eventType,
    reason,
    comment,
    createdAt,
  });

  return jsonResponse({ ok: true, id, eventType, emailed });
}
