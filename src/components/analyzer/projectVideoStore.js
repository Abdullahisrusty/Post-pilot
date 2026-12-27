const DB_NAME = "postpilot_project_videos_v1";
const DB_VERSION = 1;
const STORE_NAME = "videos";

function openVideoDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "projectId" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Could not open video DB"));
  });
}

export async function saveProjectVideo(projectId, file) {
  if (!projectId || !file) return;
  try {
    const db = await openVideoDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put({
        projectId: String(projectId),
        file,
        name: file.name || "video.mp4",
        type: file.type || "video/mp4",
        size: file.size || 0,
        savedAt: Date.now(),
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage quota errors cleanly.
  }
}

export async function loadProjectVideo(projectId) {
  if (!projectId) return null;
  try {
    const db = await openVideoDb();
    const record = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(String(projectId));
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!record?.file) return null;
    if (record.file instanceof File) return record.file;
    return new File([record.file], record.name || "video.mp4", {
      type: record.type || "video/mp4",
    });
  } catch {
    return null;
  }
}

export async function deleteProjectVideo(projectId) {
  if (!projectId) return;
  try {
    const db = await openVideoDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(String(projectId));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore cleanup errors.
  }
}
