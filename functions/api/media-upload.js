import { ensureD1Schema } from "../lib/db.js";
import { getSessionUser } from "../lib/auth.js";
import { signMediaToken } from "../lib/crypto.js";
import { checkRateLimit, jsonResponse, parseJsonBody, rateLimitHeaders } from "../lib/http.js";

const MAX_PART_BYTES = 20 * 1024 * 1024; // 20 MB per chunk (well below Cloudflare's 100 MB Worker limit)
const MAX_COVER_BYTES = 8 * 1024 * 1024; // 8 MB max custom cover image
const SIGNED_URL_TTL_SEC = 2 * 60 * 60; // 2 hours

function resolveOrigin(request, url) {
  const fwdHost = request.headers.get("X-Forwarded-Host");
  const fwdProto = request.headers.get("X-Forwarded-Proto") || url.protocol.replace(":", "");
  if (fwdHost) {
    return `${fwdProto}://${fwdHost.split(",")[0].trim()}`;
  }
  return url.origin;
}

function sanitizeExt(filename, fallback = "mp4") {
  const m = String(filename || "").match(/\.([a-zA-Z0-9]{2,5})$/);
  return m ? m[1].toLowerCase() : fallback;
}

function isOwnedKey(userId, key) {
  return typeof key === "string" && key.startsWith(`uploads/${userId}/`);
}

async function buildSignedMediaUrl(env, origin, key) {
  const exp = Math.floor(Date.now() / 1000) + SIGNED_URL_TTL_SEC;
  const sig = await signMediaToken(env, key, exp);
  const sp = new URLSearchParams({ key, exp: String(exp), sig });
  return `${origin}/api/media?${sp.toString()}`;
}

export async function onRequestGet({ env }) {
  return jsonResponse({
    r2Bound: Boolean(env?.MEDIA_BUCKET),
    maxPartBytes: MAX_PART_BYTES,
  });
}

export async function onRequestPost({ request, env }) {
  await ensureD1Schema(env);
  const user = await getSessionUser(request, env);
  if (!user) {
    return jsonResponse({ error: "Sign in to upload media.", code: "auth_required" }, 401);
  }

  if (!env?.MEDIA_BUCKET) {
    return jsonResponse(
      {
        error: "Cloudflare R2 binding (MEDIA_BUCKET) is not configured in this environment.",
        code: "r2_not_bound",
      },
      503
    );
  }

  const rl = await checkRateLimit(env, `media_up:${user.id}`, 240, 3600);
  if (!rl.allowed) {
    return jsonResponse(
      { error: "Media upload rate limit reached. Try again shortly." },
      429,
      rateLimitHeaders(rl)
    );
  }

  const url = new URL(request.url);
  const action = String(url.searchParams.get("action") || "").toLowerCase();
  const origin = resolveOrigin(request, url);

  // 1. Start R2 multipart upload
  if (action === "start") {
    const body = await parseJsonBody(request, 32 * 1024);
    if (!body) return jsonResponse({ error: "Invalid JSON payload." }, 400);

    const contentType = String(body.contentType || "video/mp4").trim().slice(0, 120);
    const ext = sanitizeExt(body.fileName, contentType.includes("webm") ? "webm" : "mp4");
    const key = `uploads/${user.id}/${Date.now()}-${crypto.randomUUID().slice(0, 10)}.${ext}`;

    const multipart = await env.MEDIA_BUCKET.createMultipartUpload(key, {
      httpMetadata: { contentType },
    });

    return jsonResponse({
      ok: true,
      uploadId: multipart.uploadId,
      key: multipart.key,
    });
  }

  // 2. Upload a single part (<= 20 MB)
  if (action === "part") {
    const uploadId = String(url.searchParams.get("uploadId") || "").trim();
    const key = String(url.searchParams.get("key") || "").trim();
    const partNumber = Number(url.searchParams.get("partNumber") || 0);

    if (!uploadId || !isOwnedKey(user.id, key) || !Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10000) {
      return jsonResponse({ error: "Invalid multipart upload parameters." }, 400);
    }

    const contentLength = Number(request.headers.get("Content-Length") || 0);
    if (contentLength > MAX_PART_BYTES) {
      return jsonResponse({ error: "Chunk exceeds 20 MB part limit." }, 413);
    }

    const chunkBuf = await request.arrayBuffer();
    if (!chunkBuf || chunkBuf.byteLength === 0) {
      return jsonResponse({ error: "Empty chunk body." }, 400);
    }
    if (chunkBuf.byteLength > MAX_PART_BYTES) {
      return jsonResponse({ error: "Chunk exceeds 20 MB part limit." }, 413);
    }

    const multipart = env.MEDIA_BUCKET.resumeMultipartUpload(key, uploadId);
    const uploaded = await multipart.uploadPart(partNumber, chunkBuf);

    return jsonResponse({
      ok: true,
      partNumber: uploaded.partNumber,
      etag: uploaded.etag,
    });
  }

  // 3. Complete multipart upload and return 2-hour HMAC-signed streaming URL
  if (action === "complete") {
    const body = await parseJsonBody(request, 256 * 1024);
    if (!body) return jsonResponse({ error: "Invalid JSON payload." }, 400);

    const uploadId = String(body.uploadId || "").trim();
    const key = String(body.key || "").trim();
    const parts = Array.isArray(body.parts) ? body.parts : [];

    if (!uploadId || !isOwnedKey(user.id, key) || parts.length === 0) {
      return jsonResponse({ error: "Missing uploadId, key, or uploaded parts." }, 400);
    }

    const normalizedParts = parts
      .map((p) => ({
        partNumber: Number(p.partNumber),
        etag: String(p.etag || ""),
      }))
      .filter((p) => Number.isInteger(p.partNumber) && p.partNumber >= 1 && p.etag)
      .sort((a, b) => a.partNumber - b.partNumber);

    const multipart = env.MEDIA_BUCKET.resumeMultipartUpload(key, uploadId);
    await multipart.complete(normalizedParts);

    const mediaUrl = await buildSignedMediaUrl(env, origin, key);
    return jsonResponse({
      ok: true,
      key,
      mediaUrl,
      expiresInSec: SIGNED_URL_TTL_SEC,
    });
  }

  // 4. Abort multipart upload on client cancel/error
  if (action === "abort") {
    const body = await parseJsonBody(request, 32 * 1024);
    const uploadId = String(body?.uploadId || "").trim();
    const key = String(body?.key || "").trim();
    if (uploadId && isOwnedKey(user.id, key)) {
      try {
        const multipart = env.MEDIA_BUCKET.resumeMultipartUpload(key, uploadId);
        await multipart.abort();
      } catch {
        // Ignore already-aborted uploads.
      }
    }
    return jsonResponse({ ok: true });
  }

  // 5. Upload small custom Instagram cover image directly to R2 for native cover_url
  if (action === "cover") {
    let formData;
    try {
      formData = await request.formData();
    } catch {
      return jsonResponse({ error: "Expected multipart/form-data containing cover image." }, 400);
    }
    const coverFile = formData.get("file");
    if (!coverFile || typeof coverFile === "string") {
      return jsonResponse({ error: "Missing cover image file." }, 400);
    }
    if (coverFile.size > MAX_COVER_BYTES) {
      return jsonResponse({ error: "Cover image exceeds 8 MB limit." }, 413);
    }

    const contentType = coverFile.type || "image/jpeg";
    const ext = sanitizeExt(coverFile.name, contentType.includes("png") ? "png" : "jpg");
    const coverKey = `uploads/${user.id}/cover-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const bytes = await coverFile.arrayBuffer();

    await env.MEDIA_BUCKET.put(coverKey, bytes, {
      httpMetadata: { contentType },
    });

    const coverUrl = await buildSignedMediaUrl(env, origin, coverKey);
    return jsonResponse({
      ok: true,
      key: coverKey,
      coverUrl,
      expiresInSec: SIGNED_URL_TTL_SEC,
    });
  }

  return jsonResponse({ error: "Unsupported media-upload action." }, 400);
}
