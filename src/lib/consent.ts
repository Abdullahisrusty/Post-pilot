/**
 * Cookie / storage consent state.
 *
 * Categories:
 *  - essential: login session cookie, saved preferences, editor autosave.
 *    Always on (needed for the service to work).
 *  - embeds: third-party embedded content (YouTube previews in Clip Video).
 *    Off until the user allows it.
 *
 * The app currently uses NO analytics or advertising cookies. If you add any,
 * add a new category here and keep it off by default.
 */
export interface CookieConsent {
  essential: true;
  embeds: boolean;
  decidedAt: string;
  version: number;
}

export const COOKIE_CONSENT_KEY = "pp_cookie_consent_v1";
export const COOKIE_CONSENT_VERSION = 1;
export const OPEN_COOKIE_SETTINGS_EVENT = "pp:open-cookie-settings";
export const COOKIE_CONSENT_CHANGED_EVENT = "pp:cookie-consent-changed";

export function getCookieConsent(): CookieConsent | null {
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.version !== COOKIE_CONSENT_VERSION) return null;
    return parsed as CookieConsent;
  } catch {
    return null;
  }
}

export function saveCookieConsent(embeds: boolean): CookieConsent {
  const consent: CookieConsent = {
    essential: true,
    embeds,
    decidedAt: new Date().toISOString(),
    version: COOKIE_CONSENT_VERSION,
  };
  try {
    localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(consent));
  } catch {
    // Storage blocked (private mode); consent applies for this page view only.
  }
  window.dispatchEvent(new CustomEvent(COOKIE_CONSENT_CHANGED_EVENT, { detail: consent }));
  return consent;
}

export function openCookieSettings(): void {
  window.dispatchEvent(new Event(OPEN_COOKIE_SETTINGS_EVENT));
}
