import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Calendar as CalendarIcon,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  ExternalLink,
  Film,
  Image as ImageIcon,
  Link2,
  Loader2,
  Paperclip,
  Plus,
  Send,
  Trash2,
  X,
} from "lucide-react";
import { loadProjectVideo } from "./projectVideoStore.js";
import { formatDuration } from "./videoUtils.js";

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const YOUTUBE_CATEGORIES = [
  { id: "22", label: "People & Blogs" },
  { id: "24", label: "Entertainment" },
  { id: "27", label: "Education" },
  { id: "20", label: "Gaming" },
  { id: "26", label: "Howto & Style" },
  { id: "28", label: "Science & Technology" },
  { id: "23", label: "Comedy" },
  { id: "17", label: "Sports" },
  { id: "10", label: "Music" },
  { id: "25", label: "News & Politics" },
];

const PLATFORM_META = {
  youtube: { id: "youtube", label: "YouTube", short: "YT" },
  facebook: { id: "facebook", label: "Facebook", short: "FB" },
  instagram: { id: "instagram", label: "Instagram", short: "IG" },
};

const MAX_META_DIRECT_BYTES = 95 * 1024 * 1024;

function pad2(n) {
  return String(n).padStart(2, "0");
}

function toLocalDateKey(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function toLocalDateTimeInput(dateObj) {
  return `${dateObj.getFullYear()}-${pad2(dateObj.getMonth() + 1)}-${pad2(dateObj.getDate())}T${pad2(dateObj.getHours())}:${pad2(dateObj.getMinutes())}`;
}

function formatFileSize(bytes) {
  const b = Number(bytes || 0);
  if (!b) return "0 MB";
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
  return `${(b / (1024 * 1024)).toFixed(1)} MB`;
}

function formatFriendlyLocal(isoStr) {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr || "";
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatIcsUtc(dateObj) {
  return `${dateObj.getUTCFullYear()}${pad2(dateObj.getUTCMonth() + 1)}${pad2(dateObj.getUTCDate())}T${pad2(dateObj.getUTCHours())}${pad2(dateObj.getUTCMinutes())}${pad2(dateObj.getUTCSeconds())}Z`;
}

function escapeIcsText(text) {
  return String(text || "")
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function downloadIcsReminder(item) {
  const start = new Date(item.scheduledFor);
  if (Number.isNaN(start.getTime())) return;
  const end = new Date(start.getTime() + 15 * 60 * 1000);
  const platName = PLATFORM_META[item.platform]?.label || item.platform;
  const summary = `Post to ${platName}: ${item.title || "Video"}`;
  const descLines = [
    `Platform: ${platName}`,
    item.videoName ? `Video file: ${item.videoName}` : "",
    item.description ? `Caption / Description:\n${item.description}` : "",
    "Open GritReach Calendar to publish in one tap.",
  ].filter(Boolean);

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//GritReach//Content Calendar//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${item.id}@gritreach`,
    `DTSTAMP:${formatIcsUtc(new Date())}`,
    `DTSTART:${formatIcsUtc(start)}`,
    `DTEND:${formatIcsUtc(end)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(descLines.join("\n\n"))}`,
    "BEGIN:VALARM",
    "TRIGGER:-PT15M",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcsText(summary)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `gritreach-${item.platform}-${toLocalDateKey(start)}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function probeLocalVideoQuick(file) {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve) => {
      const vid = document.createElement("video");
      vid.preload = "metadata";
      vid.muted = true;
      vid.playsInline = true;
      const done = (duration, thumb) => {
        vid.src = "";
        resolve({ duration: Number.isFinite(duration) ? duration : 0, thumb: thumb || "" });
      };
      const timer = window.setTimeout(() => done(0, ""), 4500);
      vid.onloadedmetadata = () => {
        const dur = vid.duration || 0;
        const seekTo = Math.min(0.4, Math.max(0, dur * 0.1));
        vid.onseeked = () => {
          window.clearTimeout(timer);
          let thumb = "";
          try {
            const c = document.createElement("canvas");
            const w = 160;
            const h = Math.max(90, Math.round((vid.videoHeight / Math.max(1, vid.videoWidth)) * w));
            c.width = w;
            c.height = h;
            const ctx = c.getContext("2d");
            if (ctx) {
              ctx.drawImage(vid, 0, 0, w, h);
              thumb = c.toDataURL("image/jpeg", 0.72);
            }
          } catch {
            thumb = "";
          }
          done(dur, thumb);
        };
        try {
          vid.currentTime = seekTo;
        } catch {
          window.clearTimeout(timer);
          done(dur, "");
        }
      };
      vid.onerror = () => {
        window.clearTimeout(timer);
        done(0, "");
      };
      vid.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function uploadFileWithXhr({ url, method = "PUT", body, headers = {}, onProgress }) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, url, true);
    for (const [k, v] of Object.entries(headers)) {
      if (v !== undefined && v !== null) xhr.setRequestHeader(k, String(v));
    }
    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && onProgress) {
        onProgress(Math.min(99, Math.round((ev.loaded / Math.max(1, ev.total)) * 100)));
      }
    };
    xhr.onload = () => {
      let json = null;
      try {
        json = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        json = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve({ status: xhr.status, data: json, raw: xhr.responseText });
      } else {
        const msg =
          json?.error?.message ||
          json?.error ||
          `Upload failed (${xhr.status})`;
        reject(new Error(typeof msg === "string" ? msg : "Upload failed."));
      }
    };
    xhr.onerror = () => reject(new Error("Network error while uploading video."));
    xhr.onabort = () => reject(new Error("Upload canceled."));
    xhr.send(body);
  });
}

function getStatusBadge(status) {
  if (status === "scheduled_native") return { label: "Scheduled", tone: "is-scheduled" };
  if (status === "published") return { label: "Published", tone: "is-published" };
  if (status === "failed") return { label: "Failed", tone: "is-failed" };
  if (status === "canceled") return { label: "Canceled", tone: "is-muted" };
  return { label: "Reminder", tone: "is-reminder" };
}

export default function ScheduleCalendarView({
  projects = [],
  authUser = null,
  platformConnections = [],
  initialScheduleDraft = null,
  onClearInitialDraft,
  onOpenAccounts,
  onOpenAuth,
  onToast,
}) {
  const userTimezone = useMemo(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    } catch {
      return "UTC";
    }
  }, []);

  const todayStart = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  const maxScheduleDate = useMemo(() => {
    const d = new Date(todayStart);
    d.setDate(d.getDate() + 30);
    d.setHours(23, 59, 59, 999);
    return d;
  }, [todayStart]);

  const [cursorMonth, setCursorMonth] = useState(
    () => new Date(todayStart.getFullYear(), todayStart.getMonth(), 1)
  );
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [platformFilter, setPlatformFilter] = useState("all");

  // Schedule Video Modal state
  const [composerOpen, setComposerOpen] = useState(false);
  const [platform, setPlatform] = useState("youtube");
  const [dateTimeLocal, setDateTimeLocal] = useState("");
  const [videoFile, setVideoFile] = useState(null);
  const [videoMeta, setVideoMeta] = useState({ duration: 0, thumb: "" });
  const [selectedProjectId, setSelectedProjectId] = useState("");
  const [loadingProjectFile, setLoadingProjectFile] = useState(false);

  // Full platform publish metadata
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [tagsText, setTagsText] = useState("");
  const [categoryId, setCategoryId] = useState("22");
  const [madeForKids, setMadeForKids] = useState(false);
  const [ytThumbFile, setYtThumbFile] = useState(null);
  const [ytThumbPreview, setYtThumbPreview] = useState("");
  const [igShareFeed, setIgShareFeed] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadStage, setUploadStage] = useState("");
  const [composerError, setComposerError] = useState("");

  // Detail Drawer state
  const [activeItem, setActiveItem] = useState(null);
  const [drawerBusy, setDrawerBusy] = useState("");
  const [drawerPublishFile, setDrawerPublishFile] = useState(null);
  const [drawerError, setDrawerError] = useState("");

  const videoInputRef = useRef(null);
  const thumbInputRef = useRef(null);
  const drawerFileInputRef = useRef(null);

  const connMap = useMemo(() => {
    const map = {};
    for (const c of platformConnections || []) {
      if (c?.platform) map[String(c.platform).toLowerCase()] = c;
    }
    return map;
  }, [platformConnections]);

  const fetchSchedule = useCallback(async () => {
    if (!authUser) {
      setItems([]);
      setLoadError("");
      return;
    }
    setLoading(true);
    setLoadError("");
    try {
      const res = await fetch("/api/schedule", { credentials: "same-origin" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "Could not load scheduled posts.");
      }
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setLoadError(err?.message || "Could not load your schedule right now.");
    } finally {
      setLoading(false);
    }
  }, [authUser]);

  useEffect(() => {
    fetchSchedule();
  }, [fetchSchedule]);

  useEffect(() => {
    return () => {
      if (ytThumbPreview) URL.revokeObjectURL(ytThumbPreview);
    };
  }, [ytThumbPreview]);

  const attachLocalFile = useCallback(async (file) => {
    if (!file) return;
    setVideoFile(file);
    setComposerError("");
    setTitle((prev) =>
      prev.trim() ? prev : file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").slice(0, 100)
    );
    const meta = await probeLocalVideoQuick(file);
    setVideoMeta(meta);
  }, []);

  const openComposerForDate = useCallback(
    (dateObj, draft = null) => {
      if (!authUser) {
        onOpenAuth?.("Sign in to schedule videos across YouTube, Facebook, and Instagram.");
        return;
      }
      const target = dateObj ? new Date(dateObj) : new Date(Date.now() + 2 * 60 * 60 * 1000);
      if (dateObj) {
        const nowPlus30 = new Date(Date.now() + 30 * 60 * 1000);
        if (toLocalDateKey(target) === toLocalDateKey(nowPlus30)) {
          target.setHours(nowPlus30.getHours(), nowPlus30.getMinutes(), 0, 0);
        } else {
          target.setHours(18, 0, 0, 0);
        }
      }
      if (target.getTime() < Date.now() + 15 * 60 * 1000) {
        target.setTime(Date.now() + 30 * 60 * 1000);
      }
      if (target.getTime() > maxScheduleDate.getTime()) {
        target.setTime(maxScheduleDate.getTime() - 60 * 60 * 1000);
      }

      setDateTimeLocal(toLocalDateTimeInput(target));
      setPlatform(draft?.platform || (connMap.youtube ? "youtube" : connMap.facebook ? "facebook" : "youtube"));
      setTitle(draft?.title || "");
      setDescription(draft?.caption || draft?.description || "");
      setTagsText(Array.isArray(draft?.tags) ? draft.tags.join(", ") : "");
      setCategoryId("22");
      setMadeForKids(false);
      setIgShareFeed(true);
      setSelectedProjectId(draft?.projectId || "");
      setYtThumbFile(null);
      setYtThumbPreview((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return "";
      });
      setComposerError("");
      setUploadPct(0);
      setUploadStage("");
      setComposerOpen(true);

      if (draft?.file) {
        attachLocalFile(draft.file);
      } else {
        setVideoFile(null);
        setVideoMeta({ duration: 0, thumb: "" });
      }
    },
    [authUser, connMap.facebook, connMap.youtube, maxScheduleDate, onOpenAuth, attachLocalFile]
  );

  // Open automatically when triggered via Schedule button from Projects / Editor / Clipper
  useEffect(() => {
    if (!initialScheduleDraft) return;
    openComposerForDate(null, initialScheduleDraft);
    onClearInitialDraft?.();
  }, [initialScheduleDraft, openComposerForDate, onClearInitialDraft]);

  async function handleSelectProjectVideo(projId) {
    setSelectedProjectId(projId);
    if (!projId) return;
    const proj = projects.find((p) => p.id === projId);
    if (proj) {
      if (!title.trim()) setTitle((proj.title || "").slice(0, 100));
      if (!description.trim() && proj.caption) setDescription(proj.caption);
    }
    setLoadingProjectFile(true);
    try {
      const file = await loadProjectVideo(projId);
      if (file) {
        await attachLocalFile(file);
      } else {
        setComposerError(
          "No saved video file found in this browser for that project. Attach the MP4 using the paperclip button."
        );
      }
    } finally {
      setLoadingProjectFile(false);
    }
  }

  function handleThumbPick(file) {
    if (!file) return;
    setYtThumbFile(file);
    setYtThumbPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
  }

  function validatePickedDateTime() {
    const parsed = new Date(dateTimeLocal);
    if (!dateTimeLocal || Number.isNaN(parsed.getTime())) {
      return { ok: false, error: "Choose a valid schedule date and time." };
    }
    const ms = parsed.getTime();
    const now = Date.now();
    if (ms < now + 10 * 60 * 1000) {
      return { ok: false, error: "Pick a time at least 10 minutes in the future." };
    }
    if (ms > now + 30 * 24 * 60 * 60 * 1000) {
      return { ok: false, error: "Schedule date must be within the next 30 days." };
    }
    return { ok: true, iso: parsed.toISOString(), date: parsed };
  }

  async function handleScheduleSubmit(mode = "schedule") {
    setComposerError("");
    const dtCheck = validatePickedDateTime();
    if (mode === "schedule" && !dtCheck.ok) {
      setComposerError(dtCheck.error);
      return;
    }
    const cleanTitle = title.trim();
    if (platform === "youtube" && !cleanTitle) {
      setComposerError("Enter a YouTube video title.");
      return;
    }

    const parsedTags = tagsText
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 20);

    // Instagram Calendar Reminder (Zero-R2 honest flow)
    if (platform === "instagram" && mode === "schedule") {
      setSubmitting(true);
      setUploadStage("Saving Instagram calendar reminder...");
      try {
        const res = await fetch("/api/schedule", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            platform: "instagram",
            title: cleanTitle || (description.trim().slice(0, 72) || "Instagram Reel"),
            description: description.trim(),
            tags: parsedTags,
            videoName: videoFile?.name || "",
            scheduledFor: dtCheck.iso,
            timezone: userTimezone,
            status: "planned_reminder",
            options: { shareToFeed: igShareFeed, projectId: selectedProjectId },
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data?.error || "Could not save calendar reminder.");
        if (data.item) {
          setItems((prev) =>
            [...prev, data.item].sort((a, b) => Date.parse(a.scheduledFor) - Date.parse(b.scheduledFor))
          );
          setActiveItem(data.item);
        }
        setComposerOpen(false);
        onToast?.("Saved Instagram reminder to calendar");
      } catch (err) {
        setComposerError(err?.message || "Could not save reminder.");
      } finally {
        setSubmitting(false);
        setUploadStage("");
      }
      return;
    }

    // Immediate Instagram Publish from inside scheduler
    if (platform === "instagram" && mode === "publish_now") {
      if (!connMap.instagram) {
        setComposerError("Connect your Instagram Business/Creator account in Accounts first.");
        return;
      }
      if (!videoFile) {
        setComposerError("Attach a video file using the paperclip button first.");
        return;
      }
      if (videoFile.size > MAX_META_DIRECT_BYTES) {
        setComposerError(
          "Instagram direct upload is capped at 95 MB in Zero-R2 mode. Export at 720p/1080p under 95 MB."
        );
        return;
      }
      setSubmitting(true);
      setUploadPct(10);
      setUploadStage("Uploading Reel to Instagram...");
      try {
        const fd = new FormData();
        fd.append("file", videoFile, videoFile.name || "reel.mp4");
        fd.append("platforms", JSON.stringify(["instagram"]));
        fd.append("title", cleanTitle || "Instagram Reel");
        fd.append("caption", description.trim() || cleanTitle);
        fd.append("shareToFeed", igShareFeed ? "true" : "false");
        const { data } = await uploadFileWithXhr({
          url: "/api/publish",
          method: "POST",
          body: fd,
          onProgress: (p) => setUploadPct(p),
        });
        const igRes = data?.results?.instagram;
        if (!igRes?.ok && !igRes?.pending) {
          throw new Error(igRes?.error || data?.error || "Instagram publish failed.");
        }
        setComposerOpen(false);
        onToast?.(igRes?.message || "Published Reel to Instagram!");
      } catch (err) {
        setComposerError(err?.message || "Instagram publish failed.");
      } finally {
        setSubmitting(false);
        setUploadPct(0);
        setUploadStage("");
      }
      return;
    }

    // YouTube Native Scheduling (Direct browser-to-YouTube resumable upload, >95 MB supported)
    if (platform === "youtube") {
      if (!connMap.youtube) {
        setComposerError("Connect your YouTube channel in Accounts first.");
        return;
      }
      if (!videoFile) {
        setComposerError("Attach your video using the paperclip button to upload & schedule on YouTube.");
        return;
      }
      setSubmitting(true);
      setUploadPct(2);
      setUploadStage("Initializing YouTube scheduled upload...");
      try {
        const initRes = await fetch("/api/publish?action=yt_init", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: cleanTitle,
            description: description.trim(),
            tags: parsedTags,
            categoryId,
            madeForKids,
            privacyStatus: "private",
            scheduledFor: dtCheck.iso,
            fileSize: videoFile.size,
            mimeType: videoFile.type || "video/mp4",
          }),
        });
        const initData = await initRes.json().catch(() => ({}));
        if (initRes.status === 402 || initData?.code === "upgrade_required") {
          window.dispatchEvent(
            new CustomEvent("pp:open-pricing", {
              detail: {
                kind: "limit_reached",
                reason: initData?.error || "You've hit your Free plan publishing limit. Upgrade to Pro to keep going.",
              },
            })
          );
          throw new Error(initData?.error || "Upgrade to Pro to continue.");
        }
        if (!initRes.ok || !initData?.uploadUrl) {
          throw new Error(initData?.error || "Could not start YouTube upload.");
        }

        setUploadStage("Streaming video directly to YouTube...");
        const putRes = await uploadFileWithXhr({
          url: initData.uploadUrl,
          method: "PUT",
          body: videoFile,
          headers: { "Content-Type": videoFile.type || "video/mp4" },
          onProgress: (p) => setUploadPct(Math.max(4, Math.min(95, p))),
        });
        const videoId = putRes?.data?.id;
        if (!videoId) {
          throw new Error("YouTube finished uploading but did not return a video ID.");
        }

        setUploadStage("Finalizing thumbnail & calendar entry...");
        setUploadPct(97);
        const finFd = new FormData();
        finFd.append("videoId", videoId);
        finFd.append("title", cleanTitle);
        finFd.append("caption", description.trim());
        finFd.append("tags", JSON.stringify(parsedTags));
        finFd.append("categoryId", categoryId);
        finFd.append("madeForKids", madeForKids ? "true" : "false");
        finFd.append("scheduledFor", dtCheck.iso);
        finFd.append("timezone", userTimezone);
        finFd.append("videoName", videoFile.name || "");
        if (ytThumbFile) {
          finFd.append("ytThumbFile", ytThumbFile, ytThumbFile.name || "thumb.jpg");
          finFd.append("thumbnailName", ytThumbFile.name || "");
        }
        const finRes = await fetch("/api/publish?action=yt_finalize", {
          method: "POST",
          credentials: "same-origin",
          body: finFd,
        });
        const finData = await finRes.json().catch(() => ({}));
        if (!finRes.ok) {
          throw new Error(finData?.error || "Video uploaded, but calendar save failed.");
        }

        setUploadPct(100);
        if (finData.scheduledItem) {
          setItems((prev) =>
            [...prev, finData.scheduledItem].sort(
              (a, b) => Date.parse(a.scheduledFor) - Date.parse(b.scheduledFor)
            )
          );
          setActiveItem(finData.scheduledItem);
        } else {
          fetchSchedule();
        }
        setComposerOpen(false);
        onToast?.(finData?.result?.message || "Scheduled natively on YouTube!");
      } catch (err) {
        setComposerError(err?.message || "YouTube scheduling failed.");
      } finally {
        setSubmitting(false);
        setUploadPct(0);
        setUploadStage("");
      }
      return;
    }

    // Facebook Page Native Scheduling
    if (platform === "facebook") {
      if (!connMap.facebook) {
        setComposerError("Connect your Facebook Page in Accounts first.");
        return;
      }
      if (!videoFile) {
        setComposerError("Attach your video using the paperclip button to schedule on Facebook.");
        return;
      }
      if (videoFile.size > MAX_META_DIRECT_BYTES) {
        setComposerError(
          "Facebook Page direct upload is capped at 95 MB in Zero-R2 mode. Export under 95 MB."
        );
        return;
      }

      setSubmitting(true);
      setUploadPct(5);
      setUploadStage("Uploading & scheduling on Facebook Page...");
      try {
        const fd = new FormData();
        fd.append("file", videoFile, videoFile.name || "video.mp4");
        fd.append("platforms", JSON.stringify(["facebook"]));
        fd.append("title", cleanTitle || videoFile.name.replace(/\.[^.]+$/, ""));
        fd.append("caption", description.trim());
        fd.append("scheduledFor", dtCheck.iso);
        fd.append("timezone", userTimezone);
        fd.append("videoName", videoFile.name || "");

        const { data } = await uploadFileWithXhr({
          url: "/api/publish",
          method: "POST",
          body: fd,
          onProgress: (p) => setUploadPct(p),
        });
        const fbRes = data?.results?.facebook;
        if (!fbRes?.ok) {
          throw new Error(fbRes?.error || data?.error || "Facebook scheduling failed.");
        }
        if (data.scheduledItem) {
          setItems((prev) =>
            [...prev, data.scheduledItem].sort(
              (a, b) => Date.parse(a.scheduledFor) - Date.parse(b.scheduledFor)
            )
          );
          setActiveItem(data.scheduledItem);
        } else {
          fetchSchedule();
        }
        setComposerOpen(false);
        onToast?.("Scheduled natively on your Facebook Page!");
      } catch (err) {
        setComposerError(err?.message || "Facebook scheduling failed.");
      } finally {
        setSubmitting(false);
        setUploadPct(0);
        setUploadStage("");
      }
    }
  }

  async function handleRemoveScheduledItem(item) {
    if (!item?.id) return;
    setDrawerBusy("delete");
    setDrawerError("");
    try {
      const res = await fetch(`/api/schedule/${encodeURIComponent(item.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || "Could not remove item.");
      setItems((prev) => prev.filter((x) => x.id !== item.id));
      setActiveItem(null);
      onToast?.("Removed from calendar");
    } catch (err) {
      setDrawerError(err?.message || "Could not remove item.");
    } finally {
      setDrawerBusy("");
    }
  }

  async function handlePublishReminderNow(item) {
    if (!item) return;
    setDrawerError("");
    if (!connMap[item.platform]) {
      setDrawerError(`Connect ${PLATFORM_META[item.platform]?.label || item.platform} in Accounts first.`);
      return;
    }

    let fileToSend = drawerPublishFile;
    if (!fileToSend && item.options?.projectId) {
      fileToSend = await loadProjectVideo(item.options.projectId);
    }
    if (!fileToSend) {
      setDrawerError("Attach your MP4/MOV video file below to publish now.");
      drawerFileInputRef.current?.click();
      return;
    }
    if (fileToSend.size > MAX_META_DIRECT_BYTES) {
      setDrawerError("Direct Instagram/Facebook upload must be under 95 MB.");
      return;
    }

    setDrawerBusy("publish");
    try {
      const fd = new FormData();
      fd.append("file", fileToSend, fileToSend.name || "reel.mp4");
      fd.append("platforms", JSON.stringify([item.platform]));
      fd.append("title", item.title || "New Video");
      fd.append("caption", item.description || item.title || "");
      fd.append("shareToFeed", item.options?.shareToFeed === false ? "false" : "true");

      const res = await fetch("/api/publish", {
        method: "POST",
        credentials: "same-origin",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (res.status === 402 || data?.code === "upgrade_required") {
        window.dispatchEvent(
          new CustomEvent("pp:open-pricing", {
            detail: {
              kind: "limit_reached",
              reason: data?.error || "You've hit your Free plan publishing limit. Upgrade to Pro to keep going.",
            },
          })
        );
        throw new Error(data?.error || "Upgrade to Pro to continue.");
      }
      const platRes = data?.results?.[item.platform];
      if (!res.ok || (!platRes?.ok && !platRes?.pending)) {
        throw new Error(platRes?.error || data?.error || "Publish failed.");
      }

      const patchRes = await fetch(`/api/schedule/${encodeURIComponent(item.id)}`, {
        method: "PATCH",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: "published",
          remotePostId: platRes?.id || "",
          remoteUrl: platRes?.url || "",
        }),
      });
      const patchData = await patchRes.json().catch(() => ({}));
      if (patchRes.ok && patchData.item) {
        setItems((prev) => prev.map((x) => (x.id === item.id ? patchData.item : x)));
        setActiveItem(patchData.item);
      }
      setDrawerPublishFile(null);
      onToast?.(platRes?.message || `Published to ${PLATFORM_META[item.platform]?.label}!`);
    } catch (err) {
      setDrawerError(err?.message || "Publish failed.");
    } finally {
      setDrawerBusy("");
    }
  }

  // Filter items
  const filteredItems = useMemo(() => {
    if (platformFilter === "all") return items;
    return items.filter((i) => i.platform === platformFilter);
  }, [items, platformFilter]);

  const itemsByDate = useMemo(() => {
    const map = {};
    for (const item of filteredItems) {
      const d = new Date(item.scheduledFor);
      if (Number.isNaN(d.getTime())) continue;
      const key = toLocalDateKey(d);
      if (!map[key]) map[key] = [];
      map[key].push(item);
    }
    return map;
  }, [filteredItems]);

  const upcomingItems = useMemo(() => {
    const cutoff = Date.now() - 60 * 60 * 1000;
    return filteredItems
      .filter((item) => Date.parse(item.scheduledFor) >= cutoff)
      .sort((a, b) => Date.parse(a.scheduledFor) - Date.parse(b.scheduledFor));
  }, [filteredItems]);

  // Build month grid
  const monthGrid = useMemo(() => {
    const year = cursorMonth.getFullYear();
    const month = cursorMonth.getMonth();
    const first = new Date(year, month, 1);
    const startOffset = first.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < startOffset; i += 1) {
      cells.push({ empty: true, key: `pre-${i}` });
    }
    for (let day = 1; day <= daysInMonth; day += 1) {
      const dateObj = new Date(year, month, day);
      const key = toLocalDateKey(dateObj);
      const inWindow = dateObj >= todayStart && dateObj <= maxScheduleDate;
      const isToday = key === toLocalDateKey(todayStart);
      cells.push({
        empty: false,
        key,
        day,
        dateObj,
        inWindow,
        isToday,
        posts: itemsByDate[key] || [],
      });
    }
    return cells;
  }, [cursorMonth, todayStart, maxScheduleDate, itemsByDate]);

  const monthLabel = cursorMonth.toLocaleString(undefined, { month: "long", year: "numeric" });
  const minInputStr = toLocalDateTimeInput(new Date(Date.now() + 10 * 60 * 1000));
  const maxInputStr = toLocalDateTimeInput(maxScheduleDate);

  return (
    <div className="pp-sched-view">
      {/* Header */}
      <div className="pp-sched-header">
        <div>
          <h2 className="pp-sched-title">Content Calendar &amp; 30-Day Scheduler</h2>
          <p className="pp-sched-sub">
            Schedule videos up to 30 days ahead on YouTube &amp; Facebook natively, or set Instagram
            Reel reminders with 1-tap publishing.
          </p>
        </div>
        <div className="pp-sched-header-actions">
          <div className="pp-sched-filter-pills" role="tablist" aria-label="Filter by platform">
            {["all", "youtube", "facebook", "instagram"].map((pid) => (
              <button
                key={pid}
                type="button"
                role="tab"
                aria-selected={platformFilter === pid}
                className={`pp-sched-filter-btn${platformFilter === pid ? " is-active" : ""}`}
                onClick={() => setPlatformFilter(pid)}
              >
                {pid === "all" ? "All" : PLATFORM_META[pid].label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="pp-btn-primary pp-btn-sm"
            onClick={() => openComposerForDate(null)}
          >
            <Plus size={14} />
            <span>Schedule Video</span>
          </button>
        </div>
      </div>

      {!authUser ? (
        <div className="pp-sched-empty-card pp-glass">
          <CalendarIcon size={24} strokeWidth={1.5} />
          <strong>Sign in to schedule videos</strong>
          <p>
            Save your 30-day upload schedule, upload Private scheduled YouTube videos directly, and
            sync Facebook Page drops.
          </p>
          <button
            type="button"
            className="pp-btn-primary pp-btn-sm"
            onClick={() => onOpenAuth?.("Sign in to unlock Content Calendar scheduling.")}
          >
            Sign In
          </button>
        </div>
      ) : (
        <div className="pp-sched-layout">
          {/* Calendar Grid Card */}
          <div className="pp-sched-cal-card pp-glass">
            <div className="pp-sched-cal-bar">
              <div className="pp-sched-month-nav">
                <button
                  type="button"
                  className="pp-icon-btn"
                  aria-label="Previous month"
                  onClick={() =>
                    setCursorMonth((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))
                  }
                >
                  <ChevronLeft size={15} />
                </button>
                <strong>{monthLabel}</strong>
                <button
                  type="button"
                  className="pp-icon-btn"
                  aria-label="Next month"
                  onClick={() =>
                    setCursorMonth((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))
                  }
                >
                  <ChevronRight size={15} />
                </button>
              </div>
              <div className="pp-sched-cal-bar-right">
                <span className="pp-sched-tz-chip">
                  <Clock size={11} />
                  <span>{userTimezone}</span>
                </span>
                <button
                  type="button"
                  className="pp-btn-ghost pp-btn-sm"
                  onClick={() =>
                    setCursorMonth(new Date(todayStart.getFullYear(), todayStart.getMonth(), 1))
                  }
                >
                  Today
                </button>
              </div>
            </div>

            {loadError && (
              <div className="pp-sched-inline-err" role="alert">
                <AlertCircle size={14} />
                <span>{loadError}</span>
                <button type="button" className="pp-mini-link-btn" onClick={fetchSchedule}>
                  Retry
                </button>
              </div>
            )}

            <div className="pp-sched-weekdays">
              {WEEKDAYS.map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>

            <div className="pp-sched-grid">
              {monthGrid.map((cell) =>
                cell.empty ? (
                  <div key={cell.key} className="pp-sched-cell is-empty" />
                ) : (
                  <div
                    key={cell.key}
                    className={`pp-sched-cell${cell.inWindow ? " is-selectable" : " is-out-window"}${
                      cell.isToday ? " is-today" : ""
                    }`}
                    onClick={() => {
                      if (cell.inWindow) openComposerForDate(cell.dateObj);
                    }}
                    role={cell.inWindow ? "button" : undefined}
                    tabIndex={cell.inWindow ? 0 : undefined}
                    onKeyDown={(e) => {
                      if (cell.inWindow && (e.key === "Enter" || e.key === " ")) {
                        e.preventDefault();
                        openComposerForDate(cell.dateObj);
                      }
                    }}
                    title={
                      cell.inWindow
                        ? `Click to schedule a video on ${cell.key}`
                        : "Scheduling window is today through +30 days"
                    }
                  >
                    <div className="pp-sched-cell-top">
                      <span className="pp-sched-day-num">{cell.day}</span>
                      {cell.inWindow && (
                        <span className="pp-sched-cell-add" aria-hidden="true">
                          +
                        </span>
                      )}
                    </div>

                    <div className="pp-sched-cell-pills">
                      {cell.posts.slice(0, 3).map((post) => {
                        const badge = getStatusBadge(post.status);
                        return (
                          <button
                            key={post.id}
                            type="button"
                            className={`pp-sched-pill ${badge.tone}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveItem(post);
                              setDrawerError("");
                              setDrawerPublishFile(null);
                            }}
                            title={`${PLATFORM_META[post.platform]?.label}: ${post.title}`}
                          >
                            <span className={`pp-sched-dot ${badge.tone}`} />
                            <span className="pp-sched-pill-plat">
                              {PLATFORM_META[post.platform]?.short || post.platform}
                            </span>
                            <span className="pp-sched-pill-title">{post.title}</span>
                          </button>
                        );
                      })}
                      {cell.posts.length > 3 && (
                        <span className="pp-sched-more">+{cell.posts.length - 3} more</span>
                      )}
                    </div>
                  </div>
                )
              )}
            </div>
          </div>

          {/* Right Queue: Upcoming 30 Days */}
          <aside className="pp-sched-queue pp-glass">
            <div className="pp-sched-queue-head">
              <strong>Upcoming Queue</strong>
              <span className="pp-sched-count-chip">{upcomingItems.length}</span>
            </div>

            {loading ? (
              <div className="pp-sched-queue-empty">
                <Loader2 size={16} className="pp-spin" />
                <span>Loading schedule...</span>
              </div>
            ) : upcomingItems.length === 0 ? (
              <div className="pp-sched-queue-empty">
                <CalendarIcon size={18} strokeWidth={1.5} />
                <p>No videos scheduled in the next 30 days.</p>
                <small>Click any highlighted date on the calendar to schedule a drop.</small>
              </div>
            ) : (
              <div className="pp-sched-queue-list">
                {upcomingItems.map((item) => {
                  const badge = getStatusBadge(item.status);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`pp-sched-queue-row${activeItem?.id === item.id ? " is-active" : ""}`}
                      onClick={() => {
                        setActiveItem(item);
                        setDrawerError("");
                        setDrawerPublishFile(null);
                      }}
                    >
                      <div className="pp-sched-queue-row-top">
                        <span className="pp-sched-plat-tag">
                          {PLATFORM_META[item.platform]?.label || item.platform}
                        </span>
                        <span className={`pp-sched-status-chip ${badge.tone}`}>
                          {badge.label}
                        </span>
                      </div>
                      <strong className="pp-sched-queue-title">{item.title}</strong>
                      <div className="pp-sched-queue-meta">
                        <Clock size={11} />
                        <span>{formatFriendlyLocal(item.scheduledFor)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </aside>
        </div>
      )}

      {/* SCHEDULE VIDEO MODAL */}
      {composerOpen && (
        <div
          className="pp-sched-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Schedule Video"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) setComposerOpen(false);
          }}
        >
          <div className="pp-sched-modal pp-glass">
            <div className="pp-sched-modal-head">
              <div>
                <strong>Schedule Video</strong>
                <small>Choose platform, attach video, and set your drop time (up to 30 days ahead).</small>
              </div>
              <button
                type="button"
                className="pp-icon-btn"
                disabled={submitting}
                onClick={() => setComposerOpen(false)}
                aria-label="Close scheduler"
              >
                <X size={16} />
              </button>
            </div>

            <div className="pp-sched-modal-body">
              {/* Platform Selector */}
              <div className="pp-sched-field">
                <label className="pp-sched-lbl">Platform</label>
                <div className="pp-sched-plat-row">
                  {["youtube", "facebook", "instagram"].map((pid) => {
                    const isConn = Boolean(connMap[pid]);
                    return (
                      <button
                        key={pid}
                        type="button"
                        className={`pp-sched-plat-choice${platform === pid ? " is-active" : ""}`}
                        onClick={() => {
                          setPlatform(pid);
                          setComposerError("");
                        }}
                      >
                        <span>{PLATFORM_META[pid].label}</span>
                        <small className={isConn ? "is-ok" : "is-warn"}>
                          {isConn ? "Connected" : "Not linked"}
                        </small>
                      </button>
                    );
                  })}
                </div>
                {!connMap[platform] && (
                  <div className="pp-sched-connect-hint">
                    <span>
                      {PLATFORM_META[platform].label} isn&apos;t connected yet.
                    </span>
                    <button
                      type="button"
                      className="pp-mini-link-btn"
                      onClick={() => {
                        setComposerOpen(false);
                        onOpenAccounts?.();
                      }}
                    >
                      <Link2 size={12} /> Connect {PLATFORM_META[platform].label}
                    </button>
                  </div>
                )}
              </div>

              {/* Date & Time Picker */}
              <div className="pp-sched-field">
                <label className="pp-sched-lbl" htmlFor="pp-sched-dt">
                  Publish Date &amp; Time ({userTimezone})
                </label>
                <input
                  id="pp-sched-dt"
                  type="datetime-local"
                  className="pp-input"
                  value={dateTimeLocal}
                  min={minInputStr}
                  max={maxInputStr}
                  onChange={(e) => {
                    setDateTimeLocal(e.target.value);
                    setComposerError("");
                  }}
                />
              </div>

              {/* Paperclip Video Attachment Bar */}
              <div className="pp-sched-field">
                <label className="pp-sched-lbl">Video File</label>
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*"
                  className="pp-sr-only"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) attachLocalFile(f);
                    e.target.value = "";
                  }}
                />
                <div className="pp-sched-attach-bar">
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-sm pp-sched-paperclip-btn"
                    onClick={() => videoInputRef.current?.click()}
                  >
                    <Paperclip size={14} />
                    <span>{videoFile ? "Replace Video" : "Attach Video"}</span>
                  </button>

                  {projects.length > 0 && (
                    <select
                      aria-label="Pick from saved GritReach projects"
                      className="pp-input pp-sched-proj-select"
                      value={selectedProjectId}
                      disabled={loadingProjectFile}
                      onChange={(e) => handleSelectProjectVideo(e.target.value)}
                    >
                      <option value="">Or pick from Your Projects...</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title || "Untitled Video"}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {videoFile && (
                  <div className="pp-sched-attached-chip">
                    <div className="pp-sched-attached-thumb">
                      {videoMeta.thumb ? (
                        <img src={videoMeta.thumb} alt="" />
                      ) : (
                        <Film size={16} />
                      )}
                    </div>
                    <div className="pp-sched-attached-info">
                      <strong>{videoFile.name}</strong>
                      <small>
                        {formatFileSize(videoFile.size)}
                        {videoMeta.duration > 0 ? ` · ${formatDuration(videoMeta.duration)}` : ""}
                        {platform === "youtube" && videoFile.size > MAX_META_DIRECT_BYTES
                          ? " · Direct YouTube resumable stream"
                          : ""}
                      </small>
                    </div>
                    <button
                      type="button"
                      className="pp-icon-btn"
                      onClick={() => {
                        setVideoFile(null);
                        setVideoMeta({ duration: 0, thumb: "" });
                      }}
                      aria-label="Remove attached video"
                    >
                      <X size={13} />
                    </button>
                  </div>
                )}
              </div>

              {/* Platform-Specific Publish Metadata */}
              {platform === "youtube" && (
                <>
                  <div className="pp-sched-field">
                    <div className="pp-sched-lbl-row">
                      <label className="pp-sched-lbl" htmlFor="pp-sched-yt-title">
                        YouTube Title
                      </label>
                      <small>{title.length}/100</small>
                    </div>
                    <input
                      id="pp-sched-yt-title"
                      type="text"
                      maxLength={100}
                      className="pp-input"
                      placeholder="Video title"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </div>

                  <div className="pp-sched-field">
                    <label className="pp-sched-lbl" htmlFor="pp-sched-yt-desc">
                      Description
                    </label>
                    <textarea
                      id="pp-sched-yt-desc"
                      rows={3}
                      maxLength={4900}
                      className="pp-input"
                      placeholder="Write your YouTube description, links, or chapters"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </div>

                  <div className="pp-sched-two-col">
                    <div className="pp-sched-field">
                      <label className="pp-sched-lbl" htmlFor="pp-sched-yt-tags">
                        Tags (comma-separated)
                      </label>
                      <input
                        id="pp-sched-yt-tags"
                        type="text"
                        className="pp-input"
                        placeholder="shorts, editing, tutorial"
                        value={tagsText}
                        onChange={(e) => setTagsText(e.target.value)}
                      />
                    </div>

                    <div className="pp-sched-field">
                      <label className="pp-sched-lbl" htmlFor="pp-sched-yt-cat">
                        Category
                      </label>
                      <select
                        id="pp-sched-yt-cat"
                        className="pp-input"
                        value={categoryId}
                        onChange={(e) => setCategoryId(e.target.value)}
                      >
                        {YOUTUBE_CATEGORIES.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="pp-sched-two-col" style={{ alignItems: "center" }}>
                    <div className="pp-sched-field">
                      <input
                        ref={thumbInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="pp-sr-only"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) handleThumbPick(f);
                          e.target.value = "";
                        }}
                      />
                      <button
                        type="button"
                        className="pp-btn-ghost pp-btn-sm"
                        onClick={() => thumbInputRef.current?.click()}
                      >
                        <ImageIcon size={13} />
                        <span>{ytThumbFile ? "Change Thumbnail" : "Custom Thumbnail (Optional)"}</span>
                      </button>
                      {ytThumbFile && (
                        <div className="pp-sched-thumb-mini">
                          {ytThumbPreview && <img src={ytThumbPreview} alt="" />}
                          <span>{ytThumbFile.name}</span>
                          <button
                            type="button"
                            className="pp-icon-btn"
                            onClick={() => {
                              setYtThumbFile(null);
                              if (ytThumbPreview) URL.revokeObjectURL(ytThumbPreview);
                              setYtThumbPreview("");
                            }}
                            aria-label="Remove thumbnail"
                          >
                            <X size={11} />
                          </button>
                        </div>
                      )}
                    </div>

                    <label className="pp-sched-check-row">
                      <input
                        type="checkbox"
                        checked={madeForKids}
                        onChange={(e) => setMadeForKids(e.target.checked)}
                      />
                      <span>Made for kids</span>
                    </label>
                  </div>

                  <p className="pp-sched-note">
                    Uploads now as Private · Auto-publishes on{" "}
                    <strong>{dateTimeLocal ? formatFriendlyLocal(new Date(dateTimeLocal).toISOString()) : "your chosen date"}</strong>{" "}
                    directly from YouTube.
                  </p>
                </>
              )}

              {platform === "facebook" && (
                <>
                  <div className="pp-sched-field">
                    <label className="pp-sched-lbl" htmlFor="pp-sched-fb-title">
                      Video Title
                    </label>
                    <input
                      id="pp-sched-fb-title"
                      type="text"
                      maxLength={100}
                      className="pp-input"
                      placeholder="Facebook video title"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </div>
                  <div className="pp-sched-field">
                    <label className="pp-sched-lbl" htmlFor="pp-sched-fb-desc">
                      Post Caption
                    </label>
                    <textarea
                      id="pp-sched-fb-desc"
                      rows={3}
                      maxLength={2200}
                      className="pp-input"
                      placeholder="Write your Facebook Page caption"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </div>
                  <p className="pp-sched-note">
                    Auto-publishes on{" "}
                    <strong>{dateTimeLocal ? formatFriendlyLocal(new Date(dateTimeLocal).toISOString()) : "your chosen date"}</strong>{" "}
                    directly to {connMap.facebook?.display_name || connMap.facebook?.handle || "your Facebook Page"}.
                  </p>
                </>
              )}

              {platform === "instagram" && (
                <>
                  <div className="pp-sched-field">
                    <label className="pp-sched-lbl" htmlFor="pp-sched-ig-title">
                      Short Label (for Calendar)
                    </label>
                    <input
                      id="pp-sched-ig-title"
                      type="text"
                      maxLength={100}
                      className="pp-input"
                      placeholder="Reel label on calendar"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </div>
                  <div className="pp-sched-field">
                    <label className="pp-sched-lbl" htmlFor="pp-sched-ig-cap">
                      Instagram Reel Caption
                    </label>
                    <textarea
                      id="pp-sched-ig-cap"
                      rows={3}
                      maxLength={2200}
                      className="pp-input"
                      placeholder="Write your Reel caption and hashtags"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </div>
                  <label className="pp-sched-check-row">
                    <input
                      type="checkbox"
                      checked={igShareFeed}
                      onChange={(e) => setIgShareFeed(e.target.checked)}
                    />
                    <span>Also share Reel to Instagram Feed</span>
                  </label>
                  <p className="pp-sched-note">
                    Instagram Reels API does not support deferred future auto-posting without cloud
                    video hosting. GritReach saves your caption &amp; calendar reminder here with
                    `.ics` download and 1-tap Publish Now.
                  </p>
                </>
              )}

              {submitting && (
                <div className="pp-sched-progress-box">
                  <div className="pp-sched-progress-top">
                    <span>{uploadStage || "Working..."}</span>
                    <strong>{uploadPct}%</strong>
                  </div>
                  <div className="pp-sched-progress-track">
                    <div
                      className="pp-sched-progress-fill"
                      style={{ width: `${Math.max(4, uploadPct)}%` }}
                    />
                  </div>
                </div>
              )}

              {composerError && (
                <div className="pp-sched-inline-err" role="alert">
                  <AlertCircle size={14} />
                  <span>{composerError}</span>
                </div>
              )}
            </div>

            <div className="pp-sched-modal-foot">
              <button
                type="button"
                className="pp-btn-ghost pp-btn-sm"
                disabled={submitting}
                onClick={() => setComposerOpen(false)}
              >
                Cancel
              </button>

              {platform === "instagram" ? (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-sm"
                    disabled={submitting}
                    onClick={() => handleScheduleSubmit("publish_now")}
                  >
                    <Send size={13} />
                    <span>Publish Now</span>
                  </button>
                  <button
                    type="button"
                    className="pp-btn-primary pp-btn-sm"
                    disabled={submitting}
                    onClick={() => handleScheduleSubmit("schedule")}
                  >
                    <CalendarIcon size={13} />
                    <span>Save Calendar Reminder</span>
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="pp-btn-primary pp-btn-sm"
                  disabled={submitting}
                  onClick={() => handleScheduleSubmit("schedule")}
                >
                  {submitting ? <Loader2 size={13} className="pp-spin" /> : <CalendarIcon size={13} />}
                  <span>
                    {platform === "youtube"
                      ? "Upload & Schedule on YouTube"
                      : "Schedule on Facebook Page"}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* DETAIL DRAWER FOR SELECTED SCHEDULED ITEM */}
      {activeItem && (
        <div
          className="pp-sched-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Scheduled post details"
          onClick={(e) => {
            if (e.target === e.currentTarget && !drawerBusy) setActiveItem(null);
          }}
        >
          <div className="pp-sched-drawer pp-glass">
            <div className="pp-sched-modal-head">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span className="pp-sched-plat-tag">
                  {PLATFORM_META[activeItem.platform]?.label || activeItem.platform}
                </span>
                <span className={`pp-sched-status-chip ${getStatusBadge(activeItem.status).tone}`}>
                  {getStatusBadge(activeItem.status).label}
                </span>
              </div>
              <button
                type="button"
                className="pp-icon-btn"
                onClick={() => setActiveItem(null)}
                aria-label="Close details"
              >
                <X size={16} />
              </button>
            </div>

            <div className="pp-sched-drawer-body">
              <h3 className="pp-sched-drawer-title">{activeItem.title}</h3>
              <div className="pp-sched-drawer-meta">
                <Clock size={13} />
                <span>
                  {formatFriendlyLocal(activeItem.scheduledFor)} ({activeItem.timezone || userTimezone})
                </span>
              </div>
              {activeItem.videoName && (
                <div className="pp-sched-drawer-meta">
                  <Film size={13} />
                  <span>{activeItem.videoName}</span>
                </div>
              )}
              {activeItem.description && (
                <p className="pp-sched-drawer-desc">{activeItem.description}</p>
              )}
              {Array.isArray(activeItem.tags) && activeItem.tags.length > 0 && (
                <div className="pp-sched-tags-wrap">
                  {activeItem.tags.map((t) => (
                    <span key={t} className="pp-sched-tag-chip">
                      #{t}
                    </span>
                  ))}
                </div>
              )}

              {activeItem.remoteUrl && (
                <a
                  href={activeItem.remoteUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="pp-btn-ghost pp-btn-sm"
                  style={{ alignSelf: "flex-start" }}
                >
                  <ExternalLink size={13} />
                  <span>
                    Open on {PLATFORM_META[activeItem.platform]?.label || activeItem.platform}
                  </span>
                </a>
              )}

              {activeItem.status === "planned_reminder" && (
                <div className="pp-sched-reminder-publish-box">
                  <input
                    ref={drawerFileInputRef}
                    type="file"
                    accept="video/*"
                    className="pp-sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setDrawerPublishFile(f);
                        setDrawerError("");
                      }
                      e.target.value = "";
                    }}
                  />
                  <div className="pp-sched-reminder-row">
                    <button
                      type="button"
                      className="pp-btn-ghost pp-btn-sm"
                      onClick={() => drawerFileInputRef.current?.click()}
                    >
                      <Paperclip size={13} />
                      <span>{drawerPublishFile ? drawerPublishFile.name : "Attach Video for Publish"}</span>
                    </button>
                    <button
                      type="button"
                      className="pp-btn-primary pp-btn-sm"
                      disabled={Boolean(drawerBusy)}
                      onClick={() => handlePublishReminderNow(activeItem)}
                    >
                      {drawerBusy === "publish" ? (
                        <Loader2 size={13} className="pp-spin" />
                      ) : (
                        <Send size={13} />
                      )}
                      <span>Publish Now</span>
                    </button>
                  </div>
                </div>
              )}

              {activeItem.status === "published" && (
                <div className="pp-sched-published-banner">
                  <CheckCircle2 size={14} />
                  <span>Published successfully.</span>
                </div>
              )}

              {drawerError && (
                <div className="pp-sched-inline-err" role="alert">
                  <AlertCircle size={14} />
                  <span>{drawerError}</span>
                </div>
              )}
            </div>

            <div className="pp-sched-modal-foot">
              <button
                type="button"
                className="pp-btn-ghost pp-btn-sm"
                onClick={() => downloadIcsReminder(activeItem)}
              >
                <Download size={13} />
                <span>Download .ics</span>
              </button>

              <button
                type="button"
                className="pp-btn-ghost pp-btn-sm is-danger"
                disabled={Boolean(drawerBusy)}
                onClick={() => handleRemoveScheduledItem(activeItem)}
              >
                {drawerBusy === "delete" ? <Loader2 size={13} className="pp-spin" /> : <Trash2 size={13} />}
                <span>Remove</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
