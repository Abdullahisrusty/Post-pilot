import { useEffect, useState } from "react";
import { Crop, ArrowDownUp, Maximize2, RotateCcw, X } from "lucide-react";
import {
  CROP_ASPECT_PRESETS,
  computeMainVideoCanvasRect,
  computeMediaLayerCanvasRect,
} from "./videoTransform.js";

/**
 * Pixel-accurate DOM overlay aligned directly over the rendered `<canvas>` inside
 * `.pp-editor-canvas-frame` (handles CSS aspect-ratio, max-height, responsive resizes & DPR).
 * Renders interactive move + 4-corner resize (0.1x–4.0x) + per-item Crop + clamped floating action pill.
 */
export default function EditorCanvasOverlay({
  canvasRef,
  presetWidth,
  presetHeight,
  playhead,
  selectedClip,
  mediaLayers,
  selectedLayer,
  overlays,
  selectedOverlay,
  stickers,
  selectedSticker,
  selectionKind, // "layer" | "video" | "text" | "sticker" | null
  stylePreview = null,
  cropEditMode,
  onSetCropEditMode,
  imageCropLayerId = null,
  onToggleLayerCropMode,
  onUpdateClip,
  onUpdateMediaLayer,
  onDeleteMediaLayer,
  onUpdateOverlay,
  onDeleteOverlay,
  onUpdateSticker,
  onDeleteSticker,
  onBeginTransaction,
  onEndTransaction,
}) {
  const [canvasBox, setCanvasBox] = useState(null);
  const [snapGuides, setSnapGuides] = useState({ x: false, y: false });
  const [itemCropMode, setItemCropMode] = useState(false);

  // Measure actual rendered <canvas> pixel box inside its frame container
  useEffect(() => {
    const canvas = canvasRef?.current;
    const parent = canvas?.parentElement;
    if (!canvas || !parent) return undefined;

    const measure = () => {
      const pRect = parent.getBoundingClientRect();
      const cRect = canvas.getBoundingClientRect();
      if (cRect.width < 10 || cRect.height < 10) return;
      setCanvasBox({
        left: cRect.left - pRect.left,
        top: cRect.top - pRect.top,
        width: cRect.width,
        height: cRect.height,
      });
    };

    measure();
    let ro = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(measure);
      ro.observe(canvas);
      ro.observe(parent);
    }
    window.addEventListener("resize", measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [canvasRef, presetWidth, presetHeight]);

  // Turn off item crop if selection switches away from an item
  useEffect(() => {
    setItemCropMode(false);
  }, [selectedLayer?.id, selectedClip?.id, selectionKind]);

  const activeLayerItem =
    selectedLayer &&
    playhead >= (selectedLayer.startSec ?? 0) &&
    playhead <= (selectedLayer.endSec ?? 9999)
      ? selectedLayer
      : null;

  const activeOverlayItem =
    selectedOverlay &&
    playhead >= (selectedOverlay.startSec ?? 0) &&
    playhead <= (selectedOverlay.endSec ?? 9999)
      ? selectedOverlay
      : null;

  const activeStickerItem =
    selectedSticker &&
    playhead >= (selectedSticker.startSec ?? 0) &&
    playhead <= (selectedSticker.endSec ?? 9999)
      ? selectedSticker
      : null;

  let active = null;
  if (selectionKind === "layer" && activeLayerItem) {
    const rect = computeMediaLayerCanvasRect(activeLayerItem, presetWidth, presetHeight);
    const isBg = (activeLayerItem.role || "overlay") === "background";
    active = {
      kind: "layer",
      id: activeLayerItem.id,
      label: activeLayerItem.name || "Image",
      role: isBg ? "background" : "overlay",
      xPct: rect.xPct,
      yPct: rect.yPct,
      wPct: rect.wPct,
      hPct: rect.hPct,
      scale: activeLayerItem.scale ?? 1,
      crop: activeLayerItem.crop || { x: 0, y: 0, width: 1, height: 1 },
      canCrop: true,
      canSwapRole: true,
      onMove: (nx, ny) => onUpdateMediaLayer?.(activeLayerItem.id, { xPct: nx, yPct: ny }, true),
      onResize: (ns) => onUpdateMediaLayer?.(activeLayerItem.id, { scale: ns }, true),
      onCrop: (nc) => onUpdateMediaLayer?.(activeLayerItem.id, { crop: nc }, true),
      onSwapRole: () => {
        const nextRole = isBg ? "overlay" : "background";
        onUpdateMediaLayer?.(
          activeLayerItem.id,
          {
            role: nextRole,
            widthPct: nextRole === "overlay" ? activeLayerItem.widthPct || 50 : 100,
            fit: nextRole === "background" ? "cover" : "contain",
            zIndex: nextRole === "background" ? 1 : 10,
          },
          false
        );
      },
      onFillCanvas: () =>
        onUpdateMediaLayer?.(
          activeLayerItem.id,
          { xPct: 50, yPct: 50, scale: isBg ? 1 : 2, widthPct: isBg ? 100 : 50, fit: "cover" },
          false
        ),
      onReset: () =>
        onUpdateMediaLayer?.(
          activeLayerItem.id,
          {
            xPct: 50,
            yPct: 50,
            scale: 1,
            widthPct: isBg ? 100 : 50,
            crop: { x: 0, y: 0, width: 1, height: 1 },
            rotation: 0,
          },
          false
        ),
      onDelete: () => onDeleteMediaLayer?.(activeLayerItem.id),
    };
  } else if (selectionKind === "text" && activeOverlayItem) {
    active = {
      kind: "overlay",
      id: activeOverlayItem.id,
      label: activeOverlayItem.text || "Text",
      xPct: activeOverlayItem.xPct ?? 50,
      yPct: activeOverlayItem.yPct ?? 48,
      wPct: Math.max(18, Math.min(92, (activeOverlayItem.fontSize || 42) * 1.15)),
      hPct: 16,
      scale: (activeOverlayItem.fontSize || 42) / 42,
      canCrop: false,
      canSwapRole: false,
      onMove: (nx, ny) => onUpdateOverlay?.({ xPct: nx, yPct: ny }, true),
      onResize: (ns) =>
        onUpdateOverlay?.({ fontSize: Math.max(14, Math.min(110, Math.round(42 * ns))) }, true),
      onReset: () => onUpdateOverlay?.({ xPct: 50, yPct: 48, fontSize: 42 }, false),
      onDelete: () => onDeleteOverlay?.(activeOverlayItem.id),
    };
  } else if (selectionKind === "sticker" && activeStickerItem) {
    const sScale = Number(activeStickerItem.scale ?? 1);
    active = {
      kind: "sticker",
      id: activeStickerItem.id,
      label: activeStickerItem.label || "Sticker",
      xPct: activeStickerItem.xPct ?? 72,
      yPct: activeStickerItem.yPct ?? 26,
      wPct: Math.max(8, 16 * sScale),
      hPct: Math.max(8, 14 * sScale),
      scale: sScale,
      canCrop: false,
      canSwapRole: false,
      onMove: (nx, ny) => onUpdateSticker?.({ xPct: nx, yPct: ny }, true),
      onResize: (ns) => onUpdateSticker?.({ scale: ns }, true),
      onReset: () => onUpdateSticker?.({ xPct: 72, yPct: 26, scale: 1 }, false),
      onDelete: () => onDeleteSticker?.(activeStickerItem.id),
    };
  } else if (selectionKind === "video" && selectedClip) {
    const rect = computeMainVideoCanvasRect(selectedClip, presetWidth, presetHeight);
    active = {
      kind: "video",
      id: selectedClip.id,
      label: selectedClip.name || "Main Clip",
      xPct: rect.xPct,
      yPct: rect.yPct,
      wPct: rect.wPct,
      hPct: rect.hPct,
      scale: selectedClip.scale ?? 1,
      crop: selectedClip.videoCrop || { x: 0, y: 0, width: 1, height: 1, aspectPreset: "free" },
      canCrop: true,
      canSwapRole: false,
      onMove: (nx, ny) =>
        onUpdateClip?.({ xPct: nx, yPct: ny, offsetX: 0, offsetY: 0 }, true),
      onResize: (ns) => onUpdateClip?.({ scale: ns }, true),
      onCrop: (nc) => onUpdateClip?.({ videoCrop: nc }, true),
      onFillCanvas: () =>
        onUpdateClip?.(
          { fitMode: "fill-center", framingMode: "fill-center", scale: 1, xPct: 50, yPct: 50, offsetX: 0, offsetY: 0 },
          false
        ),
      onReset: () =>
        onUpdateClip?.(
          {
            scale: 1,
            zoom: 1,
            xPct: 50,
            yPct: 50,
            offsetX: 0,
            offsetY: 0,
            videoCrop: { x: 0, y: 0, width: 1, height: 1, aspectPreset: "free" },
            rotation: 0,
          },
          false
        ),
      onDelete: null,
    };
  }

  if (!canvasBox || !active || stylePreview) return null;

  const isCropping = Boolean(
    (cropEditMode && active.kind === "video") ||
      (itemCropMode && active.canCrop) ||
      (imageCropLayerId && active.kind === "layer" && active.id === imageCropLayerId)
  );

  const startMoveDrag = (e) => {
    if (e.target.closest("button") || e.target.dataset.handle) return;
    e.stopPropagation();
    e.preventDefault();
    const targetEl = e.currentTarget;
    targetEl.setPointerCapture?.(e.pointerId);
    onBeginTransaction?.();

    const startX = e.clientX;
    const startY = e.clientY;
    const origX = active.xPct;
    const origY = active.yPct;
    let rafId = 0;
    let latestEv = null;

    const flush = () => {
      rafId = 0;
      if (!latestEv) return;
      const ev = latestEv;
      let nx = origX + ((ev.clientX - startX) / Math.max(80, canvasBox.width)) * 100;
      let ny = origY + ((ev.clientY - startY) / Math.max(80, canvasBox.height)) * 100;
      const snapX = Math.abs(nx - 50) <= 2.2;
      const snapY = Math.abs(ny - 50) <= 2.2;
      if (snapX) nx = 50;
      if (snapY) ny = 50;
      setSnapGuides({ x: snapX, y: snapY });
      active.onMove(
        Number(Math.max(-50, Math.min(150, nx)).toFixed(1)),
        Number(Math.max(-50, Math.min(150, ny)).toFixed(1))
      );
    };

    const onMove = (ev) => {
      latestEv = ev;
      if (!rafId) rafId = requestAnimationFrame(flush);
    };

    const onUp = (ev) => {
      if (rafId) cancelAnimationFrame(rafId);
      setSnapGuides({ x: false, y: false });
      try {
        targetEl.releasePointerCapture?.(ev.pointerId);
      } catch {
        // Ignore if pointer already released
      }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      onEndTransaction?.();
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const startCornerScaleDrag = (corner, e) => {
    e.stopPropagation();
    e.preventDefault();
    const targetEl = e.currentTarget;
    targetEl.setPointerCapture?.(e.pointerId);
    onBeginTransaction?.();

    const centerPxX = canvasBox.left + (active.xPct / 100) * canvasBox.width;
    const centerPxY = canvasBox.top + (active.yPct / 100) * canvasBox.height;
    const frameRect = targetEl.closest(".pp-editor-canvas-frame")?.getBoundingClientRect();
    const cAbsX = (frameRect?.left || 0) + centerPxX;
    const cAbsY = (frameRect?.top || 0) + centerPxY;
    const startDist = Math.max(16, Math.hypot(e.clientX - cAbsX, e.clientY - cAbsY));
    const origScale = Math.max(0.1, Number(active.scale ?? 1));
    let rafId = 0;
    let latestEv = null;

    const flush = () => {
      rafId = 0;
      if (!latestEv) return;
      const curDist = Math.max(8, Math.hypot(latestEv.clientX - cAbsX, latestEv.clientY - cAbsY));
      const ratio = curDist / startDist;
      const nextScale = Number(Math.max(0.1, Math.min(4.0, origScale * ratio)).toFixed(2));
      active.onResize?.(nextScale);
    };

    const onMove = (ev) => {
      latestEv = ev;
      if (!rafId) rafId = requestAnimationFrame(flush);
    };

    const onUp = (ev) => {
      if (rafId) cancelAnimationFrame(rafId);
      try {
        targetEl.releasePointerCapture?.(ev.pointerId);
      } catch {
        // Ignore
      }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      onEndTransaction?.();
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const startCropHandleDrag = (handle, e) => {
    e.stopPropagation();
    e.preventDefault();
    const targetEl = e.currentTarget;
    targetEl.setPointerCapture?.(e.pointerId);
    onBeginTransaction?.();

    const startX = e.clientX;
    const startY = e.clientY;
    const startCrop = {
      x: active.crop?.x ?? 0,
      y: active.crop?.y ?? 0,
      width: active.crop?.width ?? 1,
      height: active.crop?.height ?? 1,
      aspectPreset: active.crop?.aspectPreset || "free",
    };

    let rafId = 0;
    let latestEv = null;

    const flush = () => {
      rafId = 0;
      if (!latestEv) return;
      const ev = latestEv;
      const dx = (ev.clientX - startX) / Math.max(80, canvasBox.width);
      const dy = (ev.clientY - startY) / Math.max(80, canvasBox.height);
      let { x, y, width, height } = startCrop;
      if (handle === "move") {
        x = Math.max(0, Math.min(1 - width, x + dx));
        y = Math.max(0, Math.min(1 - height, y + dy));
      } else {
        if (handle.includes("w")) {
          const nx = Math.max(0, Math.min(x + width - 0.1, x + dx));
          width = width + (x - nx);
          x = nx;
        }
        if (handle.includes("e")) {
          width = Math.max(0.1, Math.min(1 - x, width + dx));
        }
        if (handle.includes("n")) {
          const ny = Math.max(0, Math.min(y + height - 0.1, y + dy));
          height = height + (y - ny);
          y = ny;
        }
        if (handle.includes("s")) {
          height = Math.max(0.1, Math.min(1 - y, height + dy));
        }
      }
      active.onCrop?.({
        x: Number(x.toFixed(3)),
        y: Number(y.toFixed(3)),
        width: Number(width.toFixed(3)),
        height: Number(height.toFixed(3)),
        aspectPreset: startCrop.aspectPreset || "free",
      });
    };

    const onMove = (ev) => {
      latestEv = ev;
      if (!rafId) rafId = requestAnimationFrame(flush);
    };

    const onUp = (ev) => {
      if (rafId) cancelAnimationFrame(rafId);
      try {
        targetEl.releasePointerCapture?.(ev.pointerId);
      } catch {
        // Ignore
      }
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      onEndTransaction?.();
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  // Suppress unused props warning gently via check
  void mediaLayers;
  void overlays;
  void stickers;

  const pillBelow = active.yPct < 22;

  return (
    <div
      className="pp-canvas-overlay-stage"
      style={{
        left: `${canvasBox.left}px`,
        top: `${canvasBox.top}px`,
        width: `${canvasBox.width}px`,
        height: `${canvasBox.height}px`,
      }}
    >
      {snapGuides.x && <div className="pp-snap-guide is-v" aria-hidden="true" />}
      {snapGuides.y && <div className="pp-snap-guide is-h" aria-hidden="true" />}

      {isCropping ? (
        <div className="pp-crop-overlay-wrap" aria-label={`Crop ${active.label}`}>
          <div
            className="pp-crop-box"
            style={{
              left: `${(active.crop?.x ?? 0) * 100}%`,
              top: `${(active.crop?.y ?? 0) * 100}%`,
              width: `${(active.crop?.width ?? 1) * 100}%`,
              height: `${(active.crop?.height ?? 1) * 100}%`,
            }}
            onPointerDown={(e) => startCropHandleDrag("move", e)}
          >
            <div className="pp-crop-thirds" aria-hidden="true">
              <span className="is-v1" />
              <span className="is-v2" />
              <span className="is-h1" />
              <span className="is-h2" />
            </div>
            {["nw", "n", "ne", "e", "se", "s", "sw", "w"].map((dir) => (
              <button
                key={dir}
                type="button"
                className={`pp-crop-handle is-${dir}`}
                aria-label={`Crop handle ${dir}`}
                onPointerDown={(e) => startCropHandleDrag(dir, e)}
              />
            ))}
          </div>
          <div className="pp-crop-floating-bar">
            {CROP_ASPECT_PRESETS.slice(0, 5).map((cp) => (
              <button
                key={cp.id}
                type="button"
                className={`pp-btn-ghost pp-btn-xs${
                  (active.crop?.aspectPreset || "free") === cp.id ? " is-active" : ""
                }`}
                onClick={() => {
                  if (!cp.ratio) {
                    active.onCrop?.({ x: 0, y: 0, width: 1, height: 1, aspectPreset: "free" });
                    return;
                  }
                  const srcRatio = presetWidth / Math.max(1, presetHeight);
                  let nw = 0.86;
                  let nh = (nw * srcRatio) / cp.ratio;
                  if (nh > 0.9) {
                    nh = 0.86;
                    nw = (nh * cp.ratio) / srcRatio;
                  }
                  nw = Math.max(0.15, Math.min(1, nw));
                  nh = Math.max(0.15, Math.min(1, nh));
                  active.onCrop?.({
                    x: Number(((1 - nw) / 2).toFixed(3)),
                    y: Number(((1 - nh) / 2).toFixed(3)),
                    width: Number(nw.toFixed(3)),
                    height: Number(nh.toFixed(3)),
                    aspectPreset: cp.id,
                  });
                }}
              >
                {cp.label}
              </button>
            ))}
            <button
              type="button"
              className="pp-btn-ghost pp-btn-xs"
              onClick={() =>
                active.onCrop?.({ x: 0, y: 0, width: 1, height: 1, aspectPreset: "free" })
              }
            >
              Reset
            </button>
            <button
              type="button"
              className="pp-btn-primary pp-btn-xs"
              onClick={() => {
                setItemCropMode(false);
                onSetCropEditMode?.(false);
                if (imageCropLayerId) onToggleLayerCropMode?.(imageCropLayerId);
              }}
            >
              Done
            </button>
          </div>
        </div>
      ) : (
        <div
          className="pp-canvas-sel-box"
          style={{
            left: `${active.xPct}%`,
            top: `${active.yPct}%`,
            width: `${active.wPct}%`,
            height: `${active.hPct}%`,
          }}
          onPointerDown={startMoveDrag}
        >
          {/* 4 Corner Resize Handles (>=28px touch area) */}
          {["nw", "ne", "sw", "se"].map((corner) => (
            <button
              key={corner}
              type="button"
              data-handle={corner}
              className={`pp-sel-corner-handle is-${corner}`}
              aria-label={`Resize ${active.label} (${corner})`}
              onPointerDown={(e) => startCornerScaleDrag(corner, e)}
            />
          ))}

          {/* Clamped Floating Action Pill */}
          <div className={`pp-canvas-action-pill${pillBelow ? " is-below" : ""}`}>
            <span className="pp-canvas-pill-name">{active.label}</span>
            {active.canSwapRole && (
              <button
                type="button"
                className="pp-pill-act-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  active.onSwapRole?.();
                }}
                title={active.role === "background" ? "Move Over Video" : "Send Behind Video"}
              >
                <ArrowDownUp size={10} />
                <span>{active.role === "background" ? "Over" : "Behind"}</span>
              </button>
            )}
            {active.canCrop && (
              <button
                type="button"
                className="pp-pill-act-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  if (active.kind === "video") onSetCropEditMode?.(true);
                  else setItemCropMode(true);
                }}
                title="Crop this item"
              >
                <Crop size={10} />
                <span>Crop</span>
              </button>
            )}
            {active.onFillCanvas && (
              <button
                type="button"
                className="pp-pill-act-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  active.onFillCanvas?.();
                }}
                title="Fill canvas"
              >
                <Maximize2 size={10} />
              </button>
            )}
            {active.onReset && (
              <button
                type="button"
                className="pp-pill-act-btn"
                onClick={(e) => {
                  e.stopPropagation();
                  active.onReset?.();
                }}
                title="Reset size & position"
              >
                <RotateCcw size={10} />
              </button>
            )}
            {active.onDelete && (
              <button
                type="button"
                className="pp-pill-act-btn is-danger"
                onClick={(e) => {
                  e.stopPropagation();
                  active.onDelete?.();
                }}
                aria-label={`Remove ${active.label}`}
                title="Remove"
              >
                <X size={10} strokeWidth={2.4} />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
