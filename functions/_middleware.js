import { isTrustedOrigin } from "./lib/http.js";
import { createRequestLogger } from "./lib/logger.js";
import { pruneExpiredRecords } from "./lib/retention.js";

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function resolveMaxBodyBytes(pathname) {
  if (pathname === "/api/publish" || pathname === "/api/media-upload") {
    return 105 * 1024 * 1024;
  }
  if (pathname === "/api/transcribe") {
    return 25 * 1024 * 1024;
  }
  return 1536 * 1024; // 1.5 MB cap for JSON API endpoints
}

function applyBaselineSecurityHeaders(headers, isApi, isMedia = false) {
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
  if (isApi && !isMedia) {
    headers.set("Cache-Control", "private, no-store");
  }
}

/**
 * Global Cloudflare Pages Functions middleware.
 * - Enforces Origin / Sec-Fetch-Site CSRF protection on state-changing /api/* requests
 * - Sets non-breaking security headers + Cache-Control: private, no-store on personalized APIs
 * - Emits redacted structured JSON request logs & masks raw internal exceptions
 */
export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const isApi = url.pathname.startsWith("/api/");
  const isMedia = url.pathname === "/api/media";

  if (!isApi) {
    const response = await context.next();
    const contentType = String(response.headers.get("Content-Type") || "").toLowerCase();
    // Guard: never let Cloudflare Pages SPA fallback serve/cache text/html for /assets/*
    if (url.pathname.startsWith("/assets/") && contentType.includes("text/html")) {
      const errHeaders = new Headers({
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
      });
      applyBaselineSecurityHeaders(errHeaders, false);
      return new Response("Asset not found", { status: 404, headers: errHeaders });
    }
    const headers = new Headers(response.headers);
    applyBaselineSecurityHeaders(headers, false);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  const logger = createRequestLogger(request, url.pathname);

  if (typeof context.waitUntil === "function" && env?.DB && url.pathname === "/api/health") {
    context.waitUntil(pruneExpiredRecords(env));
  }

  if (STATE_CHANGING_METHODS.has(request.method.toUpperCase())) {
    if (!isTrustedOrigin(request, env)) {
      logger.done(403, "csrf_origin_rejected");
      const headers = new Headers({
        "Content-Type": "application/json; charset=utf-8",
        "X-Request-Id": logger.requestId,
      });
      applyBaselineSecurityHeaders(headers, true, false);
      return new Response(
        JSON.stringify({
          error: "Cross-origin state-changing request rejected.",
          code: "csrf_rejected",
          requestId: logger.requestId,
        }),
        { status: 403, headers }
      );
    }

    const declaredBytes = Number(request.headers.get("Content-Length") || 0);
    const maxBytes = resolveMaxBodyBytes(url.pathname);
    if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
      logger.done(413, "payload_too_large");
      const headers = new Headers({
        "Content-Type": "application/json; charset=utf-8",
        "X-Request-Id": logger.requestId,
      });
      applyBaselineSecurityHeaders(headers, true, false);
      return new Response(
        JSON.stringify({
          error: "Request payload too large.",
          code: "payload_too_large",
          requestId: logger.requestId,
        }),
        { status: 413, headers }
      );
    }
  }

  try {
    const response = await context.next();
    const headers = new Headers(response.headers);
    headers.set("X-Request-Id", logger.requestId);
    applyBaselineSecurityHeaders(headers, true, isMedia);
    logger.done(response.status, "api_response");

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch (err) {
    const errMsg = err && typeof err === "object" && "message" in err ? String(err.message) : String(err || "Unknown error");
    const errStack = err && typeof err === "object" && "stack" in err ? String(err.stack) : "";
    logger.done(500, "api_unhandled_error", {
      error: errMsg,
      stack: errStack,
    });
    const headers = new Headers({
      "Content-Type": "application/json; charset=utf-8",
      "X-Request-Id": logger.requestId,
    });
    applyBaselineSecurityHeaders(headers, true, false);
    return new Response(
      JSON.stringify({
        error: "Internal server error. Please try again.",
        requestId: logger.requestId,
      }),
      { status: 500, headers }
    );
  }
}
