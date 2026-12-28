import { Suspense, lazy } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import CookieConsent from "./components/CookieConsent";
import ErrorBoundary from "./components/ErrorBoundary.jsx";
import { BRAND_NAME } from "./config/brand";

const Analyzer = lazy(() => import("./Analyzer.jsx"));
const GetStarted = lazy(() => import("./pages/GetStarted"));
const LegalPage = lazy(() => import("./pages/LegalPage"));

function PageFallback() {
  return (
    <div
      style={{
        minHeight: "100svh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "#f4f2ec",
        color: "#64748b",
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
    <ErrorBoundary label="Post Pilot">
      <BrowserRouter>
        <Suspense fallback={<PageFallback />}>
          <Routes>
            <Route path="/" element={<GetStarted />} />
            <Route path="/get-started" element={<GetStarted />} />
            <Route path="/reset-password" element={<GetStarted />} />
            <Route path="/studio" element={<Analyzer />} />
            <Route path="/onboarding" element={<Analyzer />} />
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
