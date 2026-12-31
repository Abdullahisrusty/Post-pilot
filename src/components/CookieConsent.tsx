import { useEffect, useState } from "react";
import { Cookie, ShieldCheck, X } from "lucide-react";
import {
  OPEN_COOKIE_SETTINGS_EVENT,
  getCookieConsent,
  saveCookieConsent,
} from "../lib/consent";
import { useBodyScrollLock } from "../lib/useBodyScrollLock";
import TermsModal from "./TermsModal";

/**
 * On-demand Liquid-Glass Cookie Settings modal.
 * Never auto-opens as a floating banner; opens only when the user clicks
 * "Cookie Settings" in the Get Started footer.
 */
export default function CookieConsent() {
  const [open, setOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [embeds, setEmbeds] = useState(() => getCookieConsent()?.embeds ?? false);

  useBodyScrollLock(open || privacyOpen);

  useEffect(() => {
    const reopen = () => {
      setEmbeds(getCookieConsent()?.embeds ?? false);
      setOpen(true);
    };
    window.addEventListener(OPEN_COOKIE_SETTINGS_EVENT, reopen);
    return () => window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, reopen);
  }, []);

  useEffect(() => {
    if (!open || privacyOpen) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, privacyOpen]);

  if (!open && !privacyOpen) return null;

  const decide = (allowEmbeds: boolean) => {
    saveCookieConsent(allowEmbeds);
    setPrivacyOpen(false);
    setOpen(false);
  };

  return (
    <>
      {open && (
        <div
          className="glass-backdrop fixed inset-0 z-[280] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pp-cookie-title"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="pp-landing-root pp-editorial-sans glass-modal glass-modal-anim relative max-h-[86dvh] w-full max-w-[420px] overflow-y-auto rounded-[24px] p-5 text-[#f3f4f6]">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/[0.06]">
                  <Cookie className="h-4 w-4 text-[#f3f4f6]" aria-hidden="true" />
                </span>
                <h2 id="pp-cookie-title" className="text-sm font-bold text-[#f3f4f6]">
                  Cookie Settings
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close cookie settings"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-white/[0.06] text-[#9ca3af] transition hover:text-[#f3f4f6]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-2.5 text-xs leading-relaxed text-[#9ca3af]">
              Essential storage keeps you signed in and saves drafts locally. No advertising or tracking cookies are used.
            </p>

            <div className="mt-3.5 space-y-2">
              <label className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-xs">
                <input type="checkbox" checked disabled className="mt-0.5" />
                <span>
                  <span className="font-semibold text-[#f3f4f6]">Essential (always on)</span>
                  <span className="block text-[#9ca3af]">
                    Session cookie, theme preferences, and local autosave.
                  </span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-xs">
                <input
                  type="checkbox"
                  checked={embeds}
                  onChange={(e) => setEmbeds(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-semibold text-[#f3f4f6]">Embedded previews</span>
                  <span className="block text-[#9ca3af]">
                    Allow YouTube video previews inside Clip Video.
                  </span>
                </span>
              </label>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setPrivacyOpen(true)}
                className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-white/16 bg-white/[0.06] px-3.5 text-xs font-semibold text-[#f3f4f6] transition hover:bg-white/[0.14]"
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Privacy Policy</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => decide(true)}
                  className="inline-flex min-h-[40px] items-center justify-center rounded-full border border-white/16 bg-white/[0.08] px-4 text-xs font-semibold text-[#f3f4f6] transition hover:bg-white/[0.14]"
                >
                  Accept all
                </button>
                <button
                  type="button"
                  onClick={() => decide(embeds)}
                  className="inline-flex min-h-[40px] items-center justify-center rounded-full bg-[#f3f4f6] px-4 text-xs font-bold text-[#0c0d0f] transition hover:bg-white"
                >
                  Save
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <TermsModal
        isOpen={privacyOpen}
        initialTab="privacy"
        onClose={() => setPrivacyOpen(false)}
      />
    </>
  );
}
