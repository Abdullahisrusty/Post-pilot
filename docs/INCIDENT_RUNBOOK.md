# Post Pilot Incident & Breach Runbook

This runbook defines immediate containment, secret rotation, and statutory notification steps if a security incident or personal-data breach occurs.

## 1. Declare & Contain (Immediate)
1. **Confirm & freeze:** Identify affected Cloudflare Pages deployment, D1 tables (`users`, `sessions`, `platform_connections`, `security_logs`), or third-party credentials (`GOOGLE_CLIENT_SECRET`, `META_APP_SECRET`, `GROQ_API_KEY`, `TOKEN_ENCRYPTION_KEY`).
2. **Rotate secrets immediately** in Cloudflare Dashboard (**Workers & Pages -> post-pilot -> Settings -> Environment variables**):
   - `TOKEN_ENCRYPTION_KEY`: generate a new 32-byte random secret (`openssl rand -hex 32`). Re-encrypt or invalidate existing OAuth tokens if compromised.
   - `GOOGLE_CLIENT_SECRET` & `META_APP_SECRET`: rotate in Google Cloud Console & Meta App Dashboard, update Pages Secrets.
   - `GROQ_API_KEY`: revoke compromised key in Groq Console and deploy new key.
   - `YOUTUBE_API_KEY` (if set): restrict or regenerate in Google Cloud Console.
3. **Invalidate sessions & OAuth tokens:**
   ```bash
   npx wrangler d1 execute postpilot-db --remote --command "DELETE FROM sessions;"
   ```
   If OAuth tokens were exposed, clear `oauth_access_token`, `oauth_refresh_token`, `page_access_token` in `platform_connections` so users reconnect cleanly after rotation.

## 2. Statutory Notification Clocks (India)

### A. CERT-In — Within **6 Hours** *(Already in force)*
- Report qualifying cybersecurity incidents (unauthorized access, data breach, API/cloud compromise, ransomware, DDoS) to **CERT-In** (`incident@cert-in.org.in` / portal) within **6 hours** of noticing or being brought to notice.
- Preserve logs cleanly (CERT-In 180-day requirement; `security_logs` in D1 retains hashed non-PII records for **at least 365 days**).

### B. India DPDP Rules, 2025 (Rule 7) — **Without Delay** + **Within 72 Hours** *(Core DPDP Rules duties take effect 13 May 2027)*
1. **Without delay (Initial Intimation):**
   - Notify every affected Data Principal (user) in clear, plain English: nature of the breach, timing/extent if known, likely consequences, mitigation steps taken by Post Pilot, recommended user precautions (e.g., revoking Google/Meta access), and Grievance Officer contact.
   - Send initial breach intimation to the **Data Protection Board of India** describing nature, extent, and timing of the breach.
2. **Within 72 hours (Detailed Follow-Up Report):**
   - Submit the updated report to the **Data Protection Board of India** covering broad facts and circumstances, number of affected users, root cause, remedial actions completed/planned, and proof of intimation to affected users.

## 3. Post-Incident Review
- Keep raw `security_logs` audit entries intact for >= 365 days per DPDP Rules 6(1)(e) & 8(3).
- Update `LEGAL.lastUpdated` / Privacy Notice if processing safeguards changed and document root cause before closing incident.
