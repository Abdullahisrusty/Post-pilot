import { useMemo, useState } from "react";
import {
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Plus,
  Wand2,
  X,
} from "lucide-react";
import {
  TARGET_PLATFORMS,
  createProjectRecord,
  formatShortDate,
} from "./projectsStore.js";
import { useLiquidGlass } from "./useLiquidGlass.js";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function toDateStr(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function buildMonthCells(year, month) {
  const firstDay = new Date(year, month, 1);
  // Monday = 0 ... Sunday = 6
  const startOffset = (firstDay.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = [];

  for (let i = 0; i < startOffset; i++) {
    cells.push(null);
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(new Date(year, month, d));
  }
  while (cells.length % 7 !== 0) {
    cells.push(null);
  }
  return cells;
}

/**
 * Content Calendar & Posting Queue workspace window.
 * Lets creators assign video projects to dates, track cadence, and mark posts published.
 */
export default function PlannerView({
  projects,
  onUpdateProject,
  onCreateProject,
  onOpenInAnalyzer,
  onOpenProjects,
}) {
  const todayStr = toDateStr(new Date());
  const [cursor, setCursor] = useState(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [quickTitle, setQuickTitle] = useState("");
  const [quickTime, setQuickTime] = useState("19:00");

  const { ref: calGlassRef, glassProps: calGlassProps } = useLiquidGlass(0.18);
  const { ref: sideGlassRef, glassProps: sideGlassProps } = useLiquidGlass(0.2);

  const cells = useMemo(
    () => buildMonthCells(cursor.year, cursor.month),
    [cursor.year, cursor.month]
  );

  const monthLabel = useMemo(() => {
    return new Date(cursor.year, cursor.month, 1).toLocaleDateString(undefined, {
      month: "long",
      year: "numeric",
    });
  }, [cursor.year, cursor.month]);

  const byDate = useMemo(() => {
    const map = {};
    for (const p of projects) {
      if (!p.scheduledDate) continue;
      if (!map[p.scheduledDate]) map[p.scheduledDate] = [];
      map[p.scheduledDate].push(p);
    }
    return map;
  }, [projects]);

  const unscheduled = useMemo(
    () => projects.filter((p) => !p.scheduledDate && p.status !== "published"),
    [projects]
  );

  const selectedDayProjects = byDate[selectedDate] || [];

  const stats = useMemo(() => {
    const monthPrefix = `${cursor.year}-${String(cursor.month + 1).padStart(2, "0")}`;
    const scheduledThisMonth = projects.filter(
      (p) => p.scheduledDate && p.scheduledDate.startsWith(monthPrefix)
    ).length;
    const readyCount = projects.filter((p) => p.status === "ready").length;
    const publishedCount = projects.filter((p) => p.status === "published").length;
    return { scheduledThisMonth, readyCount, publishedCount };
  }, [projects, cursor.year, cursor.month]);

  function shiftMonth(delta) {
    setCursor((prev) => {
      const next = new Date(prev.year, prev.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });
  }

  function handleQuickAdd(e) {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title) return;
    onCreateProject(
      createProjectRecord({
        title,
        status: "scripting",
        scheduledDate: selectedDate,
        scheduledTime: quickTime || "19:00",
        ideaText: title,
      })
    );
    setQuickTitle("");
  }

  function assignProjectToSelectedDate(project) {
    onUpdateProject({
      ...project,
      scheduledDate: selectedDate,
      scheduledTime: project.scheduledTime || "19:00",
      updatedAt: new Date().toISOString(),
    });
  }

  function unscheduleProject(project) {
    onUpdateProject({
      ...project,
      scheduledDate: "",
      updatedAt: new Date().toISOString(),
    });
  }

  function togglePublished(project) {
    const nextStatus = project.status === "published" ? "ready" : "published";
    onUpdateProject({
      ...project,
      status: nextStatus,
      updatedAt: new Date().toISOString(),
    });
  }

  return (
    <section className="pp-window" aria-label="Content Planner">
      <div className="pp-window-header">
        <div>
          <span className="pp-section-eyebrow">Content Planner</span>
          <h1 className="pp-window-title">Schedule &amp; Posting Queue</h1>
          <p className="pp-window-subtitle">
            Map out your weekly Reels and Shorts cadence, slot projects onto publish dates,
            and track what is ready to ship.
          </p>
        </div>

        <div className="pp-planner-kpis">
          <div className="pp-mini-kpi">
            <span className="pp-mini-kpi-val">{stats.scheduledThisMonth}</span>
            <span className="pp-mini-kpi-lbl">This month</span>
          </div>
          <div className="pp-mini-kpi">
            <span className="pp-mini-kpi-val">{stats.readyCount}</span>
            <span className="pp-mini-kpi-lbl">Ready</span>
          </div>
          <div className="pp-mini-kpi">
            <span className="pp-mini-kpi-val">{stats.publishedCount}</span>
            <span className="pp-mini-kpi-lbl">Published</span>
          </div>
        </div>
      </div>

      <div className="pp-planner-layout">
        {/* Calendar Grid */}
        <div ref={calGlassRef} {...calGlassProps} className="pp-calendar-card pp-glass">
          <div className="pp-calendar-bar">
            <h2 className="pp-calendar-month">{monthLabel}</h2>
            <div className="pp-calendar-nav">
              <button
                type="button"
                className="pp-icon-btn"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
              >
                <ChevronLeft size={15} />
              </button>
              <button
                type="button"
                className="pp-btn-ghost pp-btn-sm"
                onClick={() => {
                  const now = new Date();
                  setCursor({ year: now.getFullYear(), month: now.getMonth() });
                  setSelectedDate(toDateStr(now));
                }}
              >
                Today
              </button>
              <button
                type="button"
                className="pp-icon-btn"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
              >
                <ChevronRight size={15} />
              </button>
            </div>
          </div>

          <div className="pp-calendar-weekdays" aria-hidden="true">
            {WEEKDAYS.map((day) => (
              <span key={day}>{day}</span>
            ))}
          </div>

          <div className="pp-calendar-grid">
            {cells.map((dateObj, idx) => {
              if (!dateObj) {
                return <div key={`empty-${idx}`} className="pp-cal-cell is-empty" />;
              }
              const dStr = toDateStr(dateObj);
              const dayItems = byDate[dStr] || [];
              const isToday = dStr === todayStr;
              const isSelected = dStr === selectedDate;

              return (
                <button
                  key={dStr}
                  type="button"
                  className={`pp-cal-cell${isToday ? " is-today" : ""}${
                    isSelected ? " is-selected" : ""
                  }`}
                  onClick={() => setSelectedDate(dStr)}
                >
                  <span className="pp-cal-day-num">{dateObj.getDate()}</span>
                  <div className="pp-cal-items">
                    {dayItems.slice(0, 2).map((item) => (
                      <span
                        key={item.id}
                        className={`pp-cal-chip is-${item.status}`}
                        title={item.title}
                      >
                        {item.title}
                      </span>
                    ))}
                    {dayItems.length > 2 && (
                      <span className="pp-cal-more">+{dayItems.length - 2} more</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected Day & Unscheduled Queue */}
        <aside ref={sideGlassRef} {...sideGlassProps} className="pp-planner-side pp-glass">
          <div className="pp-planner-day-head">
            <div className="pp-planner-day-title">
              <CalendarIcon size={14} aria-hidden="true" />
              <span>{formatShortDate(selectedDate) || selectedDate}</span>
            </div>
            <span className="pp-optional-badge">
              {selectedDayProjects.length} scheduled
            </span>
          </div>

          {selectedDayProjects.length === 0 ? (
            <p className="pp-planner-empty-day">
              Nothing slotted for this day yet. Quick-add a video below or assign one from your
              unscheduled backlog.
            </p>
          ) : (
            <div className="pp-planner-day-list">
              {selectedDayProjects.map((item) => (
                <div key={item.id} className="pp-planner-slot-card">
                  <div className="pp-planner-slot-top">
                    <span className="pp-planner-slot-time">
                      <Clock size={11} aria-hidden="true" />
                      <span>{item.scheduledTime || "19:00"}</span>
                    </span>
                    <div className="pp-project-platforms">
                      {(item.platforms || []).map((pid) => {
                        const pl = TARGET_PLATFORMS.find((p) => p.id === pid);
                        return pl ? (
                          <span key={pid} className={`pp-plat-chip is-${pid}`}>
                            {pl.shortLabel}
                          </span>
                        ) : null;
                      })}
                    </div>
                  </div>

                  <div className="pp-planner-slot-title">{item.title}</div>

                  <div className="pp-planner-slot-actions">
                    <button
                      type="button"
                      className={`pp-btn-ghost pp-btn-sm${
                        item.status === "published" ? " is-done" : ""
                      }`}
                      onClick={() => togglePublished(item)}
                    >
                      <Check size={11} aria-hidden="true" />
                      <span>{item.status === "published" ? "Published" : "Mark Posted"}</span>
                    </button>
                    <button
                      type="button"
                      className="pp-btn-ghost pp-btn-sm"
                      onClick={() => onOpenInAnalyzer(item)}
                    >
                      <Wand2 size={11} aria-hidden="true" />
                      <span>Analyze</span>
                    </button>
                    <button
                      type="button"
                      className="pp-icon-btn"
                      onClick={() => unscheduleProject(item)}
                      title="Remove from date"
                      aria-label={`Unschedule ${item.title}`}
                    >
                      <X size={12} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Quick Add to Selected Date */}
          <form className="pp-planner-quick-add" onSubmit={handleQuickAdd}>
            <span className="pp-drawer-section-label">
              Quick-slot for {formatShortDate(selectedDate)}
            </span>
            <div className="pp-planner-quick-row">
              <input
                type="text"
                className="pp-input"
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                placeholder="Video topic or hook..."
              />
              <input
                type="time"
                className="pp-input pp-time-input"
                value={quickTime}
                onChange={(e) => setQuickTime(e.target.value)}
                aria-label="Posting time"
              />
            </div>
            <button type="submit" className="pp-btn-primary pp-btn-full">
              <Plus size={14} aria-hidden="true" />
              <span>Add to {formatShortDate(selectedDate)}</span>
            </button>
          </form>

          {/* Unscheduled Projects Backlog */}
          <div className="pp-planner-backlog">
            <div className="pp-planner-backlog-head">
              <span className="pp-drawer-section-label">Unscheduled Videos ({unscheduled.length})</span>
              <button type="button" className="pp-mini-link-btn" onClick={onOpenProjects}>
                View all
              </button>
            </div>
            {unscheduled.length === 0 ? (
              <span className="pp-setting-sub">
                All active projects have dates assigned.
              </span>
            ) : (
              <div className="pp-backlog-list">
                {unscheduled.slice(0, 5).map((item) => (
                  <div key={item.id} className="pp-backlog-item">
                    <span className="pp-backlog-title">{item.title}</span>
                    <button
                      type="button"
                      className="pp-btn-ghost pp-btn-sm"
                      onClick={() => assignProjectToSelectedDate(item)}
                    >
                      Slot {formatShortDate(selectedDate)}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </section>
  );
}
