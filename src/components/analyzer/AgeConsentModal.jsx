import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, ShieldCheck } from "lucide-react";
import { LEGAL } from "../../config/legal";

/**
 * One-time DPDP Rule 3 & Rule 10 age confirmation gate shown after sign-in
 * until users.age_confirmed_18_plus === true.
 */
export default function AgeConsentModal({ isOpen, authUser, onConfirmed, onUnder18Blocked }) {
  const [checked18, setChecked18] = useState(false);
  const [under18Mode, setUnder18Mode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!isOpen || !authUser || authUser.ageConfirmed18Plus) return null;

  async function handleConfirm() {
    if (!checked18) {
      setError("Please check the box confirming you are 18 or older.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "confirm_age",
          confirm18Plus: true,
          consentVersion: LEGAL.policyVersion,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not record confirmation.");
      }
      onConfirmed?.(data.user);
    } catch (err) {
      setError(err.message || "Could not save confirmation right now.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUnder18() {
    setSubmitting(true);
    try {
      await fetch("/api/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "under_18" }),
      }).catch(() => {});
      setUnder18Mode(true);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="pp-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pp-age-consent-title"
    >
      <div className="pp-modal pp-glass pp-age-modal">
        <div className="pp-modal-header">
          <div className="pp-modal-title-row">
            <ShieldCheck size={17} aria-hidden="true" />
            <h2 id="pp-age-consent-title" className="pp-modal-title">
              Age &amp; Privacy Confirmation
            </h2>
          </div>
        </div>

        {under18Mode ? (
          <div className="pp-age-blocked-box">
            <p className="pp-modal-desc">
              Under India&apos;s Digital Personal Data Protection (DPDP) Act, accounts for creators
              under 18 require verifiable parental consent before cloud data processing can begin.
            </p>
            <p className="pp-setting-sub">
              Processing on this account is paused. A parent or guardian may contact{" "}
              <strong>{LEGAL.privacyEmail}</strong> ({LEGAL.grievanceOfficer.email}) for help, or
              you can sign out and continue using local-only features.
            </p>
            <button
              type="button"
              className="pp-btn-primary pp-btn-sm pp-btn-full"
              onClick={() => onUnder18Blocked?.()}
            >
              Sign Out &amp; Pause Processing
            </button>
          </div>
        ) : (
          <div className="pp-age-body">
            <p className="pp-modal-desc">
              Before syncing projects, captions, or connected accounts, please review our{" "}
              <Link to="/privacy" className="pp-inline-link">
                Privacy Notice
              </Link>{" "}
              and confirm your age under India&apos;s DPDP Act.
            </p>

            <label className="pp-age-checkbox-row">
              <input
                type="checkbox"
                checked={checked18}
                onChange={(e) => {
                  setChecked18(e.target.checked);
                  setError("");
                }}
              />
              <span>
                I confirm I am 18 or older and consent to account &amp; studio data processing as
                described in the Privacy Notice.
              </span>
            </label>

            {error && (
              <div className="pp-error" role="alert">
                <AlertCircle size={13} aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <div className="pp-age-actions">
              <button
                type="button"
                className="pp-btn-primary pp-btn-sm"
                disabled={submitting}
                onClick={handleConfirm}
              >
                {submitting ? "Saving..." : "Continue"}
              </button>
              <button
                type="button"
                className="pp-btn-ghost pp-btn-xs"
                disabled={submitting}
                onClick={handleUnder18}
              >
                I am under 18
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
