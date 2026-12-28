import { getSessionUser } from "../../lib/auth.js";
import { ensureD1Schema } from "../../lib/db.js";
import { checkBurstAndRateLimit, getClientIp, jsonResponse, rateLimitHeaders } from "../../lib/http.js";
import { logSecurityEvent } from "../../lib/logger.js";

function safeParseJson(str, fallback) {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

/**
 * GET /api/account/export — Right of Access (India DPDP Act / GDPR portability).
 * Returns a clean JSON export strictly scoped to session.userId.
 * NEVER exports password hashes, session tokens, or encrypted/raw OAuth tokens.
 */
export async function onRequestGet({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({ error: "Database binding (DB) is not configured." }, 503);
  }
  await ensureD1Schema(env);

  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse({ error: "Sign in to download your account data." }, 401);
  }

  const ip = getClientIp(request, env);
  const rl = await checkBurstAndRateLimit(env, `acct_export:${user.id}:${ip}`, {
    maxRequests: 10,
    windowSeconds: 300,
    burstMax: 3,
    burstSeconds: 15,
  });
  if (!rl.allowed) {
    return jsonResponse(
      { error: "Too many data export requests. Wait a minute and try again." },
      429,
      rateLimitHeaders(rl)
    );
  }

  const [wsRow, projectRows, historyRows, connRows, noteRows, reviewRows, schedRows] = await Promise.all([
    env.DB.prepare(
      "SELECT settings_json, ig_profile_json, connected_platforms_json, updated_at FROM workspace_state WHERE user_id = ?"
    )
      .bind(user.id)
      .first(),
    env.DB.prepare(
      "SELECT id, title, status, scheduled_date, data_json, created_at, updated_at FROM projects WHERE user_id = ? ORDER BY updated_at DESC"
    )
      .bind(user.id)
      .all(),
    env.DB.prepare(
      "SELECT id, data_json, created_at FROM analysis_history WHERE user_id = ? ORDER BY created_at DESC"
    )
      .bind(user.id)
      .all(),
    // Strictly exclude oauth_access_token, oauth_refresh_token, and page_access_token
    env.DB.prepare(
      "SELECT platform, handle, display_name, account_url, mode, connected_at, updated_at FROM platform_connections WHERE user_id = ?"
    )
      .bind(user.id)
      .all(),
    env.DB.prepare(
      "SELECT platform, note_text, updated_at FROM channel_notes WHERE user_id = ?"
    )
      .bind(user.id)
      .all(),
    env.DB.prepare(
      "SELECT platform, video_id, title, metrics_json, review_json, model, created_at, updated_at FROM video_reviews WHERE user_id = ? ORDER BY updated_at DESC"
    )
      .bind(user.id)
      .all(),
    env.DB.prepare(
      "SELECT id, platform, title, description, tags_json, thumbnail_name, video_name, scheduled_for, timezone, status, remote_post_id, remote_url, created_at, updated_at FROM scheduled_posts WHERE user_id = ? ORDER BY scheduled_for ASC"
    )
      .bind(user.id)
      .all(),
  ]);

  await logSecurityEvent(env, {
    request,
    eventType: "account_data_exported",
    userId: user.id,
    ip,
    route: "/api/account/export",
    outcome: "success",
  });

  const exportPayload = {
    service: "GritReach",
    exportedAt: new Date().toISOString(),
    profile: {
      id: user.id,
      email: user.email,
      name: user.name,
      plan: user.plan,
      planStatus: user.planStatus,
      cancelAtPeriodEnd: Boolean(user.cancelAtPeriodEnd),
      canceledAt: user.canceledAt || null,
      planRenewsAt: user.planRenewsAt || null,
      ageConfirmed18Plus: Boolean(user.ageConfirmed18Plus),
      consentVersion: user.consentVersion || null,
      consentedAt: user.consentedAt || null,
      createdAt: user.createdAt || null,
    },
    workspace: {
      updatedAt: wsRow?.updated_at || null,
      settings: safeParseJson(wsRow?.settings_json, {}),
      igProfile: safeParseJson(wsRow?.ig_profile_json, null),
      connectedPlatforms: safeParseJson(wsRow?.connected_platforms_json, []),
      projects: (projectRows?.results || []).map((r) => ({
        id: r.id,
        title: r.title,
        status: r.status,
        scheduledDate: r.scheduled_date,
        createdAt: r.created_at,
        updatedAt: r.updated_at,
        details: safeParseJson(r.data_json, null),
      })),
      ideaHistory: (historyRows?.results || []).map((r) => ({
        id: r.id,
        createdAt: r.created_at,
        analysis: safeParseJson(r.data_json, null),
      })),
    },
    connectedSocialAccounts: connRows?.results || [],
    channelNotes: (noteRows?.results || []).map((n) => ({
      platform: n.platform,
      noteText: n.note_text,
      updatedAt: n.updated_at,
    })),
    videoReviews: (reviewRows?.results || []).map((v) => ({
      platform: v.platform,
      videoId: v.video_id,
      title: v.title,
      metrics: safeParseJson(v.metrics_json, {}),
      review: safeParseJson(v.review_json, {}),
      model: v.model,
      createdAt: v.created_at,
      updatedAt: v.updated_at,
    })),
    scheduledPosts: (schedRows?.results || []).map((s) => ({
      id: s.id,
      platform: s.platform,
      title: s.title,
      description: s.description,
      tags: safeParseJson(s.tags_json, []),
      thumbnailName: s.thumbnail_name,
      videoName: s.video_name,
      scheduledFor: s.scheduled_for,
      timezone: s.timezone,
      status: s.status,
      remotePostId: s.remote_post_id,
      remoteUrl: s.remote_url,
      createdAt: s.created_at,
      updatedAt: s.updated_at,
    })),
  };

  return new Response(JSON.stringify(exportPayload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="gritreach-my-data.json"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
