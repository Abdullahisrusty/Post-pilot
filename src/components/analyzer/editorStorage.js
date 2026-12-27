const DB_NAME = "postpilot_video_editor_v1";
const DB_VERSION = 1;
const STORE_NAME = "drafts";
const ACTIVE_KEY = "active_draft";

const LAYOUT_STORAGE_KEY = "postpilot_editor_layout_v1";
const PREFS_STORAGE_KEY = "postpilot_editor_prefs_v1";

function openEditorDb() {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("IndexedDB unavailable"));
  }
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Failed to open IndexedDB"));
  });
}

function stripTransientUrls(clip) {
  const copy = { ...clip };
  delete copy.objectUrl;
  return copy;
}

export async function saveEditorDraft(state) {
  let db = null;
  try {
    db = await openEditorDb();
    const payload = {
      savedAt: Date.now(),
      projectName: state.projectName || "Untitled Edit",
      aspectId: state.aspectId || "9:16",
      clips: (state.clips || []).map(stripTransientUrls),
      mediaBin: (state.mediaBin || []).map(stripTransientUrls),
      overlays: state.overlays || [],
      stickers: state.stickers || [],
      markers: state.markers || [],
      transcriptWords: state.transcriptWords || [],
      autoCaptions: state.autoCaptions || null,
      musicTrack: state.musicTrack
        ? (() => {
            const m = { ...state.musicTrack };
            delete m.objectUrl;
            return m;
          })()
        : null,
      branches: (state.branches || []).map((b) => ({
        ...b,
        clips: (b.clips || []).map(stripTransientUrls),
        musicTrack: b.musicTrack
          ? (() => {
              const m = { ...b.musicTrack };
              delete m.objectUrl;
              return m;
            })()
          : null,
      })),
      activeBranchId: state.activeBranchId || "main",
      selectedClipId: state.selectedClipId || null,
    };

    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(payload, ACTIVE_KEY);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("Save failed"));
    });
    return payload.savedAt;
  } catch {
    return null;
  } finally {
    db?.close?.();
  }
}

function rehydrateClips(rawClips, urlCache) {
  return (rawClips || []).map((c) => {
    let objectUrl = "";
    if (c.file instanceof Blob) {
      if (urlCache.has(c.file)) {
        objectUrl = urlCache.get(c.file);
      } else {
        objectUrl = URL.createObjectURL(c.file);
        urlCache.set(c.file, objectUrl);
      }
    }
    return { ...c, objectUrl };
  });
}

export async function loadEditorDraft() {
  let db = null;
  try {
    db = await openEditorDb();
    const raw = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(ACTIVE_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    if (!raw || !Array.isArray(raw.clips) || (raw.clips.length === 0 && (raw.mediaBin || []).length === 0)) {
      return null;
    }

    const urlCache = new Map();
    const clips = rehydrateClips(raw.clips, urlCache).filter((c) => c.objectUrl);
    const mediaBin = rehydrateClips(raw.mediaBin || [], urlCache).filter((c) => c.objectUrl);
    const musicTrack =
      raw.musicTrack?.file instanceof Blob
        ? {
            ...raw.musicTrack,
            objectUrl: URL.createObjectURL(raw.musicTrack.file),
          }
        : null;

    const branches = (raw.branches || []).map((b) => ({
      ...b,
      clips: rehydrateClips(b.clips || [], urlCache).filter((c) => c.objectUrl),
      musicTrack:
        b.musicTrack?.file instanceof Blob
          ? {
              ...b.musicTrack,
              objectUrl: URL.createObjectURL(b.musicTrack.file),
            }
          : null,
    }));

    return {
      ...raw,
      clips,
      mediaBin,
      musicTrack,
      branches,
    };
  } catch {
    return null;
  } finally {
    db?.close?.();
  }
}

export async function clearEditorDraft() {
  let db = null;
  try {
    db = await openEditorDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(ACTIVE_KEY);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage errors.
  } finally {
    db?.close?.();
  }
}

export function loadEditorLayout() {
  const defaults = { leftWidth: 268, rightWidth: 312, timelineHeight: 242 };
  try {
    const raw = localStorage.getItem(LAYOUT_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      leftWidth: Math.max(220, Math.min(380, Number(parsed.leftWidth) || defaults.leftWidth)),
      rightWidth: Math.max(260, Math.min(420, Number(parsed.rightWidth) || defaults.rightWidth)),
      timelineHeight: Math.max(190, Math.min(390, Number(parsed.timelineHeight) || defaults.timelineHeight)),
    };
  } catch {
    return defaults;
  }
}

export function saveEditorLayout(layout) {
  try {
    localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(layout));
  } catch {
    // Ignore storage quota errors.
  }
}

export function loadEditorPrefs() {
  const defaults = {
    proMode: true,
    uiSounds: false,
    tourDone: false,
    onionSkin: false,
    loopPlayback: false,
  };
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    return raw ? { ...defaults, ...JSON.parse(raw) } : defaults;
  } catch {
    return defaults;
  }
}

export function saveEditorPrefs(prefs) {
  try {
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore.
  }
}

let sharedUiAudioCtx = null;

/**
 * Plays subtle synthesized UI micro-interaction chimes when sound effects are enabled.
 */
export function playEditorSound(kind, enabled) {
  if (!enabled || typeof window === "undefined") return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;

  try {
    if (!sharedUiAudioCtx || sharedUiAudioCtx.state === "closed") {
      sharedUiAudioCtx = new AudioCtx();
    }
    if (sharedUiAudioCtx.state === "suspended") {
      sharedUiAudioCtx.resume().catch(() => {});
    }
    const now = sharedUiAudioCtx.currentTime;
    const osc = sharedUiAudioCtx.createOscillator();
    const gain = sharedUiAudioCtx.createGain();
    osc.connect(gain);
    gain.connect(sharedUiAudioCtx.destination);

    if (kind === "split") {
      osc.type = "triangle";
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(980, now + 0.06);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.start(now);
      osc.stop(now + 0.085);
    } else if (kind === "snap") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(1120, now);
      gain.gain.setValueAtTime(0.03, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
      osc.start(now);
      osc.stop(now + 0.04);
    } else if (kind === "exportDone") {
      osc.type = "sine";
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.09);
      osc.frequency.setValueAtTime(783.99, now + 0.18);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
      osc.start(now);
      osc.stop(now + 0.38);
    } else {
      osc.type = "sine";
      osc.frequency.setValueAtTime(440, now);
      gain.gain.setValueAtTime(0.035, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.start(now);
      osc.stop(now + 0.055);
    }
  } catch {
    // Ignore audio context block.
  }
}
