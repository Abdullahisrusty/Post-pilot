import { useState } from "react";
import { Check, RotateCcw } from "lucide-react";

const PLAN_STORAGE_KEY = "gr_desk_session_plan_v1";
const CHECKLIST_STORAGE_KEY = "gr_desk_checklist_v1";

const DEFAULT_CHECKLIST = [
  { id: "hook3s", label: "Tested opening 3-second hook?" },
  { id: "safezone", label: "Captions inside 9:16 safe zone?" },
  { id: "deadair", label: "Dead air trimmed under 0.4s?" },
  { id: "pivot", label: "Title & thumbnail pivot locked?" },
];

function loadPlanNote() {
  try {
    return localStorage.getItem(PLAN_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

function loadCheckedMap() {
  try {
    const raw = localStorage.getItem(CHECKLIST_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function formatShortRelativeTime(isoOrTs) {
  if (!isoOrTs) return "Recent";
  const d = new Date(isoOrTs);
  if (Number.isNaN(d.getTime())) return "Recent";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}

/**
 * Desktop-only (>= 1024px) cohesive right sidebar inspired by LiquidJournal:
 * - THE PLAN: lightweight session publishing focus note
 * - CHECKLIST: pre-publish discipline items with circular checkboxes & tabular counter
 * - SESSION: compact workspace telemetry
 * - RECENT: hairline-divided stream of recent analyses & saved video drafts
 */
export default function DesktopRightRail({
  projects = [],
  history = [],
  connectedCount = 0,
  planLabel = "Free",
  activeHistoryId = null,
  onSelectHistory,
  onOpenProject,
}) {
  const [planNote, setPlanNote] = useState(loadPlanNote);
  const [editingPlan, setEditingPlan] = useState(false);
  const [checkedMap, setCheckedMap] = useState(loadCheckedMap);

  function savePlan(nextValue) {
    setPlanNote(nextValue);
    try {
      localStorage.setItem(PLAN_STORAGE_KEY, nextValue);
    } catch {
      // Ignore storage quota errors
    }
  }

  function toggleChecklistItem(id) {
    setCheckedMap((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  function resetChecklist() {
    setCheckedMap({});
    try {
      localStorage.removeItem(CHECKLIST_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }

  const completedCount = DEFAULT_CHECKLIST.reduce(
    (acc, item) => acc + (checkedMap[item.id] ? 1 : 0),
    0
  );

  // Merge latest history checks and projects into one chronological Recent Activity stream
  const recentRows = [
    ...(Array.isArray(history) ? history : []).slice(0, 5).map((h) => ({
      id: `h-${h.id}`,
      raw: h,
      kind: "check",
      tag: h.result?.verdict_action || "Check",
      title: (h.ideaText || h.idea || h.clipName || "Idea analysis").slice(0, 44),
      metric:
        h.result?.market_signal?.outliers?.[0]?.outlierMultiplier
          ? `${h.result.market_signal.outliers[0].outlierMultiplier}x`
          : h.result?.verdict_action || "Done",
      isPositive:
        (h.result?.verdict_action || "").toLowerCase() === "post" ||
        Number(h.result?.market_signal?.outliers?.[0]?.outlierMultiplier || 0) >= 2,
      timeLabel: formatShortRelativeTime(h.timestamp || h.createdAt),
      isActive: activeHistoryId && h.id === activeHistoryId,
    })),
    ...(Array.isArray(projects) ? projects : []).slice(0, 4).map((p) => ({
      id: `p-${p.id}`,
      raw: p,
      kind: "project",
      tag: (p.platforms?.[0] || "Video").slice(0, 6).toUpperCase(),
      title: (p.title || "Untitled Video").slice(0, 44),
      metric: p.clipMeta?.durationFormatted || (p.result ? "Reviewed" : "Draft"),
      isPositive: Boolean(p.result),
      timeLabel: formatShortRelativeTime(p.updatedAt || p.createdAt),
      isActive: false,
    })),
  ].slice(0, 7);

  return (
    <aside className="gr-desk-right-rail" aria-label="Studio plan, checklist, and recent activity">
      <div className="glass-panel gr-desk-rail-card">
        {/* 1. THE PLAN */}
        <section className="gr-desk-rail-section">
          <div className="gr-desk-rail-head">
            <span className="gr-desk-micro-label">THE PLAN</span>
            <button
              type="button"
              className="gr-desk-micro-action"
              onClick={() => setEditingPlan((v) => !v)}
            >
              {editingPlan ? "Done" : planNote.trim() ? "Edit" : "Set"}
            </button>
          </div>

          {editingPlan ? (
            <textarea
              rows={2}
              maxLength={140}
              autoFocus
              value={planNote}
              onChange={(e) => savePlan(e.target.value)}
              onBlur={() => setEditingPlan(false)}
              placeholder="Today's publishing focus or target outlier angle..."
              className="gr-desk-well gr-desk-plan-input"
            />
          ) : (
            <button
              type="button"
              onClick={() => setEditingPlan(true)}
              className="gr-desk-well gr-desk-plan-empty"
            >
              {planNote.trim() || "No publishing focus set"}
            </button>
          )}
        </section>

        {/* 2. CHECKLIST */}
        <section className="gr-desk-rail-section gr-desk-hairline-top">
          <div className="gr-desk-rail-head">
            <span className="gr-desk-micro-label">CHECKLIST</span>
            <div className="gr-desk-rail-head-right">
              <span className="gr-desk-tnum gr-desk-meta-count">
                {completedCount}/{DEFAULT_CHECKLIST.length}
              </span>
              {completedCount > 0 && (
                <button
                  type="button"
                  onClick={resetChecklist}
                  className="gr-desk-icon-reset"
                  title="Reset checklist"
                  aria-label="Reset checklist"
                >
                  <RotateCcw size={11} />
                </button>
              )}
            </div>
          </div>

          <ul className="gr-desk-checklist">
            {DEFAULT_CHECKLIST.map((item) => {
              const checked = Boolean(checkedMap[item.id]);
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={() => toggleChecklistItem(item.id)}
                    className={`gr-desk-check-row${checked ? " is-checked" : ""}`}
                  >
                    <span className="gr-desk-circle-box" aria-hidden="true">
                      {checked && <Check size={9} strokeWidth={2.8} />}
                    </span>
                    <span className="gr-desk-check-text">{item.label}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {/* 3. SESSION TELEMETRY */}
        <section className="gr-desk-rail-section gr-desk-hairline-top">
          <div className="gr-desk-rail-head">
            <span className="gr-desk-micro-label">WORKSPACE</span>
            <span className="gr-desk-muted-chip">{planLabel}</span>
          </div>
          <div className="gr-desk-session-grid">
            <div className="gr-desk-session-kv">
              <span>Saved Videos</span>
              <strong className="gr-desk-tnum">{projects.length}</strong>
            </div>
            <div className="gr-desk-session-kv">
              <span>Channels</span>
              <strong className="gr-desk-tnum">{connectedCount}/3</strong>
            </div>
          </div>
        </section>

        {/* 4. RECENT ACTIVITY */}
        <section className="gr-desk-rail-section gr-desk-hairline-top">
          <div className="gr-desk-rail-head">
            <span className="gr-desk-micro-label">RECENT</span>
            <span className="gr-desk-tnum gr-desk-meta-count">{recentRows.length}</span>
          </div>

          {recentRows.length === 0 ? (
            <p className="gr-desk-empty-note">
              Idea checks and video drafts appear here automatically.
            </p>
          ) : (
            <div className="gr-desk-recent-list">
              {recentRows.map((row) => (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => {
                    if (row.kind === "check") {
                      onSelectHistory?.(row.raw);
                    } else {
                      onOpenProject?.(row.raw);
                    }
                  }}
                  className={`gr-desk-recent-item${row.isActive ? " is-active" : ""}`}
                >
                  <div className="gr-desk-recent-left">
                    <div className="gr-desk-recent-tag-line">
                      <span
                        className={`gr-desk-dot${row.isPositive ? " is-emerald" : ""}`}
                        aria-hidden="true"
                      />
                      <span className="gr-desk-recent-tag">{row.tag}</span>
                    </div>
                    <span className="gr-desk-recent-title">{row.title}</span>
                  </div>
                  <div className="gr-desk-recent-right gr-desk-tnum">
                    <strong className={row.isPositive ? "is-emerald" : ""}>{row.metric}</strong>
                    <small>{row.timeLabel}</small>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
