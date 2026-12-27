import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Clapperboard,
  Crop,
  Disc3,
  FileText,
  Film,
  Loader2,
  Music,
  Plus,
  Scissors,
  Search,
  Sparkles,
  Upload,
  Wand2,
  Zap,
} from "lucide-react";
import { VIBE_PRESETS } from "./videoEditorEngine.js";
import { formatDuration } from "./videoUtils.js";
import EditorGadgetsDeck from "./EditorGadgetsDeck.jsx";
import { playCdTrayServo } from "./sfxSynthesizer.js";

export default function EditorLeftPanel({
  mediaBin,
  loadingFiles,
  aiBusy,
  proMode,
  hasMusic,
  onUploadClick,
  onAppendFromBin,
  onSemanticAiSearch,
  semanticMatches,
  onApplyVibe,
  onRemoveSilences,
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
  onRequestUploadMusic,
  onStampSfxAtPlayhead,
  onJogStepFrames,
  onRollVibeRoulette,
  externalTab = "",
}) {
  const [leftTab, setLeftTab] = useState("media"); // 'media' | 'ai' | 'vibes' | 'deck'
  const [query, setQuery] = useState("");
  const [shortTargetSec, setShortTargetSec] = useState(30);

  useEffect(() => {
    if (externalTab && ["media", "ai", "vibes", "deck"].includes(externalTab)) {
      setLeftTab(externalTab);
    }
  }, [externalTab]);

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
      {/* Tactile Quick CD-ROM Slot right at the top: sliding/clicking jumps straight to Music & Deck */}
      <button
        type="button"
        className={`pp-quick-cd-slot${hasMusic ? " has-disc" : ""}`}
        onClick={() => {
          playCdTrayServo(true);
          setLeftTab("deck");
          onOpenMusicWindow?.();
        }}
        title="Slide out CD-ROM tray to load music beats, SFX & open the Music window"
      >
        <span className={`pp-quick-cd-icon${playing && hasMusic ? " is-spinning" : ""}`}>
          <Disc3 size={13} />
        </span>
        <span className="pp-quick-cd-text">
          {hasMusic ? `CD: ${musicName || "Audio Loaded"}` : "CD Tray · Slide for Music & SFX"}
        </span>
        <span className="pp-quick-cd-eject">⏏</span>
      </button>

      <div className="pp-editor-tabs-wrap is-4" role="tablist" aria-label="Assets, AI, Vibes and Gadgets">
        <button
          type="button"
          role="tab"
          aria-selected={leftTab === "media"}
          className={`pp-seg-tab${leftTab === "media" ? " is-active" : ""}`}
          onClick={() => setLeftTab("media")}
        >
          <Film size={12} />
          <span>Media</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={leftTab === "ai"}
          className={`pp-seg-tab${leftTab === "ai" ? " is-active" : ""}`}
          onClick={() => setLeftTab("ai")}
        >
          <Wand2 size={12} />
          <span>AI</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={leftTab === "vibes"}
          className={`pp-seg-tab${leftTab === "vibes" ? " is-active" : ""}`}
          onClick={() => setLeftTab("vibes")}
        >
          <Sparkles size={12} />
          <span>Vibes</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={leftTab === "deck"}
          className={`pp-seg-tab${leftTab === "deck" ? " is-active" : ""}`}
          onClick={() => setLeftTab("deck")}
          title="CD-ROM Music Tray, MPC SFX Pads, Slate Cut & Jog Wheel"
        >
          <Disc3 size={12} />
          <span>Deck</span>
        </button>
      </div>

      <div className="pp-left-scroll">
        {leftTab === "media" && (
          <div className="pp-left-body">
            <button
              type="button"
              className="pp-btn-primary pp-btn-sm pp-btn-full"
              onClick={onUploadClick}
              disabled={loadingFiles}
            >
              {loadingFiles ? (
                <Loader2 size={13} className="pp-spin" />
              ) : (
                <Upload size={13} />
              )}
              <span>{loadingFiles ? "Importing..." : "Import Media"}</span>
            </button>

            <div className="pp-media-search-row">
              <div className="pp-search-box">
                <Search size={12} />
                <input
                  type="text"
                  placeholder='Search ("bright", "talking", "sunset")'
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && query.trim()) {
                      onSemanticAiSearch(query);
                    }
                  }}
                />
              </div>
              {proMode && query.trim() && (
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-xs"
                  onClick={() => onSemanticAiSearch(query)}
                  disabled={Boolean(aiBusy)}
                  title="Semantic B-Roll Finder"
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
                  ? "Drop MP4, MOV, or WebM clips anywhere to build your Media Bin."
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
                          <img src={item.thumbnailUrl} alt={item.name || "Media library clip thumbnail"} />
                        ) : (
                          <Film size={18} />
                        )}
                        <span className="pp-media-dur">{formatDuration(item.duration)}</span>
                        <button
                          type="button"
                          className="pp-media-add-btn"
                          onClick={() => onAppendFromBin(item)}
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
              <span className="pp-label">One-Tap Viral Short</span>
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
                onClick={() => onMakeItShort(shortTargetSec)}
                disabled={Boolean(aiBusy)}
              >
                <Zap size={13} />
                <span>Make It Short ({shortTargetSec}s Highlight)</span>
              </button>
            </div>

            <div className="pp-ai-tool-list">
              <button
                type="button"
                className="pp-ai-action-card"
                onClick={onRemoveSilences}
                disabled={Boolean(aiBusy)}
              >
                <Scissors size={14} />
                <div>
                  <strong>Auto Remove Silences</strong>
                  <span>Cut dead air pauses (&gt;0.45s)</span>
                </div>
              </button>

              <button
                type="button"
                className="pp-ai-action-card"
                onClick={onOpenEditByText}
              >
                <FileText size={14} />
                <div>
                  <strong>Edit by Text</strong>
                  <span>Delete words to cut video</span>
                </div>
              </button>

              <button
                type="button"
                className="pp-ai-action-card"
                onClick={onGenerateAutoCaptions}
                disabled={Boolean(aiBusy)}
              >
                <Wand2 size={14} />
                <div>
                  <strong>Auto Captions</strong>
                  <span>Generate &amp; time captions</span>
                </div>
              </button>

              <button
                type="button"
                className="pp-ai-action-card"
                onClick={() => onAutoReframe("9:16")}
                disabled={Boolean(aiBusy)}
              >
                <Crop size={14} />
                <div>
                  <strong>Auto Reframe (9:16 Track)</strong>
                  <span>Follows speaker / motion center</span>
                </div>
              </button>

              <button
                type="button"
                className="pp-ai-action-card"
                onClick={onDetectScenes}
                disabled={Boolean(aiBusy)}
              >
                <Clapperboard size={14} />
                <div>
                  <strong>Detect &amp; Split Scenes</strong>
                  <span>Marks visual scene cuts</span>
                </div>
              </button>

              <button
                type="button"
                className="pp-ai-action-card"
                onClick={onBeatSyncCuts}
                disabled={Boolean(aiBusy) || !hasMusic}
                title={hasMusic ? "Sync clip cuts to beat markers" : "Add a music track first"}
              >
                <Music size={14} />
                <div>
                  <strong>Beat-Sync Cuts</strong>
                  <span>{hasMusic ? "Align cuts to music beats" : "Add music track first"}</span>
                </div>
              </button>

              <button
                type="button"
                className="pp-ai-action-card"
                onClick={onBoostSlowZones}
                disabled={Boolean(aiBusy)}
              >
                <Activity size={14} />
                <div>
                  <strong>Energy Fix (Speed Slow Gaps)</strong>
                  <span>Speeds dead sections to 1.4×</span>
                </div>
              </button>
            </div>
          </div>
        )}

        {leftTab === "vibes" && (
          <div className="pp-left-body">
            <p className="pp-setting-sub">
              One-click Vibe Presets coordinate color LUT, transitions, typography, effects, and
              pacing.
            </p>
            <div className="pp-vibe-list">
              {VIBE_PRESETS.map((vb) => (
                <button
                  key={vb.id}
                  type="button"
                  className="pp-vibe-card"
                  onClick={() => onApplyVibe(vb)}
                >
                  <strong>{vb.label}</strong>
                  <span>{vb.desc}</span>
                  <small>Mood: {vb.musicMood}</small>
                </button>
              ))}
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
              onStampSfxAtPlayhead={onStampSfxAtPlayhead}
              onSlapClapperClean={onRemoveSilences}
              onJogStepFrames={onJogStepFrames}
              onRollVibeRoulette={onRollVibeRoulette}
              onOpenMiniGames={onOpenMiniGames}
            />
          </div>
        )}
      </div>
    </div>
  );
}
