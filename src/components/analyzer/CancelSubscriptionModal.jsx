import { useState } from "react";
import { X } from "lucide-react";
import { useBodyScrollLock } from "../../lib/useBodyScrollLock";

const CANCEL_REASONS = [
  "Too expensive",
  "Not using it enough",
  "Missing a feature",
  "Switching tools",
  "Temporary pause",
  "Other",
];

/**
 * Reusable Click-to-Cancel subscription modal wired to POST /api/billing/cancel
 * and optional anonymized POST /api/feedback.
 */
export default function CancelSubscriptionModal({
  isOpen,
  planRenewsAt = "",
  onCanceled,
  onClose,
}) {
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useBodyScrollLock(isOpen);

  if (!isOpen) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError("");
    try {
      const trimmedReason = reason.trim();
      const trimmedComment = comment.trim();
      if (trimmedReason || trimmedComment) {
        await fetch("/api/feedback", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            eventType: "subscription_cancel",
            reason: trimmedReason,
            comment: trimmedComment,
          }),
        }).catch(() => {});
      }

      const res = await fetch("/api/billing/cancel", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not update subscription.");
      }

      setReason("");
      setComment("");
      onCanceled?.(data);
    } catch (err) {
      setError(err.message || "Unable to cancel plan right now.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="pp-modal-backdrop glass-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pp-cancel-sub-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose?.();
      }}
    >
      <div className="pp-modal pp-glass pp-delete-acct-modal glass-modal glass-modal-anim">
        <div className="pp-modal-header">
          <div className="pp-modal-title-row">
            <h2 id="pp-cancel-sub-title" className="pp-modal-title">
              Cancel Pro Renewal
            </h2>
          </div>
          <button
            type="button"
            className="pp-icon-btn"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={14} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="pp-delete-acct-form">
          <p className="pp-modal-desc">
            You&apos;ll keep Pro access through{" "}
            <strong>
              {planRenewsAt ? String(planRenewsAt).slice(0, 10) : "the end of this billing period"}
            </strong>{" "}
            with zero future charges.
          </p>

          <div className="pp-field" style={{ gap: 8 }}>
            <span className="pp-label">Before you go — why are you canceling? (Optional)</span>
            <div className="pp-drawer-bands" style={{ flexWrap: "wrap" }}>
              {CANCEL_REASONS.map((item) => {
                const active = reason === item;
                return (
                  <button
                    key={item}
                    type="button"
                    disabled={submitting}
                    className={`pp-view-pill${active ? " is-active" : ""}`}
                    onClick={() => setReason(active ? "" : item)}
                  >
                    {item}
                  </button>
                );
              })}
            </div>
            <textarea
              className="pp-input"
              rows={2}
              maxLength={500}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Optional note (anonymous, helps us improve)"
              disabled={submitting}
              style={{ resize: "vertical", minHeight: 58 }}
            />
          </div>

          {error && (
            <div className="pp-error" role="alert">
              <span>{error}</span>
            </div>
          )}

          <div className="pp-delete-acct-actions">
            <button
              type="button"
              className="pp-btn-ghost pp-btn-sm"
              disabled={submitting}
              onClick={onClose}
            >
              Keep Plan
            </button>
            <button
              type="submit"
              className="pp-btn-danger pp-btn-sm"
              disabled={submitting}
            >
              {submitting ? "Stopping renewal..." : "Confirm Cancel Plan"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
