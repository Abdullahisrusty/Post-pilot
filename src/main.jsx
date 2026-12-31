import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./styles/mobile-glass.css";
import AppRoutes from "./AppRoutes.jsx";
import { triggerStaleChunkReload } from "./lib/lazyWithRetry.js";

if (typeof window !== "undefined") {
  document.documentElement.dataset.appBuild = "2026-12-31-b2";
  window.addEventListener("vite:preloadError", (event) => {
    if (triggerStaleChunkReload()) {
      event.preventDefault();
    }
  });
}

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <AppRoutes />
  </StrictMode>
);
