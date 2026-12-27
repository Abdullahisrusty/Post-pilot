import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowLeftRight,
  Clapperboard,
  Crop,
  Disc3,
  FileText,
  Film,
  Image as ImageIcon,
  Loader2,
  Music,
  Plus,
  Scissors,
  Search,
  Sparkles,
  Upload,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import {
  FILTER_PRESETS,
  TRANSITION_EASINGS,
  TRANSITION_TYPES,
  VIBE_PRESETS,
} from "./videoEditorEngine.js";
import { SILENCE_SENSITIVITIES } from "./silenceDetector.js";
import { formatDuration } from "./videoUtils.js";
import EditorGadgetsDeck from "./EditorGadgetsDeck.jsx";
import { playCdTrayServo } from "./sfxSynthesizer.js";

const VALID_TABS = ["media", "ai", "transitions", "looks", "deck"];

export default function EditorLeftPanel({
  mediaBin = [],
  loadingFiles = false,
  aiBusy = "",
  proMode = false,
  hasMusic = false,
  clipsCount = 0,
  selectedClip = null,
  activeSeamClip = null,
  onUploadClick,
  onUploadImageClick,
  onUploadBgImageClick,
  onRequestUploadMusic,
  onAppendFromBin,
  onRemoveFromBin,
  onSemanticAiSearch,
  semanticMatches = null,
  onPreviewLookOrVibe,
  onApplyColorLook,
  onApplyVibe,
  onApplyTransitionToSeam,
  onApplyTransitionAll,
  onScanSilences,
  onApplySilenceCuts,
  onClearSilencePreview,
  silenceSensitivity = "balanced",
  onChangeSilenceSensitivity,
  silencePreview = null,
  onDetectScenes,
  onAutoReframe,
  onBeatSyncCuts,
  onGenerateAutoCaptions,
  onOpenEditByText,
  onMakeItShort,
  onBoostSlowZones,
  playing = false,
  musicName = "",
  onOpenMusicWindow,
  onLoadMusicFile,
  externalTab = "",
}) {
  const [leftTab, setLeftTab] = useState("media");
  const [query, setQuery] = useState("");
  const [shortTargetSec, setShortTargetSec] = useState(30);
  const [trDuration, setTrDuration] = useState(0.45);
  const [trEasing, setTrEasing] = useState("smooth");

  useEffect(() => {
    const mapped = externalTab === "vibes" ? "looks" : externalTab;
    if (mapped && VALID_TABS.includes(mapped)) {
      setLeftTab(mapped);
    }
  }, [externalTab]);

  const seamTarget = activeSeamClip || selectedClip;
  const activeSeamTr = seamTarget?.transitionIn || {
    type: "none",
    durationSec: 0.45,
    easing: "smooth",
  };

  useEffect(() => {
    if (activeSeamTr?.durationSec || activeSeamTr?.duration) {
      setTrDuration(Number(activeSeamTr.durationSec ?? activeSeamTr.duration) || 0.45);
    }
    if (activeSeamTr?.easing) {
      setTrEasing(activeSeamTr.easing);
    }
  }, [activeSeamTr?.durationSec, activeSeamTr?.duration, activeSeamTr?.easing]);

  const filteredMedia = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return mediaBin;
    const aiMatchIds = semanticMatches
      ? new Map(semanticMatches.map((m, idx) => [m.clipId, { ...m, rank: idx }]))
      : null;

    return [...mediaBin]
      .filter((item) => {
        if (aiMatchIds?.has(item.id)) return true;
        const hay = `${item.name} ${(item.semanticTags || []).join(" ")}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        const ra = aiMatchIds?.get(a.id)?.rank ?? 999;
        const rb = aiMatchIds?.get(b.id)?.rank ?? 999;
        return ra - rb;
      });
  }, [mediaBin, query, semanticMatches]);

  return (
    <div className="pp-editor-left-inner">
      <button
        type="button"
        className={`pp-quick-cd-slot${hasMusic ? " has-disc" : ""}`}
        onClick={() => {
          playCdTrayServo(true);
          setLeftTab("deck");
          onOpenMusicWindow?.();
        }}
        title="Slide out CD tray to load beats or jump to Music mixer"
      >
        <span className={`pp-quick-cd-icon${playing && hasMusic ? " is-spinning" : ""}`}>
          <Disc3 size={13} strokeWidth={1.5} />
        </span>
        <span className="pp-quick-cd-text">
          {hasMusic ? `CD: ${musicName || "Audio Loaded"}` : "CD Tray · Beats & Music"}
        </span>
        <span className="pp-quick-cd-eject">⏏</span>
      </button>

      <div
        className="pp-editor-tabs-wrap is-5"
        role="tablist"
        aria-label="Media, AI cuts, Transitions, Color Looks, and Deck"
      >
        <button
          type="button"
          role="tab"
          aria-selected={leftTab === "media"}
          className={`pp-seg-tab${leftTab === "media" ? " is-active" : ""}`}
          onClick={() => setLeftTab("media")}
        >
          <Film size={12} strokeWidth={1.5} />
          <span>Media</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={leftTab === "ai"}
          className={`pp-seg-tab${leftTab === "ai" ? " is-active" : ""}`}
          onClick={() => setLeftTab("ai")}
        >
          <Wand2 size={12} strokeWidth={1.5} />
          <span>AI Cuts</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={leftTab === "transitions"}
          className={`pp-seg-tab${leftTab === "transitions" ? " is-active" : ""}`}
          onClick={() => setLeftTab("transitions")}
        >
          <ArrowLeftRight size={12} strokeWidth={1.5} />
          <span>Cuts</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={leftTab === "looks"}
          className={`pp-seg-tab${leftTab === "looks" ? " is-active" : ""}`}
          onClick={() => setLeftTab("looks")}
        >
          <Sparkles size={12} strokeWidth={1.5} />
          <span>Looks</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={leftTab === "deck"}
          className={`pp-seg-tab${leftTab === "deck" ? " is-active" : ""}`}
          onClick={() => setLeftTab("deck")}
          title="CD-ROM Music Tray"
        >
          <Disc3 size={12} strokeWidth={1.5} />
          <span>Deck</span>
        </button>
      </div>

      <div className="pp-left-scroll">
        {leftTab === "media" && (
          <div className="pp-left-body">
            <div className="pp-media-primary-actions">
              <button
                type="button"
                className="pp-btn-primary pp-btn-sm pp-btn-full"
                onClick={onUploadClick}
                disabled={loadingFiles}
              >
                {loadingFiles ? (
                  <Loader2 size={13} className="pp-spin" />
                ) : (
                  <Upload size={13} strokeWidth={1.6} />
                )}
                <span>{loadingFiles ? "Importing..." : "Import Video / Files"}</span>
              </button>

              <button
                type="button"
                className="pp-upload-mp3-btn pp-btn-full"
                onClick={onRequestUploadMusic}
              >
                <Music size={14} strokeWidth={1.7} />
                <span>{hasMusic ? "Replace MP3 / Audio" : "Upload MP3 / Audio"}</span>
              </button>

              <div className="pp-project-row-2">
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-xs"
                  onClick={onUploadImageClick}
                  title="Upload PNG/JPG/WEBP over video"
                >
                  <ImageIcon size={12} strokeWidth={1.6} />
                  <span>+ Over Video</span>
                </button>
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-xs"
                  onClick={onUploadBgImageClick}
                  title="Upload image behind video"
                >
                  <ImageIcon size={12} strokeWidth={1.6} />
                  <span>+ Behind Video</span>
                </button>
              </div>
            </div>

            <div className="pp-media-search-row">
              <div className="pp-search-box">
                <Search size={12} strokeWidth={1.5} />
                <input
                  type="text"
                  placeholder='Search ("bright", "talking", "sunset")'
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && query.trim()) {
                      onSemanticAiSearch?.(query);
                    }
                  }}
                />
              </div>
              {proMode && query.trim() && (
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-xs"
                  onClick={() => onSemanticAiSearch?.(query)}
                  disabled={Boolean(aiBusy)}
                  title="Find matching clips by mood or subject"
                >
                  Find
                </button>
              )}
            </div>

            {loadingFiles && (
              <div className="pp-media-skeletons" aria-hidden="true">
                <div className="pp-skel-thumb" />
                <div className="pp-skel-thumb" />
              </div>
            )}

            {filteredMedia.length === 0 && !loadingFiles ? (
              <p className="pp-setting-sub">
                {mediaBin.length === 0
                  ? "Drop MP4, MOV, MP3, WAV, PNG, or JPG files anywhere to build your bin."
                  : "No clips matched that search."}
              </p>
            ) : (
              <div className="pp-media-grid">
                {filteredMedia.map((item) => {
                  const matchNote = semanticMatches?.find((m) => m.clipId === item.id)?.reason;
                  return (
                    <div
                      key={item.id}
                      className="pp-media-card"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer?.setData("application/x-postpilot-clip-id", item.id);
                      }}
                      title="Drag onto timeline or click + to insert"
                    >
                      <div className="pp-media-thumb-wrap">
                        {item.thumbnailUrl ? (
                          <img
                            src={item.thumbnailUrl}
                            alt={item.name || "Media library clip thumbnail"}
                          />
                        ) : (
                          <Film size={18} />
                        )}
                        <span className="pp-media-dur">{formatDuration(item.duration)}</span>
                        <button
                          type="button"
                          className="pp-corner-x pp-media-remove-x"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemoveFromBin?.(item.id);
                          }}
                          title="Remove from Media Bin"
                          aria-label={`Remove ${item.name} from bin`}
                        >
                          <X size={10} strokeWidth={2.2} />
                        </button>
                        <button
                          type="button"
                          className="pp-media-add-btn"
                          onClick={() => onAppendFromBin?.(item)}
                          title="Add to timeline"
                          aria-label={`Add ${item.name} to timeline`}
                        >
                          <Plus size={12} />
                        </button>
                      </div>
                      <div className="pp-media-meta">
                        <strong className="pp-media-name">{item.name}</strong>
                        <span className="pp-media-tags">
                          {matchNote || (item.semanticTags || []).slice(0, 3).join(" · ")}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {leftTab === "ai" && (
          <div className="pp-left-body">
            {aiBusy && (
              <div className="pp-ai-status-pill">
                <Loader2 size={12} className="pp-spin" />
                <span>{aiBusy}</span>
              </div>
            )}

            <div className="pp-ai-tool-group">
              <span className="pp-label">One-Tap Highlight Short</span>
              <div className="pp-pill-group">
                {[15, 30, 60].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    className={`pp-view-pill${shortTargetSec === sec ? " is-active" : ""}`}
                    onClick={() => setShortTargetSec(sec)}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="pp-btn-primary pp-btn-sm pp-btn-full"
                onClick={() => onMakeItShort?.(shortTargetSec)}
                disabled={Boolean(aiBusy)}
              >
                <Zap size={13} strokeWidth={1.6} />
                <span>Make It Short ({shortTargetSec}s)</span>
              </button>
            </div>

            <div className="pp-ai-tool-group">
              <div className="pp-field-header">
                <span className="pp-label">Cut Quiet Pauses</span>
                <span className="pp-optional-badge">Local</span>
              </div>
              <div className="pp-pill-group">
                {SILENCE_SENSITIVITIES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`pp-view-pill${silenceSensitivity === s.id ? " is-active" : ""}`}
                    onClick={() => onChangeSilenceSensitivity?.(s.id)}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="pp-btn-ghost pp-btn-sm pp-btn-full"
                onClick={() => onScanSilences?.(silenceSensitivity)}
                disabled={Boolean(aiBusy)}
              >
                <Scissors size={13} strokeWidth={1.6} />
                <span>Find Quiet Pauses</span>
              </button>

              {silencePreview && (
                <div className="pp-silence-preview-box">
                  <span className="pp-silence-preview-msg">
                    {silencePreview.pauseCount > 0
                      ? `Found ${silencePreview.pauseCount} quiet pause${
                          silencePreview.pauseCount > 1 ? "s" : ""
                        } · Saves ${silencePreview.savedSec.toFixed(1)}s`
                      : "No long pauses found with this setting."}
                  </span>
                  {silencePreview.pauseCount > 0 && (
                    <div className="pp-silence-preview-actions">
                      <button
                        type="button"
                        className="pp-btn-primary pp-btn-xs"
                        onClick={onApplySilenceCuts}
                      >
                        Cut Pauses
                      </button>
                      <button
                        type="button"
                        className="pp-btn-ghost pp-btn-xs"
                        onClick={onClearSilencePreview}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="pp-ai-tool-list">
              <button
                type="button"
                className="pp-ai-action-card"
                onClick={onOpenEditByText}
              >
                <FileText size={14} strokeWidth={1.5} />
                <div>
                  <strong>Edit by Text</strong>
                  <span>Delete words to trim video</span>
                </div>
              </button>

              <button
                type="button"
                className="pp-ai-action-card"
                onClick={onGenerateAutoCaptions}
                disabled={Boolean(aiBusy)}
              >
                <Wand2 size={14} strokeWidth={1.5} />
                <div>
                  <strong>Auto Captions</strong>
                  <span>Generate animated captions</span>
                </div>
              </button>

              <button
                type="button"
                className="pp-ai-action-card"
                onClick={() => onAutoReframe?.("9:16")}
                disabled={Boolean(aiBusy)}
              >
                <Crop size={14} strokeWidth={1.5} />
                <div>
                  <strong>Follow Subject (9:16)</strong>
                  <span>Keeps speaker centered automatically</span>
                </div>
              </button>

              <button
                type="button"
                className="pp-ai-action-card"
                onClick={onDetectScenes}
                disabled={Boolean(aiBusy)}
              >
                <Clapperboard size={14} strokeWidth={1.5} />
                <div>
                  <strong>Mark Scene Cuts</strong>
                  <span>Drop markers at shot changes</span>
                </div>
              </button>

              <button
                type="button"
                className="pp-ai-action-card"
                onClick={onBeatSyncCuts}
                disabled={Boolean(aiBusy) || !hasMusic}
                title={hasMusic ? "Sync clip cuts to music beats" : "Upload MP3 / Audio first"}
              >
                <Music size={14} strokeWidth={1.5} />
                <div>
                  <strong>Beat-Sync Cuts</strong>
                  <span>{hasMusic ? "Align cuts to music beats" : "Upload audio first"}</span>
                </div>
              </button>

              <button
                type="button"
                className="pp-ai-action-card"
                onClick={onBoostSlowZones}
                disabled={Boolean(aiBusy)}
              >
                <Activity size={14} strokeWidth={1.5} />
                <div>
                  <strong>Speed Up Slow Parts</strong>
                  <span>Smoothly boosts slow sections to 1.4×</span>
                </div>
              </button>
            </div>
          </div>
        )}

        {leftTab === "transitions" && (
          <div className="pp-left-body">
            <div className="pp-field-header">
              <span className="pp-label">Cut Transitions</span>
              <span className="pp-optional-badge">
                {clipsCount > 1 ? "Select seam" : "Need 2+ clips"}
              </span>
            </div>
            <p className="pp-setting-sub">
              Smoothly blends the end of Clip A into the start of Clip B with no black flash.
            </p>

            <div className="pp-field">
              <div className="pp-field-header">
                <span className="pp-label">Duration</span>
                <span className="pp-optional-badge">{trDuration.toFixed(2)}s</span>
              </div>
              <input
                type="range"
                min={0.15}
                max={2.0}
                step={0.05}
                value={trDuration}
                onChange={(e) => {
                  const nextDur = Number(e.target.value);
                  setTrDuration(nextDur);
                  if (seamTarget && activeSeamTr.type !== "none") {
                    onApplyTransitionToSeam?.(seamTarget.id, {
                      type: activeSeamTr.type,
                      durationSec: nextDur,
                      easing: trEasing,
                      audioCrossfade: true,
                    });
                  }
                }}
              />
            </div>

            <div className="pp-field">
              <span className="pp-label">Motion Feel</span>
              <div className="pp-pill-group">
                {TRANSITION_EASINGS.map((ez) => (
                  <button
                    key={ez.id}
                    type="button"
                    className={`pp-view-pill${trEasing === ez.id ? " is-active" : ""}`}
                    onClick={() => {
                      setTrEasing(ez.id);
                      if (seamTarget && activeSeamTr.type !== "none") {
                        onApplyTransitionToSeam?.(seamTarget.id, {
                          type: activeSeamTr.type,
                          durationSec: trDuration,
                          easing: ez.id,
                          audioCrossfade: true,
                        });
                      }
                    }}
                  >
                    {ez.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pp-tr-swatch-grid">
              {TRANSITION_TYPES.map((tr) => {
                const isActive = activeSeamTr.type === tr.id;
                return (
                  <button
                    key={tr.id}
                    type="button"
                    className={`pp-tr-swatch-card${isActive ? " is-active" : ""}`}
                    disabled={clipsCount < 2}
                    onClick={() =>
                      onApplyTransitionToSeam?.(seamTarget?.id, {
                        type: tr.id,
                        durationSec: trDuration,
                        easing: trEasing,
                        audioCrossfade: true,
                      })
                    }
                    title={
                      clipsCount < 2
                        ? "Add 2 clips or Split a clip to apply cut transitions"
                        : `Apply ${tr.label} to selected cut`
                    }
                  >
                    <div className={`pp-tr-mini-stage is-${tr.id}`} aria-hidden="true">
                      <span className="pp-tr-card-a">A</span>
                      <span className="pp-tr-card-b">B</span>
                    </div>
                    <strong>{tr.label}</strong>
                  </button>
                );
              })}
            </div>

            {clipsCount > 1 && activeSeamTr.type !== "none" && (
              <button
                type="button"
                className="pp-btn-ghost pp-btn-sm pp-btn-full"
                onClick={() =>
                  onApplyTransitionAll?.({
                    type: activeSeamTr.type,
                    durationSec: trDuration,
                    easing: trEasing,
                    audioCrossfade: true,
                  })
                }
              >
                Apply &ldquo;{TRANSITION_TYPES.find((t) => t.id === activeSeamTr.type)?.label}&rdquo; to All Cuts
              </button>
            )}
          </div>
        )}

        {leftTab === "looks" && (
          <div className="pp-left-body">
            <div className="pp-field">
              <span className="pp-label">Color Looks (Live Preview)</span>
              <p className="pp-setting-sub">
                Click any look to compare Original vs Preview on stage before applying.
              </p>
              <div className="pp-look-grid">
                {FILTER_PRESETS.map((fp) => {
                  const active = selectedClip?.filterPreset === fp.id;
                  return (
                    <button
                      key={fp.id}
                      type="button"
                      className={`pp-look-card${active ? " is-active" : ""}`}
                      onClick={() =>
                        onPreviewLookOrVibe
                          ? onPreviewLookOrVibe({
                              kind: "look",
                              id: fp.id,
                              label: fp.label,
                              patch: {
                                filterPreset: fp.id,
                                brightness: fp.brightness,
                                contrast: fp.contrast,
                                saturate: fp.saturate,
                                warmth: fp.warmth ?? 0,
                                hue: fp.hue ?? 0,
                              },
                            })
                          : onApplyColorLook?.(fp)
                      }
                    >
                      <span
                        className="pp-look-chip"
                        style={{
                          filter: `brightness(${fp.brightness}%) contrast(${fp.contrast}%) saturate(${fp.saturate}%) sepia(${fp.sepia || 0}%) hue-rotate(${fp.hue || 0}deg)`,
                        }}
                      />
                      <strong>{fp.label}</strong>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pp-field">
              <span className="pp-label">One-Click Creator Vibes</span>
              <div className="pp-vibe-list">
                {VIBE_PRESETS.map((vb) => (
                  <button
                    key={vb.id}
                    type="button"
                    className="pp-vibe-card"
                    onClick={() =>
                      onPreviewLookOrVibe
                        ? onPreviewLookOrVibe({
                            kind: "vibe",
                            id: vb.id,
                            label: vb.label,
                            vibe: vb,
                            patch: {
                              filterPreset: vb.filterPreset,
                              brightness: 100,
                              contrast: 100,
                              saturate: 100,
                              effects: vb.effects.map((e) => ({ ...e })),
                            },
                          })
                        : onApplyVibe?.(vb)
                    }
                  >
                    <strong>{vb.label}</strong>
                    <span>{vb.desc}</span>
                    <small>Music feel: {vb.musicMood}</small>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {leftTab === "deck" && (
          <div className="pp-left-body">
            <EditorGadgetsDeck
              playing={playing}
              hasMusic={hasMusic}
              musicName={musicName}
              onOpenMusicWindow={onOpenMusicWindow}
              onLoadMusicFile={onLoadMusicFile}
              onRequestUploadMusic={onRequestUploadMusic}
            />
          </div>
        )}
      </div>
    </div>
  );
}
