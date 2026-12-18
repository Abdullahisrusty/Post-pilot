import { useMemo, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Clapperboard,
  Copy,
  Edit3,
  Film,
  FolderPlus,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Wand2,
} from "lucide-react";
import {
  PROJECT_STATUSES,
  TARGET_PLATFORMS,
  createProjectRecord,
  formatShortDate,
  getChecklistProgress,
} from "./projectsStore.js";
import { useLiquidGlass } from "./useLiquidGlass.js";
import ProjectModal from "./ProjectModal.jsx";

function ProjectCard({
  project,
  isActiveInAnalyzer,
  onEdit,
  onStatusChange,
  onOpenInAnalyzer,
  onOpenInTeleprompter,
  onDuplicate,
  onDelete,
}) {
  const { ref, glassProps } = useLiquidGlass(0.24);
  const progress = getChecklistProgress(project);
  const statusObj =
    PROJECT_STATUSES.find((s) => s.id === project.status) || PROJECT_STATUSES[0];

  return (
    <article
      ref={ref}
      {...glassProps}
      className={`pp-project-card pp-glass${isActiveInAnalyzer ? " is-editing" : ""}`}
    >
      <div className="pp-project-card-top">
        {/* Video Thumbnail / Visual Preview Tile */}
        <button
          type="button"
          className="pp-project-thumb"
          onClick={() => onEdit(project)}
          title="Open video project details"
        >
          {project.clipMeta?.thumbnailUrl ? (
            <img src={project.clipMeta.thumbnailUrl} alt={project.title} />
          ) : (
            <div className="pp-project-thumb-placeholder">
              <Film size={16} aria-hidden="true" />
              <span>9:16</span>
            </div>
          )}
          {project.clipMeta?.durationFormatted && (
            <span className="pp-project-duration">{project.clipMeta.durationFormatted}</span>
          )}
        </button>

        <div className="pp-project-card-head">
          <div className="pp-project-badges-row">
            <select
              aria-label={`Change stage for ${project.title}`}
              className={`pp-status-select is-tone-${statusObj.tone}`}
              value={project.status}
              onChange={(e) => onStatusChange(project.id, e.target.value)}
            >
              {PROJECT_STATUSES.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.label}
                </option>
              ))}
            </select>

            {project.niche && <span className="pp-project-niche">{project.niche}</span>}
            {project.result && (
              <span className="pp-project-analyzed-pill" title="Pre-flight verdict saved">
                <Sparkles size={10} aria-hidden="true" />
                <span>Analyzed</span>
              </span>
            )}
          </div>

          <h3 className="pp-project-title">
            <button
              type="button"
              className="pp-project-title-btn"
              onClick={() => onEdit(project)}
            >
              {project.title}
            </button>
          </h3>

          <p className="pp-project-excerpt">
            {project.ideaText || project.caption || "No hook or script drafted yet."}
          </p>
        </div>
      </div>

      {project.result?.verdict && (
        <div className="pp-project-verdict-line">
          <span className="pp-project-verdict-tag">Verdict</span>
          <span className="pp-project-verdict-text">{project.result.verdict}</span>
        </div>
      )}

      <div className="pp-project-meta-strip">
        <div className="pp-project-platforms">
          {(project.platforms || []).map((pid) => {
            const pl = TARGET_PLATFORMS.find((p) => p.id === pid);
            if (!pl) return null;
            return (
              <span key={pid} className={`pp-plat-chip is-${pid}`}>
                {pl.shortLabel}
              </span>
            );
          })}
          {project.scheduledDate && (
            <span className="pp-project-date-chip">
              <Calendar size={11} aria-hidden="true" />
              <span>
                {formatShortDate(project.scheduledDate)}
                {project.scheduledTime ? ` · ${project.scheduledTime}` : ""}
              </span>
            </span>
          )}
        </div>

        <div className="pp-project-progress" title={`${progress.done}/${progress.total} checks`}>
          <CheckCircle2 size={11} aria-hidden="true" />
          <span>
            {progress.done}/{progress.total}
          </span>
          <span className="pp-progress-track" aria-hidden="true">
            <span className="pp-progress-fill" style={{ width: `${progress.pct}%` }} />
          </span>
        </div>
      </div>

      <div className="pp-project-actions">
        <button
          type="button"
          className="pp-btn-ghost pp-btn-sm"
          onClick={() => onOpenInAnalyzer(project)}
        >
          <Wand2 size={12} aria-hidden="true" />
          <span>Analyze</span>
        </button>

        <button
          type="button"
          className="pp-btn-ghost pp-btn-sm"
          onClick={() => onEdit(project)}
        >
          <Edit3 size={12} aria-hidden="true" />
          <span>Edit</span>
        </button>

        {project.scriptText?.trim() && (
          <button
            type="button"
            className="pp-btn-ghost pp-btn-sm"
            onClick={() => onOpenInTeleprompter(project)}
            title="Open script in Teleprompter"
          >
            <Clapperboard size={12} aria-hidden="true" />
            <span>Prompt</span>
          </button>
        )}

        <div className="pp-project-actions-right">
          <button
            type="button"
            className="pp-icon-btn"
            onClick={() => onDuplicate(project)}
            title="Duplicate video project"
            aria-label={`Duplicate ${project.title}`}
          >
            <Copy size={13} />
          </button>
          <button
            type="button"
            className="pp-icon-btn is-danger"
            onClick={() => onDelete(project.id)}
            title="Delete project"
            aria-label={`Delete ${project.title}`}
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>
    </article>
  );
}

/**
 * "Your Videos" / Projects workspace window for organizing drafts, scripts,
 * checklists, clips, and saved PostPilot analyses across the production pipeline.
 */
export default function ProjectsView({
  projects,
  activeProjectId,
  hasUnsavedComposerDraft,
  onSaveCurrentDraft,
  onCreateProject,
  onUpdateProject,
  onDuplicateProject,
  onDeleteProject,
  onSeedSamples,
  onOpenInAnalyzer,
  onOpenInTeleprompter,
}) {
  const [statusFilter, setStatusFilter] = useState("all");
  const [platformFilter, setPlatformFilter] = useState("all");
  const [query, setQuery] = useState("");
  const [modalState, setModalState] = useState({ open: false, project: null });

  const statusCounts = useMemo(() => {
    const counts = { all: projects.length };
    for (const st of PROJECT_STATUSES) counts[st.id] = 0;
    for (const p of projects) {
      if (counts[p.status] !== undefined) counts[p.status] += 1;
    }
    return counts;
  }, [projects]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      if (statusFilter !== "all" && p.status !== statusFilter) return false;
      if (platformFilter !== "all" && !(p.platforms || []).includes(platformFilter)) {
        return false;
      }
      if (!q) return true;
      return (
        (p.title || "").toLowerCase().includes(q) ||
        (p.ideaText || "").toLowerCase().includes(q) ||
        (p.niche || "").toLowerCase().includes(q) ||
        (p.caption || "").toLowerCase().includes(q)
      );
    });
  }, [projects, statusFilter, platformFilter, query]);

  function handleSaveFromModal(savedProject) {
    const exists = projects.some((p) => p.id === savedProject.id);
    if (exists) {
      onUpdateProject(savedProject);
    } else {
      onCreateProject(savedProject);
    }
  }

  return (
    <section className="pp-window" aria-label="Your Videos and Projects">
      <div className="pp-window-header">
        <div>
          <span className="pp-section-eyebrow">Your Videos</span>
          <h1 className="pp-window-title">Projects &amp; Video Pipeline</h1>
          <p className="pp-window-subtitle">
            Organize every short-form video from rough hook to ready-to-post, track your
            pre-flight checklist, and jump back into the Analyzer anytime.
          </p>
        </div>

        <div className="pp-window-actions">
          {hasUnsavedComposerDraft && (
            <button
              type="button"
              className="pp-btn-ghost"
              onClick={onSaveCurrentDraft}
            >
              <FolderPlus size={14} aria-hidden="true" />
              <span>Save Analyzer Draft</span>
            </button>
          )}
          <button
            type="button"
            className="pp-btn-primary"
            onClick={() =>
              setModalState({
                open: true,
                project: createProjectRecord({ title: "", status: "idea" }),
              })
            }
          >
            <Plus size={15} aria-hidden="true" />
            <span>New Video Project</span>
          </button>
        </div>
      </div>

      {/* Stage Filter Strip */}
      <div className="pp-pipeline-strip" role="tablist" aria-label="Filter projects by stage">
        <button
          type="button"
          role="tab"
          aria-selected={statusFilter === "all"}
          className={`pp-stage-pill${statusFilter === "all" ? " is-active" : ""}`}
          onClick={() => setStatusFilter("all")}
        >
          <span>All Videos</span>
          <span className="pp-stage-count">{statusCounts.all}</span>
        </button>

        {PROJECT_STATUSES.map((st) => (
          <button
            key={st.id}
            type="button"
            role="tab"
            aria-selected={statusFilter === st.id}
            className={`pp-stage-pill${statusFilter === st.id ? " is-active" : ""}`}
            onClick={() => setStatusFilter(st.id)}
          >
            <span>{st.label}</span>
            <span className="pp-stage-count">{statusCounts[st.id] || 0}</span>
          </button>
        ))}
      </div>

      {/* Search & Platform Toolbar */}
      <div className="pp-toolbar-row">
        <div className="pp-search-box">
          <Search size={14} className="pp-search-icon" aria-hidden="true" />
          <input
            type="search"
            className="pp-search-input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects by title, hook, niche, or caption..."
            aria-label="Search video projects"
          />
        </div>

        <div className="pp-pill-group" role="group" aria-label="Filter by platform">
          <button
            type="button"
            className={`pp-view-pill${platformFilter === "all" ? " is-active" : ""}`}
            onClick={() => setPlatformFilter("all")}
          >
            All apps
          </button>
          {TARGET_PLATFORMS.map((pl) => (
            <button
              key={pl.id}
              type="button"
              className={`pp-view-pill${platformFilter === pl.id ? " is-active" : ""}`}
              onClick={() => setPlatformFilter(pl.id)}
            >
              {pl.shortLabel}
            </button>
          ))}
        </div>
      </div>

      {/* Grid or Empty State */}
      {projects.length === 0 ? (
        <div className="pp-empty-card pp-glass">
          <Film size={24} className="pp-empty-icon" aria-hidden="true" />
          <h2 className="pp-empty-title">Your video library is empty</h2>
          <p className="pp-empty-copy">
            Create a project from scratch, save an idea directly from the Analyzer, or load 3
            realistic starter projects to explore the pipeline.
          </p>
          <div className="pp-empty-actions">
            <button
              type="button"
              className="pp-btn-primary"
              onClick={() =>
                setModalState({
                  open: true,
                  project: createProjectRecord({ title: "", status: "idea" }),
                })
              }
            >
              <Plus size={14} aria-hidden="true" />
              <span>Create First Video</span>
            </button>
            <button type="button" className="pp-btn-ghost" onClick={onSeedSamples}>
              <Sparkles size={14} aria-hidden="true" />
              <span>Load 3 Sample Videos</span>
            </button>
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="pp-empty-card pp-glass">
          <Search size={20} className="pp-empty-icon" aria-hidden="true" />
          <h2 className="pp-empty-title">No matching videos</h2>
          <p className="pp-empty-copy">
            Try clearing your search or switching back to All Videos.
          </p>
          <button
            type="button"
            className="pp-btn-ghost"
            onClick={() => {
              setStatusFilter("all");
              setPlatformFilter("all");
              setQuery("");
            }}
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="pp-projects-grid">
          {filtered.map((project) => (
            <ProjectCard
              key={project.id}
              project={project}
              isActiveInAnalyzer={project.id === activeProjectId}
              onEdit={(p) => setModalState({ open: true, project: p })}
              onStatusChange={(id, nextStatus) => {
                const target = projects.find((p) => p.id === id);
                if (target) {
                  onUpdateProject({
                    ...target,
                    status: nextStatus,
                    updatedAt: new Date().toISOString(),
                  });
                }
              }}
              onOpenInAnalyzer={onOpenInAnalyzer}
              onOpenInTeleprompter={onOpenInTeleprompter}
              onDuplicate={onDuplicateProject}
              onDelete={onDeleteProject}
            />
          ))}
        </div>
      )}

      <ProjectModal
        isOpen={modalState.open}
        project={modalState.project}
        onSave={handleSaveFromModal}
        onOpenInAnalyzer={onOpenInAnalyzer}
        onOpenInTeleprompter={onOpenInTeleprompter}
        onClose={() => setModalState({ open: false, project: null })}
      />
    </section>
  );
}
