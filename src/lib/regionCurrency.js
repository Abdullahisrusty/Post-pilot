import { useEffect, useState } from "react";

const REGION_CACHE_KEY = "gritreach_region_currency_v1";

function fallbackCurrencyFromTimezone() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
    if (tz === "Asia/Kolkata" || tz === "Asia/Calcutta") return "INR";
  } catch {
    // Ignore Intl errors
  }
  return "USD";
}

/**
 * Auto-detects visitor currency via Cloudflare edge /api/region (CF-IPCountry)
 * with timezone fallback. Never exposes INR pricing to non-India visitors.
 */
export function useRegionCurrency() {
  const [currency, setCurrency] = useState(() => {
    try {
      const cached = sessionStorage.getItem(REGION_CACHE_KEY);
      if (cached === "INR" || cached === "USD") return cached;
    } catch {
      // Ignore storage errors
    }
    return fallbackCurrencyFromTimezone();
  });

  useEffect(() => {
    let cancelled = false;
    fetch("/api/region", { credentials: "same-origin" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data) return;
        const next = data.currency === "INR" ? "INR" : "USD";
        setCurrency(next);
        try {
          sessionStorage.setItem(REGION_CACHE_KEY, next);
        } catch {
          // Ignore storage errors
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return currency;
}

export function useIsMobileViewport(breakpoint = 768) {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== "undefined" ? window.innerWidth <= breakpoint : false
  );

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const mq = window.matchMedia(`(max-width: ${breakpoint}px)`);
    const sync = () => setIsMobile(mq.matches);
    sync();
    mq.addEventListener?.("change", sync);
    return () => mq.removeEventListener?.("change", sync);
  }, [breakpoint]);

  return isMobile;
}

export function getRegionalPlans(currency) {
  const isINR = currency === "INR";
  return {
    isINR,
    paymentMethods: isINR
      ? ["UPI", "Cards", "NetBanking"]
      : ["Cards", "Apple Pay", "PayPal"],
    plans: [
      {
        id: "free",
        name: "Free",
        badge: "Active",
        monthlyPrice: isINR ? "₹0" : "$0",
        annualPrice: isINR ? "₹0" : "$0",
        tagline: "1080p HD · Zero watermarks",
        features: [
          "1080p HD exports — zero watermarks",
          "5 live YouTube idea checks / day",
          "3 AI Auto-Edits / day · 10 min/mo captions",
          "1 connected platform · 3 publishes / mo",
        ],
        locked: false,
      },
      {
        id: "pro",
        name: "Pro",
        badge: "Most Popular",
        highlighted: true,
        monthlyPrice: isINR ? "₹499" : "$19",
        annualPrice: isINR ? "₹399" : "$14",
        tagline: "All 3 platforms · 4K exports",
        features: [
          "4K local exports — zero watermarks",
          "All 3 platforms (YT, IG & FB) · 30 publishes / mo",
          "100 idea checks / day · 150 AI Auto-Edits / day",
          "300 min/mo captions · 30 MP4 clips · 100 scripts",
        ],
        locked: true,
      },
      {
        id: "max",
        name: "Max",
        badge: "Unlimited",
        monthlyPrice: isINR ? "₹1,299" : "$49",
        annualPrice: isINR ? "₹999" : "$39",
        tagline: "Everything unlimited",
        features: [
          "Unlimited 4K exports & Flip-Publish (YT, IG & FB)",
          "Unlimited YouTube outlier checks & A/B testing",
          "Unlimited AI Auto-Edits, captions, clips & scripts",
          "Priority AI routing & early access to new tools",
        ],
        locked: true,
      },
    ],
  };
}
