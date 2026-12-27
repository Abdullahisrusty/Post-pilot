/**
 * Procedural Web Audio synthesizer for Creator SFX pads, CD-ROM tray mechanics,
 * loopable Beat CDs, and sample-accurate timeline audio stamping.
 */

export const CREATOR_SFX_PADS = [
  { id: "boom", label: "Sub Boom", tag: "808 DROP", led: "#ef4444", dur: 1.15 },
  { id: "whoosh", label: "Whip Whoosh", tag: "TRANSITION", led: "#38bdf8", dur: 0.55 },
  { id: "scratch", label: "Vinyl Scratch", tag: "FREEZE", led: "#f59e0b", dur: 0.62 },
  { id: "ding", label: "Cash Ding", tag: "CALLOUT", led: "#10b981", dur: 0.85 },
  { id: "glitch", label: "Cyber Glitch", tag: "STUTTER", led: "#a855f7", dur: 0.45 },
  { id: "clap", label: "Slate Clap", tag: "CUT SNAP", led: "#f97316", dur: 0.35 },
  { id: "riser", label: "Tension Riser", tag: "BUILD-UP", led: "#ec4899", dur: 1.35 },
  { id: "tapestop", label: "Tape Stop", tag: "POWER OFF", led: "#6366f1", dur: 0.8 },
];

export const BEAT_CD_DISCS = [
  { id: "synthwave", title: "Vice Neon Synth", bpm: 108, tint: "linear-gradient(135deg, #f43f5e, #8b5cf6, #06b6d4)" },
  { id: "lofi", title: "Dusty Lo-Fi Tape", bpm: 84, tint: "linear-gradient(135deg, #d97706, #fcd34d, #78716c)" },
  { id: "trap", title: "808 Creator Pulse", bpm: 136, tint: "linear-gradient(135deg, #111827, #ef4444, #9ca3af)" },
  { id: "docu", title: "Dark Docu Tension", bpm: 96, tint: "linear-gradient(135deg, #0f172a, #10b981, #334155)" },
];

let sharedLiveCtx = null;

function getLiveAudioContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedLiveCtx || sharedLiveCtx.state === "closed") {
    sharedLiveCtx = new Ctx();
  }
  if (sharedLiveCtx.state === "suspended") {
    sharedLiveCtx.resume().catch(() => {});
  }
  return sharedLiveCtx;
}

function encodeStereoWavBlob(left, right, sampleRate) {
  const length = left.length;
  const bytesPerSample = 2;
  const numChannels = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;
  for (let i = 0; i < length; i += 1) {
    const l = Math.max(-1, Math.min(1, left[i]));
    const r = Math.max(-1, Math.min(1, right[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    view.setInt16(offset + 2, r < 0 ? r * 0x8000 : r * 0x7fff, true);
    offset += 4;
  }

  return new Blob([buffer], { type: "audio/wav" });
}

function scheduleSfxGraph(ctx, dest, sfxId, t0) {
  const createNoiseBuffer = (durSec) => {
    const frames = Math.max(1, Math.floor(ctx.sampleRate * durSec));
    const buf = ctx.createBuffer(1, frames, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < frames; i += 1) {
      ch[i] = Math.random() * 2 - 1;
    }
    return buf;
  };

  if (sfxId === "boom") {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(135, t0);
    osc.frequency.exponentialRampToValueAtTime(31, t0 + 0.85);
    gain.gain.setValueAtTime(0.95, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + 1.1);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(t0);
    osc.stop(t0 + 1.12);

    // Sub punch transient
    const punch = ctx.createOscillator();
    const pGain = ctx.createGain();
    punch.type = "triangle";
    punch.frequency.setValueAtTime(240, t0);
    punch.frequency.exponentialRampToValueAtTime(48, t0 + 0.14);
    pGain.gain.setValueAtTime(0.55, t0);
    pGain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);
    punch.connect(pGain);
    pGain.connect(dest);
    punch.start(t0);
    punch.stop(t0 + 0.17);
    return;
  }

  if (sfxId === "whoosh") {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(0.55);
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.Q.setValueAtTime(2.6, t0);
    filter.frequency.setValueAtTime(220, t0);
    filter.frequency.exponentialRampToValueAtTime(3400, t0 + 0.22);
    filter.frequency.exponentialRampToValueAtTime(280, t0 + 0.52);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.02, t0);
    gain.gain.linearRampToValueAtTime(0.85, t0 + 0.2);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.54);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(t0);
    return;
  }

  if (sfxId === "scratch") {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(320, t0);
    osc.frequency.linearRampToValueAtTime(980, t0 + 0.11);
    osc.frequency.linearRampToValueAtTime(190, t0 + 0.25);
    osc.frequency.linearRampToValueAtTime(1120, t0 + 0.37);
    osc.frequency.exponentialRampToValueAtTime(75, t0 + 0.58);

    const filt = ctx.createBiquadFilter();
    filt.type = "bandpass";
    filt.frequency.setValueAtTime(1300, t0);
    filt.Q.setValueAtTime(2.2, t0);

    gain.gain.setValueAtTime(0.65, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.6);

    osc.connect(filt);
    filt.connect(gain);
    gain.connect(dest);
    osc.start(t0);
    osc.stop(t0 + 0.61);
    return;
  }

  if (sfxId === "ding") {
    [1318.5, 1975.5, 2637].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.42 / (idx + 1), t0);
      gain.gain.exponentialRampToValueAtTime(0.0008, t0 + 0.82);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(t0);
      osc.stop(t0 + 0.84);
    });
    return;
  }

  if (sfxId === "glitch") {
    const freqs = [880, 210, 1640, 420, 2400, 150, 1320];
    freqs.forEach((f, idx) => {
      const st = t0 + idx * 0.055;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? "square" : "sawtooth";
      osc.frequency.setValueAtTime(f, st);
      gain.gain.setValueAtTime(0.32, st);
      gain.gain.exponentialRampToValueAtTime(0.005, st + 0.05);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(st);
      osc.stop(st + 0.052);
    });
    return;
  }

  if (sfxId === "clap") {
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(0.28);
    const filt = ctx.createBiquadFilter();
    filt.type = "highpass";
    filt.frequency.setValueAtTime(950, t0);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.95, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.24);
    src.connect(filt);
    filt.connect(gain);
    gain.connect(dest);
    src.start(t0);
    return;
  }

  if (sfxId === "riser") {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(110, t0);
    osc.frequency.exponentialRampToValueAtTime(1480, t0 + 1.28);
    const filt = ctx.createBiquadFilter();
    filt.type = "lowpass";
    filt.frequency.setValueAtTime(350, t0);
    filt.frequency.exponentialRampToValueAtTime(5200, t0 + 1.28);
    gain.gain.setValueAtTime(0.03, t0);
    gain.gain.exponentialRampToValueAtTime(0.7, t0 + 1.24);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + 1.33);
    osc.connect(filt);
    filt.connect(gain);
    gain.connect(dest);
    osc.start(t0);
    osc.stop(t0 + 1.34);
    return;
  }

  // tapestop
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(440, t0);
  osc.frequency.exponentialRampToValueAtTime(28, t0 + 0.76);
  const filt = ctx.createBiquadFilter();
  filt.type = "lowpass";
  filt.frequency.setValueAtTime(2200, t0);
  filt.frequency.exponentialRampToValueAtTime(95, t0 + 0.76);
  gain.gain.setValueAtTime(0.55, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.78);
  osc.connect(filt);
  filt.connect(gain);
  gain.connect(dest);
  osc.start(t0);
  osc.stop(t0 + 0.79);
}

/**
 * Plays motorized CD-ROM tray servo whir + latch click.
 */
export function playCdTrayServo(isEjecting = true) {
  const ctx = getLiveAudioContext();
  if (!ctx) return;
  const t0 = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(isEjecting ? 185 : 225, t0);
  osc.frequency.linearRampToValueAtTime(isEjecting ? 235 : 165, t0 + 0.28);
  gain.gain.setValueAtTime(0.08, t0);
  gain.gain.linearRampToValueAtTime(0.11, t0 + 0.22);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.32);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + 0.33);
}

/**
 * Plays a micro tick detent when rotating the broadcast VCR jog wheel.
 */
export function playJogTick() {
  const ctx = getLiveAudioContext();
  if (!ctx) return;
  const t0 = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "sine";
  osc.frequency.setValueAtTime(920, t0);
  osc.frequency.exponentialRampToValueAtTime(220, t0 + 0.018);
  gain.gain.setValueAtTime(0.07, t0);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.02);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t0);
  osc.stop(t0 + 0.022);
}

/**
 * Plays any of the 8 MPC Creator SFX pads immediately in live speakers.
 */
export function playSfxLive(sfxId) {
  const ctx = getLiveAudioContext();
  if (!ctx) return;
  scheduleSfxGraph(ctx, ctx.destination, sfxId, ctx.currentTime + 0.005);
}

/**
 * Synthesizes a loopable 12-second stereo WAV File for any of the 4 physical Beat CDs.
 */
export async function renderBeatDiscToFile(discId) {
  const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OfflineCtx) throw new Error("OfflineAudioContext unsupported");

  const disc = BEAT_CD_DISCS.find((d) => d.id === discId) || BEAT_CD_DISCS[0];
  const sampleRate = 44100;
  const durationSec = 12;
  const offline = new OfflineCtx(2, sampleRate * durationSec, sampleRate);

  const beatDur = 60 / disc.bpm;
  const totalBeats = Math.floor(durationSec / beatDur);

  const bassNotes =
    discId === "synthwave"
      ? [55, 55, 65.41, 73.42]
      : discId === "lofi"
        ? [73.42, 65.41, 55, 61.74]
        : discId === "trap"
          ? [41.2, 41.2, 46.25, 36.71]
          : [49, 49, 51.91, 46.25];

  for (let b = 0; b < totalBeats; b += 1) {
    const t = b * beatDur;

    // Kick on 1 & 3 (or syncopated)
    if (b % 2 === 0 || (discId === "trap" && b % 4 === 3)) {
      const kick = offline.createOscillator();
      const kGain = offline.createGain();
      kick.type = "sine";
      kick.frequency.setValueAtTime(125, t);
      kick.frequency.exponentialRampToValueAtTime(38, t + 0.16);
      kGain.gain.setValueAtTime(0.6, t);
      kGain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      kick.connect(kGain);
      kGain.connect(offline.destination);
      kick.start(t);
      kick.stop(t + 0.25);
    }

    // Snare / Rim on 2 & 4
    if (b % 2 === 1) {
      const sn = offline.createOscillator();
      const sGain = offline.createGain();
      sn.type = "triangle";
      sn.frequency.setValueAtTime(discId === "lofi" ? 185 : 220, t);
      sn.frequency.exponentialRampToValueAtTime(95, t + 0.09);
      sGain.gain.setValueAtTime(0.28, t);
      sGain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      sn.connect(sGain);
      sGain.connect(offline.destination);
      sn.start(t);
      sn.stop(t + 0.15);
    }

    // Bass / Chord pulse
    const rootFreq = bassNotes[Math.floor(b / 2) % bassNotes.length];
    const bass = offline.createOscillator();
    const bFilt = offline.createBiquadFilter();
    const bGain = offline.createGain();
    bass.type = discId === "synthwave" ? "sawtooth" : "triangle";
    bass.frequency.setValueAtTime(rootFreq, t);
    bFilt.type = "lowpass";
    bFilt.frequency.setValueAtTime(discId === "synthwave" ? 420 : 260, t);
    bGain.gain.setValueAtTime(0.3, t);
    bGain.gain.exponentialRampToValueAtTime(0.02, t + beatDur * 0.92);
    bass.connect(bFilt);
    bFilt.connect(bGain);
    bGain.connect(offline.destination);
    bass.start(t);
    bass.stop(t + beatDur * 0.95);
  }

  const rendered = await offline.startRendering();
  const blob = encodeStereoWavBlob(
    rendered.getChannelData(0),
    rendered.getChannelData(1),
    sampleRate
  );
  return new File([blob], `${disc.title.replace(/\s+/g, "-").toLowerCase()}.wav`, {
    type: "audio/wav",
  });
}

/**
 * Mixes an SFX pad hit directly at `playheadSec` into the timeline's audio File
 * so stamped SFX play in sync with the video AND export into MP4/WebM.
 */
export async function stampSfxOntoTimelineFile(
  existingAudioFile,
  sfxId,
  playheadSec,
  totalTimelineSec
) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!AudioCtx || !OfflineCtx) throw new Error("Web Audio API unavailable");

  const pad = CREATOR_SFX_PADS.find((p) => p.id === sfxId) || CREATOR_SFX_PADS[0];
  const sampleRate = 44100;
  let existingBuffer = null;

  if (existingAudioFile) {
    const decodeCtx = new AudioCtx();
    try {
      const arr = await existingAudioFile.arrayBuffer();
      existingBuffer = await decodeCtx.decodeAudioData(arr);
    } catch {
      existingBuffer = null;
    } finally {
      decodeCtx.close?.().catch(() => {});
    }
  }

  const neededSec = Math.max(
    4,
    Math.min(
      180,
      Math.max(
        totalTimelineSec || 10,
        playheadSec + pad.dur + 0.5,
        existingBuffer ? existingBuffer.duration : 0
      )
    )
  );

  const offline = new OfflineCtx(2, Math.ceil(neededSec * sampleRate), sampleRate);

  if (existingBuffer) {
    const src = offline.createBufferSource();
    src.buffer = existingBuffer;
    src.connect(offline.destination);
    src.start(0);
  }

  scheduleSfxGraph(offline, offline.destination, sfxId, Math.max(0, playheadSec));

  const rendered = await offline.startRendering();
  const blob = encodeStereoWavBlob(
    rendered.getChannelData(0),
    rendered.getChannelData(1),
    sampleRate
  );
  return new File([blob], `timeline-audio-${sfxId}.wav`, { type: "audio/wav" });
}
