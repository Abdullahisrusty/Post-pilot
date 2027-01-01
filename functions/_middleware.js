import { isTrustedOrigin } from "./lib/http.js";
import { createRequestLogger } from "./lib/logger.js";
import { pruneExpiredRecords } from "./lib/retention.js";

const STATE_CHANGING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

const ROUTE_SEO = {
  "/": {
    canonical: "https://gritreach.online/",
    title: "GritReach — Know Before You Post | AI Video Studio for Creators",
    description:
      "Check video ideas against real YouTube outliers before you film, edit with zero-watermark 1080p auto-captions in your browser, and publish to YouTube, Instagram, and Facebook.",
  },
  "/get-started": {
    canonical: "https://gritreach.online/",
    title: "GritReach — Know Before You Post | AI Video Studio for Creators",
    description:
      "Check video ideas against real YouTube outliers before you film, edit with zero-watermark 1080p auto-captions in your browser, and publish to YouTube, Instagram, and Facebook.",
  },
  "/reset-password": {
    canonical: "https://gritreach.online/reset-password",
    title: "Reset Password — GritReach",
    description: "Reset your GritReach creator account password securely.",
  },
  "/studio": {
    canonical: "https://gritreach.online/studio",
    title: "GritReach Studio — Idea Analyzer, Video Editor & Flip-Publish",
    description:
      "Analyse video ideas against live YouTube outliers, write scripts, clip and edit MP4s with Shorts auto-captions, and schedule uploads.",
  },
  "/onboarding": {
    canonical: "https://gritreach.online/studio",
    title: "GritReach Studio — Idea Analyzer, Video Editor & Flip-Publish",
    description:
      "Analyse video ideas against live YouTube outliers, write scripts, clip and edit MP4s with Shorts auto-captions, and schedule uploads.",
  },
  "/pricing": {
    canonical: "https://gritreach.online/pricing",
    title: "Pricing — GritReach (Free, Pro & Max Plans)",
    description:
      "Transparent Free, Pro, and Unlimited Max plans for GritReach — 1080p zero-watermark free exports, 4K Pro exports, and unlimited creator tools.",
  },
  "/privacy": {
    canonical: "https://gritreach.online/privacy",
    title: "Privacy Policy — GritReach",
    description: "How GritReach handles your account data, OAuth tokens, local video files, and DPDP privacy rights.",
  },
  "/terms": {
    canonical: "https://gritreach.online/terms",
    title: "Terms & Conditions — GritReach",
    description: "Terms of service for using the GritReach creator studio web application.",
  },
  "/refund-policy": {
    canonical: "https://gritreach.online/refund-policy",
    title: "Refund & Cancellation Policy — GritReach",
    description: "Clear 1-click cancellation and refund policy for GritReach plans.",
  },
  "/grievance": {
    canonical: "https://gritreach.online/grievance",
    title: "Grievance Officer & Contact — GritReach",
    description: "Contact GritReach support and Grievance Officer details.",
  },
};

function normalizeRoutePath(pathname) {
  if (!pathname || pathname === "/") return "/";
  return pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
}

function buildNotFoundHtml(pathname) {
  const safePath = String(pathname || "").replace(/[<>&"]/g, "");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>404 — Page Not Found | GritReach</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f2f2f0;color:#111111;font-family:Inter,system-ui,sans-serif;padding:24px;}
    main{max-width:420px;text-align:center;background:#ffffff;border:1px solid rgba(0,0,0,0.08);border-radius:20px;padding:32px 24px;}
    h1{margin:0 0 8px;font-size:22px;letter-spacing:-0.02em;}
    p{margin:0 0 20px;color:#52525b;font-size:14px;line-height:1.5;}
    a{display:inline-block;padding:10px 20px;border-radius:9999px;background:#111111;color:#ffffff;text-decoration:none;font-size:13px;font-weight:600;}
  </style>
</head>
<body>
  <main>
    <h1>Page not found (404)</h1>
    <p>The page <code>${safePath}</code> does not exist on GritReach.</p>
    <a href="/">Back to GritReach</a>
  </main>
</body>
</html>`;
}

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

    // Real HTTP 404 for unknown routes (prevents Google Soft 404s) + per-route canonical/title/meta via HTMLRewriter
    if (contentType.includes("text/html")) {
      const normPath = normalizeRoutePath(url.pathname);
      const seo = ROUTE_SEO[normPath];
      if (!seo) {
        headers.set("Content-Type", "text/html; charset=utf-8");
        headers.set("Cache-Control", "no-store");
        return new Response(buildNotFoundHtml(normPath), { status: 404, headers });
      }
      if (typeof HTMLRewriter === "function") {
        const rewritten = new HTMLRewriter()
          .on("title", {
            element(el) {
              el.setInnerContent(seo.title);
            },
          })
          .on('link[rel="canonical"]', {
            element(el) {
              el.setAttribute("href", seo.canonical);
            },
          })
          .on('meta[name="description"]', {
            element(el) {
              el.setAttribute("content", seo.description);
            },
          })
          .on('meta[property="og:url"]', {
            element(el) {
              el.setAttribute("content", seo.canonical);
            },
          })
          .on('meta[property="og:title"]', {
            element(el) {
              el.setAttribute("content", seo.title);
            },
          })
          .transform(
            new Response(response.body, {
              status: response.status,
              statusText: response.statusText,
              headers,
            })
          );
        return rewritten;
      }
    }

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
