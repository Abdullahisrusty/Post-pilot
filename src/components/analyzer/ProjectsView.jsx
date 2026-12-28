import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Plus,
  Search,
  SearchCheck,
  Send,
  SlidersHorizontal,
  Trash2,
  Upload,
} from "lucide-react";
import ProjectModal from "./ProjectModal.jsx";
import { loadProjectVideo } from "./projectVideoStore.js";

const PLATFORM_SECTIONS = [
  { id: "youtube", label: "Your YouTube Videos", short: "YouTube" },
  { id: "instagram", label: "Your Instagram Videos", short: "Instagram" },
  { id: "facebook", label: "Your Facebook Videos", short: "Facebook" },
];

function VideoProjectCard({
  project,
  onOpenReview,
  onOpenInEditor,
  onPublish,
  onSchedule,
  onDelete,
}) {
  const [busyAction, setBusyAction] = useState("");
  const missingCount = Array.isArray(project.result?.missing)
    ? project.result.missing.length
    : 0;

  async function handleAction(kind) {
    setBusyAction(kind);
    try {
      const file = await loadProjectVideo(project.id);
      if (kind === "editor") {
        onOpenInEditor?.(project, file);
      } else if (kind === "publish") {
        onPublish?.(project, file);
      } else if (kind === "schedule") {
        onSchedule?.({
          file: file || null,
          title: project.title || "",
          caption: project.caption || "",
          platform: project.platforms?.[0] || "youtube",
          projectId: project.id,
        });
      }
    } finally {
      setBusyAction("");
    }
  }

  const rawThumb = project.clipMeta?.thumbnailUrl || "";
  const isLegacyLowResThumb =
    rawThumb.startsWith("data:image") && rawThumb.length > 0 && rawThumb.length < 18000;

  return (
    <article className="pp-project-card pp-glass pp-video-proj-card">
      <button
        type="button"
        className="pp-video-proj-thumb"
        onClick={() => onOpenReview(project, true)}
        title="Click video to watch, analyze what's missing & see its review"
      >
        {rawThumb && !isLegacyLowResThumb ? (
          <>
            <img
              src={rawThumb}
              alt={project.title || "Uploaded video thumbnail"}
              loading="lazy"
            />
            <span className="pp-silver-corner-mark" aria-hidden="true">
              GRITREACH
            </span>
          </>
        ) : rawThumb && isLegacyLowResThumb ? (
          <div className="pp-silver-cover-plate">
            <img
              src={rawThumb}
              alt=""
              aria-hidden="true"
              className="pp-silver-cover-ambient"
            />
            <span className="pp-silver-cover-wordmark">GRITREACH</span>
            <small className="pp-silver-cover-sub">STUDIO MASTER · TAP TO REVIEW</small>
          </div>
        ) : (
          <div className="pp-silver-cover-plate">
            <span className="pp-silver-cover-wordmark">GRITREACH</span>
            <small className="pp-silver-cover-sub">TAP TO UPLOAD OR REVIEW</small>
          </div>
        )}
        {project.clipMeta?.durationFormatted && (
          <span className="pp-project-duration">{project.clipMeta.durationFormatted}</span>
        )}
        {project.clipMeta?.aspectLabel && (
          <span className="pp-video-proj-aspect">{project.clipMeta.aspectLabel}</span>
        )}
      </button>

      <div className="pp-video-proj-body">
        <div className="pp-video-proj-platforms">
          {(project.platforms || ["youtube"]).map((pid) => (
            <span key={pid} className={`pp-plat-chip is-${pid}`}>
              {pid === "youtube" ? "YouTube" : pid === "instagram" ? "Instagram" : "Facebook"}
            </span>
          ))}
          {project.result ? (
            <span className="pp-review-ready-chip">
              <CheckCircle2 size={10} aria-hidden="true" />
              <span>Reviewed</span>
            </span>
          ) : (
            <span className="pp-review-pending-chip">Tap video to analyze</span>
          )}
        </div>

        <h3 className="pp-project-title">
          <button
            type="button"
            className="pp-project-title-btn"
            onClick={() => onOpenReview(project, false)}
          >
            {project.title || "Untitled Video"}
          </button>
        </h3>

        {project.result?.verdict ? (
          <p className="pp-project-excerpt">
            <strong>Review:</strong> {project.result.verdict}
          </p>
        ) : project.caption ? (
          <p className="pp-project-excerpt">{project.caption}</p>
        ) : (
          <p className="pp-project-excerpt" style={{ opacity: 0.7 }}>
            Click the video to analyze what&apos;s missing &amp; generate AI titles.
          </p>
        )}

        {missingCount > 0 && (
          <button
            type="button"
            className="pp-card-missing-strip"
            onClick={() => onOpenReview(project, false)}
          >
            <AlertTriangle size={12} aria-hidden="true" />
            <span>
              {missingCount} thing{missingCount === 1 ? "" : "s"} missing — view fixes
            </span>
          </button>
        )}
      </div>

      <div className="pp-project-actions">
        <button
          type="button"
          className="pp-btn-primary pp-btn-sm"
          onClick={() => onOpenReview(project, !project.result)}
          title="Analyze what this video is missing and get an honest review"
        >
          <SearchCheck size={12} aria-hidden="true" />
          <span>{project.result ? "View Review" : "Analyze & Review"}</span>
        </button>

        <button
          type="button"
          className="pp-btn-ghost pp-btn-sm"
          disabled={Boolean(busyAction)}
          onClick={() => handleAction("editor")}
          title="Open in Edit Video"
        >
          <SlidersHorizontal size={12} aria-hidden="true" />
          <span>{busyAction === "editor" ? "..." : "Edit"}</span>
        </button>

        <button
          type="button"
          className="pp-btn-ghost pp-btn-sm"
          disabled={Boolean(busyAction)}
          onClick={() => handleAction("publish")}
          title="Publish to YouTube, Instagram, or Facebook"
        >
          <Send size={12} aria-hidden="true" />
          <span>{busyAction === "publish" ? "..." : "Publish"}</span>
        </button>

        {onSchedule && (
          <button
            type="button"
            className="pp-btn-ghost pp-btn-sm"
            disabled={Boolean(busyAction)}
            onClick={() => handleAction("schedule")}
            title="Schedule on Content Calendar"
          >
            <Calendar size={12} aria-hidden="true" />
            <span>{busyAction === "schedule" ? "..." : "Schedule"}</span>
          </button>
        )}

        <div className="pp-project-actions-right">
          <button
            type="button"
            className="pp-icon-btn is-danger"
            onClick={() => onDelete(project.id)}
            title="Delete video"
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
 * Your Videos workspace with 3 dedicated platform sections:
 * - Your YouTube Videos
 * - Your Instagram Videos
 * - Your Facebook Videos
 * Plus a "+" Upload button in every section and click-to-analyze missing-parts review.
 */
export default function ProjectsView({
  projects,
  onCreateProject,
  onUpdateProject,
  onDeleteProject,
  onOpenInEditor,
  onPublishProject,
  onScheduleProject,
}) {
  const [activePlatform, setActivePlatform] = useState("youtube"); // 'youtube' | 'instagram' | 'facebook' | 'all'
  const [query, setQuery] = useState("");
  const [isDraggingPage, setIsDraggingPage] = useState(false);
  const [modalState, setModalState] = useState({
    open: false,
    project: null,
    initialFile: null,
    autoRunReview: false,
  });

  const quickUploadRef = useRef(null);

  const counts = useMemo(() => {
    const c = { youtube: 0, instagram: 0, facebook: 0, all: projects.length };
    for (const p of projects) {
      const plats = Array.isArray(p.platforms) && p.platforms.length > 0 ? p.platforms : ["youtube"];
      if (plats.includes("youtube")) c.youtube += 1;
      if (plats.includes("instagram")) c.instagram += 1;
      if (plats.includes("facebook")) c.facebook += 1;
    }
    return c;
  }, [projects]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return projects.filter((p) => {
      const plats = Array.isArray(p.platforms) && p.platforms.length > 0 ? p.platforms : ["youtube"];
      if (activePlatform !== "all" && !plats.includes(activePlatform)) {
        return false;
      }
      if (!q) return true;
      return (
        (p.title || "").toLowerCase().includes(q) ||
        (p.caption || "").toLowerCase().includes(q) ||
        (p.clipMeta?.name || "").toLowerCase().includes(q)
      );
    });
  }, [projects, activePlatform, query]);

  const targetUploadPlatform = activePlatform === "all" ? "youtube" : activePlatform;
  const activeSectionObj =
    PLATFORM_SECTIONS.find((s) => s.id === activePlatform) || {
      id: "all",
      label: "All Your Videos",
      short: "Platform",
    };

  function openNewWithFile(file = null) {
    setModalState({
      open: true,
      project: null,
      initialFile: file,
      autoRunReview: false,
    });
  }

  function openProjectModal(proj, autoRunReview = false) {
    setModalState({
      open: true,
      project: proj,
      initialFile: null,
      autoRunReview,
    });
  }

  function handleSaveModal(savedProject) {
    if (modalState.project?.id) {
      onUpdateProject(savedProject.id, savedProject);
    } else {
      onCreateProject(savedProject);
    }
  }

  return (
    <div
      className="pp-projects-view"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingPage(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setIsDraggingPage(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingPage(false);
        const f = e.dataTransfer?.files?.[0];
        if (f) openNewWithFile(f);
      }}
    >
      <input
        ref={quickUploadRef}
        type="file"
        accept="video/*"
        style={{ display: "none" }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) openNewWithFile(f);
          e.target.value = "";
        }}
      />

      <div className="pp-projects-header">
        <div>
          <h1 className="pp-title" style={{ marginBottom: 4 }}>
            Your Videos
          </h1>
          <p className="pp-subtitle" style={{ margin: 0 }}>
            Pick a platform below, tap <strong>+</strong> to upload a video, and click any video to
            analyze what&apos;s missing &amp; get its review.
          </p>
        </div>

        <div className="pp-projects-header-actions">
          <div className="pp-search-box" style={{ minWidth: 180 }}>
            <Search size={13} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search videos..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search your videos"
            />
          </div>

          <button
            type="button"
            className="pp-plus-upload-btn"
            onClick={() => quickUploadRef.current?.click()}
            title={`Upload a new video to ${activeSectionObj.label}`}
            aria-label={`Upload video to ${activeSectionObj.label}`}
          >
            <Plus size={16} aria-hidden="true" />
            <span>Upload Video</span>
          </button>
        </div>
      </div>

      {/* THREE PLATFORM BUTTONS: Your YouTube Videos | Your Instagram Videos | Your Facebook Videos (+ All & + Upload) */}
      <div className="pp-platform-tabs-bar" role="tablist" aria-label="Your videos by platform">
        {PLATFORM_SECTIONS.map((sec) => {
          const isActive = activePlatform === sec.id;
          return (
            <button
              key={sec.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`pp-platform-tab-btn is-${sec.id}${isActive ? " is-active" : ""}`}
              onClick={() => setActivePlatform(sec.id)}
            >
              <span>{sec.label}</span>
              <span className="pp-nav-count">{counts[sec.id]}</span>
            </button>
          );
        })}

        <button
          type="button"
          role="tab"
          aria-selected={activePlatform === "all"}
          className={`pp-platform-tab-btn${activePlatform === "all" ? " is-active" : ""}`}
          onClick={() => setActivePlatform("all")}
        >
          <span>All</span>
          <span className="pp-nav-count">{counts.all}</span>
        </button>

        <button
          type="button"
          className="pp-platform-plus-circle"
          onClick={() => quickUploadRef.current?.click()}
          title={`+ Upload video into ${activeSectionObj.label}`}
          aria-label={`Upload video into ${activeSectionObj.label}`}
        >
          <Plus size={16} aria-hidden="true" />
        </button>
      </div>

      {/* Empty state / Drag-Drop Upload Zone for the selected platform */}
      {(filtered.length === 0 || isDraggingPage) && !query.trim() && (
        <div
          role="button"
          tabIndex={0}
          className={`pp-proj-dropzone pp-proj-dropzone-lg${isDraggingPage ? " is-dragging" : ""}`}
          onClick={() => quickUploadRef.current?.click()}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              quickUploadRef.current?.click();
            }
          }}
        >
          <div className="pp-dropzone-plus-ring">
            {isDraggingPage ? <Upload size={22} /> : <Plus size={24} />}
          </div>
          <strong>
            {isDraggingPage
              ? `Drop video into ${activeSectionObj.label}`
              : `+ Add a video to ${activeSectionObj.label}`}
          </strong>
          <span className="pp-setting-sub">
            Upload an MP4, MOV, or WebM — click the video anytime to check what&apos;s missing &amp;
            get an honest review.
          </span>
        </div>
      )}

      {filtered.length > 0 && (
        <div className="pp-projects-grid">
          {filtered.map((project) => (
            <VideoProjectCard
              key={project.id}
              project={project}
              onOpenReview={openProjectModal}
              onOpenInEditor={onOpenInEditor}
              onPublish={onPublishProject}
              onSchedule={onScheduleProject}
              onDelete={onDeleteProject}
            />
          ))}

          {/* Inline "+" Add Video Tile right inside the grid */}
          <button
            type="button"
            className="pp-add-video-tile"
            onClick={() => quickUploadRef.current?.click()}
          >
            <span className="pp-dropzone-plus-ring">
              <Plus size={20} aria-hidden="true" />
            </span>
            <strong>+ Upload to {activeSectionObj.short}</strong>
            <span className="pp-setting-sub">Analyze what&apos;s missing &amp; review</span>
          </button>
        </div>
      )}

      {projects.length > 0 && filtered.length === 0 && query.trim() && (
        <div className="pp-empty-state">
          <p className="pp-body-text">No videos match &ldquo;{query}&rdquo;.</p>
          <button type="button" className="pp-btn-ghost" onClick={() => setQuery("")}>
            Clear search
          </button>
        </div>
      )}

      <ProjectModal
        isOpen={modalState.open}
        project={modalState.project}
        initialFile={modalState.initialFile}
        defaultPlatform={targetUploadPlatform}
        autoRunReview={modalState.autoRunReview}
        onSave={handleSaveModal}
        onQuickPatchProject={(projId, patch) => onUpdateProject(projId, patch)}
        onClose={() =>
          setModalState({ open: false, project: null, initialFile: null, autoRunReview: false })
        }
      />
    </div>
  );
}
