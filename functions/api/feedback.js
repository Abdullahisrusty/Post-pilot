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
]);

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

  if ((eventType === "bug_report" || eventType === "feature_request") && !comment && !reason) {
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

  return jsonResponse({ ok: true, id, eventType });
}
