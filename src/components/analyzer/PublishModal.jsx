import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Image as ImageIcon,
  Link2,
  Loader2,
  LogIn,
  Send,
  X,
} from "lucide-react";

const PAGES = [
  { id: "youtube", name: "YouTube", subtitle: "Title, Description & Thumbnail", accent: "#ff3b30" },
  { id: "instagram", name: "Instagram", subtitle: "Reel Preview, Cover & Caption", accent: "#e1306c" },
  { id: "facebook", name: "Facebook", subtitle: "Reel Title, Caption & Audience", accent: "#1877f2" },
];

/**
 * Tinted-glass 3D Page-Flip Publish Studio:
 * Opens YouTube first -> flip right edge for Instagram -> flip right edge for Facebook
 * (flip left edge to turn back). Clean platform-native UI with zero niche clutter.
 */
export default function PublishModal({
  isOpen,
  file,
  defaultTitle = "New Video",
  defaultCaption = "",
  authUser = null,
  platformConnections = [],
  onOpenAuth,
  onGoToAccounts,
  onClose,
}) {
  const [pageIndex, setPageIndex] = useState(0); // 0 = YouTube, 1 = Instagram, 2 = Facebook
  const [flipDir, setFlipDir] = useState("none"); // 'next' | 'prev' | 'none'
  const [videoUrl, setVideoUrl] = useState("");

  // Per-platform native fields (clean, no niche/clutter)
  const [ytTitle, setYtTitle] = useState("");
  const [ytDesc, setYtDesc] = useState("");
  const [ytPrivacy, setYtPrivacy] = useState("public");
  const [ytThumbUrl, setYtThumbUrl] = useState("");
  const [ytThumbFile, setYtThumbFile] = useState(null);

  const [igCaption, setIgCaption] = useState("");
  const [igShareFeed, setIgShareFeed] = useState(true);

  const [fbTitle, setFbTitle] = useState("");
  const [fbDesc, setFbDesc] = useState("");
  const [fbAudience, setFbAudience] = useState("public");

  const [publishing, setPublishing] = useState(false);
  const [publishingScope, setPublishingScope] = useState("");
  const [results, setResults] = useState({});
  const [error, setError] = useState("");

  const dragStartXRef = useRef(null);
  const ytThumbInputRef = useRef(null);
  const igPollTimerRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    setPageIndex(0);
    setFlipDir("none");
    setYtTitle(defaultTitle || "New Video");
    setYtDesc(defaultCaption || "");
    setIgCaption(defaultCaption || defaultTitle || "");
    setFbTitle(defaultTitle || "New Video");
    setFbDesc(defaultCaption || "");
    setResults({});
    setError("");

    let url = "";
    if (file instanceof Blob) {
      url = URL.createObjectURL(file);
      setVideoUrl(url);
    } else {
      setVideoUrl("");
    }

    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (url) URL.revokeObjectURL(url);
      if (igPollTimerRef.current) {
        clearTimeout(igPollTimerRef.current);
        igPollTimerRef.current = null;
      }
    };
  }, [isOpen, file, defaultTitle, defaultCaption, onClose]);

  useEffect(() => {
    return () => {
      if (ytThumbUrl) URL.revokeObjectURL(ytThumbUrl);
    };
  }, [ytThumbUrl]);

  if (!isOpen) return null;

  const MAX_WORKER_BYTES = 95 * 1024 * 1024;
  const isTooLarge = Boolean(file && file.size > MAX_WORKER_BYTES);
  const currentPage = PAGES[pageIndex];
  const isGif = Boolean(file?.type?.includes("gif") || /\.gif$/i.test(file?.name || ""));
  const isWebm = Boolean(file?.type?.includes("webm") || /\.webm$/i.test(file?.name || ""));

  const connMap = {};
  for (const c of platformConnections || []) {
    connMap[c.platform] = c;
  }
  const activeConn = connMap[currentPage.id];
  const connectedReadyIds = PAGES.map((p) => p.id).filter((id) => connMap[id]?.publishReady);

  function flipNext() {
    if (pageIndex >= PAGES.length - 1) return;
    setFlipDir("next");
    setPageIndex((i) => Math.min(PAGES.length - 1, i + 1));
    setError("");
  }

  function flipPrev() {
    if (pageIndex <= 0) return;
    setFlipDir("prev");
    setPageIndex((i) => Math.max(0, i - 1));
    setError("");
  }

  function handlePointerDown(e) {
    if (e.target.closest("input, textarea, select, button, a, video")) return;
    dragStartXRef.current = e.clientX;
  }

  function handlePointerUp(e) {
    if (dragStartXRef.current === null) return;
    const dx = e.clientX - dragStartXRef.current;
    dragStartXRef.current = null;
    if (dx < -55) flipNext();
    else if (dx > 55) flipPrev();
  }

  function startInstagramStatusPoll(containerId, attempt = 1) {
    const MAX_ATTEMPTS = 30; // 30 × 3s = 90 seconds
    if (igPollTimerRef.current) clearTimeout(igPollTimerRef.current);
    igPollTimerRef.current = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/publish?action=ig_status&containerId=${encodeURIComponent(containerId)}`
        );
        const data = await res.json().catch(() => ({}));
        if (data.ok) {
          setResults((prev) => ({ ...prev, instagram: data }));
          return;
        }
        if (data.pending && attempt < MAX_ATTEMPTS) {
          setResults((prev) => ({
            ...prev,
            instagram: {
              ok: false,
              pending: true,
              message: `Uploaded to Instagram — finishing processing (${attempt * 3}s)...`,
            },
          }));
          startInstagramStatusPoll(containerId, attempt + 1);
          return;
        }
        setResults((prev) => ({
          ...prev,
          instagram: {
            ok: false,
            code: data.code,
            needsOAuth: data.needsOAuth,
            error:
              data.error ||
              "Instagram is still processing your Reel in the background. Check your Instagram Reels shortly.",
          },
        }));
      } catch {
        if (attempt < MAX_ATTEMPTS) {
          startInstagramStatusPoll(containerId, attempt + 1);
        }
      }
    }, 3000);
  }

  async function publishPlatforms(targetIds) {
    if (publishing) return;
    setError("");
    if (!authUser) {
      onClose();
      onOpenAuth?.();
      return;
    }
    if (!file) {
      setError("Attach or export a video first before publishing.");
      return;
    }
    if (isTooLarge) {
      setError(
        `This video is ${(file.size / (1024 * 1024)).toFixed(1)} MB, which exceeds the 95 MB upload limit. Export at 720p or 1080p MP4 and retry.`
      );
      return;
    }
    if (isGif) {
      setError("GIF files cannot be uploaded directly. Export as MP4 first.");
      return;
    }

    setPublishing(true);
    setPublishingScope(targetIds.length > 1 ? "all" : targetIds[0]);
    try {
      const nextResults = { ...results };
      for (const pid of targetIds) {
        const fd = new FormData();
        fd.append("file", file, file.name || "postpilot-video.mp4");
        fd.append("platforms", JSON.stringify([pid]));

        if (pid === "youtube") {
          fd.append("title", ytTitle.trim() || "New Video");
          fd.append("caption", ytDesc.trim());
          fd.append("privacy", ytPrivacy);
          if (ytThumbFile) {
            fd.append("ytThumbFile", ytThumbFile, ytThumbFile.name || "thumbnail.jpg");
          }
        } else if (pid === "instagram") {
          fd.append("title", ytTitle.trim() || "New Reel");
          fd.append("caption", igCaption.trim());
          fd.append("shareToFeed", String(igShareFeed));
          fd.append("privacy", "public");
        } else {
          fd.append("title", fbTitle.trim() || ytTitle.trim() || "New Reel");
          fd.append("caption", fbDesc.trim());
          fd.append("privacy", fbAudience === "only_me" ? "private" : "public");
        }

        const res = await fetch("/api/publish", { method: "POST", body: fd });
        const data = await res.json().catch(() => ({}));
        if (res.status === 401 && data.code !== "reconnect_required") {
          onClose();
          onOpenAuth?.();
          return;
        }
        if (!res.ok) {
          nextResults[pid] = data.results?.[pid] || {
            ok: false,
            code: data.code,
            needsOAuth: data.code === "reconnect_required",
            error: data.error || `Failed to publish to ${pid}.`,
          };
        } else {
          const outcome = data.results?.[pid] || { ok: true };
          nextResults[pid] = outcome;
          if (pid === "instagram" && outcome.pending && outcome.containerId) {
            startInstagramStatusPoll(outcome.containerId, 1);
          }
        }
      }
      setResults(nextResults);
    } catch (err) {
      setError(err.message || "Publishing failed.");
    } finally {
      setPublishing(false);
      setPublishingScope("");
    }
  }

  const currentResult = results[currentPage.id];

  return (
    <div
      className="pp-cyl-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pp-flip-publish-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="pp-flipbook-stage"
        onPointerDown={handlePointerDown}
        onPointerUp={handlePointerUp}
      >
        {/* Left physical page-turn tab (Go Back) */}
        {pageIndex > 0 && (
          <button
            type="button"
            className="pp-flipbook-edge is-left"
            onClick={flipPrev}
            title={`Flip back to ${PAGES[pageIndex - 1].name}`}
          >
            <ChevronLeft size={18} />
            <span>{PAGES[pageIndex - 1].name}</span>
          </button>
        )}

        {/* Main Tinted-Glass Flippable Platform Page */}
        <div
          key={`${currentPage.id}-${pageIndex}`}
          className={`pp-flipbook-page${
            flipDir === "next" ? " is-turn-next" : flipDir === "prev" ? " is-turn-prev" : ""
          }`}
        >
          <div className="pp-cyl-specular" aria-hidden="true" />

          {/* Header Bar */}
          <div className="pp-flipbook-head">
            <div className="pp-flipbook-brand">
              <span
                className="pp-flipbook-badge"
                style={{ background: currentPage.accent }}
                aria-hidden="true"
              >
                {currentPage.id === "youtube"
                  ? "YT"
                  : currentPage.id === "instagram"
                    ? "IG"
                    : "FB"}
              </span>
              <div>
                <h2 id="pp-flip-publish-title" className="pp-cyl-title">
                  {currentPage.name}
                </h2>
                <span className="pp-flipbook-sub">{currentPage.subtitle}</span>
              </div>
            </div>

            <div className="pp-flipbook-head-right">
              <div className="pp-flipbook-dots" role="tablist" aria-label="Platform pages">
                {PAGES.map((p, idx) => (
                  <button
                    key={p.id}
                    type="button"
                    role="tab"
                    aria-selected={pageIndex === idx}
                    className={`pp-flipbook-dot${pageIndex === idx ? " is-active" : ""}`}
                    onClick={() => {
                      setFlipDir(idx > pageIndex ? "next" : "prev");
                      setPageIndex(idx);
                    }}
                  >
                    {idx + 1}. {p.name}
                  </button>
                ))}
              </div>

              <button
                type="button"
                className="pp-cyl-icon-btn"
                onClick={onClose}
                aria-label="Close publish studio"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          {/* Connection status strip */}
          <div className="pp-flipbook-conn-strip">
            <span className={`pp-flipbook-conn-pill${activeConn?.publishReady ? " is-ready" : ""}`}>
              {activeConn?.publishReady
                ? `Connected · ${activeConn.handle || currentPage.name}`
                : `${currentPage.name} not linked yet`}
            </span>
            {!activeConn?.publishReady && (
              <button
                type="button"
                className="pp-flipbook-link-btn"
                onClick={() => {
                  onClose();
                  onGoToAccounts?.();
                }}
              >
                <Link2 size={12} />
                <span>Connect {currentPage.name}</span>
              </button>
            )}
          </div>

          {isTooLarge && (
            <div className="pp-flipbook-warn">
              <AlertTriangle size={13} />
              <span>
                Video is {(file.size / (1024 * 1024)).toFixed(1)} MB (max 95 MB for direct upload).
                Re-export at 720p/1080p MP4 before publishing.
              </span>
            </div>
          )}

          {isWebm && currentPage.id === "instagram" && (
            <div className="pp-flipbook-warn">
              <AlertTriangle size={13} />
              <span>Instagram Reels requires MP4. Re-export as MP4 for instant upload.</span>
            </div>
          )}

          {/* PAGE 1: YOUTUBE STUDIO LOOK */}
          {currentPage.id === "youtube" && (
            <div className="pp-flipbook-grid">
              <div className="pp-flipbook-fields">
                <div className="pp-cyl-field">
                  <label htmlFor="pp-yt-title">Title (required)</label>
                  <input
                    id="pp-yt-title"
                    type="text"
                    maxLength={100}
                    placeholder="Add a title that describes your video"
                    value={ytTitle}
                    onChange={(e) => setYtTitle(e.target.value)}
                  />
                </div>

                <div className="pp-cyl-field">
                  <label htmlFor="pp-yt-desc">Description</label>
                  <textarea
                    id="pp-yt-desc"
                    rows={3}
                    className="pp-cyl-textarea"
                    placeholder="Tell viewers about your video..."
                    value={ytDesc}
                    onChange={(e) => setYtDesc(e.target.value)}
                  />
                </div>

                <div className="pp-flipbook-thumb-row">
                  <div className="pp-cyl-field" style={{ flex: 1 }}>
                    <label>Thumbnail</label>
                    <input
                      ref={ytThumbInputRef}
                      type="file"
                      accept="image/*"
                      style={{ display: "none" }}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          if (ytThumbUrl) URL.revokeObjectURL(ytThumbUrl);
                          setYtThumbUrl(URL.createObjectURL(f));
                          setYtThumbFile(f);
                        }
                        e.target.value = "";
                      }}
                    />
                    <button
                      type="button"
                      className="pp-flipbook-thumb-btn"
                      onClick={() => ytThumbInputRef.current?.click()}
                    >
                      {ytThumbUrl ? (
                        <img src={ytThumbUrl} alt="Custom YouTube thumbnail" />
                      ) : (
                        <>
                          <ImageIcon size={15} />
                          <span>Upload Thumbnail</span>
                        </>
                      )}
                    </button>
                  </div>

                  <div className="pp-cyl-field" style={{ width: 140 }}>
                    <label htmlFor="pp-yt-vis">Visibility</label>
                    <select
                      id="pp-yt-vis"
                      className="pp-cyl-select"
                      value={ytPrivacy}
                      onChange={(e) => setYtPrivacy(e.target.value)}
                    >
                      <option value="public">Public</option>
                      <option value="unlisted">Unlisted</option>
                      <option value="private">Private</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="pp-flipbook-preview-col">
                <div className="pp-flipbook-video-box">
                  {videoUrl ? (
                    <video src={videoUrl} controls playsInline muted />
                  ) : (
                    <div className="pp-flipbook-empty-vid">Video preview</div>
                  )}
                </div>
                <span className="pp-flipbook-file-meta">
                  {file ? `${file.name} · ${Math.max(0.1, file.size / (1024 * 1024)).toFixed(1)} MB` : "No file attached"}
                </span>
              </div>
            </div>
          )}

          {/* PAGE 2: INSTAGRAM REELS LOOK */}
          {currentPage.id === "instagram" && (
            <div className="pp-flipbook-grid is-reel">
              <div className="pp-flipbook-preview-col">
                <div className="pp-flipbook-video-box is-vertical">
                  {videoUrl ? (
                    <video src={videoUrl} controls playsInline muted />
                  ) : (
                    <div className="pp-flipbook-empty-vid">Reel preview</div>
                  )}
                </div>
                <span className="pp-flipbook-file-meta">
                  Instagram auto-selects the Reel cover frame (custom cover image files require public media hosting).
                </span>
              </div>

              <div className="pp-flipbook-fields">
                <div className="pp-cyl-field">
                  <label htmlFor="pp-ig-cap">Write a caption...</label>
                  <textarea
                    id="pp-ig-cap"
                    rows={5}
                    className="pp-cyl-textarea"
                    placeholder="Write your Reel caption & #hashtags..."
                    value={igCaption}
                    onChange={(e) => setIgCaption(e.target.value)}
                  />
                </div>

                <label className="pp-cyl-consent">
                  <input
                    type="checkbox"
                    checked={igShareFeed}
                    onChange={(e) => setIgShareFeed(e.target.checked)}
                  />
                  <span>Also share Reel to main Instagram profile grid</span>
                </label>
              </div>
            </div>
          )}

          {/* PAGE 3: FACEBOOK REELS LOOK */}
          {currentPage.id === "facebook" && (
            <div className="pp-flipbook-grid">
              <div className="pp-flipbook-fields">
                <div className="pp-cyl-field">
                  <label htmlFor="pp-fb-title">Reel / Video Title</label>
                  <input
                    id="pp-fb-title"
                    type="text"
                    placeholder="Give your Facebook Reel a title"
                    value={fbTitle}
                    onChange={(e) => setFbTitle(e.target.value)}
                  />
                </div>

                <div className="pp-cyl-field">
                  <label htmlFor="pp-fb-desc">Describe your reel...</label>
                  <textarea
                    id="pp-fb-desc"
                    rows={4}
                    className="pp-cyl-textarea"
                    placeholder="Say something about this video..."
                    value={fbDesc}
                    onChange={(e) => setFbDesc(e.target.value)}
                  />
                </div>

                <div className="pp-cyl-field" style={{ maxWidth: 180 }}>
                  <label htmlFor="pp-fb-aud">Who can see this?</label>
                  <select
                    id="pp-fb-aud"
                    className="pp-cyl-select"
                    value={fbAudience}
                    onChange={(e) => setFbAudience(e.target.value)}
                  >
                    <option value="public">Public</option>
                    <option value="friends">Friends / Followers</option>
                    <option value="only_me">Only me</option>
                  </select>
                </div>
              </div>

              <div className="pp-flipbook-preview-col">
                <div className="pp-flipbook-video-box">
                  {videoUrl ? (
                    <video src={videoUrl} controls playsInline muted />
                  ) : (
                    <div className="pp-flipbook-empty-vid">Facebook video preview</div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Result / Error feedback */}
          {error && <div className="pp-cyl-error">{error}</div>}
          {currentResult && (
            <div className={`pp-flipbook-res${currentResult.ok ? " is-ok" : " is-fail"}`}>
              {currentResult.ok ? (
                <CheckCircle2 size={14} />
              ) : currentResult.pending ? (
                <Loader2 size={14} className="pp-spin" />
              ) : (
                <AlertTriangle size={14} />
              )}
              <span>
                {currentResult.ok
                  ? currentResult.message || `Published to ${currentPage.name}!`
                  : currentResult.pending
                    ? currentResult.message
                    : currentResult.error || `Could not publish to ${currentPage.name}.`}
              </span>
              {(currentResult.code === "reconnect_required" || currentResult.needsOAuth) && (
                <button
                  type="button"
                  className="pp-flipbook-link-btn"
                  onClick={() => {
                    onClose();
                    onGoToAccounts?.();
                  }}
                >
                  <Link2 size={11} />
                  <span>Reconnect {currentPage.name}</span>
                </button>
              )}
              {currentResult.url && (
                <a href={currentResult.url} target="_blank" rel="noopener noreferrer">
                  View <ExternalLink size={11} />
                </a>
              )}
            </div>
          )}

          {/* Footer Actions */}
          <div className="pp-flipbook-footer">
            <div className="pp-flipbook-nav-hint">
              {pageIndex > 0 ? (
                <button type="button" className="pp-flipbook-mini-nav" onClick={flipPrev}>
                  <ChevronLeft size={13} />
                  <span>Flip to {PAGES[pageIndex - 1].name}</span>
                </button>
              ) : (
                <span className="pp-flipbook-page-hint">Swipe or flip right edge for Instagram →</span>
              )}
            </div>

            <div className="pp-flipbook-cta-row">
              {connectedReadyIds.length > 1 && (
                <button
                  type="button"
                  className="pp-flipbook-ghost-btn"
                  disabled={publishing}
                  onClick={() => publishPlatforms(connectedReadyIds)}
                >
                  {publishing && publishingScope === "all" ? (
                    <Loader2 size={13} className="pp-spin" />
                  ) : (
                    <Send size={13} />
                  )}
                  <span>Post All ({connectedReadyIds.length})</span>
                </button>
              )}

              <button
                type="button"
                className="pp-cyl-submit"
                style={{ width: "auto", padding: "9px 20px" }}
                disabled={publishing}
                onClick={() => publishPlatforms([currentPage.id])}
              >
                {publishing && publishingScope === currentPage.id ? (
                  <Loader2 size={14} className="pp-spin" />
                ) : !authUser ? (
                  <LogIn size={14} />
                ) : (
                  <Send size={14} />
                )}
                <span>
                  {!authUser
                    ? "Sign In & Publish"
                    : `Post to ${currentPage.name}`}
                </span>
              </button>

              {pageIndex < PAGES.length - 1 && (
                <button
                  type="button"
                  className="pp-flipbook-mini-nav is-right"
                  onClick={flipNext}
                >
                  <span>Flip to {PAGES[pageIndex + 1].name}</span>
                  <ChevronRight size={13} />
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right physical page-turn tab (Next Platform) */}
        {pageIndex < PAGES.length - 1 && (
          <button
            type="button"
            className="pp-flipbook-edge is-right"
            onClick={flipNext}
            title={`Flip right to ${PAGES[pageIndex + 1].name}`}
          >
            <span>{PAGES[pageIndex + 1].name}</span>
            <ChevronRight size={18} />
          </button>
        )}
      </div>
    </div>
  );
}
