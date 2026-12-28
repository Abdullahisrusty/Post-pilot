import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { normalizeInstagramHandle } from "./videoUtils.js";
import { useLiquidGlass } from "./useLiquidGlass.js";
import ConsentCheckbox from "../ConsentCheckbox.jsx";

/**
 * Minimal iOS-26-glass modal to link the creator's Instagram handle and account type.
 */
export default function InstagramConnectModal({
  isOpen,
  profile,
  onSave,
  onUnlink,
  onClose,
}) {
  const [rawInput, setRawInput] = useState(profile?.handle ? `@${profile.handle}` : "");
  const [accountType, setAccountType] = useState(profile?.accountType || "creator");
  const [formError, setFormError] = useState("");
  const { ref, glassProps } = useLiquidGlass(0.35);

  useEffect(() => {
    if (isOpen) {
      setRawInput(profile?.handle ? `@${profile.handle}` : "");
      setAccountType(profile?.accountType || "creator");
      setFormError("");
    }
  }, [isOpen, profile]);

  useEffect(() => {
    if (!isOpen) return undefined;
    function onKeyDown(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  function handleSubmit(e) {
    e.preventDefault();
    const handle = normalizeInstagramHandle(rawInput);
    if (!handle) {
      setFormError("Enter a valid Instagram @handle or profile URL.");
      return;
    }
    onSave({ handle, accountType });
    onClose();
  }

  return (
    <div
      className="pp-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pp-ig-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={ref} {...glassProps} className="pp-modal pp-glass">
        <div className="pp-modal-header">
          <div className="pp-modal-title-row">
            <span className="pp-ig-icon-badge" aria-hidden="true">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                <rect
                  x="3"
                  y="3"
                  width="18"
                  height="18"
                  rx="5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                />
                <circle cx="12" cy="12" r="4" stroke="currentColor" strokeWidth="1.8" />
                <circle cx="17.25" cy="6.75" r="1.1" fill="currentColor" />
              </svg>
            </span>
            <h2 id="pp-ig-modal-title" className="pp-modal-title">
              {profile?.handle ? "Instagram Account Linked" : "Link Instagram"}
            </h2>
          </div>
          <button
            type="button"
            className="pp-icon-btn"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X size={15} />
          </button>
        </div>

        <p className="pp-modal-desc">
          Attach your Instagram handle and account type so Post Pilot tailors audio licensing and
          feedback to your profile. Saved locally in your browser.
        </p>

        <form onSubmit={handleSubmit} className="pp-modal-form">
          <div className="pp-field">
            <label htmlFor="pp-ig-handle" className="pp-label">
              Instagram handle or profile URL
            </label>
            <input
              id="pp-ig-handle"
              type="text"
              className="pp-input"
              value={rawInput}
              onChange={(e) => {
                setRawInput(e.target.value);
                setFormError("");
              }}
              placeholder="@yourhandle or instagram.com/yourhandle"
              autoFocus
            />
          </div>

          <div className="pp-field">
            <span className="pp-label">Account type</span>
            <div className="pp-segmented-2" role="group" aria-label="Instagram account type">
              {[
                { id: "creator", label: "Creator / Personal" },
                { id: "business", label: "Business" },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={accountType === opt.id}
                  className={`pp-view-pill${accountType === opt.id ? " is-active" : ""}`}
                  onClick={() => setAccountType(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {formError && <p className="pp-modal-error">{formError}</p>}

          <ConsentCheckbox id="pp-ig-link-consent">
            I consent to saving my Instagram handle locally in this browser for tailored feedback.
          </ConsentCheckbox>

          <div className="pp-modal-actions">
            {profile?.handle ? (
              <button
                type="button"
                className="pp-btn-ghost"
                onClick={() => {
                  onUnlink();
                  onClose();
                }}
              >
                Unlink
              </button>
            ) : (
              <span />
            )}

            <div className="pp-modal-actions-right">
              <button type="button" className="pp-btn-ghost" onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="pp-btn-primary">
                {profile?.handle ? "Update Link" : "Link Account"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
