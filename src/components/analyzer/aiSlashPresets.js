import {
  Clock,
  Flame,
  Gauge,
  Image as ImageIcon,
  Scissors,
  Subtitles,
  Volume2,
  Wand2,
} from "lucide-react";

export const SLASH_COMMANDS = [
  {
    cmd: "/time",
    label: "Edit or lock a timestamp",
    hint: "Change or keep untouched at 0:XX",
    icon: Clock,
  },
  {
    cmd: "/transitions",
    label: "Transitions",
    hint: "Live preview on mountain canvas",
    icon: Scissors,
  },
  {
    cmd: "/effects",
    label: "Effects & Color Looks",
    hint: "Live filter & motion preview",
    icon: Wand2,
  },
  {
    cmd: "/hook",
    label: "3s Opening Hook",
    hint: "Punchy title + zoom in first 3s",
    icon: Flame,
  },
  {
    cmd: "/captions",
    label: "Word-level Captions",
    hint: "Style & position for Shorts/Reels",
    icon: Subtitles,
  },
  {
    cmd: "/audio",
    label: "Audio & Fade Mixer",
    hint: "Mute clip, fade in/out, duck music",
    icon: Volume2,
  },
  {
    cmd: "/pacing",
    label: "Pacing & Silence Cuts",
    hint: "Remove quiet pauses, speed & length",
    icon: Gauge,
  },
  {
    cmd: "/broll",
    label: "Place Images / B-Roll",
    hint: "Spread attached images over timeline",
    icon: ImageIcon,
  },
];

export const TRANSITION_PRESETS = [
  { id: "crossfade", label: "Crossfade", duration: 0.5, desc: "Smooth opacity blend" },
  { id: "slide-left", label: "Whip Slide", duration: 0.4, desc: "Fast lateral push" },
  { id: "zoom-in", label: "Zoom Push", duration: 0.45, desc: "Punchy scale-in cut" },
  { id: "blur-dissolve", label: "Soft Blur Fade", duration: 0.55, desc: "Dreamy focus dissolve" },
  { id: "dip-black", label: "Dip to Black", duration: 0.6, desc: "Cinematic fade through black" },
  { id: "flash", label: "Light Flash", duration: 0.3, desc: "Crisp white flash cut" },
  { id: "none", label: "Hard Cut", duration: 0.0, desc: "Instant clean cut" },
];

export const EFFECT_PRESETS = [
  {
    id: "none",
    label: "Clean Original",
    filterPreset: "original",
    filter: "none",
    motion: "",
    desc: "Natural untouched footage",
  },
  {
    id: "warm-film",
    label: "Warm Film",
    filterPreset: "warm",
    filter: "contrast(1.06) saturate(1.14) sepia(0.14) brightness(1.02)",
    motion: "",
    desc: "Subtle warm cinema tone",
  },
  {
    id: "crisp-studio",
    label: "Crisp Studio",
    filterPreset: "vivid",
    filter: "contrast(1.14) saturate(1.08) brightness(1.03)",
    motion: "",
    desc: "Sharp modern clarity",
  },
  {
    id: "matte-noir",
    label: "Matte Noir",
    filterPreset: "bw",
    filter: "grayscale(0.95) contrast(1.18) brightness(0.96)",
    motion: "",
    desc: "High-contrast monochrome",
  },
  {
    id: "golden-hour",
    label: "Golden Hour",
    filterPreset: "warm",
    filter: "sepia(0.24) saturate(1.28) contrast(1.05) brightness(1.04)",
    motion: "",
    desc: "Warm sunset highlights",
  },
  {
    id: "slow-zoom",
    label: "Slow Zoom In",
    filterPreset: "original",
    filter: "contrast(1.04)",
    motion: "is-zoom-slow",
    desc: "Gentle 1.0x → 1.12x push-in",
  },
  {
    id: "punch-in",
    label: "Beat Punch-In",
    filterPreset: "vivid",
    filter: "contrast(1.08) saturate(1.06)",
    motion: "is-punch-in",
    desc: "Dynamic 1.16x emphasis cut",
  },
  {
    id: "soft-vignette",
    label: "Soft Vignette",
    filterPreset: "cinematic",
    filter: "contrast(1.06) brightness(0.98)",
    motion: "is-vignette",
    desc: "Subtle edge focus darkening",
  },
];

export const CAPTION_STYLE_OPTIONS = [
  { id: "hormozi", label: "Bold Pop", sample: "STOP SCROLLING" },
  { id: "clean", label: "Clean White", sample: "Keep it simple" },
  { id: "karaoke", label: "Word Highlight", sample: "Watch this part" },
  { id: "minimal-box", label: "Minimal Pill", sample: "Key takeaway" },
  { id: "off", label: "Off", sample: "No captions" },
];

export const HOOK_TEMPLATES = [
  "Wait until the end",
  "Stop doing this mistake",
  "Nobody talks about this",
  "3 things I wish I knew",
];

export const SMART_EDIT_RECIPES = [
  {
    id: "viral-cut",
    label: "Cut pauses + captions",
    prompt:
      "Cut quiet pauses tightly, keep the best high-energy lines, add bold word-level Shorts captions, and use fast clean cuts.",
  },
  {
    id: "hook-pace",
    label: "3s hook + fast pace",
    prompt:
      "Open with a punchy 3-second hook title and zoom-in, tighten pacing to 1.1x, and apply Whip Slide transitions between clips.",
  },
  {
    id: "warm-polish",
    label: "Warm film + fade audio",
    prompt:
      "Apply Warm Film color look, smooth Crossfade transitions, fade audio in/out cleanly, and duck background music under voice.",
  },
  {
    id: "clean-yt",
    label: "Clean YouTube polish",
    prompt:
      "Keep natural pacing in 16:9, remove awkward pauses, add clean minimal captions for key moments, and keep audio crisp.",
  },
];
