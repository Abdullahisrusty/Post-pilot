/**
 * Formats seconds as m:ss (e.g. 0:34, 1:12).
 */
export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0:00";
  const total = Math.round(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

/**
 * Formats byte size into human-readable MB/KB.
 */
export function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Classifies video dimensions into standard short-form aspect labels.
 */
export function describeAspectRatio(width, height) {
  if (!width || !height) return "Unknown aspect";
  const ratio = width / height;
  if (Math.abs(ratio - 9 / 16) < 0.08) return "9:16 Vertical";
  if (Math.abs(ratio - 4 / 5) < 0.08) return "4:5 Portrait";
  if (Math.abs(ratio - 1) < 0.08) return "1:1 Square";
  if (Math.abs(ratio - 16 / 9) < 0.12) return "16:9 Horizontal";
  return ratio < 1 ? "Vertical" : "Horizontal";
}

function seekVideo(video, targetTime) {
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

function measureFrameLuma(data) {
  let sum = 0;
  const pixelCount = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  return pixelCount > 0 ? sum / pixelCount : 0;
}

function computeFrameDelta(prevData, currData) {
  if (!prevData || !currData || prevData.length !== currData.length) return 0;
  let diffSum = 0;
  const step = 8;
  let samples = 0;
  for (let i = 0; i < currData.length; i += step) {
    diffSum +=
      (Math.abs(currData[i] - prevData[i]) +
        Math.abs(currData[i + 1] - prevData[i + 1]) +
        Math.abs(currData[i + 2] - prevData[i + 2])) /
      3;
    samples++;
  }
  return samples > 0 ? (diffSum / samples / 255) * 100 : 0;
}

function detectStaticHoldRanges(motionSeries) {
  if (!Array.isArray(motionSeries) || motionSeries.length < 3) return [];
  const ranges = [];
  let holdStart = null;
  let lastT = 0;

  for (let i = 1; i < motionSeries.length; i++) {
    const pt = motionSeries[i];
    if (pt.deltaPct < 3.5) {
      if (holdStart === null) holdStart = motionSeries[i - 1].t;
      lastT = pt.t;
    } else if (holdStart !== null) {
      if (lastT - holdStart >= 3.0) {
        ranges.push({
          start: holdStart,
          end: lastT,
          label: `${formatDuration(holdStart)}–${formatDuration(lastT)}`,
        });
      }
      holdStart = null;
    }
  }

  if (holdStart !== null && lastT - holdStart >= 3.0) {
    ranges.push({
      start: holdStart,
      end: lastT,
      label: `${formatDuration(holdStart)}–${formatDuration(lastT)}`,
    });
  }

  return ranges;
}

async function sampleVideoFrames(video, duration, width, height) {
  const safeDuration = Number.isFinite(duration) && duration > 0 ? duration : 0;
  if (!safeDuration || !width || !height) {
    return {
      thumbnails: [],
      motionSeries: [],
      staticHoldRanges: [],
      visualPacing: "Unavailable",
      hookMotion: "Unavailable",
      lighting: "Unavailable",
      avgFrameDeltaPct: 0,
    };
  }

  const sampleCount = safeDuration < 3 ? 10 : 20;
  const thumbIndices = new Set(
    [0, 3, 7, 11, 15, sampleCount - 1].filter((idx) => idx >= 0 && idx < sampleCount)
  );

  const sampleW = 104;
  const sampleH = Math.max(44, Math.round((height / width) * sampleW));
  const canvas = document.createElement("canvas");
  canvas.width = sampleW;
  canvas.height = sampleH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  // High-definition cover/thumbnail canvas so preview cards are razor-sharp (never blurry)
  const hiW = Math.min(Math.max(width, 480), 720);
  const hiH = Math.max(240, Math.round((height / width) * hiW));
  const hiCanvas = document.createElement("canvas");
  hiCanvas.width = hiW;
  hiCanvas.height = hiH;
  const hiCtx = hiCanvas.getContext("2d");
  if (hiCtx) {
    hiCtx.imageSmoothingEnabled = true;
    hiCtx.imageSmoothingQuality = "high";
  }
  if (!ctx) {
    return {
      thumbnails: [],
      motionSeries: [],
      staticHoldRanges: [],
      visualPacing: "Unavailable",
      hookMotion: "Unavailable",
      lighting: "Unavailable",
      avgFrameDeltaPct: 0,
    };
  }

  const thumbnails = [];
  const motionSeries = [];
  const lumaMeans = [];
  let prevPixels = null;

  for (let i = 0; i < sampleCount; i++) {
    const frac = sampleCount === 1 ? 0.05 : 0.02 + (i / (sampleCount - 1)) * 0.94;
    const t = Math.min(Math.max(safeDuration * frac, 0.04), Math.max(safeDuration - 0.04, 0.04));
    await seekVideo(video, t);
    ctx.drawImage(video, 0, 0, sampleW, sampleH);
    const imgData = ctx.getImageData(0, 0, sampleW, sampleH).data;
    lumaMeans.push(measureFrameLuma(imgData));

    const deltaPct = prevPixels ? computeFrameDelta(prevPixels, imgData) : 0;
    motionSeries.push({ t, deltaPct: Number(deltaPct.toFixed(1)) });
    prevPixels = new Uint8ClampedArray(imgData);

    if (thumbIndices.has(i)) {
      try {
        if (hiCtx) {
          hiCtx.drawImage(video, 0, 0, hiW, hiH);
          thumbnails.push({
            t,
            time: formatDuration(t),
            url: hiCanvas.toDataURL("image/jpeg", 0.92),
          });
        } else {
          thumbnails.push({
            t,
            time: formatDuration(t),
            url: canvas.toDataURL("image/jpeg", 0.88),
          });
        }
      } catch {
        // Ignore tainted canvas export errors.
      }
    }
  }

  const avgLuma = lumaMeans.reduce((a, b) => a + b, 0) / Math.max(1, lumaMeans.length);
  const nonZeroDeltas = motionSeries.slice(1).map((m) => m.deltaPct);
  const avgDelta = nonZeroDeltas.reduce((a, b) => a + b, 0) / Math.max(1, nonZeroDeltas.length);

  // Max visual shift inside first ~3s hook window
  const hookWindowDeltas = motionSeries
    .slice(1)
    .filter((m) => m.t <= 3.2)
    .map((m) => m.deltaPct);
  const hookPeakDelta =
    hookWindowDeltas.length > 0 ? Math.max(...hookWindowDeltas) : (nonZeroDeltas[0] ?? 0);

  let lighting = "Balanced exposure";
  if (avgLuma < 72) lighting = "Dark / low-key";
  else if (avgLuma > 175) lighting = "Bright / high-key";

  let visualPacing = "Steady single-scene pacing";
  if (avgDelta >= 16) visualPacing = "Dynamic / multi-cut pacing";
  else if (avgDelta >= 7) visualPacing = "Moderate visual movement";

  let hookMotion = "Minimal opening movement";
  if (hookPeakDelta >= 14) hookMotion = "Strong visual hook shift";
  else if (hookPeakDelta >= 5) hookMotion = "Moderate opening motion";

  const staticHoldRanges = detectStaticHoldRanges(motionSeries);

  return {
    thumbnails,
    motionSeries,
    staticHoldRanges,
    visualPacing,
    hookMotion,
    lighting,
    avgFrameDeltaPct: Number(avgDelta.toFixed(1)),
  };
}

async function analyzeAudioTrack(file) {
  const MAX_AUDIO_DECODE_BYTES = 80 * 1024 * 1024;
  if (file.size > MAX_AUDIO_DECODE_BYTES) {
    return { status: "skipped", reason: "File over 80 MB", audioSeries: [], deadAirRanges: [] };
  }

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return { status: "unavailable", audioSeries: [], deadAirRanges: [] };

  let ctx;
  try {
    ctx = new AudioCtx();
    const buf = await file.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(buf);
    const channel = audioBuffer.getChannelData(0);
    const sampleRate = audioBuffer.sampleRate || 44100;
    const totalDur = audioBuffer.duration || channel.length / sampleRate;

    if (!channel || channel.length === 0) {
      return {
        status: "analyzed",
        hasAudio: false,
        openingAudio: "No audio track",
        audioStartDelaySec: totalDur,
        silenceRatioPct: 100,
        audioSeries: [],
        deadAirRanges: [],
      };
    }

    const bucketDuration = 0.25; // 250ms buckets for dead-air precision
    const windowSamples = Math.max(1, Math.floor(sampleRate * bucketDuration));
    const rawBuckets = [];
    let silentBuckets = 0;
    let totalSumSq = 0;
    let hookSumSq = 0;
    let firstActiveTime = null;
    const hookSamplesLimit = Math.min(channel.length, Math.floor(sampleRate * 2));

    for (let i = 0; i < channel.length; i += windowSamples) {
      const end = Math.min(i + windowSamples, channel.length);
      let sq = 0;
      for (let j = i; j < end; j++) {
        const s = channel[j];
        sq += s * s;
      }
      const rms = Math.sqrt(sq / Math.max(1, end - i));
      const t = i / sampleRate;
      const isSilent = rms < 0.008;
      if (isSilent) {
        silentBuckets++;
      } else if (firstActiveTime === null) {
        firstActiveTime = t;
      }
      rawBuckets.push({ t, rms, isSilent });
      totalSumSq += sq;
      if (i < hookSamplesLimit) {
        hookSumSq += sq;
      }
    }

    const overallRms = Math.sqrt(totalSumSq / channel.length);
    const hookRms = Math.sqrt(hookSumSq / Math.max(1, hookSamplesLimit));
    const silenceRatioPct = Math.round((silentBuckets / Math.max(1, rawBuckets.length)) * 100);

    // Detect contiguous dead-air gaps >= 0.75s
    const deadAirRanges = [];
    let gapStart = null;
    let gapEnd = 0;
    for (const b of rawBuckets) {
      if (b.isSilent) {
        if (gapStart === null) gapStart = b.t;
        gapEnd = b.t + bucketDuration;
      } else if (gapStart !== null) {
        if (gapEnd - gapStart >= 0.75) {
          deadAirRanges.push({
            start: gapStart,
            end: Math.min(gapEnd, totalDur),
            label: `${formatDuration(gapStart)}–${formatDuration(Math.min(gapEnd, totalDur))}`,
          });
        }
        gapStart = null;
      }
    }
    if (gapStart !== null && gapEnd - gapStart >= 0.75) {
      deadAirRanges.push({
        start: gapStart,
        end: Math.min(gapEnd, totalDur),
        label: `${formatDuration(gapStart)}–${formatDuration(Math.min(gapEnd, totalDur))}`,
      });
    }

    // Downsample rawBuckets into <= 56 clean waveform points normalized 0..1
    const maxRms = Math.max(0.02, ...rawBuckets.map((b) => b.rms));
    const targetPts = 56;
    const stride = Math.max(1, Math.ceil(rawBuckets.length / targetPts));
    const audioSeries = [];
    for (let i = 0; i < rawBuckets.length; i += stride) {
      const slice = rawBuckets.slice(i, i + stride);
      const peak = Math.max(...slice.map((s) => s.rms));
      audioSeries.push({
        t: slice[0].t,
        level: Number(Math.min(1, peak / maxRms).toFixed(3)),
      });
    }

    if (overallRms < 0.003) {
      return {
        status: "analyzed",
        hasAudio: false,
        openingAudio: "Silent / muted audio track",
        audioStartDelaySec: Number(totalDur.toFixed(1)),
        silenceRatioPct: 100,
        audioSeries,
        deadAirRanges: [],
      };
    }

    const delaySec = firstActiveTime === null ? totalDur : Number(firstActiveTime.toFixed(1));
    let openingAudio = "Active in first 2s";
    if (delaySec >= 0.6 || hookRms < 0.008) {
      openingAudio = `${delaySec.toFixed(1)}s opening silence`;
    }

    return {
      status: "analyzed",
      hasAudio: true,
      openingAudio,
      audioStartDelaySec: delaySec,
      silenceRatioPct,
      audioSeries,
      deadAirRanges,
    };
  } catch {
    return { status: "unavailable", audioSeries: [], deadAirRanges: [] };
  } finally {
    if (ctx && typeof ctx.close === "function") {
      ctx.close().catch(() => {});
    }
  }
}

/**
 * Extracts real client-side video metadata, sampled frame thumbnails, 20-point motion curve,
 * static-hold timestamps, and Web Audio energy envelope + dead-air gaps.
 */
export function readVideoClipMetadata(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "auto";
    video.muted = true;
    video.playsInline = true;

    const cleanup = () => {
      video.removeAttribute("src");
      video.load();
    };

    video.onloadeddata = async () => {
      try {
        const duration = video.duration || 0;
        const width = video.videoWidth || 0;
        const height = video.videoHeight || 0;

        const [visualStats, audioStats] = await Promise.all([
          sampleVideoFrames(video, duration, width, height),
          analyzeAudioTrack(file),
        ]);

        cleanup();
        resolve({
          name: file.name,
          size: file.size,
          sizeFormatted: formatFileSize(file.size),
          type: file.type || "video/mp4",
          duration,
          durationFormatted: formatDuration(duration),
          width,
          height,
          aspectLabel: describeAspectRatio(width, height),
          objectUrl,
          ...visualStats,
          audio: audioStats,
        });
      } catch {
        cleanup();
        URL.revokeObjectURL(objectUrl);
        reject(new Error("Could not inspect frames from this video clip."));
      }
    };

    video.onerror = () => {
      cleanup();
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not read this video file. Try MP4, MOV, or WebM."));
    };

    video.src = objectUrl;
  });
}

/**
 * Normalizes an Instagram handle or profile URL to a bare handle (without @).
 */
export function normalizeInstagramHandle(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";

  const urlMatch = trimmed.match(
    /(?:https?:\/\/)?(?:www\.)?instagram\.com\/([A-Za-z0-9._]+)/i
  );
  const candidate = urlMatch ? urlMatch[1] : trimmed;
  return candidate.replace(/^@+/, "").replace(/[^A-Za-z0-9._]/g, "").slice(0, 30);
}
