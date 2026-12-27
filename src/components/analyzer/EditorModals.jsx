import { useState } from "react";
import {
  Check,
  Command,
  Copy,
  FileText,
  GitBranch,
  GitMerge,
  Keyboard,
  Loader2,
  Mic,
  Scissors,
  Snowflake,
  Sparkles,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { formatDuration } from "./videoUtils.js";

const SHORTCUTS_LIST = [
  { keys: ["Space"], label: "Play / Pause (or Cut in Live Cut mode)" },
  { keys: ["J", "K", "L"], label: "Shuttle Reverse / Pause / Forward" },
  { keys: ["←", "→"], label: "Step 1 frame backward / forward" },
  { keys: ["Shift", "←", "→"], label: "Jump 1 second backward / forward" },
  { keys: ["Home", "End"], label: "Jump to timeline start / end" },
  { keys: ["S"], label: "Split clip at playhead" },
  { keys: ["M"], label: "Add timeline marker" },
  { keys: ["C"], label: "Toggle Live Cut mode" },
  { keys: ["Del"], label: "Delete selected text, sticker, or clip" },
  { keys: ["Ctrl", "K"], label: "Open AI Command Bar" },
  { keys: ["Ctrl", "Z"], label: "Undo" },
  { keys: ["Ctrl", "Shift", "Z"], label: "Redo" },
  { keys: ["?"], label: "Show or hide shortcuts" },
];

const QUICK_COMMANDS = [
  "Remove silences & dead air",
  "Make it cinematic",
  "Make a 30s short highlight",
  "Auto reframe to 9:16 vertical",
  "Sync cuts to music beats",
  "Detect scene cuts",
  "Auto-duck music & match loudness",
  "Add freeze frame here",
];

export function CommandBarModal({
  isOpen,
  busy,
  onClose,
  onRunCommand,
}) {
  const [prompt, setPrompt] = useState("");
  if (!isOpen) return null;

  const submit = (text) => {
    const val = (text ?? prompt).trim();
    if (!val || busy) return;
    onRunCommand(val);
    setPrompt("");
  };

  return (
    <div
      className="pp-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="AI Command Bar"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pp-modal pp-command-modal">
        <div className="pp-command-input-row">
          <Command size={16} className="pp-card-icon" />
          <input
            type="text"
            autoFocus
            className="pp-command-input"
            placeholder='Type an edit command, e.g. "remove silences", "make it cinematic", "9:16"...'
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") submit();
              if (e.key === "Escape") onClose();
            }}
          />
          {busy ? (
            <Loader2 size={15} className="pp-spin" />
          ) : (
            <button type="button" className="pp-btn-primary pp-btn-xs" onClick={() => submit()}>
              Run
            </button>
          )}
        </div>

        <div className="pp-command-suggestions">
          <span className="pp-label">Quick Actions</span>
          <div className="pp-command-list">
            {QUICK_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                className="pp-command-item"
                onClick={() => submit(cmd)}
              >
                <Zap size={12} />
                <span>{cmd}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function BranchesModal({
  isOpen,
  branches,
  activeBranchId,
  onClose,
  onForkBranch,
  onSwitchBranch,
  onMergeBranch,
  onDeleteBranch,
}) {
  const [name, setName] = useState("");
  if (!isOpen) return null;

  return (
    <div
      className="pp-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Timeline Branches"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pp-modal pp-shortcuts-modal">
        <div className="pp-modal-header">
          <div className="pp-modal-title-row">
            <GitBranch size={17} />
            <h2 className="pp-modal-title">Timeline Branches (Version Compare)</h2>
          </div>
          <button type="button" className="pp-icon-btn" onClick={onClose} aria-label="Close">
            <X size={14} />
          </button>
        </div>

        <p className="pp-modal-desc">
          Fork alternate cuts, compare duration and pacing side by side, switch instantly, or merge
          your favorite version back into Main.
        </p>

        <div className="pp-branch-create">
          <input
            type="text"
            className="pp-input pp-input-xs"
            placeholder="Branch name (e.g. Fast Hook Cut)"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button
            type="button"
            className="pp-btn-primary pp-btn-xs"
            onClick={() => {
              onForkBranch(name.trim() || `Cut ${branches.length + 1}`);
              setName("");
            }}
          >
            <GitBranch size={12} />
            <span>Fork Current</span>
          </button>
        </div>

        <div className="pp-branch-grid">
          {branches.map((b) => {
            const isCurrent = b.id === activeBranchId;
            return (
              <div key={b.id} className={`pp-branch-card${isCurrent ? " is-active" : ""}`}>
                <div className="pp-branch-card-head">
                  <strong>{b.name}</strong>
                  {isCurrent && <span className="pp-optional-badge">Active</span>}
                </div>
                <div className="pp-branch-stats">
                  <span>{b.clipCount} clips</span>
                  <span>{formatDuration(b.duration)}</span>
                  <span>{b.overlayCount} captions</span>
                </div>
                <div className="pp-branch-actions">
                  {!isCurrent && (
                    <button
                      type="button"
                      className="pp-btn-ghost pp-btn-xs"
                      onClick={() => onSwitchBranch(b.id)}
                    >
                      Switch
                    </button>
                  )}
                  {b.id !== "main" && (
                    <>
                      <button
                        type="button"
                        className="pp-btn-ghost pp-btn-xs"
                        onClick={() => onMergeBranch(b.id)}
                        title="Replace Main timeline with this branch"
                      >
                        <GitMerge size={11} />
                        <span>Merge to Main</span>
                      </button>
                      <button
                        type="button"
                        className="pp-icon-btn is-danger"
                        onClick={() => onDeleteBranch(b.id)}
                        aria-label="Discard branch"
                      >
                        <Trash2 size={11} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

const FILLER_REGEX = /^(um+|uh+|er+|ah+|like|basically|literally|actually)$/i;

export function EditByTextModal({
  isOpen,
  words,
  speechTranscribing,
  whisperBusy,
  onClose,
  onTranscribeWhisper,
  onStartLiveDictation,
  onAlignPastedScript,
  onToggleWordDeleted,
  onSelectFillers,
  onApplyTextCuts,
  onSeekTo,
}) {
  const [pasteText, setPasteText] = useState("");
  if (!isOpen) return null;

  const markedCount = words.filter((w) => w.deleted).length;

  return (
    <div
      className="pp-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Edit Video by Text"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pp-modal pp-shortcuts-modal">
        <div className="pp-modal-header">
          <div className="pp-modal-title-row">
            <FileText size={17} />
            <h2 className="pp-modal-title">Edit by Text (Transcript Cut)</h2>
          </div>
          <button type="button" className="pp-icon-btn" onClick={onClose} aria-label="Close">
            <X size={14} />
          </button>
        </div>

        <p className="pp-modal-desc">
          Click words below to strike them out, then click <strong>Cut Marked Words</strong> to
          remove those exact video moments from the timeline.
        </p>

        <div className="pp-editor-clip-btns">
          <button
            type="button"
            className="pp-btn-primary pp-btn-xs"
            onClick={onTranscribeWhisper}
            disabled={whisperBusy}
          >
            {whisperBusy ? <Loader2 size={12} className="pp-spin" /> : <Sparkles size={12} />}
            <span>{whisperBusy ? "Transcribing..." : "Transcribe Video (AI Whisper)"}</span>
          </button>
          <button
            type="button"
            className={`pp-btn-ghost pp-btn-xs${speechTranscribing ? " is-active" : ""}`}
            onClick={onStartLiveDictation}
          >
            <Mic size={12} />
            <span>{speechTranscribing ? "Listening..." : "Capture Speech (Mic)"}</span>
          </button>
          <button
            type="button"
            className="pp-btn-ghost pp-btn-xs"
            onClick={onSelectFillers}
            disabled={words.length === 0}
          >
            <Sparkles size={12} />
            <span>Strike Filler Words</span>
          </button>
          {markedCount > 0 && (
            <button
              type="button"
              className="pp-btn-primary pp-btn-xs"
              onClick={onApplyTextCuts}
            >
              <Scissors size={12} />
              <span>Cut {markedCount} Words From Video</span>
            </button>
          )}
        </div>

        <div className="pp-text-align-box">
          <textarea
            className="pp-textarea pp-textarea-compact"
            rows={2}
            placeholder="Or paste your spoken script / transcript here and align it to detected speech pauses..."
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
          />
          <button
            type="button"
            className="pp-btn-ghost pp-btn-xs"
            disabled={!pasteText.trim()}
            onClick={() => {
              onAlignPastedScript(pasteText);
              setPasteText("");
            }}
          >
            Align Script to Audio
          </button>
        </div>

        <div className="pp-transcript-words">
          {words.length === 0 ? (
            <p className="pp-setting-sub">
              No transcript words yet. Paste your lines above or click Capture Speech to populate
              timed words across your clip&apos;s speech slots.
            </p>
          ) : (
            words.map((w) => {
              const isFiller = FILLER_REGEX.test(w.word.replace(/[^a-zA-Z]/g, ""));
              return (
                <button
                  key={w.id}
                  type="button"
                  className={`pp-word-chip${w.deleted ? " is-deleted" : ""}${
                    isFiller ? " is-filler" : ""
                  }`}
                  onClick={(e) => {
                    if (e.shiftKey) onSeekTo(w.startSec);
                    else onToggleWordDeleted(w.id);
                  }}
                  title={`${formatDuration(w.startSec)}–${formatDuration(w.endSec)} (click to strike/restore, Shift+click to jump)`}
                >
                  {w.word}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

export function ShortcutsModal({ isOpen, onClose }) {
  if (!isOpen) return null;
  return (
    <div
      className="pp-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pp-shortcuts-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="pp-modal pp-shortcuts-modal">
        <div className="pp-modal-header">
          <div className="pp-modal-title-row">
            <Keyboard size={17} aria-hidden="true" />
            <h2 id="pp-shortcuts-title" className="pp-modal-title">
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            className="pp-icon-btn"
            onClick={onClose}
            aria-label="Close shortcuts"
          >
            <X size={14} />
          </button>
        </div>

        <div className="pp-shortcuts-grid">
          {SHORTCUTS_LIST.map((item) => (
            <div key={item.label} className="pp-shortcut-row">
              <span>{item.label}</span>
              <div className="pp-shortcut-keys">
                {item.keys.map((k) => (
                  <kbd key={k} className="pp-kbd">
                    {k}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ClipContextMenu({
  menu,
  onClose,
  onSplit,
  onFreeze,
  onDuplicate,
  onReverse,
  onRippleDelete,
  onDelete,
}) {
  if (!menu) return null;
  return (
    <div
      className="pp-context-menu pp-glass"
      style={{ left: `${menu.x}px`, top: `${menu.y}px` }}
      role="menu"
      onMouseLeave={onClose}
    >
      <button type="button" onClick={() => { onSplit(); onClose(); }}>
        <Scissors size={12} /> <span>Split at Playhead (S)</span>
      </button>
      <button type="button" onClick={() => { onFreeze(); onClose(); }}>
        <Snowflake size={12} /> <span>Insert Freeze Frame</span>
      </button>
      <button type="button" onClick={() => { onDuplicate(); onClose(); }}>
        <Copy size={12} /> <span>Duplicate Clip</span>
      </button>
      <button type="button" onClick={() => { onReverse(); onClose(); }}>
        <Sparkles size={12} /> <span>{menu.clip.reversed ? "Normal Direction" : "Reverse Clip"}</span>
      </button>
      <button type="button" className="is-danger" onClick={() => { onRippleDelete(); onClose(); }}>
        <Trash2 size={12} /> <span>Delete &amp; Close Gap</span>
      </button>
      <button type="button" className="is-danger" onClick={() => { onDelete(); onClose(); }}>
        <X size={12} /> <span>Remove Clip</span>
      </button>
    </div>
  );
}

const TOUR_STEPS = [
  { title: "1. Import Clips & Music", body: "Drop videos, images, or MP3s anywhere on screen or add from the Media panel." },
  { title: "2. Trim, Cut & Crop", body: "Drag clip edges to trim, press S to split, or use Quick Cuts & Command Bar (Ctrl+K)." },
  { title: "3. Add Text, Looks & Captions", body: "Preview Color Looks with the clapperboard, add animated captions, or cut quiet pauses." },
  { title: "4. Export Free at 1080p", body: "Export clean watermark-free MP4, WebM, GIF, or batch-render YouTube + Reels + IG." },
];

export function OnboardingTourCard({ step, onNext, onSkip }) {
  if (step < 0 || step >= TOUR_STEPS.length) return null;
  const current = TOUR_STEPS[step];
  return (
    <div className="pp-tour-card pp-glass" role="region" aria-label="Editor quick tour">
      <div className="pp-tour-top">
        <span className="pp-optional-badge">Tour {step + 1}/{TOUR_STEPS.length}</span>
        <button type="button" className="pp-mini-link-btn" onClick={onSkip}>
          Skip tour
        </button>
      </div>
      <strong>{current.title}</strong>
      <p>{current.body}</p>
      <div className="pp-tour-actions">
        <button type="button" className="pp-btn-primary pp-btn-xs" onClick={onNext}>
          <Check size={11} />
          <span>{step === TOUR_STEPS.length - 1 ? "Got it" : "Next tip"}</span>
        </button>
      </div>
    </div>
  );
}
