import { CAPTION_POSITIONS, getCaptionPreset, normalizeCaptionTokenText } from "./captionPresets.js";

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function getContrastInk(hexColor) {
  const hex = String(hexColor || "").replace("#", "");
  if (hex.length !== 6) return "#09090B";
  const r = parseInt(hex.slice(0, 2), 16);
  const g = parseInt(hex.slice(2, 4), 16);
  const b = parseInt(hex.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62 ? "#09090B" : "#FFFFFF";
}

function findActiveChunkAndWord(chunks, currentTime) {
  if (!Array.isArray(chunks) || chunks.length === 0) return null;

  let activeChunk = null;
  for (let i = 0; i < chunks.length; i++) {
    const ch = chunks[i];
    if (currentTime >= ch.start - 0.04 && currentTime <= ch.end + 0.08) {
      activeChunk = ch;
      break;
    }
  }
  if (!activeChunk) return null;

  const words = activeChunk.words || [];
  let activeWordIdx = -1;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (currentTime >= w.start && currentTime <= w.end) {
      activeWordIdx = i;
      break;
    }
    if (currentTime >= w.start) {
      activeWordIdx = i;
    }
  }
  if (activeWordIdx < 0 && words.length > 0) activeWordIdx = 0;

  return { chunk: activeChunk, activeWordIdx };
}

function wrapChunkWords(ctx, words, uppercase, maxLineWidth, gapPx) {
  const lines = [];
  let curr = [];
  let currWidth = 0;

  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const cleanText = normalizeCaptionTokenText(w.word);
    if (!cleanText) continue;
    const display = uppercase ? cleanText.toUpperCase() : cleanText;
    const width = ctx.measureText(display).width;
    const needed = curr.length === 0 ? width : currWidth + gapPx + width;
    if (curr.length > 0 && needed > maxLineWidth) {
      lines.push({ items: curr, totalWidth: currWidth });
      curr = [{ ...w, idx: i, display, width }];
      currWidth = width;
    } else {
      curr.push({ ...w, idx: i, display, width });
      currWidth = needed;
    }
  }

  if (curr.length > 0) {
    lines.push({ items: curr, totalWidth: currWidth });
  }
  return lines;
}

/**
 * Renders an animated word-level caption chunk onto any 2D Canvas scaled cleanly to
 * the canvas resolution (720p, 1080p, 4K, 9:16, 16:9).
 */
export function renderCaptionFrame(
  ctx,
  { width, height, currentTime, chunks, styleId = "shorts-pop", options = {} }
) {
  if (!ctx || !width || !height) return;
  const hit = findActiveChunkAndWord(chunks, currentTime);
  if (!hit) return;

  const { chunk, activeWordIdx } = hit;
  const preset = getCaptionPreset(styleId);

  const posMeta =
    CAPTION_POSITIONS.find((p) => p.id === (options.position || "shorts-safe")) ||
    CAPTION_POSITIONS[0];

  const highlightColor = options.highlightColor || preset.defaultHighlightColor;
  const uppercase =
    typeof options.uppercase === "boolean" ? options.uppercase : preset.defaultUppercase;
  const sizeScale = Math.max(0.65, Math.min(1.6, Number(options.fontSizeScale) || 1));

  const minDim = Math.min(width, height);
  const styleFactor =
    preset.id === "single-punch"
      ? 1.24
      : preset.id === "editorial"
        ? 0.78
        : preset.id === "minimal-studio"
          ? 0.88
          : 1.0;

  const basePx = Math.max(16, Math.round(minDim * 0.062 * styleFactor * sizeScale));
  const lineHeight = basePx * 1.28;
  const maxLineWidth = width * 0.84;
  const gapPx = Math.round(basePx * 0.34);

  ctx.save();
  ctx.font = `${preset.fontWeight} ${basePx}px ${preset.fontCss}`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";

  const lines = wrapChunkWords(ctx, chunk.words, uppercase, maxLineWidth, gapPx);
  if (lines.length === 0) {
    ctx.restore();
    return;
  }

  const centerX = width / 2;
  const centerY =
    posMeta.id === "shorts-safe" && preset.id === "editorial"
      ? height * 0.8
      : height * posMeta.yFrac;

  const blockHeight = lines.length * lineHeight;
  const startY = centerY - blockHeight / 2 + lineHeight / 2;

  // Minimal Studio frosted charcoal container behind the whole chunk
  if (preset.id === "minimal-studio") {
    const widestLine = lines.reduce((m, ln) => Math.max(m, ln.totalWidth), 0);
    const padX = basePx * 0.65;
    const padY = basePx * 0.36;
    ctx.save();
    ctx.fillStyle = "rgba(15, 18, 24, 0.82)";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = Math.max(1, Math.round(basePx * 0.04));
    drawRoundedRectPath(
      ctx,
      centerX - widestLine / 2 - padX,
      centerY - blockHeight / 2 - padY * 0.75,
      widestLine + padX * 2,
      blockHeight + padY * 1.5,
      Math.round(basePx * 0.42)
    );
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    const lineY = startY + lineIdx * lineHeight;
    let cursorX = centerX - line.totalWidth / 2;

    for (let itemIdx = 0; itemIdx < line.items.length; itemIdx++) {
      const item = line.items[itemIdx];
      const wordCenterX = cursorX + item.width / 2;
      const isActive = item.idx === activeWordIdx;
      const isSpokenOrActive = item.idx <= activeWordIdx;

      let wordScale = 1;
      if (isActive && (preset.id === "shorts-pop" || preset.id === "single-punch")) {
        const elapsed = Math.max(0, currentTime - item.start);
        const t = Math.min(1, elapsed / 0.14);
        // Smooth spring overshoot up to 1.12x
        wordScale = 1 + 0.12 * Math.sin(t * Math.PI * 0.5);
      }

      ctx.save();
      ctx.translate(wordCenterX, lineY);
      if (wordScale !== 1) {
        ctx.scale(wordScale, wordScale);
      }

      if (preset.id === "shorts-pill" && isActive) {
        const padX = basePx * 0.24;
        const padY = basePx * 0.14;
        ctx.fillStyle = highlightColor;
        drawRoundedRectPath(
          ctx,
          -item.width / 2 - padX,
          -basePx * 0.56 - padY * 0.35,
          item.width + padX * 2,
          basePx * 1.12 + padY * 0.7,
          Math.round(basePx * 0.24)
        );
        ctx.fill();
      }

      if (preset.id === "shorts-pop" || preset.id === "single-punch" || preset.id === "shorts-pill") {
        ctx.shadowColor = "rgba(0, 0, 0, 0.72)";
        ctx.shadowBlur = Math.max(4, Math.round(basePx * 0.18));
        ctx.shadowOffsetY = Math.max(2, Math.round(basePx * 0.08));
        ctx.lineWidth = Math.max(3, Math.round(basePx * 0.18));
        ctx.strokeStyle = "#09090B";
        ctx.lineJoin = "round";
        ctx.strokeText(item.display, 0, 0);
      } else if (preset.id === "editorial") {
        ctx.shadowColor = "rgba(0, 0, 0, 0.82)";
        ctx.shadowBlur = Math.max(6, Math.round(basePx * 0.28));
        ctx.shadowOffsetY = Math.max(2, Math.round(basePx * 0.08));
      } else if (preset.id === "karaoke") {
        ctx.shadowColor = isActive ? highlightColor : "rgba(0, 0, 0, 0.85)";
        ctx.shadowBlur = isActive ? Math.max(10, Math.round(basePx * 0.4)) : Math.max(5, Math.round(basePx * 0.18));
        ctx.shadowOffsetY = isActive ? 0 : Math.max(2, Math.round(basePx * 0.06));
        ctx.lineWidth = Math.max(2, Math.round(basePx * 0.11));
        ctx.strokeStyle = "rgba(9, 9, 11, 0.88)";
        ctx.lineJoin = "round";
        ctx.strokeText(item.display, 0, 0);
      }

      if (preset.id === "shorts-pop") {
        ctx.fillStyle = isActive ? highlightColor : "#FFFFFF";
      } else if (preset.id === "single-punch") {
        ctx.fillStyle = isActive ? highlightColor : "#FFFFFF";
      } else if (preset.id === "shorts-pill") {
        ctx.fillStyle = isActive ? getContrastInk(highlightColor) : "#FFFFFF";
      } else if (preset.id === "karaoke") {
        ctx.globalAlpha = isSpokenOrActive ? 1 : 0.55;
        ctx.fillStyle = isActive ? highlightColor : "#FFFFFF";
      } else if (preset.id === "minimal-studio") {
        ctx.fillStyle = isActive ? highlightColor : "#F4F2EC";
        ctx.globalAlpha = isActive ? 1 : 0.88;
      } else {
        // editorial
        ctx.fillStyle = isActive ? "#FFFFFF" : "rgba(248, 250, 252, 0.86)";
      }

      ctx.fillText(item.display, 0, 0);
      ctx.restore();

      cursorX += item.width + gapPx;
    }
  }

  ctx.restore();
}
