import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Film,
  Loader2,
  Mic,
  Music2,
  SearchCheck,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import { TARGET_PLATFORMS, createProjectRecord, serializeClipForProject } from "./projectsStore.js";
import { readVideoClipMetadata } from "./videoUtils.js";
import { transcribeClipWithWhisper } from "./videoEditorEngine.js";
import { loadProjectVideo, saveProjectVideo } from "./projectVideoStore.js";
import PostPilotLogo from "./PostPilotLogo.jsx";

function cleanFileTitle(filename) {
  return String(filename || "")
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 72);
}

/**
 * Video Project Player, AI Missing-Parts Reviewer & Title/Description Assistant.
 */
export default function ProjectModal({
  isOpen,
  project,
  initialFile = null,
  defaultPlatform = "youtube",
  autoRunReview = false,
  onSave,
  onQuickPatchProject,
  onClose,
}) {
  const [draft, setDraft] = useState(() =>
    createProjectRecord(project || { platforms: [defaultPlatform] })
  );
  const [videoFile, setVideoFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [readingVideo, setReadingVideo] = useState(false);
  const [videoError, setVideoError] = useState("");
  const [isDragging, setIsDragging] = useState(false);

  const [topicHint, setTopicHint] = useState("");
  const [cachedTranscript, setCachedTranscript] = useState("");
  const [aiStage, setAiStage] = useState(""); // '' | 'transcribing' | 'generating' | 'reviewing'
  const [aiError, setAiError] = useState("");
  const [aiSuggestions, setAiSuggestions] = useState(null);
  const [reviewResult, setReviewResult] = useState(null);

  const fileInputRef = useRef(null);
  const previewUrlRef = useRef("");
  const autoReviewTriggeredRef = useRef(false);

  useEffect(() => {
    return () => {
      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
        previewUrlRef.current = "";
      }
    };
  }, []);

  function setNextPreview(file) {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = "";
    }
    if (file) {
      const nextUrl = URL.createObjectURL(file);
      previewUrlRef.current = nextUrl;
      setPreviewUrl(nextUrl);
    } else {
      setPreviewUrl("");
    }
  }

  async function attachVideoFile(file) {
    if (!file) return;
    if (!file.type?.startsWith("video/") && !/\.(mp4|mov|webm|mkv|m4v)$/i.test(file.name || "")) {
      setVideoError("Please upload a video file (MP4, MOV, or WebM).");
      return;
    }
    setVideoError("");
    setReadingVideo(true);
    setVideoFile(file);
    setCachedTranscript("");
    setAiSuggestions(null);
    setReviewResult(null);
    setNextPreview(file);
    try {
      const meta = await readVideoClipMetadata(file);
      const serialized = serializeClipForProject(meta);
      if (meta?.objectUrl) URL.revokeObjectURL(meta.objectUrl);
      setDraft((prev) => ({
        ...prev,
        title: prev.title?.trim() ? prev.title : cleanFileTitle(file.name),
        clipMeta: {
          ...serialized,
          hasStoredVideo: true,
        },
      }));
    } catch {
      setDraft((prev) => ({
        ...prev,
        title: prev.title?.trim() ? prev.title : cleanFileTitle(file.name),
        clipMeta: {
          ...(prev.clipMeta || {}),
          name: file.name,
          hasStoredVideo: true,
        },
      }));
    } finally {
      setReadingVideo(false);
    }
  }

  async function ensureTranscript(fileOverride = null) {
    if (cachedTranscript) return cachedTranscript;
    const targetFile = fileOverride || videoFile;
    if (!targetFile) return "";
    setAiStage("transcribing");
    try {
      const whisperData = await transcribeClipWithWhisper({
        file: targetFile,
        name: targetFile.name || "video",
        trimStart: 0,
        trimEnd: Math.min(90, draft.clipMeta?.duration || 90),
      });
      if (whisperData?.text && whisperData.text.trim()) {
        const clean = whisperData.text.trim();
        setCachedTranscript(clean);
        return clean;
      }
    } catch {
      // Silent video or unsupported audio stream — proceed cleanly with visual telemetry.
    }
    return "";
  }

  async function handleRunVideoReview(loadedFileOverride = null) {
    setAiError("");
    const activeFile = loadedFileOverride || videoFile;
    const transcriptText = await ensureTranscript(activeFile);

    setAiStage("reviewing");
    try {
      const cm = draft.clipMeta || {};
      const platNames = (draft.platforms || ["youtube"])
        .map((pid) => TARGET_PLATFORMS.find((p) => p.id === pid)?.label || pid)
        .join(", ");

      const parts = [
        `Review this uploaded video for ${platNames} and tell the creator honestly what works, what is missing, and exactly what to fix before publishing.`,
      ];
      if (draft.title?.trim()) parts.push(`Title: "${draft.title.trim()}"`);
      if (draft.caption?.trim()) parts.push(`Description / Caption: "${draft.caption.trim()}"`);
      if (topicHint.trim()) parts.push(`Creator context note: "${topicHint.trim()}"`);
      if (transcriptText) parts.push(`Spoken audio transcript: "${transcriptText.slice(0, 1600)}"`);
      if (cm.name || cm.durationFormatted) {
        parts.push(
          `Measured video telemetry — file: "${cm.name || "video"}", duration: ${cm.durationFormatted || "short"}, resolution: ${cm.width || 0}x${cm.height || 0} (${cm.aspectLabel || "video"}), opening hook motion: ${cm.hookMotion || "measured"}, visual pacing: ${cm.visualPacing || "measured"}, lighting: ${cm.lighting || "natural"}, opening audio: ${cm.openingAudio || "checked"}.`
        );
      }

      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idea: parts.join("\n"),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || data.code === "auth_required") {
        window.dispatchEvent(
          new CustomEvent("pp:open-auth", {
            detail: { reason: data.error || "Sign in free to keep analyzing videos." },
          })
        );
      } else if (res.status === 402 || data.code === "upgrade_required") {
        window.dispatchEvent(
          new CustomEvent("pp:open-pricing", {
            detail: { reason: data.error || "Daily free limit reached." },
          })
        );
      }
      if (!res.ok) throw new Error(data.error || "Could not analyze video.");

      setReviewResult(data);
      setDraft((prev) => ({ ...prev, result: data, transcriptText: transcriptText || prev.transcriptText }));
      if (project?.id && onQuickPatchProject) {
        onQuickPatchProject(project.id, {
          result: data,
          transcriptText: transcriptText || project.transcriptText || "",
        });
      }
    } catch (err) {
      setAiError(err.message || "Could not complete video review.");
    } finally {
      setAiStage("");
    }
  }

  useEffect(() => {
    if (!isOpen) return undefined;
    let cancelled = false;
    autoReviewTriggeredRef.current = false;

    const base = createProjectRecord(
      project || {
        platforms: [defaultPlatform || "youtube"],
      }
    );
    setDraft(base);
    setVideoFile(null);
    setNextPreview(null);
    setVideoError("");
    setTopicHint("");
    setCachedTranscript(project?.transcriptText || "");
    setReviewResult(project?.result || null);
    setAiError("");
    setAiStage("");
    setAiSuggestions(null);

    if (initialFile) {
      attachVideoFile(initialFile);
    } else if (project?.id) {
      loadProjectVideo(project.id).then((stored) => {
        if (cancelled) return;
        if (stored) {
          setVideoFile(stored);
          setNextPreview(stored);
        }
        if (autoRunReview && !autoReviewTriggeredRef.current) {
          autoReviewTriggeredRef.current = true;
          handleRunVideoReview(stored);
        }
      });
    }

    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      cancelled = true;
      window.removeEventListener("keydown", onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, project, initialFile, defaultPlatform, autoRunReview, onClose]);

  if (!isOpen) return null;

  function togglePlatform(platId) {
    setDraft((prev) => {
      const curr = Array.isArray(prev.platforms) ? prev.platforms : [];
      const exists = curr.includes(platId);
      const next = exists ? curr.filter((p) => p !== platId) : [...curr, platId];
      return { ...prev, platforms: next.length > 0 ? next : [platId] };
    });
  }

  async function handleAiSuggest() {
    setAiError("");
    const transcriptText = await ensureTranscript();

    setAiStage("generating");
    try {
      const res = await fetch("/api/video-metadata", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          transcript: transcriptText,
          userHint: topicHint.trim(),
          fileName: videoFile?.name || draft.clipMeta?.name || "",
          currentTitle: draft.title.trim(),
          currentDescription: draft.caption.trim(),
          durationFormatted: draft.clipMeta?.durationFormatted || "",
          aspectLabel: draft.clipMeta?.aspectLabel || "",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 401 || data.code === "auth_required") {
        window.dispatchEvent(
          new CustomEvent("pp:open-auth", {
            detail: { reason: data.error || "Sign in free to use AI title suggestions." },
          })
        );
      } else if (res.status === 402 || data.code === "upgrade_required") {
        window.dispatchEvent(
          new CustomEvent("pp:open-pricing", {
            detail: { reason: data.error || "Daily free limit reached." },
          })
        );
      }
      if (!res.ok) {
        throw new Error(data.error || "Could not generate suggestions.");
      }

      const titles = Array.isArray(data.titles) ? data.titles.filter(Boolean) : [];
      setAiSuggestions({
        detectedTopic: data.detectedTopic || "",
        usedTranscript: Boolean(data.usedTranscript),
        titles,
        description: data.description || "",
      });
    } catch (err) {
      setAiError(err.message || "AI suggestion failed. Add a quick 2-word topic hint below and retry.");
    } finally {
      setAiStage("");
    }
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const nextTitle =
      draft.title.trim() ||
      cleanFileTitle(videoFile?.name || draft.clipMeta?.name) ||
      "Untitled Video";

    const nextRecord = {
      ...draft,
      title: nextTitle,
      result: reviewResult || draft.result || null,
      transcriptText: cachedTranscript || draft.transcriptText || "",
      updatedAt: new Date().toISOString(),
    };

    if (videoFile) {
      await saveProjectVideo(nextRecord.id, videoFile);
    }

    onSave(nextRecord, videoFile);
    onClose();
  }

  const aiBusy = Boolean(aiStage);

  return (
    <div
      className="pp-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pp-project-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        className="pp-project-modal pp-glass"
        style={{ maxWidth: 600 }}
        onSubmit={handleSubmit}
      >
        <div className="pp-modal-header">
          <div className="pp-modal-title-row">
            <span className="pp-pricing-icon-badge" aria-hidden="true">
              <Film size={15} />
            </span>
            <div>
              <h2 id="pp-project-modal-title" className="pp-modal-title">
                {project?.id ? draft.title || "Video Review & Details" : "Upload Video"}
              </h2>
              <span className="pp-stub-status">
                Watch, analyze what&apos;s missing, or let AI write your title &amp; description
              </span>
            </div>
          </div>

          <button
            type="button"
            className="pp-icon-btn"
            onClick={onClose}
            aria-label="Close video project modal"
          >
            <X size={16} />
          </button>
        </div>

        <div className="pp-project-modal-body">
          {/* Platform folder selector (YouTube / Instagram / Facebook) */}
          <div className="pp-field">
            <span className="pp-label">Save under platform section</span>
            <div className="pp-pill-group">
              {[
                { id: "youtube", label: "YouTube" },
                { id: "instagram", label: "Instagram" },
                { id: "facebook", label: "Facebook" },
              ].map((pl) => {
                const active = (draft.platforms || []).includes(pl.id);
                return (
                  <button
                    key={pl.id}
                    type="button"
                    className={`pp-view-pill${active ? " is-active" : ""}`}
                    onClick={() => togglePlatform(pl.id)}
                  >
                    {pl.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Video Upload / Player Area */}
          <div className="pp-field">
            <input
              ref={fileInputRef}
              type="file"
              accept="video/*"
              style={{ display: "none" }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) attachVideoFile(f);
                e.target.value = "";
              }}
            />

            {previewUrl ? (
              <div className="pp-proj-video-preview">
                <video src={previewUrl} controls playsInline className="pp-proj-video-player" />
                <div className="pp-proj-video-meta">
                  <span>
                    {videoFile?.name || draft.clipMeta?.name || "Uploaded video"}
                    {draft.clipMeta?.durationFormatted ? ` · ${draft.clipMeta.durationFormatted}` : ""}
                    {draft.clipMeta?.aspectLabel ? ` · ${draft.clipMeta.aspectLabel}` : ""}
                  </span>
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-sm"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload size={12} aria-hidden="true" />
                    <span>Replace</span>
                  </button>
                </div>
              </div>
            ) : (
              <div
                role="button"
                tabIndex={0}
                className={`pp-proj-dropzone${isDragging ? " is-dragging" : ""}`}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const f = e.dataTransfer?.files?.[0];
                  if (f) attachVideoFile(f);
                }}
              >
                {readingVideo ? (
                  <>
                    <Loader2 size={20} className="pp-spin" aria-hidden="true" />
                    <span>Reading video...</span>
                  </>
                ) : (
                  <>
                    <Upload size={20} aria-hidden="true" />
                    <strong>Tap or drop a video here</strong>
                    <span className="pp-setting-sub">MP4, MOV, or WebM</span>
                  </>
                )}
              </div>
            )}
            {videoError && <div className="pp-modal-error">{videoError}</div>}
          </div>

          {/* TWO PRIMARY AI BUTTONS: 1) Analyze What's Missing & Review  2) AI Suggest Title & Description */}
          <div className="pp-ai-dual-bar">
            <button
              type="button"
              className="pp-btn-primary pp-btn-sm"
              onClick={() => handleRunVideoReview()}
              disabled={aiBusy || readingVideo}
            >
              {aiStage === "reviewing" || aiStage === "transcribing" ? (
                <Loader2 size={13} className="pp-spin" aria-hidden="true" />
              ) : (
                <SearchCheck size={14} aria-hidden="true" />
              )}
              <span>
                {aiStage === "transcribing"
                  ? "Listening to video..."
                  : aiStage === "reviewing"
                    ? "Analyzing what's missing..."
                    : reviewResult
                      ? "Re-Analyze Video Review"
                      : "Analyze What's Missing & Review"}
              </span>
            </button>

            <button
              type="button"
              className="pp-ai-suggest-pill"
              onClick={handleAiSuggest}
              disabled={aiBusy || readingVideo}
            >
              {aiStage === "generating" ? (
                <Loader2 size={12} className="pp-spin" aria-hidden="true" />
              ) : (
                <PostPilotLogo size={13} />
              )}
              <span>
                {aiStage === "generating" ? "Writing titles..." : "AI Suggest Title & Description"}
              </span>
            </button>
          </div>

          <input
            type="text"
            className="pp-input pp-input-xs"
            value={topicHint}
            onChange={(e) => setTopicHint(e.target.value)}
            placeholder="Optional context note for silent videos (e.g. GTA 6 gameplay leak)..."
            aria-label="Optional video context hint"
          />

          {aiError && <div className="pp-modal-error">{aiError}</div>}

          {/* VIDEO REVIEW & WHAT'S MISSING CARD */}
          {reviewResult && (
            <div className="pp-video-review-card">
              <div className="pp-video-review-head">
                <CheckCircle2 size={14} aria-hidden="true" />
                <strong>AI Video Review</strong>
                {reviewResult.niche && (
                  <span className="pp-optional-badge">{reviewResult.niche}</span>
                )}
              </div>

              {reviewResult.verdict && (
                <p className="pp-video-review-verdict">{reviewResult.verdict}</p>
              )}

              {Array.isArray(reviewResult.missing) && reviewResult.missing.length > 0 && (
                <div className="pp-video-missing-block">
                  <span className="pp-video-missing-title">
                    <AlertTriangle size={12} aria-hidden="true" />
                    <span>What&apos;s Missing / Fix Before Posting:</span>
                  </span>
                  <ul className="pp-video-missing-list">
                    {reviewResult.missing.map((item, idx) => (
                      <li key={idx}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}

              {reviewResult.music_mood && (
                <div className="pp-video-music-tip">
                  <Music2 size={12} aria-hidden="true" />
                  <span>
                    <strong>Audio / Music:</strong> {reviewResult.music_mood}
                    {Array.isArray(reviewResult.music_search_words) &&
                    reviewResult.music_search_words.length > 0
                      ? ` (Search: ${reviewResult.music_search_words.slice(0, 3).join(", ")})`
                      : ""}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* AI TITLE & DESCRIPTION SUGGESTIONS */}
          {aiSuggestions && (
            <div className="pp-ai-suggest-box">
              <div className="pp-ai-suggest-head">
                <span className="pp-ai-suggest-head-left">
                  <Sparkles size={12} aria-hidden="true" />
                  <span>
                    Detected: <strong>{aiSuggestions.detectedTopic}</strong>
                  </span>
                </span>
                {aiSuggestions.usedTranscript && (
                  <span className="pp-ai-transcript-badge">
                    <Mic size={10} aria-hidden="true" />
                    <span>Audio Transcribed</span>
                  </span>
                )}
              </div>

              <div className="pp-ai-suggest-list">
                {aiSuggestions.titles.map((t, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={`pp-ai-suggest-chip${draft.title === t ? " is-selected" : ""}`}
                    onClick={() => setDraft((prev) => ({ ...prev, title: t }))}
                  >
                    <span>{t}</span>
                    {draft.title === t && <Check size={12} aria-hidden="true" />}
                  </button>
                ))}
              </div>

              {aiSuggestions.description && (
                <div className="pp-ai-desc-preview">
                  <p>{aiSuggestions.description}</p>
                  <div className="pp-ai-desc-actions">
                    <button
                      type="button"
                      className="pp-btn-ghost pp-btn-xs"
                      onClick={() =>
                        setDraft((prev) => ({ ...prev, caption: aiSuggestions.description }))
                      }
                    >
                      Use Description
                    </button>
                    {aiSuggestions.titles[0] && (
                      <button
                        type="button"
                        className="pp-btn-primary pp-btn-xs"
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            title: aiSuggestions.titles[0],
                            caption: aiSuggestions.description,
                          }))
                        }
                      >
                        Apply Top Title + Description
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Title */}
          <div className="pp-field">
            <label htmlFor="pp-proj-title" className="pp-label">
              Title
            </label>
            <input
              id="pp-proj-title"
              type="text"
              className="pp-input"
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder="Give your video a title..."
            />
          </div>

          {/* Description / Caption */}
          <div className="pp-field">
            <label htmlFor="pp-proj-desc" className="pp-label">
              Description <span className="pp-optional-badge">optional</span>
            </label>
            <textarea
              id="pp-proj-desc"
              className="pp-textarea pp-textarea-compact"
              rows={2}
              value={draft.caption}
              onChange={(e) => setDraft({ ...draft, caption: e.target.value })}
              placeholder="Short description or hashtags..."
            />
          </div>
        </div>

        <div className="pp-modal-actions">
          <span className="pp-setting-sub">
            {videoFile ? "Saved locally & ready to edit or publish" : "Add a video anytime"}
          </span>
          <div className="pp-modal-actions-right">
            <button type="button" className="pp-btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="pp-btn-primary" disabled={readingVideo}>
              <span>{project?.id ? "Save Changes" : "Save Video"}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
