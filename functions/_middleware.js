/**
 * Global Cloudflare Pages Functions middleware.
 * Adds baseline security headers on all responses (without a restrictive CSP that blocks
 * blob/media URLs or worker scripts in VideoEditorView), correlation IDs on API routes,
 * and catches unhandled API exceptions cleanly so raw SQLite/stack traces never leak.
 */
export async function onRequest(context) {
  const url = new URL(context.request.url);
  const isApi = url.pathname.startsWith("/api/");

  if (!isApi) {
    const response = await context.next();
    const headers = new Headers(response.headers);
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("X-Frame-Options", "DENY");
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }

  const requestId =
    context.request.headers.get("CF-Ray") || crypto.randomUUID().slice(0, 12);

  try {
    const response = await context.next();
    const headers = new Headers(response.headers);
    headers.set("X-Request-Id", requestId);
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("X-Frame-Options", "DENY");
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    if (!headers.has("Cache-Control")) {
      headers.set("Cache-Control", "no-store");
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  } catch {
    return new Response(
      JSON.stringify({
        error: "Internal server error. Please try again.",
        requestId,
      }),
      {
        status: 500,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "X-Request-Id": requestId,
          "X-Content-Type-Options": "nosniff",
          "X-Frame-Options": "DENY",
          "Referrer-Policy": "strict-origin-when-cross-origin",
          "Cache-Control": "no-store",
        },
      }
    );
  }
}
