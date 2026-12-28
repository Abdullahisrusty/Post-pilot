import { ensureD1Schema } from "../lib/db.js";
import { getSessionUser } from "../lib/auth.js";
import {
  checkBurstAndRateLimit,
  getClientIp,
  jsonResponse,
  normalizeText,
  parseJsonBody,
  rateLimitHeaders,
} from "../lib/http.js";

function safeParse(str, fallback) {
  if (!str) return fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

const SETTINGS_ALLOWLIST = new Set([
  "theme",
  "themeExplicit",
  "glassMotion",
  "defaultNiche",
  "defaultBand",
  "autoOpenLab",
]);

function sanitizeWorkspaceSettings(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const clean = {};
  for (const key of SETTINGS_ALLOWLIST) {
    if (Object.hasOwn(raw, key)) {
      clean[key] = raw[key];
    }
  }
  return clean;
}

export async function onRequestGet({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({ error: "Database binding (DB) not configured." }, 503);
  }
  await ensureD1Schema(env);

  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse({ error: "Sign in required for cloud sync." }, 401);
  }

  const stateRow = await env.DB.prepare(
    "SELECT settings_json, ig_profile_json, connected_platforms_json, updated_at FROM workspace_state WHERE user_id = ?"
  )
    .bind(user.id)
    .first();

  const projectRows = await env.DB.prepare(
    "SELECT data_json FROM projects WHERE user_id = ? ORDER BY updated_at DESC LIMIT 100"
  )
    .bind(user.id)
    .all();

  const historyRows = await env.DB.prepare(
    "SELECT data_json FROM analysis_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 20"
  )
    .bind(user.id)
    .all();

  const connRows = await env.DB.prepare(
    "SELECT platform, handle, display_name, account_url, mode, connected_at, updated_at FROM platform_connections WHERE user_id = ?"
  )
    .bind(user.id)
    .all();

  return jsonResponse({
    user,
    settings: safeParse(stateRow?.settings_json, {}),
    igProfile: safeParse(stateRow?.ig_profile_json, null),
    connectedPlatforms: safeParse(stateRow?.connected_platforms_json, []),
    projects: (projectRows?.results || []).map((r) => safeParse(r.data_json, null)).filter(Boolean),
    history: (historyRows?.results || []).map((r) => safeParse(r.data_json, null)).filter(Boolean),
    connections: connRows?.results || [],
    syncedAt: stateRow?.updated_at || new Date().toISOString(),
  });
}

export async function onRequestPut({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({ error: "Database binding (DB) not configured." }, 503);
  }
  await ensureD1Schema(env);

  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse({ error: "Unauthorized" }, 401);
  }

  const rl = await checkBurstAndRateLimit(env, `ws:${user.id}:${getClientIp(request, env)}`, {
    maxRequests: 90,
    windowSeconds: 60,
    burstMax: 20,
    burstSeconds: 10,
  });
  if (!rl.allowed) {
    return jsonResponse(
      { error: "Workspace sync rate limit exceeded. Wait a moment." },
      429,
      rateLimitHeaders(rl)
    );
  }

  const body = await parseJsonBody(request, 1024 * 1024);
  if (!body) return jsonResponse({ error: "Bad JSON or payload too large" }, 400);

  const now = new Date().toISOString();

  if (
    body.settings !== undefined ||
    body.igProfile !== undefined ||
    body.connectedPlatforms !== undefined
  ) {
    const existing = await env.DB.prepare(
      "SELECT settings_json, ig_profile_json, connected_platforms_json FROM workspace_state WHERE user_id = ?"
    )
      .bind(user.id)
      .first();

    const nextSettings =
      body.settings !== undefined
        ? JSON.stringify(sanitizeWorkspaceSettings(body.settings))
        : existing?.settings_json || "{}";
    const nextIg =
      body.igProfile !== undefined
        ? body.igProfile
          ? JSON.stringify(body.igProfile)
          : null
        : existing?.ig_profile_json || null;
    const nextPlatforms =
      body.connectedPlatforms !== undefined
        ? JSON.stringify(body.connectedPlatforms)
        : existing?.connected_platforms_json || "[]";

    await env.DB.prepare(
      `INSERT OR REPLACE INTO workspace_state (user_id, settings_json, ig_profile_json, connected_platforms_json, updated_at)
       VALUES (?, ?, ?, ?, ?)`
    )
      .bind(user.id, nextSettings, nextIg, nextPlatforms, now)
      .run();
  }

  const batchStatements = [];

  if (Array.isArray(body.projects)) {
    const incomingIds = new Set();
    for (const p of body.projects.slice(0, 100)) {
      if (!p?.id) continue;
      incomingIds.add(String(p.id));
      batchStatements.push(
        env.DB.prepare(
          `INSERT OR REPLACE INTO projects (id, user_id, title, status, scheduled_date, data_json, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          normalizeText(p.id, 80),
          user.id,
          normalizeText(p.title || "Untitled", 160) || "Untitled",
          normalizeText(p.status || "idea", 32) || "idea",
          normalizeText(p.scheduledDate || "", 32),
          JSON.stringify(p),
          String(p.createdAt || now).slice(0, 40),
          String(p.updatedAt || now).slice(0, 40)
        )
      );
    }

    // Remove deleted projects missing from full snapshot when replaceProjects=true
    if (body.replaceProjects) {
      const existingRows = await env.DB.prepare("SELECT id FROM projects WHERE user_id = ?")
        .bind(user.id)
        .all();
      for (const row of existingRows?.results || []) {
        if (!incomingIds.has(row.id)) {
          batchStatements.push(
            env.DB.prepare("DELETE FROM projects WHERE id = ? AND user_id = ?").bind(
              row.id,
              user.id
            )
          );
        }
      }
    }
  }

  if (Array.isArray(body.history)) {
    if (body.replaceHistory) {
      batchStatements.push(
        env.DB.prepare("DELETE FROM analysis_history WHERE user_id = ?").bind(user.id)
      );
    }
    for (const h of body.history.slice(0, 20)) {
      if (!h?.id) continue;
      batchStatements.push(
        env.DB.prepare(
          "INSERT OR REPLACE INTO analysis_history (id, user_id, data_json, created_at) VALUES (?, ?, ?, ?)"
        ).bind(String(h.id), user.id, JSON.stringify(h), h.createdAt || now)
      );
    }
  }

  if (batchStatements.length > 0) {
    await env.DB.batch(batchStatements);
  }

  return jsonResponse({ ok: true, syncedAt: now });
}

export async function onRequestDelete({ request, env }) {
  if (!env?.DB) {
    return jsonResponse({ error: "Database binding (DB) not configured." }, 503);
  }
  await ensureD1Schema(env);
  const user = await getSessionUser(request, env);
  if (!user) return jsonResponse({ error: "Unauthorized" }, 401);

  const url = new URL(request.url);
  const projectId = url.searchParams.get("projectId");
  const clearHist = url.searchParams.get("clearHistory");

  if (projectId) {
    await env.DB.prepare("DELETE FROM projects WHERE id = ? AND user_id = ?")
      .bind(projectId, user.id)
      .run();
  }
  if (clearHist === "1") {
    await env.DB.prepare("DELETE FROM analysis_history WHERE user_id = ?").bind(user.id).run();
  }

  return jsonResponse({ ok: true });
}
