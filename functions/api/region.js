/**
 * GET /api/region — Lightweight edge geo-detection using Cloudflare's native
 * request.cf.country / CF-IPCountry header (zero DB calls, zero PII).
 * Returns INR only for India (IN) and USD for worldwide visitors.
 */
export async function onRequestGet({ request }) {
  const country = String(
    request.cf?.country || request.headers.get("CF-IPCountry") || "US"
  )
    .trim()
    .toUpperCase();
  const isIndia = country === "IN";
  return new Response(
    JSON.stringify({
      country,
      currency: isIndia ? "INR" : "USD",
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "private, max-age=3600",
      },
    }
  );
}
