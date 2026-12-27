import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  X,
} from "lucide-react";
import { BRAND_NAME } from "../config/brand";

export type AuthMode = "login" | "signup";

export interface AuthenticatedUser {
  id?: string;
  name?: string;
  email: string;
}

interface AuthModalProps {
  isOpen: boolean;
  initialMode: AuthMode;
  onClose: () => void;
  onSuccess: (user: AuthenticatedUser, mode: AuthMode) => void;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function AuthModal({
  isOpen,
  initialMode,
  onClose,
  onSuccess,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [step, setStep] = useState<"providers" | "gmail">("providers");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [touched, setTouched] = useState<{
    email?: boolean;
    password?: boolean;
    consent?: boolean;
  }>({});
  const [submitError, setSubmitError] = useState("");
  const [providerNotice, setProviderNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [googleRedirecting, setGoogleRedirecting] = useState(false);

  const titleId = useId();
  const emailInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setStep("providers");
      setConsentAccepted(false);
      setSubmitError("");
      setProviderNotice("");
      setGoogleRedirecting(false);
      setTouched({});
    }
  }, [isOpen, initialMode]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || step !== "gmail") return undefined;
    const timer = window.setTimeout(() => {
      emailInputRef.current?.focus();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [isOpen, step]);

  const trimmedEmail = email.trim();
  const emailError =
    touched.email && !trimmedEmail
      ? "Gmail address is required."
      : touched.email && !EMAIL_PATTERN.test(trimmedEmail)
        ? "Enter a valid Gmail address (e.g. you@gmail.com)."
        : "";

  const passwordError =
    touched.password && !password
      ? "Password is required."
      : touched.password && password.length < 6
        ? "Use at least 6 characters."
        : "";

  const consentError =
    touched.consent && !consentAccepted
      ? "Please accept the Terms & Privacy Policy."
      : "";

  const handleGoogleSignIn = () => {
    if (googleRedirecting) return;
    setGoogleRedirecting(true);
    setSubmitError("");
    setProviderNotice("");
    window.location.assign("/api/oauth/connect?platform=google_auth");
  };

  const handleProviderClick = (provider: "YouTube" | "GitHub") => {
    setSubmitError("");
    if (provider === "YouTube") {
      setProviderNotice(
        "Sign in with Google or Gmail first, then link your YouTube channel in 1 click under Accounts."
      );
      return;
    }
    setProviderNotice(
      `GitHub sign-in is not configured yet. Continue with Google or Gmail below.`
    );
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setTouched({ email: true, password: true, consent: true });
    setSubmitError("");
    setProviderNotice("");

    if (!trimmedEmail || !EMAIL_PATTERN.test(trimmedEmail)) return;
    if (!password || password.length < 6) return;
    if (!consentAccepted) return;

    setSubmitting(true);
    try {
      const derivedName = trimmedEmail.split("@")[0];
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: mode === "signup" ? "register" : "login",
          name: mode === "signup" ? derivedName : undefined,
          email: trimmedEmail,
          password,
        }),
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(
          payload?.error ||
            (mode === "signup"
              ? "Unable to create account right now."
              : "Invalid Gmail or password.")
        );
      }

      const authenticatedUser: AuthenticatedUser = payload?.user ?? {
        email: trimmedEmail,
        name: derivedName,
      };

      onSuccess(authenticatedUser, mode);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : "Could not complete request."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="auth-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/22 px-4 pb-6 backdrop-blur-md sm:items-center sm:pb-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            key="auth-dialog"
            initial={{ opacity: 0, y: 72, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 64, scale: 0.97 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="relative w-full max-w-[350px] overflow-hidden rounded-[38px] border border-white/32 bg-[#181A1F]/44 p-6 text-white shadow-[0_24px_64px_-12px_rgba(0,0,0,0.42)] backdrop-blur-2xl backdrop-saturate-150"
          >
            {/* Subtle top glass specular highlight */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/55 to-transparent"
            />

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {step === "gmail" && (
                  <button
                    type="button"
                    onClick={() => {
                      setStep("providers");
                      setSubmitError("");
                      setProviderNotice("");
                    }}
                    aria-label="Back to sign-in options"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white/85 transition hover:bg-white/20 hover:text-white"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                )}
                <div>
                  <h2
                    id={titleId}
                    className="text-base font-semibold tracking-tight text-white"
                  >
                    {step === "gmail"
                      ? "Continue with Gmail"
                      : BRAND_NAME}
                  </h2>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white/80 transition hover:bg-white/20 hover:text-white focus-visible:ring-2 focus-visible:ring-white/50 focus-visible:outline-none"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {step === "providers" ? (
              <div className="mt-5 space-y-2.5">
                <button
                  type="button"
                  disabled={googleRedirecting}
                  onClick={handleGoogleSignIn}
                  className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-white/25 bg-white/12 px-4 py-2.5 text-xs font-semibold text-white transition hover:border-white/40 hover:bg-white/20 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65"
                >
                  {googleRedirecting ? (
                    <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
                  ) : (
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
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

                <button
                  type="button"
                  onClick={() => handleProviderClick("YouTube")}
                  className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-white/25 bg-white/12 px-4 py-2.5 text-xs font-semibold text-white transition hover:border-white/40 hover:bg-white/20 active:scale-[0.99]"
                >
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#FF0000"
                      d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2 31.4 31.4 0 0 0 0 12a31.4 31.4 0 0 0 .5 5.8 3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1A31.4 31.4 0 0 0 24 12a31.4 31.4 0 0 0-.5-5.8z"
                    />
                    <path fill="#FFFFFF" d="M9.6 15.6V8.4L15.8 12l-6.2 3.6z" />
                  </svg>
                  <span>Continue with YouTube</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleProviderClick("GitHub")}
                  className="flex w-full items-center justify-center gap-2.5 rounded-2xl border border-white/25 bg-white/12 px-4 py-2.5 text-xs font-semibold text-white transition hover:border-white/40 hover:bg-white/20 active:scale-[0.99]"
                >
                  <svg className="h-4 w-4 shrink-0 fill-white" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 .5A11.5 11.5 0 0 0 .5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.04 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.58.23 2.75.11 3.04.74.81 1.19 1.83 1.19 3.09 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12 11.5 11.5 0 0 0 12 .5z" />
                  </svg>
                  <span>Continue with GitHub</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setProviderNotice("");
                    setSubmitError("");
                    setStep("gmail");
                  }}
                  className="flex w-full items-center justify-center gap-2.5 rounded-2xl bg-[#F4F3EF] px-4 py-2.5 text-xs font-bold text-[#111318] shadow-sm transition hover:bg-white active:scale-[0.99]"
                >
                  <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Continue with Gmail</span>
                </button>

                {providerNotice && (
                  <div
                    role="status"
                    className="mt-2 rounded-2xl border border-white/20 bg-white/10 px-3 py-2 text-[11.5px] leading-relaxed text-white/90"
                  >
                    <p>{providerNotice}</p>
                    <button
                      type="button"
                      onClick={() => {
                        setProviderNotice("");
                        setStep("gmail");
                      }}
                      className="mt-1 font-semibold text-white underline underline-offset-2"
                    >
                      Open Gmail sign-in →
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-3">
                <div>
                  <label
                    htmlFor="pp-landing-email"
                    className="block text-xs font-medium text-white/85"
                  >
                    Gmail
                  </label>
                  <input
                    ref={emailInputRef}
                    id="pp-landing-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (submitError) setSubmitError("");
                    }}
                    onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
                    aria-invalid={Boolean(emailError)}
                    placeholder="you@gmail.com"
                    className={`mt-1 w-full rounded-2xl border bg-white/12 px-3.5 py-2.5 text-sm text-white placeholder-white/50 transition focus:bg-white/18 focus:outline-none ${
                      emailError
                        ? "border-rose-300/80"
                        : "border-white/25 focus:border-white/55"
                    }`}
                  />
                  {emailError && (
                    <p role="alert" className="mt-1 text-xs text-rose-200">
                      {emailError}
                    </p>
                  )}
                </div>

                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="pp-landing-password"
                      className="block text-xs font-medium text-white/85"
                    >
                      {mode === "signup" ? "Create password" : "Password"}
                    </label>
                    <span className="font-mono text-[10px] text-white/60">
                      Min 6 chars
                    </span>
                  </div>
                  <div className="relative mt-1">
                    <input
                      id="pp-landing-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete={
                        mode === "signup" ? "new-password" : "current-password"
                      }
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (submitError) setSubmitError("");
                      }}
                      onBlur={() =>
                        setTouched((prev) => ({ ...prev, password: true }))
                      }
                      aria-invalid={Boolean(passwordError)}
                      placeholder="••••••••"
                      className={`w-full rounded-2xl border bg-white/12 py-2.5 pr-10 pl-3.5 text-sm text-white placeholder-white/50 transition focus:bg-white/18 focus:outline-none ${
                        passwordError
                          ? "border-rose-300/80"
                          : "border-white/25 focus:border-white/55"
                      }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute inset-y-0 right-2.5 inline-flex items-center px-1 text-white/70 hover:text-white"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  {passwordError && (
                    <p role="alert" className="mt-1 text-xs text-rose-200">
                      {passwordError}
                    </p>
                  )}
                </div>

                <div>
                  <label className="flex cursor-pointer items-start gap-2 rounded-2xl border border-white/18 bg-white/8 p-2.5 text-[11.5px] leading-relaxed text-white/85">
                    <input
                      type="checkbox"
                      checked={consentAccepted}
                      onChange={(e) => {
                        setConsentAccepted(e.target.checked);
                        setTouched((prev) => ({ ...prev, consent: true }));
                      }}
                      className="mt-0.5 shrink-0"
                      required
                    />
                    <span>
                      I agree to the{" "}
                      <a
                        href="/terms"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-white underline underline-offset-2"
                      >
                        Terms
                      </a>{" "}
                      and{" "}
                      <a
                        href="/privacy"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-white underline underline-offset-2"
                      >
                        Privacy Policy
                      </a>
                      .
                    </span>
                  </label>
                  {consentError && (
                    <p role="alert" className="mt-1 text-xs text-rose-200">
                      {consentError}
                    </p>
                  )}
                </div>

                {submitError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-2xl border border-rose-300/40 bg-rose-500/20 px-3 py-2 text-xs text-rose-100"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-200" />
                    <span>{submitError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-1 flex w-full items-center justify-center gap-2 rounded-full bg-[#F4F3EF] px-5 py-2.5 text-sm font-bold text-[#111318] shadow-md transition hover:bg-white active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>
                        {mode === "signup" ? "Creating account..." : "Signing in..."}
                      </span>
                    </>
                  ) : (
                    <>
                      <span>{mode === "signup" ? "Create Account" : "Sign In"}</span>
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </button>

                <p className="pt-1 text-center text-xs text-white/75">
                  {mode === "signup" ? (
                    <>
                      Already have an account?{" "}
                      <button
                        type="button"
                        onClick={() => {
                          setMode("login");
                          setSubmitError("");
                        }}
                        className="font-semibold text-white underline underline-offset-2"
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
                          setMode("signup");
                          setSubmitError("");
                        }}
                        className="font-semibold text-white underline underline-offset-2"
                      >
                        Create account
                      </button>
                    </>
                  )}
                </p>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
