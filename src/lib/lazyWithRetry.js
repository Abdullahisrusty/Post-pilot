import { lazy } from "react";

export const CHUNK_RELOAD_KEY = "gr_chunk_reload_v1";

export function isChunkLoadError(err) {
  const msg = String(err?.message || err || "");
  return /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk|ChunkLoadError|error loading dynamically imported module/i.test(
    msg
  );
}

/**
 * Forces a single clean reload when a stale HTML shell references chunk hashes
 * that were replaced by a newer deployment.
 */
export function triggerStaleChunkReload() {
  if (typeof window === "undefined") return false;
  try {
    const alreadyRetried = sessionStorage.getItem(CHUNK_RELOAD_KEY);
    if (alreadyRetried) return false;
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
    // Refresh the cached HTML document before reloading so we don't reuse stale asset hashes.
    fetch(window.location.href, { cache: "reload" })
      .catch(() => {})
      .finally(() => {
        window.location.reload();
      });
    return true;
  } catch {
    return false;
  }
}

/**
 * Wraps React.lazy so stale-cache chunk load failures after a deploy
 * automatically perform one clean page reload instead of stranding users
 * on the Error Boundary.
 */
export function lazyWithRetry(importer) {
  return lazy(() =>
    importer()
      .then((mod) => {
        try {
          sessionStorage.removeItem(CHUNK_RELOAD_KEY);
        } catch {
          // Ignore storage restrictions
        }
        return mod;
      })
      .catch((err) => {
        if (isChunkLoadError(err) && triggerStaleChunkReload()) {
          return new Promise(() => {});
        }
        throw err;
      })
  );
}
