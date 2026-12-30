import { useEffect, useState } from "react";
import { Cookie } from "lucide-react";
import {
  OPEN_COOKIE_SETTINGS_EVENT,
  getCookieConsent,
  saveCookieConsent,
} from "../lib/consent";

/**
 * Cookie & storage consent banner. Shown until the user chooses, and can be
 * reopened from the footer ("Cookie settings").
 */
export default function CookieConsent() {
  const [open, setOpen] = useState(() => {
    const p = typeof window !== "undefined" ? window.location.pathname : "";
    if (p === "/" || p === "/get-started") return false;
    return getCookieConsent() === null;
  });
  const [showDetails, setShowDetails] = useState(false);
  const [embeds, setEmbeds] = useState(() => getCookieConsent()?.embeds ?? false);

  useEffect(() => {
    const reopen = () => {
      setEmbeds(getCookieConsent()?.embeds ?? false);
      setShowDetails(true);
      setOpen(true);
    };
    window.addEventListener(OPEN_COOKIE_SETTINGS_EVENT, reopen);
    return () => window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, reopen);
  }, []);

  if (!open) return null;

  const decide = (allowEmbeds: boolean) => {
    saveCookieConsent(allowEmbeds);
    setOpen(false);
  };

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby="pp-cookie-title"
      className="pp-landing-root pp-editorial-sans glass-modal glass-modal-anim fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-[70] mx-auto max-w-[640px] rounded-2xl p-4 text-[#f3f4f6] sm:inset-x-auto sm:right-4 sm:left-4"
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/18 bg-white/8">
          <Cookie className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="pp-cookie-title" className="text-sm font-bold">
            Cookies &amp; storage
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-[#CBD5E1]">
            We use essential storage only: a login session cookie, your saved preferences,
            and editor autosave. We do not use analytics or advertising cookies. YouTube
            previews are blocked until you allow embedded content.{" "}
            <a href="/privacy#cookies" className="font-semibold text-white underline underline-offset-2">
              Learn more
            </a>
          </p>

          {showDetails && (
            <div className="mt-3 space-y-2">
              <label className="flex items-start gap-2.5 rounded-xl border border-white/12 bg-white/5 p-2.5 text-xs">
                <input type="checkbox" checked disabled className="mt-0.5" />
                <span>
                  <span className="font-semibold text-white">Essential (always on)</span>
                  <span className="block text-[#94A3B8]">
                    Session cookie, preferences, editor autosave. Needed for the app to work.
                  </span>
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-white/12 bg-white/5 p-2.5 text-xs">
                <input
                  type="checkbox"
                  checked={embeds}
                  onChange={(e) => setEmbeds(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  <span className="font-semibold text-white">Embedded content</span>
                  <span className="block text-[#94A3B8]">
                    YouTube video previews in Clip Video. YouTube (Google) may set its own
                    cookies when a preview loads.
                  </span>
                </span>
              </label>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {showDetails ? (
              <button
                type="button"
                onClick={() => decide(embeds)}
                className="min-h-[32px] rounded-full bg-[#f4f2ec] px-4 py-1.5 text-xs font-bold text-[#09090a] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Save choices
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => decide(true)}
                  className="min-h-[32px] rounded-full bg-[#f4f2ec] px-4 py-1.5 text-xs font-bold text-[#09090a] transition hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  Accept all
                </button>
                <button
                  type="button"
                  onClick={() => decide(false)}
                  className="min-h-[32px] rounded-full border border-white/20 bg-white/8 px-4 py-1.5 text-xs font-semibold text-[#f4f2ec] transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                >
                  Essential only
                </button>
                <button
                  type="button"
                  onClick={() => setShowDetails(true)}
                  className="min-h-[32px] px-2 py-1.5 text-xs font-semibold text-[#d4d4d8] underline underline-offset-2 transition hover:text-white focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
                >
                  Customize
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
