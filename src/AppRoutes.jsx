import { Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import CookieConsent from "./components/CookieConsent";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import { BRAND_NAME } from "./config/brand";
import { lazyWithRetry } from "./lib/lazyWithRetry.js";
import GetStarted from "./pages/GetStarted";

const Analyzer = lazyWithRetry(() => import("./Analyzer.jsx"));
const LegalPage = lazyWithRetry(() => import("./pages/LegalPage"));
const PricingPage = lazyWithRetry(() => import("./pages/PricingPage"));

function PageFallback() {
  return (
    <div
      style={{
        minHeight: "100dvh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#0c0d0f",
        color: "#9ca3af",
        fontFamily: "Inter, -apple-system, BlinkMacSystemFont, sans-serif",
        fontSize: 13,
      }}
    >
      Loading {BRAND_NAME}…
    </div>
  );
}

export default function AppRoutes() {
  return (
    <ErrorBoundary label="GritReach" isRoot>
      <BrowserRouter>
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/" element={<GetStarted />} />
            <Route path="/get-started" element={<GetStarted />} />
            <Route path="/reset-password" element={<GetStarted />} />
            <Route path="/studio" element={<Analyzer />} />
            <Route path="/onboarding" element={<Analyzer />} />
            <Route path="/pricing" element={<PricingPage />} />
            <Route path="/privacy" element={<LegalPage kind="privacy" />} />
            <Route path="/terms" element={<LegalPage kind="terms" />} />
            <Route path="/refund-policy" element={<LegalPage kind="refund" />} />
            <Route path="/grievance" element={<LegalPage kind="grievance" />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
        <CookieConsent />
      </BrowserRouter>
    </ErrorBoundary>
  );
}
