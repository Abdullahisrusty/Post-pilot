import { useRef, useState } from "react";
import {
  ArrowRight,
  Clock,
  Eye,
  Film,
  FolderPlus,
  Loader2,
  Paperclip,
  Pause,
  Play,
  Split,
  X,
} from "lucide-react";
import UsualViewsSelector from "./UsualViewsSelector.jsx";
import { VIEW_BANDS } from "./constants.js";
import { readVideoClipMetadata } from "./videoUtils.js";
import { useLiquidGlass } from "./useLiquidGlass.js";
import SafeZonePreviewModal from "./SafeZonePreviewModal.jsx";
import ClipPulseMap from "./ClipPulseMap.jsx";
import HookCaptionLab from "./HookCaptionLab.jsx";

/**
 * Primary idea composer with optional video clip attachment, Hook & Caption Lab,
 * A/B hook comparator, niche, and baseline views selector.
 */
export default function IdeaForm({
  idea,
  onIdeaChange,
  ideaB,
  onIdeaBChange,
  abOpen,
  onToggleAb,
  labOpen,
  onToggleLab,
  caption,
  onCaptionChange,
  niche,
  onNicheChange,
  band,
  onBandChange,
  clip,
  onClipChange,
  onClipError,
  igProfile,
  onOpenIgModal,
  activeProject,
  onSaveDraft,
  loading,
  textareaRef,
  onSubmit,
}) {
  const fileInputRef = useRef(null);
  const previewVideoRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isPlayingClip, setIsPlayingClip] = useState(false);
  const [readingClip, setReadingClip] = useState(false);
  const [safeZoneOpen, setSafeZoneOpen] = useState(false);
  const [clipTime, setClipTime] = useState(0);
  const [loopingHook, setLoopingHook] = useState(false);
  const { ref: glassRef, glassProps } = useLiquidGlass(0.32);

  const selectedBand = VIEW_BANDS.find((item) => item.value === band);
  const isComparing = Boolean(abOpen && ideaB?.trim());

  function handleKeyDown(e) {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter" && !loading) {
      e.preventDefault();
      onSubmit(e);
    }
  }

  async function processVideoFile(file) {
    if (!file) return;
    if (!file.type.startsWith("video/")) {
      onClipError?.("Please attach a video file (MP4, MOV, or WebM).");
      return;
    }

    setReadingClip(true);
    onClipError?.("");
    try {
      const metadata = await readVideoClipMetadata(file);
      setIsPlayingClip(false);
      setClipTime(0);
      setLoopingHook(false);
      onClipChange(metadata);
    } catch (err) {
      onClipError?.(err.message || "Unable to read this video clip.");
    } finally {
      setReadingClip(false);
    }
  }

  function handleFileInput(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    processVideoFile(file);
  }

  function handleDrop(e) {
    e.preventDefault();
    setIsDragging(false);
    if (loading) return;
    const file = e.dataTransfer?.files?.[0];
    if (file) processVideoFile(file);
  }

  function togglePreviewPlay() {
    const vid = previewVideoRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid.play().catch(() => {});
      setIsPlayingClip(true);
    } else {
      vid.pause();
      setIsPlayingClip(false);
      setLoopingHook(false);
    }
  }

  function handleSeekClip(targetTime) {
    const vid = previewVideoRef.current;
    if (!vid) return;
    setLoopingHook(false);
    vid.currentTime = Math.max(0, Math.min(targetTime, clip?.duration || targetTime));
    setClipTime(vid.currentTime);
    vid.play().catch(() => {});
    setIsPlayingClip(true);
  }

  function handleToggleHookLoop() {
    const vid = previewVideoRef.current;
    if (!vid) return;
    if (loopingHook) {
      setLoopingHook(false);
      vid.pause();
      setIsPlayingClip(false);
    } else {
      setLoopingHook(true);
      vid.currentTime = 0;
      setClipTime(0);
      vid.play().catch(() => {});
      setIsPlayingClip(true);
    }
  }

  function handleClipTimeUpdate(e) {
    const vid = e.currentTarget;
    const t = vid.currentTime || 0;
    if (loopingHook && t >= Math.min(3.0, clip?.duration || 3.0)) {
      vid.currentTime = 0;
      setClipTime(0);
      return;
    }
    setClipTime(t);
  }

  return (
    <>
      <form
        ref={glassRef}
      {...glassProps}
      className={`pp-composer pp-glass${isDragging ? " is-dragging" : ""}`}
      onSubmit={onSubmit}
      onDragOver={(e) => {
        e.preventDefault();
        if (!loading) setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setIsDragging(false);
        }
      }}
      onDrop={handleDrop}
      noValidate
    >
      <div className="pp-composer-main">
        <div className="pp-field-header">
          <label htmlFor="post-idea-input" className="pp-label">
            What is your next post about?
          </label>
          <span className="pp-shortcut-hint" aria-hidden="true">
            ⌘/Ctrl + Enter
          </span>
        </div>

        <textarea
          ref={textareaRef}
          id="post-idea-input"
          className="pp-textarea"
          rows={4}
          value={idea}
          onChange={(e) => onIdeaChange(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={loading}
          placeholder="Reel explaining why fixed deposits lose to inflation after tax, using a 3-step visual breakdown..."
        />

        <div className="pp-attach-toolbar">
          <div className="pp-attach-actions">
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm,video/*"
              className="pp-sr-only"
              onChange={handleFileInput}
              disabled={loading || readingClip}
            />
            <button
              type="button"
              className="pp-attach-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={loading || readingClip}
            >
              {readingClip ? (
                <Loader2 size={13} className="pp-spin" aria-hidden="true" />
              ) : (
                <Paperclip size={13} aria-hidden="true" />
              )}
              <span>{clip ? "Replace video clip" : "Attach video clip"}</span>
            </button>

            <button
              type="button"
              className={`pp-attach-btn${labOpen ? " is-active" : ""}`}
              onClick={onToggleLab}
              aria-expanded={labOpen}
              disabled={loading}
            >
              <Clock size={13} aria-hidden="true" />
              <span>Hook &amp; Caption</span>
            </button>

            <button
              type="button"
              className={`pp-attach-btn${abOpen ? " is-active" : ""}`}
              onClick={onToggleAb}
              aria-expanded={abOpen}
              disabled={loading}
            >
              <Split size={13} aria-hidden="true" />
              <span>{abOpen ? "Remove B" : "Compare A/B"}</span>
            </button>

            {igProfile?.handle && (
              <button
                type="button"
                className="pp-ig-inline-pill"
                onClick={onOpenIgModal}
                title="Linked Instagram account"
              >
                <span className="pp-ig-dot" aria-hidden="true" />
                <span>@{igProfile.handle}</span>
                <span className="pp-ig-type-tag">{igProfile.accountType}</span>
              </button>
            )}
          </div>

          <span className="pp-attach-hint">
            {readingClip
              ? "Sampling frames & audio track…"
              : clip
                ? idea.trim()
                  ? "Clip frames, pacing & audio included"
                  : "Clip telemetry ready · add 1 line on topic/speech for best accuracy"
                : "MP4, MOV, or WebM · drag & drop supported"}
          </span>
        </div>

        {clip && (
          <div className="pp-clip-card">
            <div className="pp-clip-preview">
              <button
                type="button"
                className="pp-clip-thumb"
                onClick={togglePreviewPlay}
                aria-label={isPlayingClip ? "Pause video preview" : "Play video preview"}
              >
                <video
                  ref={previewVideoRef}
                  src={clip.objectUrl}
                  muted
                  playsInline
                  loop
                  onTimeUpdate={handleClipTimeUpdate}
                  onEnded={() => setIsPlayingClip(false)}
                />
                <span className="pp-clip-play-badge" aria-hidden="true">
                  {isPlayingClip ? <Pause size={11} /> : <Play size={11} />}
                </span>
              </button>

              <div className="pp-clip-meta">
                <div className="pp-clip-name">
                  <Film size={13} aria-hidden="true" />
                  <span>{clip.name}</span>
                </div>
                <div className="pp-clip-specs">
                  <span>{clip.durationFormatted}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {clip.width}×{clip.height} ({clip.aspectLabel})
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{clip.sizeFormatted}</span>
                </div>
                <div className="pp-clip-telemetry">
                  <span>{clip.hookMotion}</span>
                  <span aria-hidden="true">·</span>
                  <span>{clip.visualPacing}</span>
                  {clip.audio?.openingAudio && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>Audio: {clip.audio.openingAudio}</span>
                    </>
                  )}
                </div>
              </div>

              <div className="pp-clip-actions">
                <button
                  type="button"
                  className="pp-btn-ghost"
                  onClick={() => setSafeZoneOpen(true)}
                  title="Preview 9:16 Reels / Shorts safe zones"
                >
                  <Eye size={12} aria-hidden="true" />
                  <span>Safe Zones</span>
                </button>
                <button
                  type="button"
                  className="pp-icon-btn"
                  onClick={() => {
                    setIsPlayingClip(false);
                    setSafeZoneOpen(false);
                    setLoopingHook(false);
                    setClipTime(0);
                    onClipChange(null);
                  }}
                  aria-label="Remove attached video clip"
                  title="Remove clip"
                >
                  <X size={14} />
                </button>
              </div>
            </div>

            <ClipPulseMap
              clip={clip}
              currentTime={clipTime}
              loopingHook={loopingHook}
              onToggleHookLoop={handleToggleHookLoop}
              onSeek={handleSeekClip}
            />

            {Array.isArray(clip.thumbnails) && clip.thumbnails.length > 0 && (
              <div className="pp-clip-frames" aria-label="Sampled video frames across clip">
                {clip.thumbnails.map((frame, i) => (
                  <button
                    key={`${i}-${frame.time}`}
                    type="button"
                    className="pp-clip-frame"
                    onClick={() => handleSeekClip(frame.t ?? 0)}
                    title={`Jump to ${frame.time}`}
                  >
                    <img src={frame.url} alt={`Frame at ${frame.time}`} />
                    <span className="pp-clip-frame-time">{frame.time}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {abOpen && (
          <div className="pp-ab-composer">
            <div className="pp-field-header">
              <label htmlFor="post-idea-b-input" className="pp-label">
                Variant B hook or angle <span className="pp-optional-badge">side-by-side battle</span>
              </label>
            </div>
            <textarea
              id="post-idea-b-input"
              className="pp-textarea pp-textarea-compact"
              rows={3}
              value={ideaB}
              onChange={(e) => onIdeaBChange(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={loading}
              placeholder="Write a sharper opening hook or alternate format to compare against your main idea..."
            />
          </div>
        )}

        {labOpen && (
          <HookCaptionLab
            idea={idea}
            caption={caption}
            onCaptionChange={onCaptionChange}
            disabled={loading}
          />
        )}
      </div>

      <div className="pp-composer-meta">
        <div className="pp-field">
          <label htmlFor="post-niche-input" className="pp-label">
            Niche <span className="pp-optional-badge">optional</span>
          </label>
          <input
            id="post-niche-input"
            type="text"
            className="pp-input"
            value={niche}
            onChange={(e) => onNicheChange(e.target.value)}
            disabled={loading}
            placeholder="Finance, fitness, comedy... (auto-detected if blank)"
          />
        </div>

        <div className="pp-field">
          <span className="pp-label">
            Usual views <span className="pp-optional-badge">optional</span>
          </span>
          <UsualViewsSelector value={band} onChange={onBandChange} disabled={loading} />
        </div>
      </div>

      <div className="pp-composer-footer">
        <span className="pp-footer-note">
          {selectedBand ? (
            <>
              Estimating realistic reach against your <strong>{selectedBand.label}</strong>{" "}
              baseline.
            </>
          ) : (
            "Select usual views to unlock a calibrated reach estimate."
          )}
        </span>

        <div className="pp-composer-footer-actions">
          {(idea.trim() || clip) && onSaveDraft && (
            <button
              type="button"
              className="pp-btn-ghost"
              onClick={onSaveDraft}
              disabled={loading}
              title="Save this video draft to Projects"
            >
              <FolderPlus size={14} aria-hidden="true" />
              <span>{activeProject ? "Update Project" : "Save Draft"}</span>
            </button>
          )}

          <button type="submit" className="pp-btn-primary" disabled={loading} aria-busy={loading}>
            {loading ? (
              <>
                <Loader2 size={15} className="pp-spin" aria-hidden="true" />
                <span>{isComparing ? "Comparing A vs B..." : "Analyzing Idea..."}</span>
              </>
            ) : (
              <>
                <span>{isComparing ? "Compare A vs B" : "Analyze Idea"}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>
    </form>

      <SafeZonePreviewModal
        isOpen={safeZoneOpen}
        clip={clip}
        igHandle={igProfile?.handle}
        onClose={() => setSafeZoneOpen(false)}
      />
    </>
  );
}
