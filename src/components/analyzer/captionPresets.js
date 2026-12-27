export const CAPTION_PRESETS = [
  {
    id: "shorts-pop",
    label: "Shorts Pop",
    desc: "Bold uppercase + yellow bounce",
    fontCss: '"Montserrat", "Plus Jakarta Sans", "Inter", system-ui, sans-serif',
    fontWeight: 900,
    defaultWordsPerLine: 3,
    defaultMaxChars: 20,
    defaultUppercase: true,
    defaultHighlightColor: "#FACC15",
    previewBg: "#111827",
    previewText: "#FFFFFF",
    previewAccent: "#FACC15",
  },
  {
    id: "shorts-pill",
    label: "Highlight Pill",
    desc: "Solid pill on active word",
    fontCss: '"Montserrat", "Plus Jakarta Sans", "Inter", system-ui, sans-serif',
    fontWeight: 800,
    defaultWordsPerLine: 3,
    defaultMaxChars: 20,
    defaultUppercase: true,
    defaultHighlightColor: "#22C55E",
    previewBg: "#18181B",
    previewText: "#FFFFFF",
    previewAccent: "#22C55E",
  },
  {
    id: "karaoke",
    label: "Karaoke Flow",
    desc: "55% dim -> 100% glow snap",
    fontCss: '"Plus Jakarta Sans", "Inter", system-ui, sans-serif',
    fontWeight: 800,
    defaultWordsPerLine: 4,
    defaultMaxChars: 26,
    defaultUppercase: false,
    defaultHighlightColor: "#22D3EE",
    previewBg: "#0F172A",
    previewText: "#FFFFFF",
    previewAccent: "#22D3EE",
  },
  {
    id: "single-punch",
    label: "1-Word Impact",
    desc: "Fast 1-2 word center punch",
    fontCss: '"Oswald", "Montserrat", Impact, sans-serif',
    fontWeight: 700,
    defaultWordsPerLine: 1,
    defaultMaxChars: 14,
    defaultUppercase: true,
    defaultHighlightColor: "#FACC15",
    previewBg: "#09090B",
    previewText: "#FACC15",
    previewAccent: "#FFFFFF",
  },
  {
    id: "minimal-studio",
    label: "Minimal Studio",
    desc: "Frosted charcoal pill + crisp text",
    fontCss: '"Inter", "Plus Jakarta Sans", system-ui, sans-serif',
    fontWeight: 700,
    defaultWordsPerLine: 4,
    defaultMaxChars: 26,
    defaultUppercase: false,
    defaultHighlightColor: "#FFFFFF",
    previewBg: "rgba(18, 22, 30, 0.84)",
    previewText: "#F4F2EC",
    previewAccent: "#FACC15",
  },
  {
    id: "editorial",
    label: "Clean Editorial",
    desc: "Lower-third clean storytelling",
    fontCss: '"Plus Jakarta Sans", "Inter", system-ui, sans-serif',
    fontWeight: 600,
    defaultWordsPerLine: 5,
    defaultMaxChars: 34,
    defaultUppercase: false,
    defaultHighlightColor: "#F4F2EC",
    previewBg: "#1E293B",
    previewText: "#F8FAFC",
    previewAccent: "#94A3B8",
  },
];

export const CAPTION_ACCENT_COLORS = [
  { id: "yellow", label: "Shorts Yellow", hex: "#FACC15" },
  { id: "green", label: "Vibrant Green", hex: "#22C55E" },
  { id: "red", label: "Creator Red", hex: "#EF4444" },
  { id: "cyan", label: "Electric Cyan", hex: "#22D3EE" },
  { id: "white", label: "Pure White", hex: "#FFFFFF" },
];

export const CAPTION_POSITIONS = [
  { id: "shorts-safe", label: "Shorts Safe", yFrac: 0.73 },
  { id: "center", label: "Center", yFrac: 0.5 },
  { id: "top", label: "Top", yFrac: 0.18 },
];

export const DEFAULT_AUTO_CAPTIONS_CONFIG = {
  enabled: false,
  styleId: "shorts-pop",
  position: "shorts-safe",
  highlightColor: "#FACC15",
  fontSizeScale: 1,
  wordsPerLine: 3,
  uppercase: true,
};

export function getCaptionPreset(styleId) {
  return CAPTION_PRESETS.find((p) => p.id === styleId) || CAPTION_PRESETS[0];
}

/**
 * Normalizes word tokens so caption renderers always display clean spaces rather
 * than filename dashes, underscores, middle dots, or non-breaking characters.
 */
export function normalizeCaptionTokenText(rawText) {
  let s = String(rawText || "")
    .replace(/[\u00A0\u200B-\u200D\uFEFF]/g, " ")
    .replace(/[·•]+/g, " ")
    .replace(/_+/g, " ")
    .trim();
  // Split slug-style hyphen chains (e.g. "Avengers:-Doomsday-dekh-ke-sabko") into spaced words
  if (/^[^\s-]+(-[^\s-]+){2,}$/.test(s) || /[:;,]-/.test(s)) {
    s = s.replace(/-+/g, " ");
  }
  return s.replace(/\s+/g, " ").trim();
}

export function cleanCaptionWordsList(words) {
  const out = [];
  const rawList = Array.isArray(words) ? words : [];
  for (let idx = 0; idx < rawList.length; idx++) {
    const w = rawList[idx];
    if (!w || w.deleted) continue;
    const cleaned = normalizeCaptionTokenText(w.word);
    if (!cleaned || /^[-–—.]+$/.test(cleaned)) continue;

    const start = Number(w.start ?? w.startSec ?? 0);
    const safeStart = Number.isFinite(start) ? Math.max(0, start) : 0;
    const rawEnd = Number(w.end ?? w.endSec ?? safeStart + 0.25);
    const safeEnd = Number.isFinite(rawEnd) ? Math.max(safeStart + 0.08, rawEnd) : safeStart + 0.25;

    const parts = cleaned.split(/\s+/).filter((p) => p && !/^[-–—]+$/.test(p));
    if (parts.length <= 1) {
      out.push({
        id: w.id || `cw-${idx}`,
        word: parts[0] || cleaned,
        start: safeStart,
        end: safeEnd,
      });
    } else {
      const step = (safeEnd - safeStart) / parts.length;
      for (let pIdx = 0; pIdx < parts.length; pIdx++) {
        const ps = Number((safeStart + pIdx * step).toFixed(2));
        const pe = Number(Math.max(ps + 0.08, safeStart + (pIdx + 1) * step).toFixed(2));
        out.push({
          id: `${w.id || `cw-${idx}`}-${pIdx}`,
          word: parts[pIdx],
          start: ps,
          end: pe,
        });
      }
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

/**
 * Groups word-level timestamps into short, punchy caption chunks, breaking naturally on
 * pauses (> maxGapSec), sentence punctuation, word count, or character width limits.
 */
export function buildCaptionChunks(
  words,
  { maxWordsPerLine = 3, maxCharsPerLine = 22, maxGapSec = 0.45 } = {}
) {
  const safeWords = cleanCaptionWordsList(words);

  if (safeWords.length === 0) return [];

  const wordCap = Math.max(1, Math.min(8, Number(maxWordsPerLine) || 3));
  const charCap = Math.max(10, Number(maxCharsPerLine) || 22);
  const gapCap = Math.max(0.18, Number(maxGapSec) || 0.45);

  const chunks = [];
  let bucket = [];
  let charCount = 0;

  const flush = () => {
    if (bucket.length === 0) return;
    const first = bucket[0];
    const last = bucket[bucket.length - 1];
    chunks.push({
      id: `chunk-${chunks.length}-${first.id}`,
      start: first.start,
      end: Math.max(first.start + 0.2, last.end),
      text: bucket.map((w) => w.word).join(" "),
      words: bucket,
    });
    bucket = [];
    charCount = 0;
  };

  for (let i = 0; i < safeWords.length; i++) {
    const w = safeWords[i];
    const prev = bucket[bucket.length - 1];

    if (prev) {
      const gap = w.start - prev.end;
      const endsSentence = /[.!?]$/.test(prev.word);
      const nextCharCount = charCount + 1 + w.word.length;
      if (
        bucket.length >= wordCap ||
        nextCharCount > charCap ||
        gap > gapCap ||
        endsSentence
      ) {
        flush();
      }
    }

    bucket.push(w);
    charCount = bucket.length === 1 ? w.word.length : charCount + 1 + w.word.length;
  }

  flush();
  return chunks;
}

/**
 * Slices a master video word list to [startSec, endSec] with timestamps offset to clip start (0s).
 */
export function sliceWordsForRange(words, startSec = 0, endSec = Infinity) {
  const s = Math.max(0, Number(startSec) || 0);
  const e = Number.isFinite(endSec) ? Math.max(s, endSec) : Infinity;

  return (Array.isArray(words) ? words : [])
    .filter((w) => {
      if (!w || w.deleted) return false;
      const ws = Number(w.start ?? w.startSec ?? 0);
      const we = Number(w.end ?? w.endSec ?? ws + 0.25);
      const mid = (ws + we) / 2;
      return mid >= s - 0.05 && mid <= e + 0.05;
    })
    .map((w, idx) => {
      const ws = Number(w.start ?? w.startSec ?? 0);
      const we = Number(w.end ?? w.endSec ?? ws + 0.25);
      const relStart = Number(Math.max(0, ws - s).toFixed(2));
      const relEnd = Number(Math.max(relStart + 0.08, we - s).toFixed(2));
      return {
        id: w.id || `sw-${idx}`,
        word: String(w.word || "").trim(),
        start: relStart,
        end: relEnd,
        startSec: relStart,
        endSec: relEnd,
        deleted: false,
      };
    })
    .filter((w) => w.word);
}
