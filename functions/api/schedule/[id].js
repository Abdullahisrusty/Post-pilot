import { getSessionUser } from "../../lib/auth.js";
import { ensureD1Schema } from "../../lib/db.js";
import {
  checkBurstAndRateLimit,
  getClientIp,
  isTrustedOrigin,
  jsonResponse,
  normalizeText,
  parseJsonBody,
  rateLimitHeaders,
} from "../../lib/http.js";
import { logSecurityEvent } from "../../lib/logger.js";
import { mapScheduleRow, validateScheduledDate } from "../schedule.js";

const VALID_STATUSES = new Set([
  "scheduled_native",
  "planned_reminder",
  "published",
  "failed",
  "canceled",
]);

export async function onRequestPatch({ request, env, params }) {
  if (!env?.DB) {
    return jsonResponse({ error: "Database binding (DB) is not configured." }, 503);
  }
  if (!isTrustedOrigin(request, env)) {
    return jsonResponse({ error: "Origin check failed.", code: "csrf_rejected" }, 403);
  }
  await ensureD1Schema(env);

  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse({ error: "Sign in to update scheduled items." }, 401);
  }

  const id = normalizeText(params?.id || "", 120);
  if (!id) return jsonResponse({ error: "Missing schedule ID." }, 400);

  const ip = getClientIp(request, env);
  const rl = await checkBurstAndRateLimit(env, `schedule_mut:${user.id}:${ip}`, {
    maxRequests: 40,
    windowSeconds: 300,
    burstMax: 8,
    burstSeconds: 15,
  });
  if (!rl.allowed) {
    return jsonResponse(
      { error: "Too many schedule edits. Wait a moment and retry." },
      429,
      rateLimitHeaders(rl)
    );
  }

  const existing = await env.DB.prepare(
    "SELECT * FROM scheduled_posts WHERE id = ? AND user_id = ?"
  )
    .bind(id, user.id)
    .first();

  if (!existing) {
    return jsonResponse({ error: "Scheduled item not found." }, 404);
  }

  const body = await parseJsonBody(request, 64 * 1024);
  if (!body) return jsonResponse({ error: "Invalid JSON payload." }, 400);

  let nextScheduledFor = existing.scheduled_for;
  if (body.scheduledFor !== undefined && body.scheduledFor !== existing.scheduled_for) {
    const check = validateScheduledDate(body.scheduledFor);
    if (!check.ok) return jsonResponse({ error: check.error }, 400);
    nextScheduledFor = check.iso;
  }

  const nextTitle =
    body.title !== undefined
      ? normalizeText(body.title, 120) || existing.title
      : existing.title;
  const nextDescription =
    body.description !== undefined
      ? String(body.description || "").trim().slice(0, 4900)
      : existing.description;
  const nextTagsJson = Array.isArray(body.tags)
    ? JSON.stringify(body.tags.map((t) => normalizeText(t, 40)).filter(Boolean).slice(0, 20))
    : existing.tags_json;
  const nextTimezone =
    body.timezone !== undefined
      ? normalizeText(body.timezone, 64) || existing.timezone
      : existing.timezone;
  const nextStatus =
    body.status && VALID_STATUSES.has(String(body.status).toLowerCase())
      ? String(body.status).toLowerCase()
      : existing.status;
  const nextRemotePostId =
    body.remotePostId !== undefined
      ? normalizeText(body.remotePostId, 120)
      : existing.remote_post_id;
  const nextRemoteUrl =
    body.remoteUrl !== undefined
      ? normalizeText(body.remoteUrl, 320)
      : existing.remote_url;

  const nowIso = new Date().toISOString();

  await env.DB.prepare(
    `UPDATE scheduled_posts
     SET title = ?, description = ?, tags_json = ?, scheduled_for = ?, timezone = ?, status = ?, remote_post_id = ?, remote_url = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  )
    .bind(
      nextTitle,
      nextDescription,
      nextTagsJson,
      nextScheduledFor,
      nextTimezone,
      nextStatus,
      nextRemotePostId,
      nextRemoteUrl,
      nowIso,
      id,
      user.id
    )
    .run();

  const updated = await env.DB.prepare(
    "SELECT * FROM scheduled_posts WHERE id = ? AND user_id = ?"
  )
    .bind(id, user.id)
    .first();

  await logSecurityEvent(env, {
    request,
    eventType: "post_schedule_updated",
    userId: user.id,
    ip,
    route: "/api/schedule/:id",
    outcome: "success",
    meta: { platform: existing.platform, status: nextStatus },
  });

  return jsonResponse({ ok: true, item: mapScheduleRow(updated) });
}

export async function onRequestDelete({ request, env, params }) {
  if (!env?.DB) {
    return jsonResponse({ error: "Database binding (DB) is not configured." }, 503);
  }
  if (!isTrustedOrigin(request, env)) {
    return jsonResponse({ error: "Origin check failed.", code: "csrf_rejected" }, 403);
  }
  await ensureD1Schema(env);

  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse({ error: "Sign in to remove scheduled items." }, 401);
  }

  const id = normalizeText(params?.id || "", 120);
  if (!id) return jsonResponse({ error: "Missing schedule ID." }, 400);

  const existing = await env.DB.prepare(
    "SELECT id, platform FROM scheduled_posts WHERE id = ? AND user_id = ?"
  )
    .bind(id, user.id)
    .first();

  if (!existing) {
    return jsonResponse({ error: "Scheduled item not found." }, 404);
  }

  await env.DB.prepare("DELETE FROM scheduled_posts WHERE id = ? AND user_id = ?")
    .bind(id, user.id)
    .run();

  await logSecurityEvent(env, {
    request,
    eventType: "post_schedule_deleted",
    userId: user.id,
    ip: getClientIp(request, env),
    route: "/api/schedule/:id",
    outcome: "success",
    meta: { platform: existing.platform },
  });

  return jsonResponse({ ok: true, deletedId: id });
}
