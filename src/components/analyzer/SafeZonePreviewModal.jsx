import { useEffect, useRef, useState } from "react";
import {
  Bookmark,
  CheckCircle2,
  Download,
  Eye,
  Heart,
  MessageCircle,
  Pause,
  Play,
  Share2,
  ShieldAlert,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { formatDuration } from "./videoUtils.js";
import { useLiquidGlass } from "./useLiquidGlass.js";

const PLATFORM_ZONES = {
  instagram: {
    id: "instagram",
    label: "Instagram Reels",
    topPct: 14,
    bottomPct: 35,
    leftPct: 6,
    rightPct: 15,
    tip: "Reels UI reserves ~14% top, ~35% bottom, and the right engagement rail. Keep hook captions in the center safe box and stay under 125 chars before the caption fold.",
  },
  youtube: {
    id: "youtube",
    label: "YouTube Shorts",
    topPct: 16,
    bottomPct: 28,
    leftPct: 5,
    rightPct: 16,
    tip: "Shorts UI reserves the top search bar (~16%), bottom title/channel bar (~28%), and right action stack (~16%). Keep Shorts titles under 55–60 chars to prevent truncation.",
  },
  facebook: {
    id: "facebook",
    label: "Facebook Reels",
    topPct: 14,
    bottomPct: 32,
    leftPct: 6,
    rightPct: 15,
    tip: "Facebook Reels overlays profile attribution and audio in the lower third plus right-edge reactions. Keep faces and CTAs centered above the bottom 32%.",
  },
};

/**
 * Local 9:16 platform safe-zone & UI overlay simulator for an attached video clip.
 */
export default function SafeZonePreviewModal({ isOpen, clip, igHandle, onClose }) {
  const videoRef = useRef(null);
  const [platform, setPlatform] = useState("instagram");
  const [overlayMode, setOverlayMode] = useState("zones"); // 'zones' | 'ui' | 'grid' | 'clean'
  const [testHook, setTestHook] = useState("");
  const [hookPosition, setHookPosition] = useState("top-safe"); // 'top-safe' | 'center' | 'lower'
  const [isPlaying, setIsPlaying] = useState(true);
  const [isMuted, setIsMuted] = useState(true);
  const [currentTime, setCurrentTime] = useState(0);
  const [coverSaved, setCoverSaved] = useState(false);

  const { ref: glassRef, glassProps } = useLiquidGlass(0.24);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    setCurrentTime(0);
    setIsPlaying(true);
    const vid = videoRef.current;
    if (vid) {
      vid.currentTime = 0;
      vid.play().catch(() => setIsPlaying(false));
    }
  }, [isOpen, clip?.objectUrl]);

  if (!isOpen || !clip) return null;

  const spec = PLATFORM_ZONES[platform];
  const isVertical = clip.width && clip.height ? clip.height > clip.width : true;
  const displayHandle = igHandle ? `@${igHandle}` : "@creator";

  function togglePlay() {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused) {
      vid.play().catch(() => {});
      setIsPlaying(true);
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  }

  function toggleMute() {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = !vid.muted;
    setIsMuted(vid.muted);
  }

  function handleSeek(e) {
    const next = Number(e.target.value);
    const vid = videoRef.current;
    if (vid && Number.isFinite(next)) {
      vid.currentTime = next;
      setCurrentTime(next);
    }
  }

  function handleExportCover() {
    const vid = videoRef.current;
    if (!vid || !vid.videoWidth || !vid.videoHeight) return;

    const targetW = 1080;
    const targetH = 1920;
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Cover-fit video frame into 1080x1920
    const srcRatio = vid.videoWidth / vid.videoHeight;
    const dstRatio = targetW / targetH;
    let drawW = targetW;
    let drawH = targetH;
    let offsetX = 0;
    let offsetY = 0;

    if (srcRatio > dstRatio) {
      drawH = targetH;
      drawW = targetH * srcRatio;
      offsetX = (targetW - drawW) / 2;
    } else {
      drawW = targetW;
      drawH = targetW / srcRatio;
      offsetY = (targetH - drawH) / 2;
    }

    ctx.fillStyle = "#050507";
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(vid, offsetX, offsetY, drawW, drawH);

    // Burn in test hook text if present
    const label = testHook.trim();
    if (label) {
      ctx.font = "700 46px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const maxBoxW = targetW * 0.76;
      const words = label.split(/\s+/);
      const lines = [];
      let line = "";
      for (const word of words) {
        const testLine = line ? `${line} ${word}` : word;
        if (ctx.measureText(testLine).width > maxBoxW && line) {
          lines.push(line);
          line = word;
        } else {
          line = testLine;
        }
      }
      if (line) lines.push(line);

      const lineH = 58;
      const boxH = lines.length * lineH + 40;
      const boxW = Math.min(
        maxBoxW + 56,
        Math.max(...lines.map((l) => ctx.measureText(l).width)) + 56
      );
      const boxX = (targetW - boxW) / 2;
      const centerY =
        hookPosition === "top-safe"
          ? targetH * 0.24
          : hookPosition === "center"
            ? targetH * 0.46
            : targetH * 0.78;
      const boxY = centerY - boxH / 2;

      ctx.fillStyle = "rgba(9, 9, 11, 0.84)";
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxW, boxH, 18);
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = "#ffffff";
      lines.forEach((l, idx) => {
        const y = boxY + 20 + lineH * (idx + 0.5);
        ctx.fillText(l, targetW / 2, y);
      });
    }

    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const baseName = (clip.name || "postpilot").replace(/\.[^.]+$/, "");
      a.href = url;
      a.download = `${baseName}-cover-1080x1920.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setCoverSaved(true);
      setTimeout(() => setCoverSaved(false), 1800);
    }, "image/png");
  }

  return (
    <div
      className="pp-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pp-safezone-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={glassRef} {...glassProps} className="pp-safezone-modal pp-glass">
        <div className="pp-modal-header">
          <div className="pp-modal-title-row">
            <span className="pp-safezone-badge" aria-hidden="true">
              <Eye size={15} />
            </span>
            <div>
              <h2 id="pp-safezone-title" className="pp-modal-title">
                9:16 Safe-Zone &amp; Hook Preview
              </h2>
              <span className="pp-stub-status">
                Check if UI overlays cover your captions or face before posting
              </span>
            </div>
          </div>

          <button
            type="button"
            className="pp-icon-btn"
            onClick={onClose}
            aria-label="Close safe-zone preview"
          >
            <X size={16} />
          </button>
        </div>

        <div className="pp-safezone-layout">
          {/* Left: 9:16 Phone Viewport */}
          <div className="pp-phone-col">
            <div className="pp-phone-frame">
              <video
                ref={videoRef}
                src={clip.objectUrl}
                className="pp-phone-video"
                muted={isMuted}
                playsInline
                loop
                onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime || 0)}
                onClick={togglePlay}
              />

              {/* Safe Zones Danger Mask */}
              {overlayMode === "zones" && (
                <div className="pp-zones-overlay" aria-hidden="true">
                  <div
                    className="pp-zone-danger pp-zone-top"
                    style={{ height: `${spec.topPct}%` }}
                  >
                    <span>UI top ({spec.topPct}%)</span>
                  </div>
                  <div
                    className="pp-zone-danger pp-zone-bottom"
                    style={{ height: `${spec.bottomPct}%` }}
                  >
                    <span>Caption &amp; nav ({spec.bottomPct}%)</span>
                  </div>
                  <div
                    className="pp-zone-danger pp-zone-left"
                    style={{
                      top: `${spec.topPct}%`,
                      bottom: `${spec.bottomPct}%`,
                      width: `${spec.leftPct}%`,
                    }}
                  />
                  <div
                    className="pp-zone-danger pp-zone-right"
                    style={{
                      top: `${spec.topPct}%`,
                      bottom: `${spec.bottomPct}%`,
                      width: `${spec.rightPct}%`,
                    }}
                  />
                  <div
                    className="pp-zone-safe-box"
                    style={{
                      top: `${spec.topPct}%`,
                      bottom: `${spec.bottomPct}%`,
                      left: `${spec.leftPct}%`,
                      right: `${spec.rightPct}%`,
                    }}
                  >
                    <span className="pp-zone-safe-label">Safe zone</span>
                  </div>
                </div>
              )}

              {/* Simulated Platform Feed HUD */}
              {overlayMode === "ui" && (
                <div className="pp-feed-hud" aria-hidden="true">
                  <div className="pp-feed-hud-top">
                    <span>{spec.label}</span>
                  </div>
                  <div className="pp-feed-hud-right">
                    <div className="pp-hud-icon">
                      <Heart size={16} />
                      <span>Like</span>
                    </div>
                    <div className="pp-hud-icon">
                      <MessageCircle size={16} />
                      <span>Reply</span>
                    </div>
                    <div className="pp-hud-icon">
                      <Share2 size={16} />
                      <span>Send</span>
                    </div>
                    <div className="pp-hud-icon">
                      <Bookmark size={16} />
                    </div>
                  </div>
                  <div className="pp-feed-hud-bottom">
                    <div className="pp-hud-handle">{displayHandle}</div>
                    <div className="pp-hud-caption">
                      Caption &amp; search keywords sit here... more
                    </div>
                    <div className="pp-hud-audio">Original audio · {displayHandle}</div>
                  </div>
                </div>
              )}

              {/* Profile Grid Crop Overlay (3:4 Profile Grid & 1:1 Center) */}
              {overlayMode === "grid" && (
                <div className="pp-zones-overlay" aria-hidden="true">
                  <div className="pp-zone-danger pp-zone-top" style={{ height: "12.5%" }}>
                    <span>Cropped off in 3:4 profile grid</span>
                  </div>
                  <div className="pp-zone-danger pp-zone-bottom" style={{ height: "12.5%" }}>
                    <span>Cropped off in 3:4 profile grid</span>
                  </div>
                  <div
                    className="pp-zone-safe-box"
                    style={{ top: "12.5%", bottom: "12.5%", left: "0%", right: "0%" }}
                  >
                    <span className="pp-zone-safe-label">3:4 Profile Grid Tile</span>
                  </div>
                  <div className="pp-zone-square-guide">
                    <span>1:1 Center</span>
                  </div>
                </div>
              )}

              {/* Optional Test Hook Overlay */}
              {testHook.trim() && (
                <div className={`pp-test-hook-pill is-${hookPosition}`}>{testHook.trim()}</div>
              )}
            </div>

            <div className="pp-phone-controls">
              <button
                type="button"
                className="pp-icon-btn"
                onClick={togglePlay}
                aria-label={isPlaying ? "Pause clip" : "Play clip"}
              >
                {isPlaying ? <Pause size={14} /> : <Play size={14} />}
              </button>

              <input
                type="range"
                min={0}
                max={clip.duration || 1}
                step={0.05}
                value={Math.min(currentTime, clip.duration || 1)}
                onChange={handleSeek}
                className="pp-phone-scrubber"
                aria-label="Seek video clip"
              />

              <span className="pp-phone-time">
                {formatDuration(currentTime)} / {clip.durationFormatted}
              </span>

              <button
                type="button"
                className="pp-icon-btn"
                onClick={toggleMute}
                aria-label={isMuted ? "Unmute clip" : "Mute clip"}
              >
                {isMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
              </button>
            </div>
          </div>

          {/* Right: Controls & Pre-Publish Telemetry */}
          <div className="pp-safezone-controls">
            <div className="pp-field">
              <span className="pp-label">Platform template</span>
              <div className="pp-segmented-3" role="group" aria-label="Platform safe-zone template">
                {Object.values(PLATFORM_ZONES).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={platform === item.id}
                    className={`pp-view-pill${platform === item.id ? " is-active" : ""}`}
                    onClick={() => setPlatform(item.id)}
                  >
                    {item.id === "instagram"
                      ? "IG Reels"
                      : item.id === "youtube"
                        ? "YT Shorts"
                        : "FB Reels"}
                  </button>
                ))}
              </div>
            </div>

            <div className="pp-field">
              <span className="pp-label">Overlay mode</span>
              <div className="pp-segmented-4" role="group" aria-label="Overlay mode">
                {[
                  { id: "zones", label: "Safe Zones" },
                  { id: "ui", label: "Feed UI" },
                  { id: "grid", label: "Grid Crop" },
                  { id: "clean", label: "Clean" },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={overlayMode === m.id}
                    className={`pp-view-pill${overlayMode === m.id ? " is-active" : ""}`}
                    onClick={() => setOverlayMode(m.id)}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pp-field">
              <label htmlFor="pp-test-hook-input" className="pp-label">
                Test on-screen hook text <span className="pp-optional-badge">optional</span>
              </label>
              <input
                id="pp-test-hook-input"
                type="text"
                className="pp-input"
                value={testHook}
                onChange={(e) => setTestHook(e.target.value)}
                placeholder="e.g. Stop keeping cash in FDs"
              />
              <div className="pp-segmented-3" role="group" aria-label="Hook text placement">
                {[
                  { id: "top-safe", label: "Top Safe" },
                  { id: "center", label: "Center" },
                  { id: "lower", label: "Lower (Risk)" },
                ].map((pos) => (
                  <button
                    key={pos.id}
                    type="button"
                    aria-pressed={hookPosition === pos.id}
                    className={`pp-view-pill${hookPosition === pos.id ? " is-active" : ""}`}
                    onClick={() => setHookPosition(pos.id)}
                  >
                    {pos.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pp-safezone-facts">
              <div className="pp-fact-row">
                {isVertical ? (
                  <CheckCircle2 size={14} className="pp-fact-ok" aria-hidden="true" />
                ) : (
                  <ShieldAlert size={14} className="pp-fact-warn" aria-hidden="true" />
                )}
                <span>
                  Framing: <strong>{clip.width}×{clip.height}</strong> ({clip.aspectLabel})
                </span>
              </div>
              <div className="pp-fact-row">
                <CheckCircle2 size={14} className="pp-fact-ok" aria-hidden="true" />
                <span>
                  Opening 2s: <strong>{clip.hookMotion}</strong>
                  {clip.audio?.openingAudio ? ` · ${clip.audio.openingAudio}` : ""}
                </span>
              </div>
              <p className="pp-safezone-tip">{spec.tip}</p>
            </div>

            <button
              type="button"
              className="pp-btn-ghost pp-export-cover-btn"
              onClick={handleExportCover}
              title="Scrub to any frame above and download a 1080×1920 Reel/Short cover PNG"
            >
              <Download size={13} aria-hidden="true" />
              <span>
                {coverSaved
                  ? "Cover PNG downloaded!"
                  : `Export Cover PNG (${formatDuration(currentTime)})`}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
