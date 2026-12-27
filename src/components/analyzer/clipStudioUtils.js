import { buildCaptionChunks, getCaptionPreset } from "./captionPresets.js";
import { renderCaptionFrame } from "./captionRenderer.js";
import { describeAspectRatio, formatDuration, formatFileSize } from "./videoUtils.js";

/**
 * Classifies an entered URL into 'youtube', 'direct' (video file), 'webpage', or 'invalid'.
 */
export function classifyVideoUrl(rawUrl) {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) return { kind: "empty", youtubeId: null, normalizedUrl: "" };
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase();

    if (host.includes("youtube.com") || host.includes("youtu.be")) {
      let videoId = "";
      if (host.includes("youtu.be")) {
        videoId = parsed.pathname.replace(/^\//, "").split("/")[0];
      } else if (parsed.pathname.startsWith("/shorts/")) {
        videoId = parsed.pathname.split("/")[2] || "";
      } else {
        videoId = parsed.searchParams.get("v") || "";
      }
      return {
        kind: "youtube",
        youtubeId: videoId || null,
        normalizedUrl: trimmed,
      };
    }

    if (/\.(mp4|mov|webm|m4v|ogv)(\?.*)?$/i.test(path)) {
      return { kind: "direct", youtubeId: null, normalizedUrl: trimmed };
    }

    return { kind: "webpage", youtubeId: null, normalizedUrl: trimmed };
  } catch {
    return { kind: "invalid", youtubeId: null, normalizedUrl: trimmed };
  }
}

function seekVideoTo(video, targetTime) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      video.removeEventListener("seeked", finish);
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(finish, 900);
    video.addEventListener("seeked", finish, { once: true });
    try {
      video.currentTime = targetTime;
    } catch {
      finish();
    }
  });
}

function calcDeltaPct(prev, curr) {
  if (!prev || !curr || prev.length !== curr.length) return 0;
  let diff = 0;
  let count = 0;
  for (let i = 0; i < curr.length; i += 8) {
    diff +=
      (Math.abs(curr[i] - prev[i]) +
        Math.abs(curr[i + 1] - prev[i + 1]) +
        Math.abs(curr[i + 2] - prev[i + 2])) /
      3;
    count++;
  }
  return count > 0 ? (diff / count / 255) * 100 : 0;
}

/**
 * Scans a long-form local video file (MP4, MOV, WebM) without loading the entire file
 * into RAM, sampling motion peaks across the timeline for AI clip discovery.
 */
export function scanLongVideoFile(file, onProgress) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "auto";
    video.muted = true;
    video.playsInline = true;
    video.src = objectUrl;

    const cleanup = () => {
      video.removeAttribute("src");
      video.load();
    };

    const fail = (msg) => {
      cleanup();
      URL.revokeObjectURL(objectUrl);
      reject(new Error(msg));
    };

    const timeout = setTimeout(() => {
      fail("Timed out reading this video file.");
    }, 20000);

    video.onerror = () => {
      clearTimeout(timeout);
      fail("Could not decode this video format in the browser. Try MP4 (H.264) or WebM.");
    };

    video.onloadeddata = async () => {
      clearTimeout(timeout);
      try {
        const duration = Number.isFinite(video.duration) ? video.duration : 0;
        const width = video.videoWidth || 0;
        const height = video.videoHeight || 0;

        if (!duration || !width || !height) {
          fail("Video metadata is incomplete.");
          return;
        }

        const sampleCount = duration > 180 ? 32 : 24;
        const sampleW = 96;
        const sampleH = Math.max(48, Math.round((height / width) * sampleW));
        const canvas = document.createElement("canvas");
        canvas.width = sampleW;
        canvas.height = sampleH;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });

        const energySeries = [];
        let prevData = null;

        if (ctx) {
          for (let i = 0; i < sampleCount; i++) {
            const frac = 0.02 + (i / Math.max(1, sampleCount - 1)) * 0.95;
            const t = Math.min(Math.max(duration * frac, 0.1), Math.max(duration - 0.1, 0.1));
            await seekVideoTo(video, t);
            ctx.drawImage(video, 0, 0, sampleW, sampleH);
            const data = ctx.getImageData(0, 0, sampleW, sampleH).data;
            const deltaPct = prevData ? calcDeltaPct(prevData, data) : 0;
            energySeries.push({
              t: Number(t.toFixed(1)),
              label: formatDuration(t),
              deltaPct: Number(deltaPct.toFixed(1)),
            });
            prevData = new Uint8ClampedArray(data);
            onProgress?.(Math.round(((i + 1) / sampleCount) * 100));
          }
        }

        // Extract top distinct energy peaks spaced at least 12s apart
        const sortedPeaks = [...energySeries]
          .slice(1)
          .sort((a, b) => b.deltaPct - a.deltaPct);
        const telemetryPeaks = [];
        for (const pt of sortedPeaks) {
          if (telemetryPeaks.every((existing) => Math.abs(existing.t - pt.t) >= 12)) {
            telemetryPeaks.push(pt);
          }
          if (telemetryPeaks.length >= 6) break;
        }
        telemetryPeaks.sort((a, b) => a.t - b.t);

        cleanup();
        resolve({
          file,
          name: file.name,
          sizeFormatted: formatFileSize(file.size),
          duration,
          durationFormatted: formatDuration(duration),
          width,
          height,
          aspectLabel: describeAspectRatio(width, height),
          objectUrl,
          energySeries,
          telemetryPeaks,
        });
      } catch (err) {
        fail(err?.message || "Failed while scanning video timeline.");
      }
    };
  });
}

function pickRecorderMime() {
  if (typeof MediaRecorder === "undefined") return { mimeType: "", ext: "webm" };
  const candidates = [
    { mimeType: "video/mp4;codecs=avc1,mp4a.40.2", ext: "mp4" },
    { mimeType: "video/mp4", ext: "mp4" },
    { mimeType: "video/webm;codecs=vp9,opus", ext: "webm" },
    { mimeType: "video/webm;codecs=vp8,opus", ext: "webm" },
    { mimeType: "video/webm", ext: "webm" },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mimeType)) return c;
  }
  return { mimeType: "", ext: "webm" };
}

/**
 * Clips [startSec, endSec] from a playable video URL in the browser via Canvas + MediaRecorder,
 * optionally reframing 16:9 horizontal video into 9:16 vertical (center crop or blur fit).
 */
export function exportTrimmedVideo({
  sourceUrl,
  baseName = "postpilot-clip",
  startSec,
  endSec,
  aspectMode = "9:16-crop", // '9:16-crop' | '9:16-blur' | 'original'
  captionConfig = null,
  onProgress,
  abortSignal,
}) {
  return new Promise((resolve, reject) => {
    if (typeof MediaRecorder === "undefined") {
      reject(new Error("Your browser does not support MediaRecorder video export."));
      return;
    }

    const clipDuration = Math.max(1, endSec - startSec);
    const video = document.createElement("video");
    video.crossOrigin = "anonymous";
    video.playsInline = true;
    video.muted = false;
    video.volume = 0.001; // Keep audio stream active without blasting speakers
    video.src = sourceUrl;

    let rafId = 0;
    let recorder = null;
    let stopped = false;
    let canvasStream = null;

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      try {
        video.pause();
      } catch {
        // Ignore
      }
      if (canvasStream) {
        for (const t of canvasStream.getTracks()) t.stop();
      }
      video.removeAttribute("src");
      video.load();
    };

    const handleAbort = () => {
      if (stopped) return;
      stopped = true;
      try {
        if (recorder && recorder.state !== "inactive") recorder.stop();
      } catch {
        // Ignore
      }
      cleanup();
      reject(new Error("Clip export cancelled."));
    };

    if (abortSignal) {
      if (abortSignal.aborted) {
        handleAbort();
        return;
      }
      abortSignal.addEventListener("abort", handleAbort, { once: true });
    }

    video.onerror = () => {
      if (stopped) return;
      stopped = true;
      cleanup();
      reject(new Error("Unable to read video frames for export (format or CORS blocked)."));
    };

    video.onloadedmetadata = async () => {
      if (stopped) return;
      try {
        const srcW = video.videoWidth || 1280;
        const srcH = video.videoHeight || 720;

        let outW = 720;
        let outH = 1280;
        if (aspectMode === "original") {
          const scale = Math.min(1, 1080 / Math.max(srcW, srcH));
          outW = Math.max(320, Math.round((srcW * scale) / 2) * 2);
          outH = Math.max(240, Math.round((srcH * scale) / 2) * 2);
        }

        const canvas = document.createElement("canvas");
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          throw new Error("Canvas 2D context unavailable.");
        }

        await seekVideoTo(video, startSec);

        if (captionConfig?.enabled && typeof document !== "undefined" && document.fonts?.ready) {
          await document.fonts.ready.catch(() => {});
        }
        const presetMeta = captionConfig?.enabled ? getCaptionPreset(captionConfig.styleId) : null;
        const capWordsCap = captionConfig?.wordsPerLine || presetMeta?.defaultWordsPerLine || 3;
        const captionChunks =
          captionConfig?.enabled && Array.isArray(captionConfig.words) && captionConfig.words.length > 0
            ? buildCaptionChunks(captionConfig.words, {
                maxWordsPerLine: capWordsCap,
                maxCharsPerLine: capWordsCap <= 2 ? 14 : 24,
              })
            : [];

        canvasStream = canvas.captureStream(30);
        // Attach audio tracks from video element if available
        try {
          const vStream = video.captureStream?.() || video.mozCaptureStream?.();
          if (vStream) {
            for (const audioTrack of vStream.getAudioTracks()) {
              canvasStream.addTrack(audioTrack);
            }
          }
        } catch {
          // Proceed with video-only stream if audio capture is blocked.
        }

        const { mimeType, ext } = pickRecorderMime();
        const chunks = [];
        recorder = mimeType
          ? new MediaRecorder(canvasStream, { mimeType, videoBitsPerSecond: 3_500_000 })
          : new MediaRecorder(canvasStream);

        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) chunks.push(e.data);
        };

        recorder.onstop = () => {
          if (abortSignal) abortSignal.removeEventListener("abort", handleAbort);
          if (stopped) return;
          stopped = true;
          cleanup();
          const finalType = mimeType || chunks[0]?.type || "video/webm";
          const blob = new Blob(chunks, { type: finalType });
          const cleanSlug = String(baseName || "clip")
            .replace(/\.[^.]+$/, "")
            .replace(/[^a-zA-Z0-9_-]+/g, "-")
            .slice(0, 32);
          const filename = `${cleanSlug}-${Math.round(startSec)}s-${Math.round(endSec)}s.${ext}`;
          const file = new File([blob], filename, { type: finalType });
          const url = URL.createObjectURL(blob);
          resolve({
            blob,
            url,
            file,
            filename,
            captionsBurned: captionChunks.length > 0,
            sizeFormatted: formatFileSize(blob.size),
            durationFormatted: formatDuration(clipDuration),
          });
        };

        const drawFrame = () => {
          if (stopped) return;
          if (aspectMode === "9:16-crop") {
            const scale = Math.max(outW / srcW, outH / srcH);
            const dw = srcW * scale;
            const dh = srcH * scale;
            ctx.drawImage(video, (outW - dw) / 2, (outH - dh) / 2, dw, dh);
          } else if (aspectMode === "9:16-blur") {
            // Blurred fill + crisp centered video
            ctx.save();
            ctx.filter = "blur(18px) brightness(0.45)";
            const bgScale = Math.max(outW / srcW, outH / srcH);
            const bw = srcW * bgScale;
            const bh = srcH * bgScale;
            ctx.drawImage(video, (outW - bw) / 2, (outH - bh) / 2, bw, bh);
            ctx.restore();

            const fgScale = Math.min(outW / srcW, outH / srcH);
            const fw = srcW * fgScale;
            const fh = srcH * fgScale;
            ctx.drawImage(video, (outW - fw) / 2, (outH - fh) / 2, fw, fh);
          } else {
            ctx.drawImage(video, 0, 0, outW, outH);
          }

          const elapsed = Math.max(0, (video.currentTime || startSec) - startSec);
          if (captionChunks.length > 0) {
            renderCaptionFrame(ctx, {
              width: outW,
              height: outH,
              currentTime: elapsed,
              chunks: captionChunks,
              styleId: captionConfig?.styleId || "shorts-pop",
              options: captionConfig || {},
            });
          }
          const pct = Math.min(99, Math.round((elapsed / clipDuration) * 100));
          onProgress?.(pct);

          if ((video.currentTime || 0) >= endSec || video.ended) {
            onProgress?.(100);
            if (recorder && recorder.state !== "inactive") {
              recorder.stop();
            }
            return;
          }
          rafId = requestAnimationFrame(drawFrame);
        };

        recorder.start(250);
        await video.play();
        rafId = requestAnimationFrame(drawFrame);
      } catch (err) {
        if (!stopped) {
          stopped = true;
          cleanup();
          reject(new Error(err?.message || "Clip export failed."));
        }
      }
    };
  });
}
