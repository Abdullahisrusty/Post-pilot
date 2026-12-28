# GritReach Scaling & 100k-User Readiness Checklist

This architecture keeps marginal compute cost near zero by running **100% of video decoding, canvas compositing, silence detection, audio stitching, waveform scanning, and 1080p MP4/WebM/GIF encoding locally inside the creator's browser**, while keeping edge APIs light and stateless.

---

## 1. Zero-Server Video Compute Advantage
- **No GPU/FFmpeg render workers:** Each creator's browser renders previews and exports locally using WebCodecs / `mp4-muxer` / `gifenc` / Web Audio API.
- **Zero-R2 storage costs:** `[[r2_buckets]]` remains disabled by default; YouTube uploads stream directly from the browser via CORS resumable upload (`POST /api/publish?action=yt_init`).

## 2. Tier-1 Edge Rate-Limit & Cache Acceleration (Upstash Redis HTTP REST)
Without Redis, burst rate limiting and analytics lookups hit Cloudflare D1 (single primary SQLite region). As daily active users grow:
1. Provision an **Upstash Redis** database and copy its HTTP REST credentials.
2. Set Cloudflare Pages encrypted secrets:
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
3. Verify activation via `GET /api/health` → `capabilities.redisCache: true`.
4. **How it behaves:**
   - Rate-limit counters (`INCR` + `EXPIRE`) execute at global edge speed via Upstash REST (`400ms` timeout) instead of hammering D1 writes.
   - Analytics snapshots (`v1:u:<userId>:analytics:all`) cache per-user for 180s and automatically invalidate on note edits, video reviews, OAuth links/disconnects, password resets, logouts, and account erasures.
   - If Upstash is unconfigured or temporarily slow, `functions/lib/cache.js` silently falls back to D1 with zero downtime.

## 3. Groq API Tier Upgrade Threshold
- **Free Tier (`8K TPM / 100 RPD`):** Sufficient for early testing and low daily volume thanks to compact JSON schemas, client-side transcript caching (`gritreach_ai_transcripts_v1`), and local deterministic fallback planners (`localAutoEditPlanner.js`).
- **When to upgrade:** Enable Groq **Developer / Paid Tier** before exceeding ~30 active creators/day or when multiple users trigger `/api/transcribe` + `/api/ai-edit-plan` + `/api/analyze` concurrently. Monitor `429` responses in Cloudflare Workers/Pages structured logs.

## 4. Cloudflare WAF & Edge Rate-Limiting Rules (Recommended Above 10k MAU)
In Cloudflare Dashboard → Security → WAF:
- Add edge rate-limiting rules (by `CF-Connecting-IP`) on:
  - `/api/auth*` (e.g., 20 requests / minute)
  - `/api/transcribe` & `/api/ai-edit-plan` (e.g., 15 requests / minute)
  - `/api/analyze` (e.g., 30 requests / minute)
- Enable Cloudflare Bot Fight Mode / Managed Rulesets on the custom domain once cut over.

## 5. Cloudflare D1 Write Throughput & Retention Hygiene
- Read-heavy checks (`idea_market_cache`, `video_reviews`, `channel_notes`) are indexed and read-first.
- `functions/lib/retention.js` (`pruneExpiredRecords`) automatically cleans expired `sessions`, `password_reset_tokens`, expired `rate_limits`, and `security_logs` strictly older than **370 days** (preserving the 365-day DPDP statutory retention minimum) via non-blocking `waitUntil` maintenance.
