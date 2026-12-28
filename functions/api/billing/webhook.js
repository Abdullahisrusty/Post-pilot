import { timingSafeEqualStr } from "../../lib/crypto.js";
import { applySubscriptionEvent } from "../../lib/entitlements.js";
import { jsonResponse } from "../../lib/http.js";
import { logStructured } from "../../lib/logger.js";

/**
 * Provider-agnostic Billing Webhook Endpoint (`POST /api/billing/webhook?provider=...`)
 *
 * Pre-checkout state:
 * - Returns HTTP 503 ("Billing webhook not enabled yet.") until the corresponding
 *   provider webhook secret env var is provisioned.
 *
 * Compliance & Security Notes (see docs/BILLING_COMPLIANCE.md):
 * - RBI e-mandate rules for recurring Indian payments:
 *   1) Pre-debit notification must be sent by the Merchant of Record at least 24 hours
 *      before each recurring debit.
 *   2) Subscriptions / debits above ₹15,000 require Additional Factor of Authentication (AFA).
 * - Always verify raw body HMAC-SHA256 signatures using constant-time `timingSafeEqualStr`
 *   before parsing or applying `applySubscriptionEvent()`.
 * - Never trust client-supplied `plan` fields outside signed provider webhook deliveries.
 */

const PROVIDER_SECRET_KEYS = {
  dodo: { secretEnv: "DODO_WEBHOOK_SECRET", sigHeader: "webhook-signature" },
  razorpay: { secretEnv: "RAZORPAY_WEBHOOK_SECRET", sigHeader: "x-razorpay-signature" },
  cashfree: { secretEnv: "CASHFREE_WEBHOOK_SECRET", sigHeader: "x-webhook-signature" },
  stripe: { secretEnv: "STRIPE_WEBHOOK_SECRET", sigHeader: "stripe-signature" },
};

async function computeHmacHex(secret, message) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return Array.from(new Uint8Array(sigBuf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function onRequestPost({ request, env }) {
  const url = new URL(request.url);
  const provider = String(url.searchParams.get("provider") || "dodo")
    .trim()
    .toLowerCase();
  const cfg = PROVIDER_SECRET_KEYS[provider];

  if (!cfg) {
    return jsonResponse({ error: "Unsupported billing provider." }, 400);
  }

  const webhookSecret = String(env?.[cfg.secretEnv] || "").trim();
  if (!webhookSecret) {
    logStructured("info", {
      route: "/api/billing/webhook",
      event: "billing_webhook_unconfigured",
      status: 503,
      meta: { provider },
    });
    return jsonResponse(
      {
        ok: false,
        code: "billing_not_enabled",
        error: "Billing webhook not enabled yet.",
      },
      503
    );
  }

  const rawBody = await request.text();
  const providedSig = String(request.headers.get(cfg.sigHeader) || "").trim();
  if (!rawBody || !providedSig) {
    return jsonResponse({ error: "Missing webhook signature." }, 401);
  }

  const expectedHex = await computeHmacHex(webhookSecret, rawBody);
  const cleanProvided = providedSig.replace(/^sha256=/i, "").trim();
  const sigValid = await timingSafeEqualStr(expectedHex, cleanProvided);
  if (!sigValid) {
    return jsonResponse({ error: "Invalid webhook signature." }, 401);
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return jsonResponse({ error: "Invalid JSON payload." }, 400);
  }

  const eventId = String(payload?.id || payload?.event_id || "").trim();
  const eventType = String(payload?.type || payload?.event || "subscription.updated").trim();
  const userId = String(payload?.data?.metadata?.user_id || payload?.metadata?.user_id || "").trim();
  const plan = String(payload?.data?.metadata?.plan || payload?.plan || "pro").trim();
  const status = String(payload?.data?.status || payload?.status || "active").trim();
  const customerId = String(payload?.data?.customer_id || payload?.customer_id || "").trim();
  const renewsAt = String(payload?.data?.current_period_end || payload?.renews_at || "").trim();

  if (!eventId || !userId) {
    return jsonResponse({ error: "Missing required event or user metadata." }, 400);
  }

  const applied = await applySubscriptionEvent(env, {
    provider,
    eventId,
    userId,
    plan,
    status,
    customerId,
    renewsAt,
    eventType,
  });

  if (!applied.ok) {
    return jsonResponse({ error: applied.error || "Unable to apply billing event." }, 500);
  }

  return jsonResponse({ ok: true, idempotentReplay: applied.idempotentReplay });
}
