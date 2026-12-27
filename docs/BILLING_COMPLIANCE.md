# Post Pilot Billing & E-Mandate Compliance Checklist

When wiring Pro subscriptions in the final billing milestone, ensure our payment integration satisfies the **RBI Digital Payments – E-mandate Framework, 2026** (effective **21 April 2026**) for recurring INR card/UPI/wallet subscriptions:

1. **Use an RBI-compliant partner:** Route recurring checkout & e-mandate orchestration through an RBI-authorized payment aggregator (e.g., Razorpay Subscriptions / Cashfree Subscriptions) or a compliant Merchant of Record so Post Pilot never handles raw card/UPI mandate credentials.
2. **24-hour pre-debit notification:** Verify the payment partner automatically delivers an SMS/email notification at least **24 hours before every recurring charge** showing:
   - Merchant / brand name (`Post Pilot` / legal entity)
   - Exact debit amount (e.g., ₹ / INR or USD converted transparently)
   - Scheduled debit date and time
   - Unique e-mandate reference ID
   - Direct one-click link/option to opt out or cancel before debit
3. **Post-transaction notification:** Confirm immediate post-debit confirmation/receipt delivery after each charge.
4. **AFA threshold (₹15,000):** Charges **up to ₹15,000** per recurring debit may auto-execute under an active e-mandate after pre-debit notice; any recurring charge **above ₹15,000** requires fresh Additional Factor of Authentication (AFA / OTP).
5. **Webhook entitlement sync:** Verify webhook signatures in constant time (`timingSafeEqualStr`), enforce idempotency, and update `users.plan` (`free` | `pro`) and `users.plan_status` (`active` | `past_due` | `canceled`) in D1 cleanly.
6. **Zero hidden fees / dark patterns:** Display exact billing cycle, renewal rate, GST/tax breakdown, and a direct 1-click Cancel button inside Account settings matching our Refund & Cancellation Policy.
