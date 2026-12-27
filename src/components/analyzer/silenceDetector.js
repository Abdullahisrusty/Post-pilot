export const SILENCE_SENSITIVITIES = [
  { id: "tight", label: "Tight", thresholdDb: -32, minSilenceSec: 0.35, paddingSec: 0.05 },
  { id: "balanced", label: "Balanced", thresholdDb: -35, minSilenceSec: 0.45, paddingSec: 0.08 },
  { id: "gentle", label: "Gentle", thresholdDb: -40, minSilenceSec: 0.65, paddingSec: 0.12 },
];

const MAX_DECODE_BYTES = 360 * 1024 * 1024; // Guard against multi-hundred MB memory exhaustion

/**
 * Pure local Web Audio API silence detector.
 * Decodes audio via AudioContext, scans ~20ms RMS windows, returns removable silent pauses
 * and clean speech keepRanges, always closing AudioContext in finally.
 */
export async function detectSilences(
  fileOrBlob,
  { thresholdDb = -35, minSilenceSec = 0.45, paddingSec = 0.08 } = {}
) {
  if (!fileOrBlob) {
    throw new Error("Missing audio/video file for silence detection.");
  }
  if (fileOrBlob.size > MAX_DECODE_BYTES) {
    throw new Error(
      `Clip is ${Math.round(fileOrBlob.size / (1024 * 1024))} MB — trim or split clips under 350 MB before local silence scanning.`
    );
  }

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) {
    throw new Error("Web Audio API is unavailable in this browser.");
  }

  const audioCtx = new AudioCtx();
  let audioBuffer = null;
  try {
    const arr = await fileOrBlob.arrayBuffer();
    audioBuffer = await audioCtx.decodeAudioData(arr);
  } catch {
    return {
      totalDurationSec: 0,
      silences: [],
      removableSec: 0,
      keepRanges: [],
      noAudio: true,
    };
  } finally {
    await audioCtx.close?.().catch(() => {});
  }

  const totalDurationSec = Number((audioBuffer.duration || 0).toFixed(3));
  const sampleRate = audioBuffer.sampleRate || 44100;
  const numChannels = Math.max(1, audioBuffer.numberOfChannels || 1);
  const channelArrays = [];
  for (let c = 0; c < numChannels; c++) {
    channelArrays.push(audioBuffer.getChannelData(c));
  }

  const totalSamples = audioBuffer.length;
  const winSize = Math.max(64, Math.floor(sampleRate * 0.02)); // ~20ms RMS window
  const thresholdAmp = Math.pow(10, Number(thresholdDb) / 20);
  const minSilentWindows = Math.max(1, Math.ceil(minSilenceSec / (winSize / sampleRate)));

  const rawSilences = [];
  let silentRunStartWin = -1;
  let winIdx = 0;

  for (let off = 0; off < totalSamples; off += winSize) {
    const end = Math.min(totalSamples, off + winSize);
    const len = end - off;
    let sumSq = 0;
    for (let i = off; i < end; i++) {
      let mono = 0;
      for (let c = 0; c < numChannels; c++) {
        mono += channelArrays[c][i];
      }
      mono /= numChannels;
      sumSq += mono * mono;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, len));
    const isSilent = rms < thresholdAmp;

    if (isSilent) {
      if (silentRunStartWin < 0) silentRunStartWin = winIdx;
    } else if (silentRunStartWin >= 0) {
      if (winIdx - silentRunStartWin >= minSilentWindows) {
        const s = (silentRunStartWin * winSize) / sampleRate + paddingSec;
        const e = (winIdx * winSize) / sampleRate - paddingSec;
        if (e - s >= 0.25) {
          rawSilences.push({
            start: Number(Math.max(0, s).toFixed(2)),
            end: Number(Math.min(totalDurationSec, e).toFixed(2)),
          });
        }
      }
      silentRunStartWin = -1;
    }
    winIdx += 1;
  }

  // Handle trailing silence at end of clip
  if (silentRunStartWin >= 0 && winIdx - silentRunStartWin >= minSilentWindows) {
    const s = (silentRunStartWin * winSize) / sampleRate + paddingSec;
    const e = totalDurationSec;
    if (e - s >= 0.25) {
      rawSilences.push({
        start: Number(Math.max(0, s).toFixed(2)),
        end: Number(e.toFixed(2)),
      });
    }
  }

  // Build complementary speech keepRanges
  const keepRanges = [];
  let cursor = 0;
  for (const sil of rawSilences) {
    if (sil.start - cursor >= 0.18) {
      keepRanges.push({
        start: Number(cursor.toFixed(2)),
        end: Number(sil.start.toFixed(2)),
      });
    }
    cursor = Math.max(cursor, sil.end);
  }
  if (totalDurationSec - cursor >= 0.18) {
    keepRanges.push({
      start: Number(cursor.toFixed(2)),
      end: Number(totalDurationSec.toFixed(2)),
    });
  }

  const removableSec = Number(
    rawSilences.reduce((acc, s) => acc + Math.max(0, s.end - s.start), 0).toFixed(2)
  );

  return {
    totalDurationSec,
    silences: rawSilences,
    removableSec,
    keepRanges: keepRanges.length > 0 ? keepRanges : [{ start: 0, end: totalDurationSec }],
    noAudio: false,
  };
}
