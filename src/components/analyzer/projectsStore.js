export const PROJECTS_STORAGE_KEY = "postpilot_projects_v1";

export const PROJECT_STATUSES = [
  { id: "idea", label: "Idea", tone: "muted" },
  { id: "scripting", label: "Scripting", tone: "accent" },
  { id: "filming", label: "Filming", tone: "warn" },
  { id: "ready", label: "Ready", tone: "high" },
  { id: "published", label: "Published", tone: "done" },
];

export const TARGET_PLATFORMS = [
  { id: "instagram", label: "Instagram Reels", shortLabel: "Instagram" },
  { id: "youtube", label: "YouTube Shorts", shortLabel: "YouTube" },
  { id: "facebook", label: "Facebook Reels", shortLabel: "Facebook" },
];

export const DEFAULT_CHECKLIST = [
  { id: "hook", label: "Opening hook lands in <= 3.0s", done: false },
  { id: "audio", label: "Audio / commercial-safe music picked", done: false },
  { id: "safezone", label: "9:16 safe zones & 3:4 cover checked", done: false },
  { id: "captions", label: "On-screen captions & fold copy ready", done: false },
  { id: "export", label: "Exported 1080x1920 vertical master", done: false },
];

/**
 * Derives a concise project title from the opening line of an idea or clip filename.
 */
export function deriveProjectTitle(ideaText, clip) {
  const trimmed = String(ideaText || "").trim();
  if (trimmed) {
    const firstLine = trimmed.split(/\r?\n/)[0].trim();
    return firstLine.length > 56 ? `${firstLine.slice(0, 56)}…` : firstLine;
  }
  if (clip?.name) {
    return clip.name.replace(/\.[^.]+$/, "");
  }
  return "Untitled Video Project";
}

/**
 * Extracts lightweight, localStorage-safe clip telemetry + 1 cover thumbnail.
 */
export function serializeClipForProject(clip) {
  if (!clip) return null;
  return {
    name: clip.name || "",
    duration: clip.duration || 0,
    durationFormatted: clip.durationFormatted || "0:00",
    width: clip.width || 0,
    height: clip.height || 0,
    aspectLabel: clip.aspectLabel || "",
    hookMotion: clip.hookMotion || "",
    visualPacing: clip.visualPacing || "",
    lighting: clip.lighting || "",
    openingAudio: clip.audio?.openingAudio || "",
    thumbnailUrl: clip.thumbnails?.[0]?.url || clip.thumbnailUrl || "",
  };
}

/**
 * Creates a normalized video project record.
 */
export function createProjectRecord(overrides = {}) {
  const now = new Date().toISOString();
  const checklist = Array.isArray(overrides.checklist)
    ? overrides.checklist.map((item) => ({ ...item }))
    : DEFAULT_CHECKLIST.map((item) => ({ ...item }));

  return {
    id:
      overrides.id ||
      `proj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: overrides.title || deriveProjectTitle(overrides.ideaText, overrides.clipMeta),
    status: overrides.status || (overrides.result ? "ready" : "idea"),
    platforms:
      Array.isArray(overrides.platforms) && overrides.platforms.length > 0
        ? [...overrides.platforms]
        : ["instagram", "youtube"],
    ideaText: overrides.ideaText || "",
    ideaB: overrides.ideaB || "",
    caption: overrides.caption || "",
    scriptText: overrides.scriptText || "",
    notes: overrides.notes || "",
    niche: overrides.niche || "",
    band: overrides.band || "",
    scheduledDate: overrides.scheduledDate || "", // YYYY-MM-DD
    scheduledTime: overrides.scheduledTime || "19:00",
    clipMeta: overrides.clipMeta || null,
    result: overrides.result || null,
    checklist,
    createdAt: overrides.createdAt || now,
    updatedAt: overrides.updatedAt || now,
  };
}

/**
 * Computes checklist completion counts for a project.
 */
export function getChecklistProgress(project) {
  const list = Array.isArray(project?.checklist) ? project.checklist : [];
  const total = list.length;
  const done = list.filter((item) => item.done).length;
  return {
    done,
    total,
    pct: total > 0 ? Math.round((done / total) * 100) : 0,
  };
}

/**
 * Formats an ISO timestamp into a short readable date.
 */
export function formatShortDate(isoOrDate) {
  if (!isoOrDate) return "";
  try {
    const d = new Date(isoOrDate.length === 10 ? `${isoOrDate}T12:00:00` : isoOrDate);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  } catch {
    return "";
  }
}

/**
 * Creates 3 realistic starter video projects when the user requests sample data.
 */
export function createSampleProjects() {
  const today = new Date();
  const plusDays = (offset) => {
    const d = new Date(today);
    d.setDate(d.getDate() + offset);
    return d.toISOString().slice(0, 10);
  };

  return [
    createProjectRecord({
      title: "Why FDs quietly lose to inflation after tax",
      status: "ready",
      platforms: ["instagram", "youtube"],
      niche: "Personal Finance",
      band: "10k to 100k",
      scheduledDate: plusDays(1),
      scheduledTime: "19:30",
      ideaText:
        "Show a ₹1,00,000 FD vs 30% tax slab + 6% inflation using 3 crisp whiteboard sticky notes in 28 seconds.",
      caption: "Your 7% FD isn't actually making 7%. Here's the post-tax math in 28 seconds.",
      scriptText:
        "Stop calling a 7% FD safe.\n\nIf you're in the 30% tax bracket, you keep 4.9%.\nSubtract 6% inflation, and your money actually shrinks every year.\n\nInstead, split emergency cash in a sweep-in FD and move 3-year+ goals to debt or index funds.\n\nSave this before renewing your next FD.",
      notes: "Shoot tight overhead shot on desk; red marker for -1.1% real return.",
      checklist: DEFAULT_CHECKLIST.map((item, idx) => ({ ...item, done: idx < 4 })),
      result: {
        niche: "Personal Finance",
        tone: "Direct & eye-opening",
        music_mood: "Minimal tense lo-fi pulse with subtle riser on reveal",
        music_search_words: ["minimal pulse", "clean corporate lo-fi", "tension beat"],
        filter_or_effects: "Crisp high-contrast desk lighting + pop-in number callouts on beat.",
        missing: [
          "Add the exact rupee loss figure on-screen in frame 1 to stop the scroll.",
          "Include a clear save-prompt CTA at 0:24 instead of a generic sign-off.",
        ],
        views_range: {
          low: "18,000",
          high: "62,000",
          confidence: "medium",
          reason: "Strong contrarian finance hook; saves will drive Reels/Shorts push.",
        },
        verdict: "Strong retention hook. Tight 28s math breakdown—ship once frame 1 number is bold.",
      },
    }),
    createProjectRecord({
      title: "3 desk lighting mistakes making 4K clips look muddy",
      status: "filming",
      platforms: ["instagram", "youtube", "facebook"],
      niche: "Creator Gear & Editing",
      band: "1k to 10k",
      scheduledDate: plusDays(3),
      scheduledTime: "20:00",
      ideaText:
        "Split-screen before/after turning off overhead ceiling tube light and using a 45-degree key light + practical lamp.",
      caption: "Your camera isn't the problem—your ceiling light is.",
      scriptText:
        "Your phone camera isn't bad—your overhead tube light is ruining your skin tones.\n\nMistake 1: Overhead shadows under the eyes.\nMistake 2: Mixing warm lamp + cool daylight.\nMistake 3: Exposing for the background window.\n\nTurn off the ceiling light, angle one soft light 45 degrees, and lock exposure on your face.",
      notes: "Film A-roll at 1080p60 for smooth B-roll switch; check safe zone bottom text.",
      checklist: DEFAULT_CHECKLIST.map((item, idx) => ({ ...item, done: idx < 2 })),
    }),
    createProjectRecord({
      title: "48-hour coding sprint: building an AI CLI from scratch",
      status: "scripting",
      platforms: ["youtube", "instagram"],
      niche: "Tech & Indie Dev",
      band: "1k to 10k",
      scheduledDate: "",
      scheduledTime: "18:30",
      ideaText:
        "Fast-cut devlog showing terminal failures at 0:02, architecture sketch at 0:10, and working demo at 0:32.",
      caption: "I gave myself 48 hours to ship a terminal tool people actually use.",
      notes: "Record terminal zoom-ins at 1.4x scale so code is readable on mobile.",
      checklist: DEFAULT_CHECKLIST.map((item, idx) => ({ ...item, done: idx === 0 })),
    }),
  ];
}
