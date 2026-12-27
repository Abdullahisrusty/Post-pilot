/**
 * Shared seamless cut-seam transition engine for both live preview and Canvas2D/WebCodecs export.
 * Blends outgoing Clip A (last seconds before the cut) into incoming Clip B (first seconds after
 * the cut) using reusable offscreen buffers so cuts never dip through black unless requested.
 */

export const TRANSITION_EASINGS = [
  { id: "smooth", label: "Smooth" },
  { id: "linear", label: "Linear" },
  { id: "punchy", label: "Punchy" },
];

export const SEAM_TRANSITIONS = [
  { id: "none", label: "Hard Cut", badge: "CUT" },
  { id: "crossfade", label: "Cross Dissolve", badge: "FADE" },
  { id: "blur-dissolve", label: "Soft Blur Fade", badge: "BLUR" },
  { id: "dip-black", label: "Dip to Black", badge: "BLACK" },
  { id: "dip-white", label: "Flash to White", badge: "FLASH" },
  { id: "slide-left", label: "Slide Left", badge: "←" },
  { id: "slide-right", label: "Slide Right", badge: "→" },
  { id: "slide-up", label: "Slide Up", badge: "↑" },
  { id: "slide-down", label: "Slide Down", badge: "↓" },
  { id: "push-left", label: "Push Left", badge: "PUSH" },
  { id: "wipe-left", label: "Wipe Left", badge: "WIPE ←" },
  { id: "wipe-right", label: "Wipe Right", badge: "WIPE →" },
  { id: "zoom-in", label: "Whip Zoom", badge: "ZOOM +" },
  { id: "zoom-out", label: "Zoom Pull", badge: "ZOOM -" },
];

const LEGACY_TYPE_MAP = {
  flash: "dip-white",
  "wipe": "wipe-right",
};

export function normalizeTransitionIn(raw) {
  if (!raw || typeof raw !== "object") {
    return { type: "none", durationSec: 0.45, easing: "smooth", audioCrossfade: true };
  }
  const rawType = LEGACY_TYPE_MAP[raw.type] || raw.type || "none";
  const valid = SEAM_TRANSITIONS.some((t) => t.id === rawType) ? rawType : "none";
  const durRaw = Number(raw.durationSec ?? raw.duration ?? 0.45);
  const durationSec = Number.isFinite(durRaw) ? Math.max(0.15, Math.min(2.0, durRaw)) : 0.45;
  const easing =
    raw.easing === "linear" || raw.easing === "punchy" ? raw.easing : "smooth";
  return {
    type: valid,
    durationSec,
    duration: durationSec,
    easing,
    audioCrossfade: raw.audioCrossfade !== false,
  };
}

export function applyTransitionEasing(t, easing = "smooth") {
  const x = Math.max(0, Math.min(1, Number(t) || 0));
  if (easing === "linear") return x;
  if (easing === "punchy") {
    return 1 - Math.pow(1 - x, 3.2);
  }
  // Smooth easeInOutCubic
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Clamps a cut-seam transition duration to <= 48% of the shorter adjoining clip so
 * neighboring clips never overlap multiple seams or flash empty frames.
 */
export function getEffectiveTransitionDuration(clipAPlayDur, clipBPlayDur, requestedDur = 0.45) {
  const aDur = Math.max(0, Number(clipAPlayDur) || 0);
  const bDur = Math.max(0, Number(clipBPlayDur) || 0);
  const maxSafe = Math.min(aDur, bDur) * 0.48;
  if (maxSafe < 0.08) return 0;
  return Math.max(0.08, Math.min(2.0, maxSafe, Number(requestedDur) || 0.45));
}

// Reusable cached offscreen canvases so 30/60fps preview & export avoid per-frame allocations
let bufferA = null;
let bufferB = null;

function ensureBuffer(existing, w, h) {
  if (typeof document === "undefined") return null;
  const c = existing || document.createElement("canvas");
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  return c;
}

/**
 * Blends rendered outgoing Clip A buffer (`drawA`) and incoming Clip B buffer (`drawB`)
 * onto `targetCtx` at normalized eased progress `p` in [0, 1].
 */
export function blendDualSeamFrames({
  targetCtx,
  outW,
  outH,
  type = "crossfade",
  rawProgress = 0,
  easing = "smooth",
  drawA,
  drawB,
}) {
  if (!targetCtx || !outW || !outH) return;
  const p = applyTransitionEasing(rawProgress, easing);

  bufferA = ensureBuffer(bufferA, outW, outH);
  bufferB = ensureBuffer(bufferB, outW, outH);
  if (!bufferA || !bufferB) {
    drawB?.(targetCtx, outW, outH);
    return;
  }

  const ctxA = bufferA.getContext("2d");
  const ctxB = bufferB.getContext("2d");
  ctxA.clearRect(0, 0, outW, outH);
  ctxB.clearRect(0, 0, outW, outH);

  drawA?.(ctxA, outW, outH);
  drawB?.(ctxB, outW, outH);

  targetCtx.save();

  switch (type) {
    case "crossfade": {
      targetCtx.drawImage(bufferA, 0, 0, outW, outH);
      targetCtx.globalAlpha = p;
      targetCtx.drawImage(bufferB, 0, 0, outW, outH);
      break;
    }

    case "blur-dissolve": {
      const blurA = Math.round(p * 18);
      const blurB = Math.round((1 - p) * 18);
      targetCtx.save();
      if (blurA > 0) targetCtx.filter = `blur(${blurA}px)`;
      targetCtx.globalAlpha = 1 - p;
      targetCtx.drawImage(bufferA, 0, 0, outW, outH);
      targetCtx.restore();

      targetCtx.save();
      if (blurB > 0) targetCtx.filter = `blur(${blurB}px)`;
      targetCtx.globalAlpha = p;
      targetCtx.drawImage(bufferB, 0, 0, outW, outH);
      targetCtx.restore();
      break;
    }

    case "dip-black": {
      if (p < 0.5) {
        targetCtx.fillStyle = "#000000";
        targetCtx.fillRect(0, 0, outW, outH);
        targetCtx.globalAlpha = 1 - p * 2;
        targetCtx.drawImage(bufferA, 0, 0, outW, outH);
      } else {
        targetCtx.fillStyle = "#000000";
        targetCtx.fillRect(0, 0, outW, outH);
        targetCtx.globalAlpha = (p - 0.5) * 2;
        targetCtx.drawImage(bufferB, 0, 0, outW, outH);
      }
      break;
    }

    case "dip-white": {
      const flashPeak = 1 - Math.abs(p - 0.5) * 2;
      if (p < 0.5) {
        targetCtx.drawImage(bufferA, 0, 0, outW, outH);
      } else {
        targetCtx.drawImage(bufferB, 0, 0, outW, outH);
      }
      targetCtx.fillStyle = `rgba(255,255,255,${Math.max(0, Math.min(1, flashPeak)).toFixed(3)})`;
      targetCtx.fillRect(0, 0, outW, outH);
      break;
    }

    case "slide-left": {
      targetCtx.drawImage(bufferA, 0, 0, outW, outH);
      targetCtx.drawImage(bufferB, (1 - p) * outW, 0, outW, outH);
      break;
    }

    case "slide-right": {
      targetCtx.drawImage(bufferA, 0, 0, outW, outH);
      targetCtx.drawImage(bufferB, -(1 - p) * outW, 0, outW, outH);
      break;
    }

    case "slide-up": {
      targetCtx.drawImage(bufferA, 0, 0, outW, outH);
      targetCtx.drawImage(bufferB, 0, (1 - p) * outH, outW, outH);
      break;
    }

    case "slide-down": {
      targetCtx.drawImage(bufferA, 0, 0, outW, outH);
      targetCtx.drawImage(bufferB, 0, -(1 - p) * outH, outW, outH);
      break;
    }

    case "push-left": {
      targetCtx.drawImage(bufferA, -p * outW, 0, outW, outH);
      targetCtx.drawImage(bufferB, (1 - p) * outW, 0, outW, outH);
      break;
    }

    case "wipe-left": {
      targetCtx.drawImage(bufferA, 0, 0, outW, outH);
      targetCtx.beginPath();
      targetCtx.rect(outW * (1 - p), 0, outW * p, outH);
      targetCtx.clip();
      targetCtx.drawImage(bufferB, 0, 0, outW, outH);
      break;
    }

    case "wipe-right": {
      targetCtx.drawImage(bufferA, 0, 0, outW, outH);
      targetCtx.beginPath();
      targetCtx.rect(0, 0, outW * p, outH);
      targetCtx.clip();
      targetCtx.drawImage(bufferB, 0, 0, outW, outH);
      break;
    }

    case "zoom-in": {
      const scaleA = 1 + p * 0.35;
      const scaleB = 0.72 + p * 0.28;
      targetCtx.save();
      targetCtx.globalAlpha = 1 - p;
      targetCtx.translate(outW / 2, outH / 2);
      targetCtx.scale(scaleA, scaleA);
      targetCtx.drawImage(bufferA, -outW / 2, -outH / 2, outW, outH);
      targetCtx.restore();

      targetCtx.save();
      targetCtx.globalAlpha = p;
      targetCtx.translate(outW / 2, outH / 2);
      targetCtx.scale(scaleB, scaleB);
      targetCtx.drawImage(bufferB, -outW / 2, -outH / 2, outW, outH);
      targetCtx.restore();
      break;
    }

    case "zoom-out": {
      const scaleA = Math.max(0.7, 1 - p * 0.3);
      const scaleB = 1.38 - p * 0.38;
      targetCtx.save();
      targetCtx.globalAlpha = 1 - p;
      targetCtx.translate(outW / 2, outH / 2);
      targetCtx.scale(scaleA, scaleA);
      targetCtx.drawImage(bufferA, -outW / 2, -outH / 2, outW, outH);
      targetCtx.restore();

      targetCtx.save();
      targetCtx.globalAlpha = p;
      targetCtx.translate(outW / 2, outH / 2);
      targetCtx.scale(scaleB, scaleB);
      targetCtx.drawImage(bufferB, -outW / 2, -outH / 2, outW, outH);
      targetCtx.restore();
      break;
    }

    default:
      targetCtx.drawImage(bufferB, 0, 0, outW, outH);
      break;
  }

  targetCtx.restore();
}

/**
 * Equal-power audio crossfade gains (cos / sin) at normalized progress [0, 1].
 */
export function computeEqualPowerCrossfadeGains(progress) {
  const p = Math.max(0, Math.min(1, Number(progress) || 0));
  return {
    outGain: Math.cos(p * Math.PI * 0.5),
    inGain: Math.sin(p * Math.PI * 0.5),
  };
}
