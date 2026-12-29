// Browser-native 16 kHz mono 16-bit PCM audio stitcher + IndexedDB transcript cache
// Keeps Whisper chunks strictly under 21 MB and always releases AudioContext instances.

const DB_NAME = "gritreach_ai_transcripts_v1";
const STORE_NAME = "transcripts";
const TARGET_SAMPLE_RATE = 16000;
const STITCH_GAP_SEC = 0.8;
const MAX_CHUNK_BYTES = 20.5 * 1024 * 1024; // ~10.6 min mono 16kHz PCM WAV (under 25 MB Whisper cap)

function openTranscriptDb() {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "key" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function buildAssetCacheKey(asset) {
  const f = asset?.file;
  const dur = Math.round((Number(asset?.duration) || 0) * 10);
  if (f && typeof f === "object") {
    return `${f.name || asset.name || "clip"}|${Number(f.size) || 0}|${Number(f.lastModified) || 0}|${dur}`;
  }
  return `${asset?.name || asset?.id || "clip"}|0|0|${dur}`;
}

async function readCachedTranscript(key) {
  const db = await openTranscriptDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        db.close();
        resolve(req.result || null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      try {
        db.close();
      } catch {
        // Ignore close error.
      }
      resolve(null);
    }
  });
}

async function writeCachedTranscript(entry) {
  const db = await openTranscriptDb();
  if (!db) return;
  await new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put({ ...entry, cachedAt: Date.now() });
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      try {
        db.close();
      } catch {
        // Ignore close error.
      }
      resolve();
    }
  });
}

function downsampleTo16kMono(audioBuffer) {
  const srcRate = audioBuffer.sampleRate || 44100;
  const numChannels = Math.max(1, audioBuffer.numberOfChannels || 1);
  const srcLen = audioBuffer.length || 0;
  if (srcLen === 0) return new Float32Array(0);

  // Mix channels down to mono float array
  const mono = new Float32Array(srcLen);
  for (let ch = 0; ch < numChannels; ch += 1) {
    const chData = audioBuffer.getChannelData(ch);
    for (let i = 0; i < srcLen; i += 1) {
      mono[i] += chData[i] / numChannels;
    }
  }

  if (srcRate === TARGET_SAMPLE_RATE) return mono;

  const outLen = Math.max(1, Math.round((srcLen * TARGET_SAMPLE_RATE) / srcRate));
  const out = new Float32Array(outLen);
  const ratio = srcRate / TARGET_SAMPLE_RATE;
  for (let i = 0; i < outLen; i += 1) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = mono[Math.min(srcLen - 1, idx)];
    const s1 = mono[Math.min(srcLen - 1, idx + 1)];
    out[i] = s0 + (s1 - s0) * frac;
  }
  return out;
}

function detectPausesAndSpeechFromPcm(pcm, sampleRate = TARGET_SAMPLE_RATE) {
  const winSamples = Math.max(1, Math.floor(sampleRate * 0.1)); // 100ms windows
  const totalSec = pcm.length / sampleRate;
  const energies = [];
  for (let i = 0; i < pcm.length; i += winSamples) {
    let sumSq = 0;
    const end = Math.min(pcm.length, i + winSamples);
    for (let j = i; j < end; j += 1) {
      sumSq += pcm[j] * pcm[j];
    }
    energies.push(Math.sqrt(sumSq / Math.max(1, end - i)));
  }

  const sorted = [...energies].sort((a, b) => a - b);
  const floor = sorted[Math.floor(sorted.length * 0.2)] || 0.004;
  const peak = sorted[Math.floor(sorted.length * 0.9)] || 0.05;
  const speechThresh = Math.max(0.012, Math.min(peak * 0.28, floor * 2.5 + 0.008));

  const pauses = [];
  const speechWindows = [];
  let inPause = false;
  let pauseStart = 0;
  let inSpeech = false;
  let speechStart = 0;

  for (let idx = 0; idx < energies.length; idx += 1) {
    const t = idx * 0.1;
    const isSilent = energies[idx] < speechThresh;
    if (isSilent) {
      if (!inPause) {
        inPause = true;
        pauseStart = t;
      }
      if (inSpeech && t - speechStart >= 0.25) {
        speechWindows.push({ startSec: Number(speechStart.toFixed(2)), endSec: Number(t.toFixed(2)) });
      }
      inSpeech = false;
    } else {
      if (inPause && t - pauseStart >= 0.55) {
        pauses.push({ s: Number(pauseStart.toFixed(2)), e: Number(t.toFixed(2)) });
      }
      inPause = false;
      if (!inSpeech) {
        inSpeech = true;
        speechStart = t;
      }
    }
  }
  if (inPause && totalSec - pauseStart >= 0.55) {
    pauses.push({ s: Number(pauseStart.toFixed(2)), e: Number(totalSec.toFixed(2)) });
  }
  if (inSpeech && totalSec - speechStart >= 0.25) {
    speechWindows.push({
      startSec: Number(speechStart.toFixed(2)),
      endSec: Number(totalSec.toFixed(2)),
    });
  }

  return { pauses, speechWindows };
}

function encode16kMonoWavBlob(segmentsFloat32) {
  const gapSamples = Math.round(STITCH_GAP_SEC * TARGET_SAMPLE_RATE);
  let totalSamples = 0;
  for (let i = 0; i < segmentsFloat32.length; i += 1) {
    totalSamples += segmentsFloat32[i].length;
    if (i < segmentsFloat32.length - 1) totalSamples += gapSamples;
  }

  const dataByteLen = totalSamples * 2;
  const buf = new ArrayBuffer(44 + dataByteLen);
  const view = new DataView(buf);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i += 1) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataByteLen, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, TARGET_SAMPLE_RATE, true);
  view.setUint32(28, TARGET_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataByteLen, true);

  let writeIdx = 44;
  for (let i = 0; i < segmentsFloat32.length; i += 1) {
    const pcm = segmentsFloat32[i];
    for (let j = 0; j < pcm.length; j += 1) {
      const clamped = Math.max(-1, Math.min(1, pcm[j]));
      view.setInt16(writeIdx, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
      writeIdx += 2;
    }
    if (i < segmentsFloat32.length - 1) {
      writeIdx += gapSamples * 2; // ArrayBuffer already zero-filled
    }
  }

  return new Blob([buf], { type: "audio/wav" });
}

async function decodeAssetAudioPcm(asset) {
  if (!asset?.file) {
    return { pcm: new Float32Array(0), pauses: [], speechWindows: [] };
  }
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    return { pcm: new Float32Array(0), pauses: [], speechWindows: [] };
  }

  let ctx = null;
  try {
    const arrayBuf = await asset.file.arrayBuffer();
    ctx = new AudioCtx();
    const audioBuf = await ctx.decodeAudioData(arrayBuf.slice(0));
    const pcm = downsampleTo16kMono(audioBuf);
    const { pauses, speechWindows } = detectPausesAndSpeechFromPcm(pcm);
    return { pcm, pauses, speechWindows };
  } catch {
    return { pcm: new Float32Array(0), pauses: [], speechWindows: [] };
  } finally {
    if (ctx && typeof ctx.close === "function") {
      try {
        await ctx.close();
      } catch {
        // Ignore close error.
      }
    }
  }
}

function buildCompactSpeechSummary(words, segments, clipDuration) {
  const segList = Array.isArray(segments) && segments.length > 0 ? segments : null;
  if (segList) {
    return segList.slice(0, 16).map((s) => ({
      t0: Number(Math.max(0, s.start ?? 0).toFixed(2)),
      t1: Number(Math.min(clipDuration, s.end ?? clipDuration).toFixed(2)),
      text: String(s.text || "").trim().slice(0, 120),
    }));
  }
  if (!Array.isArray(words) || words.length === 0) return [];
  const out = [];
  for (let i = 0; i < words.length; i += 10) {
    const slice = words.slice(i, i + 10);
    if (slice.length === 0) continue;
    out.push({
      t0: Number((slice[0].start ?? 0).toFixed(2)),
      t1: Number((slice[slice.length - 1].end ?? 0).toFixed(2)),
      text: slice.map((w) => w.word).join(" ").trim().slice(0, 120),
    });
  }
  return out.slice(0, 16);
}

/**
 * Decodes uncached clip audio, stitches clips under 21 MB WAV batches with 0.8s gaps,
 * transcribes via /api/transcribe, and caches per-clip words + pauses in IndexedDB.
 */
export async function transcribeVideoAssetsWithCache(videoAssets = [], { onProgress } = {}) {
  const resultsById = new Map();
  const uncached = [];

  for (const v of videoAssets) {
    const cacheKey = buildAssetCacheKey(v);
    const cached = await readCachedTranscript(cacheKey);
    if (cached && Array.isArray(cached.words)) {
      resultsById.set(v.id, cached);
    } else {
      uncached.push({ asset: v, cacheKey });
    }
  }

  if (uncached.length === 0) {
    return resultsById;
  }

  onProgress?.("Decoding clip audio locally...");
  const decoded = [];
  for (const item of uncached) {
    const info = await decodeAssetAudioPcm(item.asset);
    decoded.push({ ...item, ...info });
  }

  // Partition into chunks under MAX_CHUNK_BYTES at exact clip boundaries
  const batches = [];
  let curBatch = [];
  let curBytes = 44;
  const gapBytes = Math.round(STITCH_GAP_SEC * TARGET_SAMPLE_RATE) * 2;

  for (const d of decoded) {
    const clipBytes = d.pcm.length * 2;
    if (clipBytes === 0) {
      resultsById.set(d.asset.id, {
        key: d.cacheKey,
        words: [],
        segments: [],
        speechSummary: [],
        pauses: d.pauses,
        speechWindows: d.speechWindows,
      });
      continue;
    }
    const extra = curBatch.length > 0 ? gapBytes + clipBytes : clipBytes;
    if (curBatch.length > 0 && curBytes + extra > MAX_CHUNK_BYTES) {
      batches.push(curBatch);
      curBatch = [d];
      curBytes = 44 + clipBytes;
    } else {
      curBatch.push(d);
      curBytes += extra;
    }
  }
  if (curBatch.length > 0) batches.push(curBatch);

  for (let bIdx = 0; bIdx < batches.length; bIdx += 1) {
    const batch = batches[bIdx];
    onProgress?.(
      batches.length > 1
        ? `Listening to clips (${bIdx + 1}/${batches.length})...`
        : "Listening to spoken dialogue..."
    );

    const offsets = [];
    let cursorSec = 0;
    for (const d of batch) {
      const dur = d.pcm.length / TARGET_SAMPLE_RATE;
      offsets.push({
        asset: d.asset,
        cacheKey: d.cacheKey,
        pauses: d.pauses,
        speechWindows: d.speechWindows,
        startAt: cursorSec,
        endAt: cursorSec + dur,
      });
      cursorSec += dur + STITCH_GAP_SEC;
    }

    const wavBlob = encode16kMonoWavBlob(batch.map((d) => d.pcm));
    const wavFile = new File([wavBlob], `stitched-${bIdx + 1}.wav`, { type: "audio/wav" });

    let apiWords = [];
    let apiSegments = [];
    try {
      const form = new FormData();
      form.append("audio", wavFile);
      form.append("durationSec", String(Math.round(cursorSec)));
      const res = await fetch("/api/transcribe", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (res.status === 402 || data?.code === "upgrade_required") {
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("pp:open-pricing", {
              detail: {
                kind: "limit_reached",
                reason: data?.error || "You've hit your Free plan transcription limit. Upgrade to Pro to keep going.",
              },
            })
          );
        }
        throw new Error(data?.error || "Upgrade to Pro to continue.");
      }
      if (res.ok) {
        apiWords = Array.isArray(data?.words) ? data.words : [];
        apiSegments = Array.isArray(data?.segments) ? data.segments : [];
      }
    } catch (err) {
      if (err?.message && /upgrade to pro/i.test(err.message)) throw err;
      // Fallback gracefully with local audio pause & speech energy slots.
    }

    for (const slot of offsets) {
      const clipDur = Math.max(0.5, Number(slot.asset.duration) || slot.endAt - slot.startAt);
      const pad = STITCH_GAP_SEC * 0.45;
      const clipWords = apiWords
        .filter((w) => {
          const mid = ((Number(w.start) || 0) + (Number(w.end) || 0)) / 2;
          return mid >= slot.startAt - pad && mid <= slot.endAt + pad;
        })
        .map((w, idx) => ({
          id: `w-${slot.asset.id}-${idx}`,
          word: String(w.word || "").trim(),
          start: Number(Math.max(0, Math.min(clipDur, (Number(w.start) || 0) - slot.startAt)).toFixed(2)),
          end: Number(Math.max(0, Math.min(clipDur, (Number(w.end) || 0) - slot.startAt)).toFixed(2)),
        }))
        .filter((w) => w.word);

      const clipSegs = apiSegments
        .filter((s) => {
          const mid = ((Number(s.start) || 0) + (Number(s.end) || 0)) / 2;
          return mid >= slot.startAt - pad && mid <= slot.endAt + pad;
        })
        .map((s) => ({
          start: Number(Math.max(0, Math.min(clipDur, (Number(s.start) || 0) - slot.startAt)).toFixed(2)),
          end: Number(Math.max(0, Math.min(clipDur, (Number(s.end) || 0) - slot.startAt)).toFixed(2)),
          text: String(s.text || "").trim(),
        }));

      const entry = {
        key: slot.cacheKey,
        words: clipWords,
        segments: clipSegs,
        speechSummary: buildCompactSpeechSummary(clipWords, clipSegs, clipDur),
        pauses: slot.pauses || [],
        speechWindows: slot.speechWindows || [],
      };
      resultsById.set(slot.asset.id, entry);
      await writeCachedTranscript(entry);
    }
  }

  return resultsById;
}
