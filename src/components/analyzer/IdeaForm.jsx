import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  Bot,
  ChevronDown,
  Clock,
  Eye,
  Film,
  FolderPlus,
  Loader2,
  Paperclip,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Send,
  SlidersHorizontal,
  Sparkles,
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

const ASSISTANT_STARTERS = [
  "What's missing in my videos?",
  "Compare my top 3 vs bottom 3 videos",
  "Why did my recent videos underperform?",
  "3 video ideas based on what already works",
];

const EXAMPLE_IDEAS = [
  {
    label: "Finance Reel",
    idea: "Stop calling a 7% FD safe. Show a 3-step sticky-note math breakdown of tax + inflation in 28 seconds.",
    niche: "Personal Finance",
    caption: "Your 7% FD isn't actually making 7%. Here's the real math.",
  },
  {
    label: "Desk Setup Tip",
    idea: "Turn off your ceiling tube light and use one 45-degree lamp so phone videos stop looking flat and muddy.",
    niche: "Tech & Filming",
    caption: "Your phone camera isn't bad—your overhead light is.",
  },
  {
    label: "Fitness Myth",
    idea: "Why 20 minutes of fasted cardio won't beat fixing your sleep and protein—explained with 3 visual props.",
    niche: "Fitness",
    caption: "Do this before adding another cardio session.",
  },
];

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
  authUser = null,
  connectedPlatforms = [],
  quickAssistantRequest = null,
  onClearQuickAssistant,
  onOpenAccounts,
  activeProject,
  onSaveDraft,
  loading,
  textareaRef,
  onSubmit,
}) {
  const fileInputRef = useRef(null);
  const previewVideoRef = useRef(null);
  const chartWrapRef = useRef(null);
  const chatScrollRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isPlayingClip, setIsPlayingClip] = useState(false);
  const [readingClip, setReadingClip] = useState(false);
  const [safeZoneOpen, setSafeZoneOpen] = useState(false);
  const [moreOptionsOpen, setMoreOptionsOpen] = useState(false);
  const [clipTime, setClipTime] = useState(0);
  const [loopingHook, setLoopingHook] = useState(false);
  const [assistantFlipped, setAssistantFlipped] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [assistantContextLabel, setAssistantContextLabel] = useState("");
  const [assistantNeedsConnect, setAssistantNeedsConnect] = useState(false);
  const [chatMessages, setChatMessages] = useState([
    {
      role: "assistant",
      content:
        "Hey! I'm your GritReach Creator Assistant. Ask what's missing in your videos, compare your top vs bottom performers, or brainstorm your next video.",
    },
  ]);
  const { ref: glassRef, glassProps } = useLiquidGlass(0.32);

  const selectedBand = VIEW_BANDS.find((item) => item.value === band);
  const isComparing = Boolean(abOpen && ideaB?.trim());
  const sendAssistantRef = useRef(null);

  useEffect(() => {
    if (!quickAssistantRequest?.text) return;
    setAssistantFlipped(true);
    window.setTimeout(() => {
      sendAssistantRef.current?.(quickAssistantRequest.text);
    }, 60);
    onClearQuickAssistant?.();
  }, [quickAssistantRequest, onClearQuickAssistant]);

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
      window.setTimeout(() => {
        chartWrapRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, 140);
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

  async function sendAssistantMessage(rawText) {
    const text = String(rawText ?? chatInput).trim();
    if (!text || chatBusy) return;
    const nextHistory = [...chatMessages, { role: "user", content: text }];
    setChatMessages(nextHistory);
    setChatInput("");
    setChatBusy(true);
    window.setTimeout(() => {
      chatScrollRef.current?.scrollTo({ top: chatScrollRef.current.scrollHeight, behavior: "smooth" });
    }, 30);

    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: nextHistory }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.contextLabel) {
        setAssistantContextLabel(data.contextLabel);
      }
      if (typeof data?.channelConnected === "boolean") {
        setAssistantNeedsConnect(!data.channelConnected);
      }
      if (res.status === 401 || data.code === "auth_required") {
        window.dispatchEvent(
          new CustomEvent("pp:open-auth", {
            detail: { reason: data.error || "Sign in free to keep chatting with the Assistant." },
          })
        );
      } else if (res.status === 402 || data.code === "upgrade_required") {
        window.dispatchEvent(
          new CustomEvent("pp:open-pricing", {
            detail: { reason: data.error || "Daily free limit reached." },
          })
        );
      }
      const reply = res.ok && data?.reply
        ? data.reply
        : data?.error || "Could not reach the assistant right now. Try again in a second.";
      setChatMessages((prev) => [...prev, { role: "assistant", content: reply }]);
    } catch {
      setChatMessages((prev) => [
        ...prev,
        { role: "assistant", content: "Network issue reaching GritReach Assistant. Try again shortly." },
      ]);
    } finally {
      setChatBusy(false);
      window.setTimeout(() => {
        chatScrollRef.current?.scrollTo({ top: chatScrollRef.current.scrollHeight, behavior: "smooth" });
      }, 40);
    }
  }
  sendAssistantRef.current = sendAssistantMessage;

  function openAssistantWithPrompt(promptText) {
    setAssistantFlipped(true);
    window.setTimeout(() => {
      sendAssistantMessage(promptText);
    }, 60);
  }

  const connectedChannelNames = (connectedPlatforms || []).map((p) =>
    p === "youtube" ? "YouTube" : p === "instagram" ? "Instagram" : p === "facebook" ? "Facebook" : p
  );

  return (
    <>
      <div className={`pp-composer-flip-scene${assistantFlipped ? " is-flipped" : ""}`}>
        <div className="pp-composer-flip-inner">
          {/* FRONT FACE: What is your next video about? */}
          <form
            ref={glassRef}
            {...glassProps}
            className={`pp-composer pp-glass pp-composer-face is-front${isDragging ? " is-dragging" : ""}`}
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
            What is your next video about?
          </label>
          <div className="pp-field-header-right">
            <button
              type="button"
              className="pp-flip-assistant-btn"
              onClick={() => setAssistantFlipped(true)}
              title="Flip card to chat with the GritReach AI Assistant about the app, Reels, Shorts & videos"
            >
              <Bot size={12} aria-hidden="true" />
              <span>Flip · AI Assistant</span>
              <RotateCw size={11} aria-hidden="true" />
            </button>
            <span className="pp-shortcut-hint" aria-hidden="true">
              ⌘/Ctrl + Enter
            </span>
          </div>
        </div>

        <div className="pp-channel-aware-strip">
          {connectedChannelNames.length > 0 ? (
            <span className="pp-channel-aware-badge is-connected">
              <Sparkles size={11} aria-hidden="true" />
              <span>Using your {connectedChannelNames.join(" & ")} channel data</span>
            </span>
          ) : (
            <button
              type="button"
              className="pp-channel-aware-badge is-disconnected"
              onClick={() => onOpenAccounts?.()}
            >
              <span>Connect YouTube / IG for channel-tailored coaching</span>
            </button>
          )}
          <div className="pp-channel-starter-row">
            {[
              "What's missing in my videos?",
              "Compare my top 3 vs bottom 3 videos",
              "3 video ideas based on what already works",
            ].map((q) => (
              <button
                key={q}
                type="button"
                className="pp-mini-link-btn"
                onClick={() => openAssistantWithPrompt(q)}
              >
                {q}
              </button>
            ))}
          </div>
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
          placeholder="Example: 30-second Reel explaining why fixed deposits lose to inflation, using 3 sticky notes on a desk..."
        />

        {!idea.trim() && !clip && (
          <div className="pp-example-chips" aria-label="Try an example idea">
            <span className="pp-example-label">Try an example:</span>
            {EXAMPLE_IDEAS.map((ex) => (
              <button
                key={ex.label}
                type="button"
                className="pp-mini-link-btn"
                onClick={() => {
                  onIdeaChange(ex.idea);
                  if (!niche.trim()) onNicheChange(ex.niche);
                  if (!caption.trim()) onCaptionChange(ex.caption);
                }}
              >
                {ex.label}
              </button>
            ))}
          </div>
        )}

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
              title="Optional: upload a short video to check pacing, silence gaps, and safe zones"
            >
              {readingClip ? (
                <Loader2 size={13} className="pp-spin" aria-hidden="true" />
              ) : (
                <Paperclip size={13} aria-hidden="true" />
              )}
              <span>{clip ? "Replace Video Clip" : "Add Video Clip"}</span>
            </button>

            <button
              type="button"
              className={`pp-attach-btn${moreOptionsOpen ? " is-active" : ""}`}
              onClick={() => setMoreOptionsOpen((v) => !v)}
              aria-expanded={moreOptionsOpen}
              disabled={loading}
            >
              <SlidersHorizontal size={13} aria-hidden="true" />
              <span>More Options</span>
              <ChevronDown size={12} aria-hidden="true" />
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

            <div ref={chartWrapRef}>
              <ClipPulseMap
                clip={clip}
                currentTime={clipTime}
                loopingHook={loopingHook}
                onToggleHookLoop={handleToggleHookLoop}
                onSeek={handleSeekClip}
              />
            </div>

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
                Second Hook Option (B){" "}
                <span className="pp-optional-badge">we&apos;ll compare A vs B side by side</span>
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
              placeholder="Write a second way to open this video so we can tell you which one is stronger..."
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

      {moreOptionsOpen && (
        <div className="pp-composer-meta">
          <div className="pp-field" style={{ gridColumn: "1 / -1" }}>
            <div className="pp-attach-actions">
              <button
                type="button"
                className={`pp-attach-btn${labOpen ? " is-active" : ""}`}
                onClick={onToggleLab}
                aria-expanded={labOpen}
                disabled={loading}
              >
                <Clock size={13} aria-hidden="true" />
                <span>Hook 3s Timer &amp; Caption Preview</span>
              </button>
              <button
                type="button"
                className={`pp-attach-btn${abOpen ? " is-active" : ""}`}
                onClick={onToggleAb}
                aria-expanded={abOpen}
                disabled={loading}
              >
                <Split size={13} aria-hidden="true" />
                <span>{abOpen ? "Hide Second Hook" : "Compare 2 Hooks (A/B)"}</span>
              </button>
            </div>
          </div>

          <div className="pp-field">
            <label htmlFor="post-niche-input" className="pp-label">
              Topic / Niche <span className="pp-optional-badge">optional</span>
            </label>
            <input
              id="post-niche-input"
              type="text"
              className="pp-input"
              value={niche}
              onChange={(e) => onNicheChange(e.target.value)}
              disabled={loading}
              placeholder="Gaming, cooking, finance, tech... (auto-detected if empty)"
            />
          </div>

          <div className="pp-field">
            <span className="pp-label">
              Your usual views <span className="pp-optional-badge">optional</span>
            </span>
            <UsualViewsSelector value={band} onChange={onBandChange} disabled={loading} />
          </div>
        </div>
      )}

      <div className="pp-composer-footer">
        <span className="pp-footer-note">
          {selectedBand ? (
            <>
              We&apos;ll estimate realistic views based on your usual{" "}
              <strong>{selectedBand.label}</strong> range.
            </>
          ) : (
            "Tip: pick your usual views above if you want a realistic view prediction."
          )}
        </span>

        <div className="pp-composer-footer-actions">
          {(idea.trim() || clip) && onSaveDraft && (
            <button
              type="button"
              className="pp-btn-ghost"
              onClick={onSaveDraft}
              disabled={loading}
              title="Save this draft to Your Videos"
            >
              <FolderPlus size={14} aria-hidden="true" />
              <span>{activeProject ? "Update Project" : "Save to Your Videos"}</span>
            </button>
          )}

          <button type="submit" className="pp-btn-primary" disabled={loading} aria-busy={loading}>
            {loading ? (
              <>
                <Loader2 size={15} className="pp-spin" aria-hidden="true" />
                <span>{isComparing ? "Comparing Both Hooks..." : "Checking Video..."}</span>
              </>
            ) : (
              <>
                <span>{isComparing ? "Compare Both Hooks" : "Check My Video"}</span>
                <ArrowRight size={15} aria-hidden="true" />
              </>
            )}
          </button>
        </div>
      </div>
    </form>

          {/* BACK FACE: GritReach AI Creator Assistant Chatbot */}
          <div className="pp-composer pp-glass pp-composer-face is-back pp-assistant-card">
            <div className="pp-assistant-head">
              <div className="pp-assistant-title-row">
                <span className="pp-assistant-badge" aria-hidden="true">
                  <Sparkles size={14} />
                </span>
                <div>
                  <h2 className="pp-assistant-title">GritReach AI Assistant</h2>
                  <p className="pp-assistant-sub">
                    {assistantContextLabel ||
                      (authUser && connectedPlatforms.length > 0
                        ? `Ready with your ${connectedPlatforms.join(" + ")} connection`
                        : "General mode — connect a channel for tailored feedback")}
                  </p>
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {(assistantNeedsConnect || (!authUser || connectedPlatforms.length === 0)) && onOpenAccounts && (
                  <button
                    type="button"
                    className="pp-mini-link-btn"
                    onClick={onOpenAccounts}
                  >
                    Connect Channel
                  </button>
                )}
                <button
                  type="button"
                  className="pp-flip-assistant-btn"
                  onClick={() => setAssistantFlipped(false)}
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  <span>Flip back</span>
                </button>
              </div>
            </div>

            <div ref={chatScrollRef} className="pp-assistant-log">
              {chatMessages.map((msg, idx) => (
                <div
                  key={idx}
                  className={`pp-assistant-bubble${msg.role === "user" ? " is-user" : " is-bot"}`}
                >
                  {String(msg.content || "")
                    .split(/\n+/)
                    .filter(Boolean)
                    .map((para, pIdx) => (
                      <p key={pIdx} style={{ margin: pIdx === 0 ? 0 : "6px 0 0" }}>
                        {para}
                      </p>
                    ))}
                </div>
              ))}
              {chatBusy && (
                <div className="pp-assistant-bubble is-bot is-thinking">
                  <Loader2 size={13} className="pp-spin" />
                  <span>Thinking…</span>
                </div>
              )}
            </div>

            <div className="pp-assistant-starters">
              {ASSISTANT_STARTERS.map((q) => (
                <button
                  key={q}
                  type="button"
                  className="pp-mini-link-btn"
                  disabled={chatBusy}
                  onClick={() => sendAssistantMessage(q)}
                >
                  {q}
                </button>
              ))}
            </div>

            <div className="pp-assistant-input-row">
              <input
                type="text"
                className="pp-input"
                placeholder="Ask anything about GritReach, hooks, Reels, editing..."
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    sendAssistantMessage();
                  }
                }}
                disabled={chatBusy}
              />
              <button
                type="button"
                className="pp-btn-primary"
                disabled={chatBusy || !chatInput.trim()}
                onClick={() => sendAssistantMessage()}
              >
                {chatBusy ? <Loader2 size={14} className="pp-spin" /> : <Send size={14} />}
                <span>Ask</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <SafeZonePreviewModal
        isOpen={safeZoneOpen}
        clip={clip}
        igHandle={igProfile?.handle}
        onClose={() => setSafeZoneOpen(false)}
      />
    </>
  );
}
