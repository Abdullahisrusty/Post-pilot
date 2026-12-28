export const ASPECT_RATIOS = [
  { id: "original", label: "Original", short: "Original", ratio: null, base1080: null },
  { id: "9:16", label: "9:16 Shorts / Reels", short: "9:16", ratio: 9 / 16, base1080: [1080, 1920] },
  { id: "16:9", label: "16:9 YouTube", short: "16:9", ratio: 16 / 9, base1080: [1920, 1080] },
  { id: "1:1", label: "1:1 Square", short: "1:1", ratio: 1, base1080: [1080, 1080] },
  { id: "4:5", label: "4:5 IG Feed", short: "4:5", ratio: 4 / 5, base1080: [1080, 1350] },
];

export const FRAMING_MODES = [
  { id: "fill-center", label: "Fill Frame" },
  { id: "fill-focus", label: "Follow Subject" },
  { id: "fit-blur", label: "Fit · Blur Backdrop" },
  { id: "fit-matte", label: "Fit · Clean Backdrop" },
];

export function isFitFramingMode(rawMode) {
  const mode = normalizeFramingMode(rawMode);
  return mode === "fit-blur" || mode === "fit-matte";
}

export const CROP_ASPECT_PRESETS = [
  { id: "free", label: "Free", ratio: null },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
  { id: "9:16", label: "9:16", ratio: 9 / 16 },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "4:5", label: "4:5", ratio: 4 / 5 },
  { id: "4:3", label: "4:3", ratio: 4 / 3 },
];

export const VIDEO_LAYOUT_PRESETS = [
  { id: "full", label: "Full Frame", scale: 1, radius: 0, xPct: 50, yPct: 50 },
  { id: "card", label: "Floating Card", scale: 0.84, radius: 28, xPct: 50, yPct: 50 },
  { id: "pip", label: "Corner Mini", scale: 0.36, radius: 20, xPct: 76, yPct: 24 },
  { id: "split", label: "Side-by-Side", scale: 0.56, radius: 18, xPct: 73, yPct: 50 },
];

export const MATTE_COLORS = [
  { id: "charcoal", label: "Charcoal", hex: "#0F0F10" },
  { id: "black", label: "Black", hex: "#000000" },
  { id: "offwhite", label: "Studio Off-White", hex: "#F5F5F3" },
];

const RATIO_DIMENSIONS = {
  "9:16": {
    "720p": { width: 720, height: 1280 },
    "1080p": { width: 1080, height: 1920 },
    "4k": { width: 2160, height: 3840 },
  },
  "16:9": {
    "720p": { width: 1280, height: 720 },
    "1080p": { width: 1920, height: 1080 },
    "4k": { width: 3840, height: 2160 },
  },
  "1:1": {
    "720p": { width: 720, height: 720 },
    "1080p": { width: 1080, height: 1080 },
    "4k": { width: 2160, height: 2160 },
  },
  "4:5": {
    "720p": { width: 720, height: 900 },
    "1080p": { width: 1080, height: 1350 },
    "4k": { width: 2160, height: 2700 },
  },
};

function toEven(n, fallback = 720) {
  const num = Number(n);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.max(2, Math.round(num / 2) * 2);
}

/**
 * Normalizes legacy framing mode IDs ('crop' | 'blur' | 'fit') cleanly into
 * Pass 5 FRAMING_MODES ('fill-center' | 'fill-focus' | 'fit-blur' | 'fit-matte').
 */
export function normalizeFramingMode(rawMode) {
  if (rawMode === "crop" || rawMode === "fill-center") return "fill-center";
  if (rawMode === "fill-focus") return "fill-focus";
  if (rawMode === "blur" || rawMode === "fit-blur") return "fit-blur";
  if (rawMode === "fit" || rawMode === "fit-matte") return "fit-matte";
  return "fill-center";
}

/**
 * Returns guaranteed even pixel dimensions for any ratio across 720p, 1080p, and 4k
 * (required for H.264 / WebCodecs compatibility).
 */
export function computeCanvasDimensions(
  ratioId = "9:16",
  qualityTier = "1080p",
  sourceW = 1280,
  sourceH = 720
) {
  const tier = qualityTier === "720p" || qualityTier === "4k" ? qualityTier : "1080p";
  if (ratioId === "original") {
    const sw = Math.max(2, Number(sourceW) || 1280);
    const sh = Math.max(2, Number(sourceH) || 720);
    const targetLong = tier === "4k" ? 3840 : tier === "720p" ? 1280 : 1920;
    const targetShort = tier === "4k" ? 2160 : tier === "720p" ? 720 : 1080;
    const longSrc = Math.max(sw, sh);
    const shortSrc = Math.min(sw, sh);
    // Match short-edge / long-edge tier cleanly without exceeding max tier edge
    const scale = Math.min(targetLong / longSrc, targetShort / shortSrc);
    return {
      width: toEven(sw * scale, 1280),
      height: toEven(sh * scale, 720),
    };
  }

  const entry = RATIO_DIMENSIONS[ratioId] || RATIO_DIMENSIONS["9:16"];
  return { ...entry[tier] };
}

export function computeClipSourceCropRect(clip, srcW, srcH) {
  const w = Math.max(2, Number(srcW) || 1280);
  const h = Math.max(2, Number(srcH) || 720);
  if (clip?.videoCrop && typeof clip.videoCrop === "object") {
    const cx = Math.max(0, Math.min(0.9, Number(clip.videoCrop.x) || 0));
    const cy = Math.max(0, Math.min(0.9, Number(clip.videoCrop.y) || 0));
    const cw = Math.max(0.1, Math.min(1 - cx, Number(clip.videoCrop.width) || 1));
    const ch = Math.max(0.1, Math.min(1 - cy, Number(clip.videoCrop.height) || 1));
    return {
      sx: w * cx,
      sy: h * cy,
      sw: Math.max(16, w * cw),
      sh: Math.max(16, h * ch),
    };
  }
  const cropL = Math.max(0, Math.min(0.42, (clip?.cropLeft || 0) / 100));
  const cropR = Math.max(0, Math.min(0.42, (clip?.cropRight || 0) / 100));
  const cropT = Math.max(0, Math.min(0.42, (clip?.cropTop || 0) / 100));
  const cropB = Math.max(0, Math.min(0.42, (clip?.cropBottom || 0) / 100));
  return {
    sx: w * cropL,
    sy: h * cropT,
    sw: Math.max(16, w * (1 - cropL - cropR)),
    sh: Math.max(16, h * (1 - cropT - cropB)),
  };
}

function traceRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Pixel-exact video frame transformer shared between live preview and export
 * across VideoEditorView and ClipperView.
 */
export function renderTransformedVideoFrame(
  ctx,
  source,
  {
    width,
    height,
    mode = "fill-center",
    zoom = 1,
    panX = 0,
    panY = 0,
    blurIntensity = 22,
    matteColor = "#0F0F10",
    skipBackgroundFill = false,
    videoLayout = "full",
    videoCornerRadius = 0,
    scale = 1,
    xPct = 50,
    yPct = 50,
    shadow = false,
    sx = 0,
    sy = 0,
    sw,
    sh,
    filterCss = "none",
    rotation = 0,
    flipH = false,
    flipV = false,
    extraScale = 1,
    extraOffsetXPx = 0,
    extraOffsetYPx = 0,
  }
) {
  if (!ctx || !source || !width || !height) return;

  const srcW = sw || source.videoWidth || source.naturalWidth || source.width || width;
  const srcH = sh || source.videoHeight || source.naturalHeight || source.height || height;
  if (!srcW || !srcH) return;

  const resolvedMode = normalizeFramingMode(mode);
  const safeZoom = Math.max(0.5, Math.min(3.5, Number(zoom) || 1));
  const itemScale = Math.max(0.1, Math.min(4.0, Number(scale) || 1));
  const clampedPanX = Math.max(-1, Math.min(1, Number(panX) || 0));
  const clampedPanY = Math.max(-1, Math.min(1, Number(panY) || 0));
  const hasFilter = Boolean(filterCss && filterCss !== "none");

  const layoutPreset =
    VIDEO_LAYOUT_PRESETS.find((p) => p.id === videoLayout) || VIDEO_LAYOUT_PRESETS[0];
  const isFramedCard = layoutPreset.id !== "full";

  if (!skipBackgroundFill && !isFramedCard) {
    if (resolvedMode === "fit-matte") {
      ctx.save();
      ctx.fillStyle = matteColor || "#0F0F10";
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    } else if (resolvedMode === "fit-blur") {
      ctx.save();
      ctx.filter = `blur(${Math.max(4, blurIntensity)}px) brightness(0.45)${
        hasFilter ? ` ${filterCss}` : ""
      }`;
      const bgScale = Math.max(width / srcW, height / srcH) * 1.06;
      const bw = srcW * bgScale;
      const bh = srcH * bgScale;
      ctx.drawImage(
        source,
        sx,
        sy,
        srcW,
        srcH,
        (width - bw) / 2,
        (height - bh) / 2,
        bw,
        bh
      );
      ctx.restore();
    }
  }

  const baseScale =
    resolvedMode === "fit-blur" || resolvedMode === "fit-matte" || isFramedCard
      ? Math.min(width / srcW, height / srcH)
      : Math.max(width / srcW, height / srcH);

  const focusScale =
    resolvedMode === "fill-focus" ? Math.max(1, safeZoom) : safeZoom;
  const totalScale =
    baseScale * focusScale * itemScale * (Number(extraScale) || 1) * layoutPreset.scale;
  const dw = srcW * totalScale;
  const dh = srcH * totalScale;

  let panOffsetX = 0;
  let panOffsetY = 0;
  if (resolvedMode === "fill-focus" && !isFramedCard) {
    const overflowX = Math.max(0, (dw - width) / 2);
    const overflowY = Math.max(0, (dh - height) / 2);
    panOffsetX = -clampedPanX * overflowX;
    panOffsetY = -clampedPanY * overflowY;
  } else if (clampedPanX !== 0 || clampedPanY !== 0) {
    panOffsetX = clampedPanX * width * 0.25;
    panOffsetY = clampedPanY * height * 0.25;
  }

  const baseCenterXPct = isFramedCard ? layoutPreset.xPct : Number(xPct ?? 50);
  const baseCenterYPct = isFramedCard ? layoutPreset.yPct : Number(yPct ?? 50);
  const centerX =
    (Math.max(-50, Math.min(150, baseCenterXPct)) / 100) * width +
    panOffsetX +
    (Number(extraOffsetXPx) || 0);
  const centerY =
    (Math.max(-50, Math.min(150, baseCenterYPct)) / 100) * height +
    panOffsetY +
    (Number(extraOffsetYPx) || 0);

  ctx.save();
  ctx.translate(centerX, centerY);
  if (rotation) ctx.rotate((rotation * Math.PI) / 180);
  if (flipH || flipV) ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);

  const radius =
    videoCornerRadius > 0
      ? (videoCornerRadius / 1080) * Math.min(width, height)
      : isFramedCard
        ? (layoutPreset.radius / 1080) * Math.min(width, height)
        : 0;

  if (shadow || isFramedCard) {
    ctx.shadowColor = "rgba(0, 0, 0, 0.38)";
    ctx.shadowBlur = Math.max(12, Math.round(Math.min(width, height) * 0.025));
    ctx.shadowOffsetY = Math.round(Math.min(width, height) * 0.01);
  }

  if (radius > 0) {
    traceRoundedRect(ctx, -dw / 2, -dh / 2, dw, dh, radius);
    ctx.clip();
  }

  if (hasFilter) ctx.filter = filterCss;
  ctx.drawImage(source, sx, sy, srcW, srcH, -dw / 2, -dh / 2, dw, dh);
  ctx.restore();
}

/**
 * Returns the exact drawn bounding rectangle (% of output canvas) for any Media Layer.
 */
export function computeMediaLayerCanvasRect(layer, outW, outH) {
  if (!layer || !outW || !outH) return { xPct: 50, yPct: 50, wPct: 50, hPct: 30 };
  const natW = Math.max(8, Number(layer.naturalWidth) || 720);
  const natH = Math.max(8, Number(layer.naturalHeight) || 720);
  const crop = layer.crop || { x: 0, y: 0, width: 1, height: 1 };
  const cw = Math.max(0.1, Math.min(1, Number(crop.width) || 1));
  const ch = Math.max(0.1, Math.min(1, Number(crop.height) || 1));
  const sw = natW * cw;
  const sh = natH * ch;

  const role = (layer.role || "overlay") === "background" ? "background" : "overlay";
  const scale = Math.max(0.1, Math.min(4.0, Number(layer.scale ?? 1)));
  const fit = layer.fit === "cover" || layer.fit === "contain"
    ? layer.fit
    : role === "background"
      ? "cover"
      : "contain";

  let dw;
  let dh;
  if (role === "background") {
    const bgScale =
      (fit === "contain" ? Math.min(outW / sw, outH / sh) : Math.max(outW / sw, outH / sh)) *
      scale;
    dw = sw * bgScale;
    dh = sh * bgScale;
  } else {
    dw = ((layer.widthPct ?? 50) / 100) * outW * scale;
    dh = dw * (sh / sw);
  }

  return {
    xPct: Math.max(-50, Math.min(150, Number(layer.xPct ?? 50))),
    yPct: Math.max(-50, Math.min(150, Number(layer.yPct ?? 50))),
    wPct: Math.max(4, (dw / outW) * 100),
    hPct: Math.max(4, (dh / outH) * 100),
  };
}

/**
 * Returns the exact drawn bounding rectangle (% of output canvas) for the main clip.
 */
export function computeMainVideoCanvasRect(clip, outW, outH) {
  if (!clip || !outW || !outH) return { xPct: 50, yPct: 50, wPct: 100, hPct: 100 };
  const { sw, sh } = computeClipSourceCropRect(clip, clip.width || outW, clip.height || outH);
  const resolvedMode = normalizeFramingMode(clip.framingMode || clip.fitMode);
  const layoutPreset =
    VIDEO_LAYOUT_PRESETS.find((p) => p.id === (clip.videoLayout || "full")) || VIDEO_LAYOUT_PRESETS[0];
  const isFramedCard = layoutPreset.id !== "full";

  const baseScale =
    resolvedMode === "fit-blur" || resolvedMode === "fit-matte" || isFramedCard
      ? Math.min(outW / sw, outH / sh)
      : Math.max(outW / sw, outH / sh);
  const scale =
    baseScale *
    Math.max(0.5, Math.min(3.5, Number(clip.zoom) || 1)) *
    Math.max(0.1, Math.min(4.0, Number(clip.scale) || 1)) *
    layoutPreset.scale;

  const dw = sw * scale;
  const dh = sh * scale;
  return {
    xPct: isFramedCard
      ? layoutPreset.xPct
      : Math.max(-50, Math.min(150, Number(clip.xPct ?? 50) + (Number(clip.offsetX) || 0))),
    yPct: isFramedCard
      ? layoutPreset.yPct
      : Math.max(-50, Math.min(150, Number(clip.yPct ?? 50) + (Number(clip.offsetY) || 0))),
    wPct: Math.max(6, (dw / outW) * 100),
    hPct: Math.max(6, (dh / outH) * 100),
  };
}

/**
 * Draws active image layers (`role: "background" | "overlay"`) onto Canvas2D in exact
 * compositing order for both preview and export.
 */
export function renderMediaLayers(
  ctx,
  mediaLayers,
  role,
  globalTime,
  outW,
  outH,
  getImageFn
) {
  if (!ctx || !Array.isArray(mediaLayers) || mediaLayers.length === 0) return;
  const active = mediaLayers
    .filter(
      (l) =>
        l &&
        (l.role || "overlay") === role &&
        globalTime >= (l.startSec ?? 0) &&
        globalTime <= (l.endSec ?? 9999)
    )
    .sort((a, b) => (a.zIndex ?? 0) - (b.zIndex ?? 0));

  for (const layer of active) {
    const img = getImageFn?.(layer.objectUrl);
    if (!img || !(img.naturalWidth || img.width)) continue;
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;

    const crop = layer.crop || { x: 0, y: 0, width: 1, height: 1 };
    const cx = Math.max(0, Math.min(0.9, Number(crop.x) || 0));
    const cy = Math.max(0, Math.min(0.9, Number(crop.y) || 0));
    const cw = Math.max(0.1, Math.min(1 - cx, Number(crop.width) || 1));
    const ch = Math.max(0.1, Math.min(1 - cy, Number(crop.height) || 1));
    const sx = natW * cx;
    const sy = natH * cy;
    const sw = Math.max(8, natW * cw);
    const sh = Math.max(8, natH * ch);

    const safeScale = Math.max(0.1, Math.min(4.0, Number(layer.scale ?? 1)));
    const px = (Math.max(-50, Math.min(150, Number(layer.xPct ?? 50))) / 100) * outW;
    const py = (Math.max(-50, Math.min(150, Number(layer.yPct ?? 50))) / 100) * outH;
    const fit = layer.fit === "cover" || layer.fit === "contain"
      ? layer.fit
      : role === "background"
        ? "cover"
        : "contain";

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, layer.opacity ?? 1));
    ctx.globalCompositeOperation = layer.blendMode || "source-over";
    ctx.translate(px, py);
    if (layer.rotation) ctx.rotate((layer.rotation * Math.PI) / 180);

    let dw;
    let dh;
    if (role === "background") {
      const bgScale =
        (fit === "contain" ? Math.min(outW / sw, outH / sh) : Math.max(outW / sw, outH / sh)) *
        safeScale;
      dw = sw * bgScale;
      dh = sh * bgScale;
    } else {
      dw = ((layer.widthPct ?? 50) / 100) * outW * safeScale;
      dh = dw * (sh / sw);
    }

    if (layer.shadow) {
      ctx.shadowColor = "rgba(0, 0, 0, 0.35)";
      ctx.shadowBlur = Math.max(10, Math.round(Math.min(outW, outH) * 0.022));
      ctx.shadowOffsetY = Math.round(Math.min(outW, outH) * 0.008);
    }

    const r =
      (layer.borderRadius || 0) > 0
        ? ((layer.borderRadius || 0) / 100) * Math.min(dw, dh) * 0.5
        : 0;
    if (r > 0) {
      traceRoundedRect(ctx, -dw / 2, -dh / 2, dw, dh, r);
      ctx.clip();
    }
    ctx.drawImage(img, sx, sy, sw, sh, -dw / 2, -dh / 2, dw, dh);
    ctx.restore();
  }
}

/**
 * Draws subtle preview-only safe-zone guides for 9:16 and 4:5 (never burned into export).
 */
export function drawSafeZoneOverlay(ctx, width, height, ratioId = "9:16") {
  if (!ctx || !width || !height) return;
  if (ratioId !== "9:16" && ratioId !== "4:5") return;

  ctx.save();
  ctx.fillStyle = "rgba(15, 23, 42, 0.24)";

  if (ratioId === "9:16") {
    // Top bar, bottom caption/nav zone, right engagement icons
    ctx.fillRect(0, 0, width, height * 0.11);
    ctx.fillRect(0, height * 0.76, width, height * 0.24);
    ctx.fillRect(width * 0.84, height * 0.42, width * 0.16, height * 0.34);

    ctx.strokeStyle = "rgba(248, 250, 252, 0.55)";
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = Math.max(1.5, Math.round(width / 360));
    ctx.strokeRect(width * 0.05, height * 0.11, width * 0.79, height * 0.65);
  } else {
    // 4:5 IG Feed marginal safe frame
    ctx.fillRect(0, 0, width, height * 0.07);
    ctx.fillRect(0, height * 0.88, width, height * 0.12);
    ctx.strokeStyle = "rgba(248, 250, 252, 0.5)";
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = Math.max(1.5, Math.round(width / 360));
    ctx.strokeRect(width * 0.06, height * 0.07, width * 0.88, height * 0.81);
  }

  ctx.restore();
}
