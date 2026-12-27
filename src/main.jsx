import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Analyzer from "./Analyzer.jsx";
import GetStarted from "./pages/GetStarted";
import LegalPage from "./pages/LegalPage";
import CookieConsent from "./components/CookieConsent";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<GetStarted />} />
        <Route path="/studio" element={<Analyzer />} />
        <Route path="/onboarding" element={<Analyzer />} />
        <Route path="/privacy" element={<LegalPage kind="privacy" />} />
        <Route path="/terms" element={<LegalPage kind="terms" />} />
        <Route path="/refund-policy" element={<LegalPage kind="refund" />} />
        <Route path="/grievance" element={<LegalPage kind="grievance" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <CookieConsent />
    </BrowserRouter>
  </StrictMode>
);
