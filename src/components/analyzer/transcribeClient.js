function encodeFloat32ToWavBlob(samples, sampleRate = 16000) {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (off, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: "audio/wav" });
}

/**
 * Extracts a lightweight 16kHz mono WAV slice from a local video/audio Blob or File
 * (keeping even 100MB+ videos well under Groq Whisper's 24MB limit) and transcribes it
 * via /api/transcribe, returning word-level & segment-level timestamps.
 */
export async function extractAudioAndTranscribe(
  file,
  { startSec = 0, endSec = Infinity, name = "clip.wav", language = "" } = {}
) {
  if (!file) throw new Error("Missing media file for transcription.");
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!AudioCtx || !OfflineCtx) {
    throw new Error("Web Audio API unavailable in this browser.");
  }

  const decodeCtx = new AudioCtx();
  let decoded;
  try {
    const arr = await file.arrayBuffer();
    decoded = await decodeCtx.decodeAudioData(arr);
  } finally {
    decodeCtx.close?.().catch(() => {});
  }

  const safeStart = Math.max(0, Number(startSec) || 0);
  const safeEnd = Number.isFinite(endSec)
    ? Math.min(decoded.duration, Math.max(safeStart + 0.4, endSec))
    : decoded.duration;
  const spanSec = Math.min(360, Math.max(0.4, safeEnd - safeStart));
  const targetRate = 16000;
  const outFrames = Math.max(1, Math.ceil(spanSec * targetRate));

  const offline = new OfflineCtx(1, outFrames, targetRate);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start(0, safeStart, spanSec);
  const rendered = await offline.startRendering();
  const wavBlob = encodeFloat32ToWavBlob(rendered.getChannelData(0), targetRate);

  const form = new FormData();
  form.append("file", wavBlob, name.endsWith(".wav") ? name : `${name}.wav`);
  if (language) {
    form.append("language", language);
  }

  const res = await fetch("/api/transcribe", { method: "POST", body: form });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 || data.code === "auth_required") {
    window.dispatchEvent(
      new CustomEvent("pp:open-auth", {
        detail: { reason: data.error || "Sign in free to generate Auto Captions." },
      })
    );
  } else if (res.status === 402 || data.code === "upgrade_required") {
    window.dispatchEvent(
      new CustomEvent("pp:open-pricing", {
        detail: { reason: data.error || "Daily transcription limit reached." },
      })
    );
  }
  if (!res.ok) {
    const err = new Error(data.error || "Whisper transcription failed.");
    err.status = res.status;
    err.code = data.code;
    throw err;
  }

  return {
    ...data,
    windowStartSec: safeStart,
    windowEndSec: safeStart + spanSec,
  };
}
