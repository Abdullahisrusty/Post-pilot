// Deterministic $0 offline / 429 fallback planner producing the exact AI Edit Plan schema.

export function buildLocalAutoEditPlan({
  recipeId = "viral-short",
  prompt = "",
  videos = [],
  images = [],
  hasMusic = false,
}) {
  const lower = String(prompt || "").toLowerCase();

  let aspectId = "9:16";
  if (recipeId === "clean-youtube" || /\b16:9\b|youtube|landscape|wide/i.test(lower)) {
    aspectId = "16:9";
  } else if (/\b1:1\b|square/i.test(lower)) {
    aspectId = "1:1";
  } else if (/\b4:5\b/i.test(lower)) {
    aspectId = "4:5";
  }

  const keepFull = /full length|keep all|don't cut|no cuts/i.test(lower);
  let targetSec = 0;
  if (/under 30|30s/i.test(lower)) targetSec = 30;
  else if (/under 60|60s/i.test(lower)) targetSec = 60;
  else if (recipeId === "viral-short") targetSec = 38;
  else if (recipeId === "meme-commentary") targetSec = 45;

  const framingMode = /blur background|blur fit/i.test(lower)
    ? "fit-blur"
    : recipeId === "clean-youtube"
      ? "fit-matte"
      : "fill-center";

  const captionsEnabled = !/no captions|disable captions/i.test(lower);
  let styleId = "shorts-pop";
  if (/minimal captions|clean captions/i.test(lower) || recipeId === "clean-youtube") {
    styleId = "minimal-studio";
  } else if (/karaoke/i.test(lower)) {
    styleId = "karaoke";
  } else if (recipeId === "talking-head") {
    styleId = "editorial";
  } else if (recipeId === "meme-commentary") {
    styleId = "shorts-pill";
  }

  const filterPreset = /cinematic|film|moody/i.test(lower)
    ? "teal_orange"
    : /crisp|sharp/i.test(lower)
      ? "crisp"
      : /warm|kodak/i.test(lower)
        ? "kodak"
        : recipeId === "clean-youtube"
          ? "crisp"
          : "vibrant";

  // Detect requested transition style between clips
  let requestedTransition = recipeId === "clean-youtube" ? "dissolve" : "none";
  if (/blur/i.test(lower) && /transition|fade|between/i.test(lower)) requestedTransition = "blur-dissolve";
  else if (/slide/i.test(lower) && /transition|between/i.test(lower)) requestedTransition = "slide-left";
  else if (/zoom/i.test(lower) && /transition|between/i.test(lower)) requestedTransition = "zoom-in";
  else if (/wipe/i.test(lower)) requestedTransition = "wipe-right";
  else if (/dip.*black|fade.*black/i.test(lower)) requestedTransition = "dip-black";
  else if (/dip.*white|flash/i.test(lower)) requestedTransition = "dip-white";
  else if (/dissolve|crossfade|smooth transition|add transition/i.test(lower)) requestedTransition = "dissolve";

  const muteClipAudio = /\b(mute clip|turn off clip audio|no clip audio|mute video|remove clip audio)\b/i.test(lower);
  const muteMusicAudio = /\b(mute music|turn off music|no music|mute audio track)\b/i.test(lower);
  const wantFadeIn = /\bfade in\b/i.test(lower);
  const wantFadeOut = /\bfade out\b/i.test(lower);

  // Build segments from uploaded videos + slide images
  const segments = [];
  let runningSec = 0;

  for (let i = 0; i < videos.length; i += 1) {
    const v = videos[i];
    const dur = Math.max(0.6, Number(v.durationSec) || 5);
    const pauses = keepFull ? [] : v.pauses || [];

    // Split around pauses longer than 0.6s
    const keptRanges = [];
    let cursor = 0;
    for (const p of pauses) {
      const ps = Math.max(cursor, Number(p.s) || 0);
      const pe = Math.min(dur, Number(p.e) || 0);
      if (ps - cursor >= 0.6) {
        keptRanges.push({ s: cursor, e: ps });
      }
      cursor = Math.max(cursor, pe);
    }
    if (dur - cursor >= 0.6) {
      keptRanges.push({ s: cursor, e: dur });
    }
    if (keptRanges.length === 0) {
      keptRanges.push({ s: 0, e: dur });
    }

    for (let rIdx = 0; rIdx < keptRanges.length; rIdx += 1) {
      const r = keptRanges[rIdx];
      let sliceEnd = r.e;
      if (targetSec > 0 && runningSec >= targetSec) break;
      if (targetSec > 0 && runningSec + (sliceEnd - r.s) > targetSec + 1.5) {
        sliceEnd = Math.max(r.s + 1.2, r.s + (targetSec - runningSec));
      }
      segments.push({
        sourceId: v.id,
        kind: "video",
        startSec: Number(r.s.toFixed(2)),
        endSec: Number(sliceEnd.toFixed(2)),
        speed: recipeId === "meme-commentary" && rIdx === 0 ? 1.05 : 1,
        label: v.label || (i === 0 && rIdx === 0 ? "Hook" : v.name),
        transitionIn:
          segments.length === 0
            ? "none"
            : requestedTransition,
        transitionDurationSec: 0.4,
        imageMotion: "none",
        muteAudio: muteClipAudio,
      });
      runningSec += Math.max(0.5, sliceEnd - r.s);
    }
  }

  // Add images tagged as slides OR all images if no video exists
  const slideImages = images.filter(
    (img) =>
      img.intendedRole === "slide" ||
      videos.length === 0 ||
      (img.intendedRole === "auto" && /slide|b-?roll|photo/i.test(img.label || ""))
  );
  for (const simg of slideImages) {
    segments.push({
      sourceId: simg.id,
      kind: "image",
      startSec: 0,
      endSec: 2.8,
      speed: 1,
      label: simg.label || simg.name,
      transitionIn: segments.length > 0 ? "dissolve" : "none",
      transitionDurationSec: 0.4,
      imageMotion: "zoom-in",
      muteAudio: true,
    });
    runningSec += 2.8;
  }

  const totalDur = Math.max(3, runningSec);

  // Place overlay and background images without overlapping foregrounds
  const imagePlacements = [];
  const bgImages = images.filter((img) => img.intendedRole === "background");
  if (bgImages.length > 0) {
    imagePlacements.push({
      assetId: bgImages[0].id,
      role: "background",
      startSec: 0,
      endSec: Number(totalDur.toFixed(2)),
      xPct: 50,
      yPct: 50,
      scale: 1,
      opacity: 1,
      borderRadius: 0,
      fit: "cover",
    });
  }

  const overlayImages = images.filter(
    (img) => !bgImages.some((b) => b.id === img.id) && !slideImages.some((s) => s.id === img.id)
  );
  let ovCursor = Math.min(1.2, totalDur * 0.15);
  for (let idx = 0; idx < overlayImages.length; idx += 1) {
    const oimg = overlayImages[idx];
    const span = Math.min(3.5, Math.max(1.8, totalDur / Math.max(2, overlayImages.length + 1)));
    const customStart = Number.isFinite(Number(oimg.overlayStartSec)) ? Number(oimg.overlayStartSec) : ovCursor;
    const customEnd = Number.isFinite(Number(oimg.overlayEndSec))
      ? Number(oimg.overlayEndSec)
      : Math.min(totalDur, customStart + span);
    if (customStart >= totalDur - 0.25 && !Number.isFinite(Number(oimg.overlayStartSec))) break;
    const isLogo = /logo|brand|watermark/i.test(`${oimg.label || ""} ${oimg.name || ""}`);
    imagePlacements.push({
      assetId: oimg.id,
      role: oimg.intendedRole === "background" ? "background" : "overlay",
      startSec: Number(Math.max(0, Math.min(totalDur - 0.3, customStart)).toFixed(2)),
      endSec: Number(Math.min(totalDur, Math.max(customStart + 0.5, customEnd)).toFixed(2)),
      xPct: Number.isFinite(Number(oimg.overlayXPct)) ? Number(oimg.overlayXPct) : isLogo ? 80 : 50,
      yPct: Number.isFinite(Number(oimg.overlayYPct)) ? Number(oimg.overlayYPct) : isLogo ? 16 : 30,
      scale: Number.isFinite(Number(oimg.overlayScale)) ? Number(oimg.overlayScale) : isLogo ? 0.45 : 0.85,
      opacity: 1,
      borderRadius: isLogo ? 12 : 8,
      fit: oimg.overlayFit || "contain",
    });
    ovCursor = Math.max(ovCursor, customEnd) + 0.8;
  }

  // Extract explicit quoted text overlay if user prompted e.g. `add text "Subscribe" at 3s`
  const textOverlays = [];
  const textMatch = String(prompt || "").match(/(?:text|title|caption)\s+["']([^"']{1,80})["']/i);
  if (textMatch && textMatch[1]) {
    const atM = String(prompt || "").match(/(?:at|@)\s*(\d+(?:\.\d+)?)\s*s?/i);
    const tStart = atM ? Math.min(Math.max(0, Number(atM[1]) || 0), Math.max(0, totalDur - 1)) : 0.5;
    textOverlays.push({
      text: textMatch[1].trim(),
      startSec: Number(tStart.toFixed(1)),
      endSec: Number(Math.min(totalDur, tStart + 3.0).toFixed(1)),
      style: "bold",
      yPct: 76,
    });
  }

  const stickers = [];
  if (/sticker/i.test(lower) || recipeId === "meme-commentary") {
    stickers.push({
      presetId: recipeId === "meme-commentary" ? "boom" : "fire",
      startSec: 0.4,
      endSec: Number(Math.min(totalDur, 3.0).toFixed(2)),
      xPct: 78,
      yPct: 22,
      scale: 1.0,
    });
  }

  return {
    aspectId,
    framingMode,
    summary: `Built ${aspectId} cut (${Math.round(totalDur)}s) with ${segments.length} timeline piece${segments.length === 1 ? "" : "s"}${imagePlacements.length ? ` and ${imagePlacements.length} image layer${imagePlacements.length === 1 ? "" : "s"}` : ""}.`,
    estimatedDurationSec: Number(totalDur.toFixed(1)),
    segments,
    imagePlacements,
    stickers,
    textOverlays,
    captions: {
      enabled: captionsEnabled,
      styleId,
      position: "bottom",
      wordsPerLine: recipeId === "viral-short" ? 2 : 3,
    },
    filter: {
      presetId: filterPreset,
      brightness: filterPreset === "crisp" ? 105 : 102,
      contrast: filterPreset === "vibrant" || filterPreset === "teal_orange" ? 112 : 104,
      saturate: filterPreset === "vibrant" ? 116 : 106,
    },
    music: {
      useMusic: Boolean(hasMusic) && !muteMusicAudio,
      volume: muteMusicAudio ? 0 : /music low|quiet music|subtle music/i.test(lower) ? 0.22 : 0.3,
      duckUnderSpeech: true,
      duckVolume: 0.24,
      fadeInSec: wantFadeIn ? 1.5 : 0.4,
      fadeOutSec: wantFadeOut ? 2.0 : 1.2,
    },
  };
}
