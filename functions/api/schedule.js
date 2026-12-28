import { getSessionUser } from "../lib/auth.js";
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

const VALID_PLATFORMS = new Set(["youtube", "instagram", "facebook"]);
const VALID_STATUSES = new Set([
  "scheduled_native",
  "planned_reminder",
  "published",
  "failed",
  "canceled",
]);
const MIN_LEAD_MS = 10 * 60 * 1000;
const MAX_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

function safeJsonParse(raw, fallback) {
  try {
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function validateScheduledDate(rawIso) {
  const str = String(rawIso || "").trim();
  const ms = Date.parse(str);
  if (!str || !Number.isFinite(ms)) {
    return { ok: false, error: "Choose a valid date and time." };
  }
  const now = Date.now();
  if (ms < now + MIN_LEAD_MS) {
    return { ok: false, error: "Schedule time must be at least 10 minutes from now." };
  }
  if (ms > now + MAX_WINDOW_MS) {
    return { ok: false, error: "You can schedule posts up to 30 days ahead." };
  }
  return { ok: true, iso: new Date(ms).toISOString(), ms };
}

export function mapScheduleRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    platform: row.platform,
    title: row.title || "",
    description: row.description || "",
    tags: safeJsonParse(row.tags_json, []),
    thumbnailName: row.thumbnail_name || "",
    videoName: row.video_name || "",
    scheduledFor: row.scheduled_for,
    timezone: row.timezone || "UTC",
    status: row.status || "planned_reminder",
    remotePostId: row.remote_post_id || "",
    remoteUrl: row.remote_url || "",
    options: safeJsonParse(row.options_json, {}),
    errorMessage: row.error_message || "",
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function onRequestGet({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({ error: "Database binding (DB) is not configured." }, 503);
  }
  await ensureD1Schema(env);

  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse({ error: "Sign in to view your scheduled videos." }, 401);
  }

  const url = new URL(request.url);
  const fromParam = String(url.searchParams.get("from") || "").trim();
  const toParam = String(url.searchParams.get("to") || "").trim();

  let stmt;
  if (fromParam && toParam) {
    stmt = env.DB.prepare(
      `SELECT * FROM scheduled_posts
       WHERE user_id = ? AND scheduled_for >= ? AND scheduled_for <= ?
       ORDER BY scheduled_for ASC LIMIT 200`
    ).bind(user.id, fromParam, toParam);
  } else {
    stmt = env.DB.prepare(
      `SELECT * FROM scheduled_posts
       WHERE user_id = ?
       ORDER BY scheduled_for ASC LIMIT 200`
    ).bind(user.id);
  }

  const { results } = await stmt.all();
  return jsonResponse({
    ok: true,
    items: (results || []).map(mapScheduleRow),
  });
}

export async function onRequestPost({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({ error: "Database binding (DB) is not configured." }, 503);
  }
  if (!isTrustedOrigin(request, env)) {
    return jsonResponse({ error: "Origin check failed.", code: "csrf_rejected" }, 403);
  }
  await ensureD1Schema(env);

  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse({ error: "Sign in to schedule videos." }, 401);
  }

  const ip = getClientIp(request, env);
  const rl = await checkBurstAndRateLimit(env, `schedule:${user.id}:${ip}`, {
    maxRequests: 40,
    windowSeconds: 300,
    burstMax: 8,
    burstSeconds: 15,
  });
  if (!rl.allowed) {
    await logSecurityEvent(env, {
      request,
      eventType: "rate_limit_hit",
      userId: user.id,
      ip,
      route: "/api/schedule",
      outcome: "blocked",
    });
    return jsonResponse(
      { error: "Too many schedule updates. Wait a moment and try again." },
      429,
      rateLimitHeaders(rl)
    );
  }

  const body = await parseJsonBody(request, 64 * 1024);
  if (!body) return jsonResponse({ error: "Invalid JSON payload." }, 400);

  const platform = String(body.platform || "").toLowerCase();
  if (!VALID_PLATFORMS.has(platform)) {
    return jsonResponse({ error: "Select YouTube, Instagram, or Facebook." }, 400);
  }

  const dateCheck = validateScheduledDate(body.scheduledFor);
  if (!dateCheck.ok) {
    return jsonResponse({ error: dateCheck.error }, 400);
  }

  const title = normalizeText(body.title || "Scheduled Video", 120) || "Scheduled Video";
  const description = String(body.description ?? "").trim().slice(0, 4900);
  const tags = Array.isArray(body.tags)
    ? body.tags.map((t) => normalizeText(t, 40)).filter(Boolean).slice(0, 20)
    : [];
  const thumbnailName = normalizeText(body.thumbnailName || "", 160);
  const videoName = normalizeText(body.videoName || "", 160);
  const timezone = normalizeText(body.timezone || "UTC", 64) || "UTC";
  const remotePostId = normalizeText(body.remotePostId || "", 120);
  const remoteUrl = normalizeText(body.remoteUrl || "", 320);

  const rawStatus = String(body.status || "").toLowerCase();
  const status = VALID_STATUSES.has(rawStatus)
    ? rawStatus
    : remotePostId
      ? "scheduled_native"
      : "planned_reminder";

  const options =
    body.options && typeof body.options === "object"
      ? {
          categoryId: normalizeText(body.options.categoryId || "22", 12),
          madeForKids: Boolean(body.options.madeForKids),
          shareToFeed: body.options.shareToFeed !== false,
          projectId: normalizeText(body.options.projectId || "", 80),
        }
      : {};

  const id = `sch_${crypto.randomUUID()}`;
  const nowIso = new Date().toISOString();

  await env.DB.prepare(
    `INSERT INTO scheduled_posts
      (id, user_id, platform, title, description, tags_json, thumbnail_name, video_name, scheduled_for, timezone, status, remote_post_id, remote_url, options_json, error_message, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?)`
  )
    .bind(
      id,
      user.id,
      platform,
      title,
      description,
      JSON.stringify(tags),
      thumbnailName,
      videoName,
      dateCheck.iso,
      timezone,
      status,
      remotePostId,
      remoteUrl,
      JSON.stringify(options),
      nowIso,
      nowIso
    )
    .run();

  await logSecurityEvent(env, {
    request,
    eventType: "post_scheduled",
    userId: user.id,
    ip,
    route: "/api/schedule",
    outcome: "success",
    meta: { platform, status },
  });

  return jsonResponse(
    {
      ok: true,
      item: {
        id,
        platform,
        title,
        description,
        tags,
        thumbnailName,
        videoName,
        scheduledFor: dateCheck.iso,
        timezone,
        status,
        remotePostId,
        remoteUrl,
        options,
        errorMessage: "",
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    },
    201
  );
}
