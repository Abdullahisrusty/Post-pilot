import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Eye, EyeOff, Loader2, Mail, X } from "lucide-react";
import BrandLogo from "../ui/BrandLogo";
import { clearClientQueryCache } from "../../lib/queryCache";
import { useBodyScrollLock } from "../../lib/useBodyScrollLock";

/**
 * Minimal cylindrical bottom-sheet sign-in modal with tinted glass & blurred backdrop.
 */
export default function AuthModal({
  isOpen,
  reason = "",
  initialResetToken = "",
  seedWorkspace,
  onAuthSuccess,
  onClose,
}) {
  const [mode, setMode] = useState("login"); // 'login' | 'register'
  const [step, setStep] = useState(initialResetToken ? "reset" : "providers"); // 'providers' | 'gmail' | 'forgot' | 'reset'
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetToken, setResetToken] = useState(initialResetToken);
  const [showPassword, setShowPassword] = useState(false);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleRedirecting, setGoogleRedirecting] = useState(false);
  const [githubEnabled, setGithubEnabled] = useState(false);
  const [error, setError] = useState("");
  const [statusMessage, setStatusMessage] = useState("");
  const emailInputRef = useRef(null);

  useBodyScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return undefined;
    setResetToken(initialResetToken || "");
    setStep(initialResetToken ? "reset" : "providers");
    setError("");
    setStatusMessage("");
    setGoogleRedirecting(false);
    setPassword("");
    setConfirmPassword("");
    setConsentAccepted(false);

    let cancelled = false;
    fetch("/api/health", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.capabilities) {
          setGithubEnabled(Boolean(data.capabilities.githubOAuth));
        }
      })
      .catch(() => {});

    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, initialResetToken, onClose]);

  useEffect(() => {
    if (!isOpen || (step !== "gmail" && step !== "forgot")) return undefined;
    const t = window.setTimeout(() => emailInputRef.current?.focus(), 80);
    return () => window.clearTimeout(t);
  }, [isOpen, step]);

  if (!isOpen) return null;

  function handleGoogleSignIn() {
    if (googleRedirecting) return;
    setGoogleRedirecting(true);
    setError("");
    setStatusMessage("");
    window.location.assign("/api/oauth/connect?platform=google_auth");
  }

  function handleGithubSignIn() {
    if (!githubEnabled) return;
    window.location.assign("/api/oauth/connect?platform=github_auth");
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setStatusMessage("");
    if (!email.trim() || password.length < 6) {
      setError("Enter a valid email and password (6+ chars).");
      return;
    }
    if (!consentAccepted) {
      setError("Please accept the Terms & Privacy Policy.");
      return;
    }

    setLoading(true);
    try {
      const derivedName = email.trim().split("@")[0];
      const res = await fetch("/api/auth", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: mode,
          name: mode === "register" ? derivedName : undefined,
          email: email.trim(),
          password,
          seedWorkspace: mode === "register" ? seedWorkspace : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Authentication failed.");
      }
      onAuthSuccess(data.user, mode === "register");
      onClose();
    } catch (err) {
      setError(err.message || "Could not sign in.");
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotSubmit(e) {
    e.preventDefault();
    setError("");
    setStatusMessage("");
    if (!email.trim() || !email.includes("@")) {
      setError("Enter a valid email address.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Could not process reset request.");
      }
      setStatusMessage(
        data.message || "If an account exists for that email, we sent a password reset link."
      );
    } catch (err) {
      setError(err.message || "Could not send reset email.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResetSubmit(e) {
    e.preventDefault();
    setError("");
    setStatusMessage("");
    if (password.length < 6) {
      setError("Use at least 6 characters for your new password.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: resetToken, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "This reset link is invalid or has expired.");
      }
      if (window.location.search.includes("reset_token")) {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete("reset_token");
        window.history.replaceState({}, "", cleanUrl.pathname + cleanUrl.search);
      }
      setPassword("");
      setConfirmPassword("");
      setResetToken("");
      clearClientQueryCache();
      setMode("login");
      setStep("gmail");
      setStatusMessage(data.message || "Password updated. Sign in with your new password.");
    } catch (err) {
      setError(err.message || "Could not reset password.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="pp-cyl-backdrop glass-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pp-auth-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pp-cyl-modal glass-modal glass-modal-anim">
        <div className="pp-cyl-specular" aria-hidden="true" />

        <div className="pp-cyl-header">
          <div className="pp-cyl-title-row">
            {step !== "providers" && (
              <button
                type="button"
                className="pp-cyl-icon-btn"
                onClick={() => {
                  setStep(step === "forgot" ? "gmail" : "providers");
                  setError("");
                  setStatusMessage("");
                }}
                aria-label="Back"
              >
                <ArrowLeft size={14} />
              </button>
            )}
            <h2 id="pp-auth-modal-title" className="pp-cyl-title">
              {step === "gmail" ? (
                "Continue with Email"
              ) : step === "forgot" ? (
                "Reset Password"
              ) : step === "reset" ? (
                "Choose New Password"
              ) : (
                <BrandLogo variant="full" size={16} />
              )}
            </h2>
          </div>

          <button
            type="button"
            className="pp-cyl-icon-btn"
            onClick={onClose}
            aria-label="Close"
          >
            <X size={14} />
          </button>
        </div>

        {reason && step === "providers" && (
          <div className="pp-cyl-notice" role="status" style={{ marginBottom: 10 }}>
            <span>{reason}</span>
          </div>
        )}

        {step === "providers" && (
          <div className="pp-cyl-providers">
            <button
              type="button"
              className="pp-cyl-provider-btn"
              disabled={googleRedirecting}
              onClick={handleGoogleSignIn}
            >
              {googleRedirecting ? (
                <Loader2 size={16} className="pp-spin" aria-hidden="true" />
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M12 10.2v3.9h5.4c-.24 1.26-.97 2.33-2.06 3.04l3.33 2.58c1.94-1.79 3.06-4.43 3.06-7.55 0-.72-.06-1.41-.19-2.07H12z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 22c2.76 0 5.08-.91 6.77-2.48l-3.33-2.58c-.92.62-2.1.99-3.44.99-2.64 0-4.88-1.78-5.68-4.18H2.89v2.66A10 10 0 0 0 12 22z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M6.32 13.75a5.98 5.98 0 0 1 0-3.5V7.59H2.89a10 10 0 0 0 0 9.82l3.43-2.66z"
                  />
                  <path
                    fill="#4285F4"
                    d="M12 6.07c1.5 0 2.84.52 3.9 1.53l2.92-2.92C17.07 2.99 14.76 2 12 2A10 10 0 0 0 2.89 7.59l3.43 2.66c.8-2.4 3.04-4.18 5.68-4.18z"
                  />
                </svg>
              )}
              <span>{googleRedirecting ? "Redirecting to Google..." : "Continue with Google"}</span>
            </button>

            {githubEnabled && (
              <button
                type="button"
                className="pp-cyl-provider-btn"
                onClick={handleGithubSignIn}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M12 .5A11.5 11.5 0 0 0 .5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.58.23 2.75.11 3.04.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12 11.5 11.5 0 0 0 12 .5z" />
                </svg>
                <span>Continue with GitHub</span>
              </button>
            )}

            <button
              type="button"
              className="pp-cyl-provider-btn is-primary"
              onClick={() => {
                setStatusMessage("");
                setError("");
                setStep("gmail");
              }}
            >
              <Mail size={16} aria-hidden="true" />
              <span>Continue with Email</span>
            </button>
          </div>
        )}

        {step === "gmail" && (
          <form className="pp-cyl-form" onSubmit={handleSubmit}>
            {statusMessage && (
              <div className="pp-cyl-notice" role="status">
                <span>{statusMessage}</span>
              </div>
            )}

            <div className="pp-cyl-field">
              <label htmlFor="pp-auth-email">Email</label>
              <input
                ref={emailInputRef}
                id="pp-auth-email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="pp-cyl-field">
              <label htmlFor="pp-auth-password">
                {mode === "register" ? "Create password" : "Password"}
              </label>
              <div className="pp-cyl-pass-wrap">
                <input
                  id="pp-auth-password"
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••"
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  className="pp-cyl-eye-btn"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
              </div>
              {mode === "login" && (
                <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
                  <button
                    type="button"
                    className="pp-cyl-forgot-link"
                    onClick={() => {
                      setError("");
                      setStatusMessage("");
                      setStep("forgot");
                    }}
                  >
                    Forgot password?
                  </button>
                </div>
              )}
            </div>

            <label className="pp-cyl-consent">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                required
              />
              <span>
                I agree to the{" "}
                <a href="/terms" target="_blank" rel="noopener noreferrer">
                  Terms
                </a>{" "}
                &amp;{" "}
                <a href="/privacy" target="_blank" rel="noopener noreferrer">
                  Privacy Policy
                </a>
                .
              </span>
            </label>

            {error && <div className="pp-cyl-error">{error}</div>}

            <button type="submit" className="pp-cyl-submit" disabled={loading}>
              {loading ? (
                <Loader2 size={15} className="pp-spin" />
              ) : (
                <ArrowRight size={15} />
              )}
              <span>{mode === "register" ? "Create Account" : "Sign In"}</span>
            </button>

            <p className="pp-cyl-switch">
              {mode === "register" ? (
                <>
                  Already have an account?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setMode("login");
                      setError("");
                    }}
                  >
                    Sign in
                  </button>
                </>
              ) : (
                <>
                  New here?{" "}
                  <button
                    type="button"
                    onClick={() => {
                      setMode("register");
                      setError("");
                    }}
                  >
                    Create account
                  </button>
                </>
              )}
            </p>
          </form>
        )}

        {step === "forgot" && (
          <form className="pp-cyl-form" onSubmit={handleForgotSubmit}>
            <p style={{ fontSize: 12, color: "rgba(255,255,255,0.78)", margin: 0 }}>
              Enter your account email and we will send a 60-minute reset link.
            </p>
            <div className="pp-cyl-field">
              <label htmlFor="pp-auth-forgot-email">Email</label>
              <input
                ref={emailInputRef}
                id="pp-auth-forgot-email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            {statusMessage && (
              <div className="pp-cyl-notice" role="status">
                <span>{statusMessage}</span>
              </div>
            )}
            {error && <div className="pp-cyl-error">{error}</div>}

            <button type="submit" className="pp-cyl-submit" disabled={loading}>
              {loading ? <Loader2 size={15} className="pp-spin" /> : <Mail size={15} />}
              <span>{loading ? "Sending..." : "Send Reset Link"}</span>
            </button>
          </form>
        )}

        {step === "reset" && (
          <form className="pp-cyl-form" onSubmit={handleResetSubmit}>
            <div className="pp-cyl-field">
              <label htmlFor="pp-auth-reset-pass">New Password (min 6 chars)</label>
              <input
                id="pp-auth-reset-pass"
                type="password"
                placeholder="••••••••"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <div className="pp-cyl-field">
              <label htmlFor="pp-auth-reset-confirm">Confirm Password</label>
              <input
                id="pp-auth-reset-confirm"
                type="password"
                placeholder="••••••••"
                minLength={6}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>
            {error && <div className="pp-cyl-error">{error}</div>}
            <button type="submit" className="pp-cyl-submit" disabled={loading}>
              {loading ? <Loader2 size={15} className="pp-spin" /> : <ArrowRight size={15} />}
              <span>{loading ? "Updating..." : "Update Password"}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
