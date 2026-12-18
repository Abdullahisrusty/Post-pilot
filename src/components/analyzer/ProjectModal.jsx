import { useEffect, useState } from "react";
import {
  Calendar,
  Check,
  CheckSquare,
  Clapperboard,
  FileText,
  Film,
  Sparkles,
  Square,
  Wand2,
  X,
} from "lucide-react";
import {
  DEFAULT_CHECKLIST,
  PROJECT_STATUSES,
  TARGET_PLATFORMS,
  createProjectRecord,
  getChecklistProgress,
} from "./projectsStore.js";
import { VIEW_BANDS } from "./constants.js";
import { useLiquidGlass } from "./useLiquidGlass.js";

/**
 * Full project editor modal for a video project: metadata, hook/caption/script,
 * production checklist, schedule slot, and saved PostPilot analysis snapshot.
 */
export default function ProjectModal({
  isOpen,
  project,
  onSave,
  onOpenInAnalyzer,
  onOpenInTeleprompter,
  onClose,
}) {
  const [draft, setDraft] = useState(() => createProjectRecord(project || {}));
  const { ref: glassRef, glassProps } = useLiquidGlass(0.18);

  useEffect(() => {
    if (!isOpen) return undefined;
    setDraft(createProjectRecord(project || {}));
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, project, onClose]);

  if (!isOpen) return null;

  const progress = getChecklistProgress(draft);
  const scriptWords = draft.scriptText.trim()
    ? draft.scriptText.trim().split(/\s+/).filter(Boolean).length
    : 0;
  const estSeconds = Math.round(scriptWords / 2.5);

  function togglePlatform(platformId) {
    setDraft((prev) => {
      const exists = prev.platforms.includes(platformId);
      const next = exists
        ? prev.platforms.filter((p) => p !== platformId)
        : [...prev.platforms, platformId];
      return { ...prev, platforms: next.length > 0 ? next : [platformId] };
    });
  }

  function toggleChecklistItem(itemId) {
    setDraft((prev) => ({
      ...prev,
      checklist: (prev.checklist || DEFAULT_CHECKLIST).map((item) =>
        item.id === itemId ? { ...item, done: !item.done } : item
      ),
    }));
  }

  function handleSubmit(e) {
    e.preventDefault();
    const trimmedTitle = draft.title.trim();
    const nextTitle =
      trimmedTitle ||
      (draft.ideaText.trim()
        ? draft.ideaText.trim().split(/\r?\n/)[0].slice(0, 56)
        : "Untitled Video Project");

    onSave({
      ...draft,
      title: nextTitle,
      updatedAt: new Date().toISOString(),
    });
    onClose();
  }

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
        ref={glassRef}
        {...glassProps}
        className="pp-project-modal pp-glass"
        onSubmit={handleSubmit}
      >
        <div className="pp-modal-header">
          <div className="pp-modal-title-row">
            <span className="pp-pricing-icon-badge" aria-hidden="true">
              <Film size={15} />
            </span>
            <div>
              <h2 id="pp-project-modal-title" className="pp-modal-title">
                {project?.id ? "Edit Video Project" : "New Video Project"}
              </h2>
              <span className="pp-stub-status">
                {progress.done}/{progress.total} pre-flight checks complete
              </span>
            </div>
          </div>

          <button
            type="button"
            className="pp-icon-btn"
            onClick={onClose}
            aria-label="Close project editor"
          >
            <X size={16} />
          </button>
        </div>

        <div className="pp-project-modal-body">
          <div className="pp-field">
            <label htmlFor="pp-proj-title" className="pp-label">
              Video title
            </label>
            <input
              id="pp-proj-title"
              type="text"
              className="pp-input"
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder="e.g. Why FDs quietly lose to inflation after tax"
            />
          </div>

          <div className="pp-project-row-2">
            <div className="pp-field">
              <span className="pp-label">Stage</span>
              <div className="pp-pill-group">
                {PROJECT_STATUSES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    className={`pp-view-pill${draft.status === st.id ? " is-active" : ""}`}
                    onClick={() => setDraft({ ...draft, status: st.id })}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pp-field">
              <span className="pp-label">Target platforms</span>
              <div className="pp-pill-group">
                {TARGET_PLATFORMS.map((pl) => {
                  const active = draft.platforms.includes(pl.id);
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
          </div>

          <div className="pp-project-row-3">
            <div className="pp-field">
              <label htmlFor="pp-proj-niche" className="pp-label">
                Niche
              </label>
              <input
                id="pp-proj-niche"
                type="text"
                className="pp-input"
                value={draft.niche}
                onChange={(e) => setDraft({ ...draft, niche: e.target.value })}
                placeholder="Finance, tech, fitness..."
              />
            </div>

            <div className="pp-field">
              <label htmlFor="pp-proj-date" className="pp-label">
                <Calendar size={11} aria-hidden="true" /> Publish date
              </label>
              <input
                id="pp-proj-date"
                type="date"
                className="pp-input"
                value={draft.scheduledDate}
                onChange={(e) => setDraft({ ...draft, scheduledDate: e.target.value })}
              />
            </div>

            <div className="pp-field">
              <label htmlFor="pp-proj-time" className="pp-label">
                Post time
              </label>
              <input
                id="pp-proj-time"
                type="time"
                className="pp-input"
                value={draft.scheduledTime}
                onChange={(e) => setDraft({ ...draft, scheduledTime: e.target.value })}
              />
            </div>
          </div>

          <div className="pp-field">
            <span className="pp-label">Usual views baseline</span>
            <div className="pp-pill-group">
              {VIEW_BANDS.map((b) => (
                <button
                  key={b.value}
                  type="button"
                  className={`pp-view-pill${draft.band === b.value ? " is-active" : ""}`}
                  onClick={() =>
                    setDraft({ ...draft, band: draft.band === b.value ? "" : b.value })
                  }
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pp-field">
            <label htmlFor="pp-proj-idea" className="pp-label">
              Video idea &amp; opening hook
            </label>
            <textarea
              id="pp-proj-idea"
              className="pp-textarea pp-textarea-compact"
              rows={3}
              value={draft.ideaText}
              onChange={(e) => setDraft({ ...draft, ideaText: e.target.value })}
              placeholder="Describe the core angle, opening 3-second hook, and visual format..."
            />
          </div>

          <div className="pp-field">
            <div className="pp-field-header">
              <label htmlFor="pp-proj-caption" className="pp-label">
                Caption / Shorts title
              </label>
              <span className="pp-optional-badge">
                {draft.caption.length}/125 IG fold
              </span>
            </div>
            <input
              id="pp-proj-caption"
              type="text"
              className="pp-input"
              value={draft.caption}
              onChange={(e) => setDraft({ ...draft, caption: e.target.value })}
              placeholder="Draft caption or Shorts title..."
            />
          </div>

          <div className="pp-field">
            <div className="pp-field-header">
              <label htmlFor="pp-proj-script" className="pp-label">
                <FileText size={11} aria-hidden="true" /> Spoken script
              </label>
              <div className="pp-inline-meta">
                {scriptWords > 0 && (
                  <span className="pp-optional-badge">
                    {scriptWords} words · ~{estSeconds}s
                  </span>
                )}
                {draft.scriptText.trim() && onOpenInTeleprompter && (
                  <button
                    type="button"
                    className="pp-mini-link-btn"
                    onClick={() => {
                      onSave({
                        ...draft,
                        title: draft.title.trim() || "Untitled Video Project",
                        updatedAt: new Date().toISOString(),
                      });
                      onOpenInTeleprompter(draft);
                      onClose();
                    }}
                  >
                    <Clapperboard size={11} aria-hidden="true" />
                    <span>Teleprompter</span>
                  </button>
                )}
              </div>
            </div>
            <textarea
              id="pp-proj-script"
              className="pp-textarea pp-textarea-compact"
              rows={4}
              value={draft.scriptText}
              onChange={(e) => setDraft({ ...draft, scriptText: e.target.value })}
              placeholder="Write your word-for-word spoken script here (syncs directly with Teleprompter)..."
            />
          </div>

          <div className="pp-project-row-2">
            <div className="pp-field">
              <span className="pp-label">Pre-flight checklist ({progress.pct}%)</span>
              <div className="pp-checklist-box">
                {(draft.checklist || DEFAULT_CHECKLIST).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`pp-checklist-item${item.done ? " is-done" : ""}`}
                    onClick={() => toggleChecklistItem(item.id)}
                  >
                    {item.done ? (
                      <CheckSquare size={14} aria-hidden="true" />
                    ) : (
                      <Square size={14} aria-hidden="true" />
                    )}
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="pp-field">
              <label htmlFor="pp-proj-notes" className="pp-label">
                Shot &amp; B-roll notes
              </label>
              <textarea
                id="pp-proj-notes"
                className="pp-textarea pp-textarea-compact"
                rows={5}
                value={draft.notes}
                onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                placeholder="Camera framing, props, B-roll cutaways, or audio reminders..."
              />
            </div>
          </div>

          {draft.result && (
            <div className="pp-project-verdict-box">
              <div className="pp-project-verdict-head">
                <Sparkles size={13} aria-hidden="true" />
                <span>Saved PostPilot Verdict</span>
                {draft.result.tone && (
                  <span className="pp-optional-badge">{draft.result.tone}</span>
                )}
              </div>
              <p className="pp-project-verdict-copy">{draft.result.verdict}</p>
            </div>
          )}
        </div>

        <div className="pp-modal-actions">
          {project?.id && onOpenInAnalyzer && (
            <button
              type="button"
              className="pp-btn-ghost"
              onClick={() => {
                onSave({
                  ...draft,
                  title: draft.title.trim() || "Untitled Video Project",
                  updatedAt: new Date().toISOString(),
                });
                onOpenInAnalyzer(draft);
                onClose();
              }}
            >
              <Wand2 size={13} aria-hidden="true" />
              <span>Open in Analyzer</span>
            </button>
          )}
          <div className="pp-modal-actions-right">
            <button type="button" className="pp-btn-ghost" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="pp-btn-primary">
              <Check size={14} aria-hidden="true" />
              <span>Save Project</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
