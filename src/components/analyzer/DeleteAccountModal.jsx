import { useState } from "react";
import { AlertTriangle, Trash2, X } from "lucide-react";
import { useBodyScrollLock } from "../../lib/useBodyScrollLock";

const DELETE_REASONS = [
  "Too complex",
  "Missing a feature",
  "Found another tool",
  "Too expensive",
  "Just testing",
  "Other",
];

/**
 * Calm Right-to-Erasure confirmation modal wired to DELETE /api/account.
 */
export default function DeleteAccountModal({ isOpen, authUser, onDeleted, onClose }) {
  const [confirmInput, setConfirmInput] = useState("");
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  useBodyScrollLock(Boolean(isOpen && authUser));

  if (!isOpen || !authUser) return null;

  const canSubmit = confirmInput.trim() === "DELETE" && !deleting;

  async function handleDelete(e) {
    e.preventDefault();
    if (!canSubmit) return;
    setDeleting(true);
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
            eventType: "account_delete",
            reason: trimmedReason,
            comment: trimmedComment,
          }),
        }).catch(() => {});
      }

      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "DELETE" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not delete account right now.");
      }
      setConfirmInput("");
      setReason("");
      setComment("");
      await onDeleted?.();
    } catch (err) {
      setError(err.message || "Account deletion failed.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div
      className="pp-modal-backdrop glass-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pp-delete-acct-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !deleting) onClose?.();
      }}
    >
      <div className="pp-modal pp-glass pp-delete-acct-modal glass-modal glass-modal-anim">
        <div className="pp-modal-header">
          <div className="pp-modal-title-row">
            <AlertTriangle size={17} aria-hidden="true" />
            <h2 id="pp-delete-acct-title" className="pp-modal-title">
              Delete My Account
            </h2>
          </div>
          <button
            type="button"
            className="pp-icon-btn"
            disabled={deleting}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={14} />
          </button>
        </div>

        <form onSubmit={handleDelete} className="pp-delete-acct-form">
          <p className="pp-modal-desc">
            This permanently deletes your GritReach cloud account (<strong>{authUser.email}</strong>).
          </p>

          <ul className="pp-delete-acct-list">
            <li>
              <strong>Erased immediately:</strong> Your profile, synced video projects, idea history,
              AI usage records, active sessions, and stored YouTube/Instagram/Facebook OAuth tokens
              (with best-effort upstream revocation).
            </li>
            <li>
              <strong>Stays only on this device:</strong> Any video files saved to your computer or
              browser drafts we clear alongside sign-out. One non-identifying hashed deletion record
              is kept in security logs for legal compliance (zero name, email, or tokens).
            </li>
          </ul>

          <div className="pp-field" style={{ gap: 8 }}>
            <span className="pp-label">Before you go — why are you leaving? (Optional)</span>
            <div className="pp-drawer-bands" style={{ flexWrap: "wrap" }}>
              {DELETE_REASONS.map((item) => {
                const active = reason === item;
                return (
                  <button
                    key={item}
                    type="button"
                    disabled={deleting}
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
              placeholder="Anything we could improve? (optional, anonymous)"
              disabled={deleting}
              style={{ resize: "vertical", minHeight: 58 }}
            />
          </div>

          <label className="pp-field">
            <span className="pp-label">Type DELETE to confirm</span>
            <input
              type="text"
              className="pp-input"
              autoFocus
              value={confirmInput}
              onChange={(e) => setConfirmInput(e.target.value)}
              placeholder="DELETE"
              disabled={deleting}
            />
          </label>

          {error && (
            <div className="pp-error" role="alert">
              <span>{error}</span>
            </div>
          )}

          <div className="pp-delete-acct-actions">
            <button
              type="button"
              className="pp-btn-ghost pp-btn-sm"
              disabled={deleting}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="pp-btn-danger pp-btn-sm"
              disabled={!canSubmit}
            >
              <Trash2 size={13} aria-hidden="true" />
              <span>{deleting ? "Deleting..." : "Permanently Delete Account"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
