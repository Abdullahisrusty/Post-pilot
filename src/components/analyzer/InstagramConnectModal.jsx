import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { normalizeInstagramHandle } from "./videoUtils.js";
import { useLiquidGlass } from "./useLiquidGlass.js";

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
      className="pp-modal-backdrop glass-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pp-ig-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={ref}
        {...glassProps}
        className="pp-modal pp-glass glass-modal glass-modal-anim"
        style={{ maxWidth: 350, padding: "20px 20px 22px" }}
      >
        <div className="pp-modal-header" style={{ marginBottom: 14 }}>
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
              Instagram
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

        <form onSubmit={handleSubmit} className="pp-modal-form" style={{ gap: 10 }}>
          <a
            href="/api/oauth/connect?platform=instagram"
            className="pp-btn-primary"
            style={{ width: "100%", justifyContent: "center", textDecoration: "none" }}
          >
            <span>Connect with Instagram OAuth</span>
          </a>

          <input
            id="pp-ig-handle"
            type="text"
            className="pp-input"
            aria-label="Instagram username"
            value={rawInput}
            onChange={(e) => {
              setRawInput(e.target.value);
              setFormError("");
            }}
            placeholder="@username"
            autoFocus
          />

          <button
            type="submit"
            className="pp-btn-ghost"
            style={{ width: "100%", justifyContent: "center" }}
          >
            {profile?.handle ? "Update Username" : "Save Username"}
          </button>

          {profile?.handle && (
            <button
              type="button"
              className="pp-mini-link-btn"
              style={{ alignSelf: "center" }}
              onClick={() => {
                onUnlink();
                onClose();
              }}
            >
              Unlink
            </button>
          )}

          {formError && <p className="pp-modal-error">{formError}</p>}
        </form>
      </div>
    </div>
  );
}
