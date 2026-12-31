import { useEffect, useState } from "react";
import { Bug, Lightbulb, Mail, Send, X } from "lucide-react";
import { LEGAL } from "../../config/legal";
import { useBodyScrollLock } from "../../lib/useBodyScrollLock";

/**
 * Lightweight anonymized Bug Report / Feature Request modal backed by POST /api/feedback.
 */
export default function FeedbackModal({ isOpen, onSubmitted, onClose }) {
  const [eventType, setEventType] = useState("bug_report");
  const [comment, setComment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useBodyScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return undefined;
    setError("");
    const onKeyDown = (e) => {
      if (e.key === "Escape" && !submitting) onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, submitting, onClose]);

  if (!isOpen) return null;

  const canSubmit = comment.trim().length > 0 && !submitting;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/feedback", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          eventType,
          reason:
            eventType === "contact_us"
              ? "Contact Us"
              : eventType === "bug_report"
                ? "Bug Report"
                : "Feature Request",
          comment: comment.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not send feedback right now.");
      }
      setComment("");
      onSubmitted?.(eventType);
      onClose?.();
    } catch (err) {
      setError(err.message || "Could not send feedback right now.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="pp-modal-backdrop glass-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pp-feedback-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose?.();
      }}
    >
      <div className="pp-modal pp-glass pp-delete-acct-modal glass-modal glass-modal-anim">
        <div className="pp-modal-header">
          <div className="pp-modal-title-row">
            <h2 id="pp-feedback-title" className="pp-modal-title">
              Contact Us &amp; Feedback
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
            Anonymous &amp; DPDP-safe — no email or account ID is attached.
          </p>

          <div className="pp-drawer-bands" role="group" aria-label="Feedback type">
            <button
              type="button"
              disabled={submitting}
              className={`pp-view-pill${eventType === "contact_us" ? " is-active" : ""}`}
              onClick={() => setEventType("contact_us")}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <Mail size={13} aria-hidden="true" />
              <span>Contact</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              className={`pp-view-pill${eventType === "bug_report" ? " is-active" : ""}`}
              onClick={() => setEventType("bug_report")}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <Bug size={13} aria-hidden="true" />
              <span>Bug Report</span>
            </button>
            <button
              type="button"
              disabled={submitting}
              className={`pp-view-pill${eventType === "feature_request" ? " is-active" : ""}`}
              onClick={() => setEventType("feature_request")}
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <Lightbulb size={13} aria-hidden="true" />
              <span>Feature Request</span>
            </button>
          </div>

          <label className="pp-field">
            <span className="pp-label">
              {eventType === "contact_us"
                ? "How can we help?"
                : eventType === "bug_report"
                  ? "What happened?"
                  : "What should we build next?"}
            </span>
            <textarea
              className="pp-input"
              rows={4}
              maxLength={500}
              autoFocus
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={
                eventType === "contact_us"
                  ? "Write your message (include your email if you want a reply)..."
                  : eventType === "bug_report"
                    ? "Describe the issue and where you saw it (max 500 chars)..."
                    : "Describe the feature or workflow improvement (max 500 chars)..."
              }
              disabled={submitting}
              style={{ resize: "vertical", minHeight: 92 }}
            />
          </label>

          <a
            href={`mailto:${LEGAL.supportEmail}?subject=${encodeURIComponent("GritReach Support")}`}
            className="pp-btn-ghost pp-btn-sm"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              textDecoration: "none",
              width: "100%",
            }}
          >
            <Mail size={13} aria-hidden="true" />
            <span>Or email {LEGAL.supportEmail} directly</span>
          </a>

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
              Cancel
            </button>
            <button
              type="submit"
              className="pp-btn-primary pp-btn-sm"
              disabled={!canSubmit}
            >
              <Send size={13} aria-hidden="true" />
              <span>{submitting ? "Sending..." : "Send Feedback"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
