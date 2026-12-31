import { useEffect, useRef, useState } from "react";
import {
  ArrowUp,
  Bot,
  Clock,
  Eye,
  Film,
  FolderPlus,
  Loader2,
  Paperclip,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Sparkles,
  Split,
  X,
} from "lucide-react";
import UsualViewsSelector from "./UsualViewsSelector.jsx";
import { readVideoClipMetadata } from "./videoUtils.js";
import { useLiquidGlass } from "./useLiquidGlass.js";
import SafeZonePreviewModal from "./SafeZonePreviewModal.jsx";
import ClipPulseMap from "./ClipPulseMap.jsx";
import HookCaptionLab from "./HookCaptionLab.jsx";

/**
 * Minimalist Analyse composer: clean label, unified input box with `+` tools popover
 * on the left, short placeholder, and submit button on the right.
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
  const plusMenuRef = useRef(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isPlayingClip, setIsPlayingClip] = useState(false);
  const [readingClip, setReadingClip] = useState(false);
  const [safeZoneOpen, setSafeZoneOpen] = useState(false);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);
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
        "Hey! I'm your GritReach AI Assistant. Ask anything about your videos, hooks, or editing.",
    },
  ]);
  const { ref: glassRef, glassProps } = useLiquidGlass(0.24);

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

  useEffect(() => {
    if (!plusMenuOpen) return undefined;
    const onDocDown = (e) => {
      if (plusMenuRef.current && !plusMenuRef.current.contains(e.target)) {
        setPlusMenuOpen(false);
      }
    };
    const onKey = (e) => {
      if (e.key === "Escape") setPlusMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [plusMenuOpen]);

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
      const reply =
        res.ok && data?.reply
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

  return (
    <>
      <div className={`pp-composer-flip-scene${assistantFlipped ? " is-flipped" : ""}`}>
        <div className="pp-composer-flip-inner">
          {/* FRONT FACE: Minimalist Analyse Composer */}
          <form
            ref={glassRef}
            {...glassProps}
            className={`pp-composer pp-glass pp-composer-face is-front gr-analyse-form${isDragging ? " is-dragging" : ""}`}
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
            <div className="gr-analyse-field">
              <label htmlFor="post-idea-input" className="gr-analyse-label">
                What is your next video about?
              </label>

              <input
                ref={fileInputRef}
                type="file"
                accept="video/mp4,video/quicktime,video/webm,video/*"
                className="pp-sr-only"
                onChange={handleFileInput}
                disabled={loading || readingClip}
              />

              {/* Unified clean input shell: [+]  Type your idea...  [↑] */}
              <div className="gr-idea-input-shell">
                <div className="gr-plus-anchor" ref={plusMenuRef}>
                  <button
                    type="button"
                    className={`gr-plus-btn${plusMenuOpen ? " is-open" : ""}`}
                    onClick={() => setPlusMenuOpen((prev) => !prev)}
                    aria-label="More tools and attachments"
                    aria-expanded={plusMenuOpen}
                    disabled={loading || readingClip}
                  >
                    {readingClip ? (
                      <Loader2 size={18} className="pp-spin" aria-hidden="true" />
                    ) : (
                      <Plus size={18} strokeWidth={2} aria-hidden="true" />
                    )}
                  </button>

                  {plusMenuOpen && (
                    <div className="gr-plus-menu-popover glass-modal glass-modal-anim" role="menu">
                      <button
                        type="button"
                        role="menuitem"
                        className="gr-plus-menu-item"
                        onClick={() => {
                          setPlusMenuOpen(false);
                          fileInputRef.current?.click();
                        }}
                      >
                        <Paperclip size={15} aria-hidden="true" />
                        <span>{clip ? "Replace Video Clip" : "Attach Video Clip"}</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        className="gr-plus-menu-item"
                        onClick={() => {
                          setPlusMenuOpen(false);
                          setMoreOptionsOpen((v) => !v);
                        }}
                      >
                        <SlidersHorizontal size={15} aria-hidden="true" />
                        <span>{moreOptionsOpen ? "Hide Niche & Views" : "Niche & Usual Views"}</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        className="gr-plus-menu-item"
                        onClick={() => {
                          setPlusMenuOpen(false);
                          onToggleLab?.();
                        }}
                      >
                        <Clock size={15} aria-hidden="true" />
                        <span>{labOpen ? "Hide Hook 3s Timer" : "Hook 3s Timer"}</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        className="gr-plus-menu-item"
                        onClick={() => {
                          setPlusMenuOpen(false);
                          onToggleAb?.();
                        }}
                      >
                        <Split size={15} aria-hidden="true" />
                        <span>{abOpen ? "Hide A/B Hook Compare" : "Compare 2 Hooks (A/B)"}</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        className="gr-plus-menu-item"
                        onClick={() => {
                          setPlusMenuOpen(false);
                          setAssistantFlipped(true);
                        }}
                      >
                        <Bot size={15} aria-hidden="true" />
                        <span>AI Assistant</span>
                      </button>

                      {(idea.trim() || clip) && onSaveDraft && (
                        <button
                          type="button"
                          role="menuitem"
                          className="gr-plus-menu-item"
                          onClick={() => {
                            setPlusMenuOpen(false);
                            onSaveDraft();
                          }}
                        >
                          <FolderPlus size={15} aria-hidden="true" />
                          <span>{activeProject ? "Update Project" : "Save Draft"}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <textarea
                  ref={textareaRef}
                  id="post-idea-input"
                  className="gr-idea-textarea"
                  rows={2}
                  value={idea}
                  onChange={(e) => onIdeaChange(e.target.value)}
                  onKeyDown={handleKeyDown}
                  disabled={loading}
                  placeholder="Type your idea..."
                />

                <button
                  type="submit"
                  className="gr-send-btn"
                  disabled={loading || (!idea.trim() && !clip)}
                  aria-busy={loading}
                  aria-label={isComparing ? "Compare both hooks" : "Analyse idea"}
                >
                  {loading ? (
                    <Loader2 size={17} className="pp-spin" aria-hidden="true" />
                  ) : (
                    <ArrowUp size={18} strokeWidth={2.2} aria-hidden="true" />
                  )}
                </button>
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
                      Second Hook Option (B)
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
                    placeholder="Type second hook..."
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

              {moreOptionsOpen && (
                <div className="pp-composer-meta">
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
                      placeholder="Auto-detected if empty"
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
            </div>
          </form>

          {/* BACK FACE: GritReach AI Assistant */}
          <div className="pp-composer pp-glass pp-composer-face is-back pp-assistant-card">
            <div className="pp-assistant-head">
              <div className="pp-assistant-title-row">
                <span className="pp-assistant-badge" aria-hidden="true">
                  <Sparkles size={14} />
                </span>
                <div>
                  <h2 className="pp-assistant-title">GritReach AI Assistant</h2>
                  {assistantContextLabel && (
                    <p className="pp-assistant-sub">{assistantContextLabel}</p>
                  )}
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                {(assistantNeedsConnect || !authUser || connectedPlatforms.length === 0) &&
                  onOpenAccounts && (
                    <button
                      type="button"
                      className="pp-mini-link-btn"
                      onClick={onOpenAccounts}
                    >
                      Connect
                    </button>
                  )}
                <button
                  type="button"
                  className="pp-flip-assistant-btn"
                  onClick={() => setAssistantFlipped(false)}
                >
                  <RotateCcw size={12} aria-hidden="true" />
                  <span>Back</span>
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

            <div className="pp-assistant-input-row">
              <input
                type="text"
                className="pp-input"
                placeholder="Ask anything..."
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
