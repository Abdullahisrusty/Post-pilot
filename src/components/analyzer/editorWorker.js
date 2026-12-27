/* Web Worker for heavy audio, scene-cut, heatmap, auto-reframe, and block-matching vision tasks */

function computeBandEnergy(samples, start, end, sampleRate) {
  // Simple first/second-order IIR split for bass (<220Hz), mid (220..2200Hz), high (>2200Hz)
  const rcLow = 1 / (2 * Math.PI * 220);
  const dt = 1 / Math.max(8000, sampleRate || 44100);
  const alphaLow = dt / (rcLow + dt);

  const rcHigh = 1 / (2 * Math.PI * 2200);
  const alphaHigh = rcHigh / (rcHigh + dt);

  let lp = 0;
  let hp = 0;
  let prevX = 0;
  let bassSq = 0;
  let midSq = 0;
  let highSq = 0;
  let totalSq = 0;
  let count = 0;

  const stride = Math.max(1, Math.floor((end - start) / 256));
  for (let i = start; i < end; i += stride) {
    const x = samples[i];
    lp = lp + alphaLow * (x - lp);
    hp = alphaHigh * (hp + x - prevX);
    prevX = x;
    const mid = x - lp - hp;

    totalSq += x * x;
    bassSq += lp * lp;
    midSq += mid * mid;
    highSq += hp * hp;
    count++;
  }

  if (count === 0) return { rms: 0, bass: 0, mid: 0, high: 0 };
  return {
    rms: Math.sqrt(totalSq / count),
    bass: Math.sqrt(bassSq / count),
    mid: Math.sqrt(midSq / count),
    high: Math.sqrt(highSq / count),
  };
}

function handleAudioAnalysis(payload) {
  const { pcm, sampleRate, duration, numBuckets = 96 } = payload;
  const channel = pcm instanceof Float32Array ? pcm : new Float32Array(pcm);
  const len = channel.length;
  if (!len || !duration) {
    return { waveform: [], bands: [], beats: [], silences: [], speechSlots: [], rmsMean: 0 };
  }

  const buckets = Math.max(16, Math.min(numBuckets, len));
  const blockSize = Math.max(1, Math.floor(len / buckets));
  const rawRms = [];
  const rawBass = [];
  const rawMid = [];
  const rawHigh = [];
  let maxRms = 0.015;
  let maxBass = 0.01;
  let maxMid = 0.01;
  let maxHigh = 0.01;
  let rmsSum = 0;

  for (let i = 0; i < buckets; i++) {
    const start = i * blockSize;
    const end = Math.min(len, start + blockSize);
    const e = computeBandEnergy(channel, start, end, sampleRate);
    rawRms.push(e.rms);
    rawBass.push(e.bass);
    rawMid.push(e.mid);
    rawHigh.push(e.high);
    rmsSum += e.rms;
    if (e.rms > maxRms) maxRms = e.rms;
    if (e.bass > maxBass) maxBass = e.bass;
    if (e.mid > maxMid) maxMid = e.mid;
    if (e.high > maxHigh) maxHigh = e.high;
  }

  const waveform = rawRms.map((v) => Number(Math.min(1, v / maxRms).toFixed(3)));
  const bands = rawRms.map((_, i) => ({
    bass: Number(Math.min(1, rawBass[i] / maxBass).toFixed(3)),
    mid: Number(Math.min(1, rawMid[i] / maxMid).toFixed(3)),
    high: Number(Math.min(1, rawHigh[i] / maxHigh).toFixed(3)),
  }));

  // Beat detection with 50ms windows
  const winSamples = Math.max(512, Math.floor((sampleRate || 44100) * 0.05));
  const energies = [];
  for (let s = 0; s < len; s += winSamples) {
    const end = Math.min(len, s + winSamples);
    let sq = 0;
    let n = 0;
    const step = Math.max(1, Math.floor((end - s) / 128));
    for (let j = s; j < end; j += step) {
      sq += channel[j] * channel[j];
      n++;
    }
    energies.push(n ? Math.sqrt(sq / n) : 0);
  }

  const beats = [];
  const winTime = winSamples / (sampleRate || 44100);
  let lastBeatTime = -0.35;
  for (let i = 3; i < energies.length - 1; i++) {
    let localAvg = 0;
    for (let k = Math.max(0, i - 6); k < Math.min(energies.length, i + 6); k++) {
      localAvg += energies[k];
    }
    localAvg /= Math.min(energies.length, i + 6) - Math.max(0, i - 6);
    const t = i * winTime;
    if (
      energies[i] > localAvg * 1.48 &&
      energies[i] > maxRms * 0.24 &&
      energies[i] >= energies[i - 1] &&
      energies[i] >= energies[i + 1] &&
      t - lastBeatTime >= 0.28
    ) {
      beats.push(Number(t.toFixed(2)));
      lastBeatTime = t;
    }
  }

  // Silence & Speech region detection at 100ms resolution
  const slotSamples = Math.max(512, Math.floor((sampleRate || 44100) * 0.1));
  const slotRms = [];
  for (let s = 0; s < len; s += slotSamples) {
    const end = Math.min(len, s + slotSamples);
    let sq = 0;
    let n = 0;
    const step = Math.max(1, Math.floor((end - s) / 96));
    for (let j = s; j < end; j += step) {
      sq += channel[j] * channel[j];
      n++;
    }
    slotRms.push(n ? Math.sqrt(sq / n) : 0);
  }

  const sorted = [...slotRms].sort((a, b) => a - b);
  const p20 = sorted[Math.floor(sorted.length * 0.2)] || 0;
  const silenceThresh = Math.max(0.012, Math.min(maxRms * 0.18, p20 * 1.65 + 0.008));

  const silences = [];
  const speechSlots = [];
  let runStart = null;
  let speechStart = null;

  for (let i = 0; i <= slotRms.length; i++) {
    const t = Math.min(duration, i * 0.1);
    const silent = i < slotRms.length ? slotRms[i] < silenceThresh : false;

    if (silent && runStart === null) runStart = t;
    if (!silent && runStart !== null) {
      if (t - runStart >= 0.45) {
        silences.push({ startSec: Number(runStart.toFixed(2)), endSec: Number(t.toFixed(2)) });
      }
      runStart = null;
    }

    const speaking = i < slotRms.length ? !silent : false;
    if (speaking && speechStart === null) speechStart = t;
    if (!speaking && speechStart !== null) {
      if (t - speechStart >= 0.35) {
        speechSlots.push({
          startSec: Number(speechStart.toFixed(2)),
          endSec: Number(Math.min(duration, t).toFixed(2)),
        });
      }
      speechStart = null;
    }
  }

  return {
    waveform,
    bands,
    beats: beats.slice(0, 180),
    silences,
    speechSlots,
    rmsMean: Number((rmsSum / buckets).toFixed(4)),
  };
}

function isLikelySkin(r, g, b) {
  return (
    r > 85 &&
    g > 40 &&
    b > 20 &&
    r > g &&
    r > b &&
    Math.abs(r - g) > 15 &&
    Math.max(r, g, b) - Math.min(r, g, b) > 15
  );
}

function handleFrameMetrics(payload) {
  const { frames } = payload; // [{ time, width, height, pixels }]
  if (!Array.isArray(frames) || frames.length === 0) {
    return { sceneCuts: [], reframeTrack: [], faceTrack: [], motionScores: [] };
  }

  const sceneCuts = [];
  const reframeTrack = [];
  const faceTrack = [];
  const motionScores = [];

  let prevPixels = null;

  for (let idx = 0; idx < frames.length; idx++) {
    const f = frames[idx];
    const px = f.pixels;
    const w = f.width;
    const h = f.height;
    let diffSum = 0;
    let motionWeightX = 0;
    let motionWeightY = 0;
    let motionWeightTotal = 0;
    let skinX = 0;
    let skinY = 0;
    let skinCount = 0;

    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const r = px[i];
        const g = px[i + 1];
        const b = px[i + 2];

        if (isLikelySkin(r, g, b) && y < h * 0.78) {
          skinX += x / w;
          skinY += y / h;
          skinCount++;
        }

        if (prevPixels) {
          const d =
            (Math.abs(r - prevPixels[i]) +
              Math.abs(g - prevPixels[i + 1]) +
              Math.abs(b - prevPixels[i + 2])) /
            (3 * 255);
          diffSum += d;
          if (d > 0.08) {
            motionWeightX += (x / w) * d;
            motionWeightY += (y / h) * d;
            motionWeightTotal += d;
          }
        }
      }
    }

    const avgDelta = prevPixels ? diffSum / Math.max(1, w * h) : 0.12;
    motionScores.push({ t: Number(f.time.toFixed(2)), score: Number(Math.min(1, avgDelta * 3.8).toFixed(3)) });

    if (prevPixels && avgDelta > 0.22) {
      sceneCuts.push(Number(f.time.toFixed(2)));
    }

    let focusX = 0.5;
    let focusY = 0.42;
    if (skinCount > Math.max(8, w * h * 0.015)) {
      focusX = skinX / skinCount;
      focusY = skinY / skinCount;
    } else if (motionWeightTotal > 0.2) {
      focusX = motionWeightX / motionWeightTotal;
      focusY = motionWeightY / motionWeightTotal;
    }

    reframeTrack.push({
      t: Number(f.time.toFixed(2)),
      xFrac: Number(Math.max(0.15, Math.min(0.85, focusX)).toFixed(3)),
    });

    if (skinCount > Math.max(10, w * h * 0.018)) {
      const approxRadius = Math.max(0.09, Math.min(0.24, Math.sqrt(skinCount / (w * h)) * 0.72));
      faceTrack.push({
        t: Number(f.time.toFixed(2)),
        xPct: Number((focusX * 100).toFixed(1)),
        yPct: Number((focusY * 100).toFixed(1)),
        radiusPct: Number((approxRadius * 100).toFixed(1)),
      });
    }

    prevPixels = px;
  }

  return { sceneCuts, reframeTrack, faceTrack, motionScores };
}

function handlePatchTrack(payload) {
  const { frames, startXFrac, startYFrac } = payload;
  if (!Array.isArray(frames) || frames.length === 0) return { track: [] };

  const f0 = frames[0];
  const w = f0.width;
  const h = f0.height;
  const halfPatch = Math.max(3, Math.round(Math.min(w, h) * 0.08));
  const searchRadius = Math.max(6, Math.round(Math.min(w, h) * 0.16));

  let curX = Math.max(halfPatch, Math.min(w - halfPatch - 1, Math.round(startXFrac * w)));
  let curY = Math.max(halfPatch, Math.min(h - halfPatch - 1, Math.round(startYFrac * h)));

  const template = [];
  for (let dy = -halfPatch; dy <= halfPatch; dy++) {
    for (let dx = -halfPatch; dx <= halfPatch; dx++) {
      const i = ((curY + dy) * w + (curX + dx)) * 4;
      template.push(f0.pixels[i], f0.pixels[i + 1], f0.pixels[i + 2]);
    }
  }

  const track = [
    {
      t: Number(f0.time.toFixed(2)),
      xPct: Number(((curX / w) * 100).toFixed(2)),
      yPct: Number(((curY / h) * 100).toFixed(2)),
    },
  ];

  for (let k = 1; k < frames.length; k++) {
    const fk = frames[k];
    const px = fk.pixels;
    let bestX = curX;
    let bestY = curY;
    let bestSad = Infinity;

    const minX = Math.max(halfPatch, curX - searchRadius);
    const maxX = Math.min(w - halfPatch - 1, curX + searchRadius);
    const minY = Math.max(halfPatch, curY - searchRadius);
    const maxY = Math.min(h - halfPatch - 1, curY + searchRadius);

    for (let cy = minY; cy <= maxY; cy += 2) {
      for (let cx = minX; cx <= maxX; cx += 2) {
        let sad = 0;
        let ti = 0;
        for (let dy = -halfPatch; dy <= halfPatch; dy += 2) {
          for (let dx = -halfPatch; dx <= halfPatch; dx += 2) {
            const idx = ((cy + dy) * w + (cx + dx)) * 4;
            const offset = ((dy + halfPatch) * (halfPatch * 2 + 1) + (dx + halfPatch)) * 3;
            sad +=
              Math.abs(px[idx] - template[offset]) +
              Math.abs(px[idx + 1] - template[offset + 1]) +
              Math.abs(px[idx + 2] - template[offset + 2]);
            ti++;
          }
        }
        if (sad < bestSad) {
          bestSad = sad;
          bestX = cx;
          bestY = cy;
        }
      }
    }

    curX = bestX;
    curY = bestY;
    track.push({
      t: Number(fk.time.toFixed(2)),
      xPct: Number(((curX / w) * 100).toFixed(2)),
      yPct: Number(((curY / h) * 100).toFixed(2)),
    });
  }

  return { track };
}

self.onmessage = (e) => {
  const { id, task, payload } = e.data || {};
  try {
    let result = null;
    if (task === "audioAnalysis") {
      result = handleAudioAnalysis(payload);
    } else if (task === "frameMetrics") {
      result = handleFrameMetrics(payload);
    } else if (task === "patchTrack") {
      result = handlePatchTrack(payload);
    }
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err?.message || "Worker task failed" });
  }
};
