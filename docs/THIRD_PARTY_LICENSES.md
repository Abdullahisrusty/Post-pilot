# GritReach Third-Party License & IP Audit

Last audited: 2026-12-28

Every dependency, font, icon pack, synthesized audio generator, and SVG visual bundled with **GritReach** is commercially licensed and verified below.

---

## 1. Runtime & Build Packages (`package.json`)

### Production Dependencies
| Package | Version | License | Commercial Use | Notes |
| --- | --- | --- | --- | --- |
| `react` | `^19.2.7` | MIT | Permitted | Attribution retained in `node_modules` |
| `react-dom` | `^19.2.7` | MIT | Permitted | Attribution retained in `node_modules` |
| `react-router-dom` | `^7.18.1` | MIT | Permitted | Client routing & URL history |
| `motion` | `^15.0.3` | MIT | Permitted | Framer Motion UI transitions |
| `lucide-react` | `^1.23.0` | ISC | Permitted | UI icons (attribution-free permissive) |
| `mp4-muxer` | `^5.2.2` | MIT | Permitted | Browser-native MP4 container muxing |
| `gifenc` | `^1.0.3` | MIT | Permitted | Browser-native GIF encoding |
| `tailwindcss` | `^4.3.5` | MIT | Permitted | Utility CSS |
| `@tailwindcss/vite` | `^4.3.5` | MIT | Permitted | Tailwind CSS Vite plugin |

### Development Dependencies
| Package | Version | License | Commercial Use | Notes |
| --- | --- | --- | --- | --- |
| `@types/react` | `^19.2.17` | MIT | Permitted | TypeScript definitions |
| `@types/react-dom` | `^19.2.3` | MIT | Permitted | TypeScript definitions |
| `@vitejs/plugin-react` | `^6.0.3` | MIT | Permitted | Build plugin |
| `vite` | `^8.1.1` | MIT | Permitted | Bundler (dev only) |
| `oxlint` | `^1.71.0` | MIT | Permitted | Linter (dev only) |

**License Risk Verdict:** **Zero GPL / AGPL / SSPL / non-commercial dependencies** present in runtime or build chains.

---

## 2. Fonts (`index.html` via Google Fonts)
| Font Family | License | Commercial Use |
| --- | --- | --- |
| `Inter` | SIL Open Font License 1.1 (OFL-1.1) | Permitted (including commercial web & video captions) |
| `Plus Jakarta Sans` | SIL OFL-1.1 | Permitted |
| `JetBrains Mono` | SIL OFL-1.1 | Permitted |
| `Montserrat` | SIL OFL-1.1 | Permitted |
| `Oswald` | SIL OFL-1.1 | Permitted |
| `Antonio` | SIL OFL-1.1 | Permitted |

*All bundled web fonts carry SIL OFL-1.1.*

---

## 3. Audio & Built-In Music Beats (`src/components/analyzer/sfxSynthesizer.js`)
- All 4 built-in beats (`Vice Neon Synth`, `Dusty Lo-Fi Tape`, `808 Creator Pulse`, `Dark Docu Tension`) and all 8 Creator SFX pads (`Sub Boom`, `Whip Whoosh`, `Vinyl Scratch`, `Cash Ding`, `Cyber Glitch`, `Slate Clap`, `Tension Riser`, `Tape Stop`) are **100% procedurally synthesized in-browser via the Web Audio API (`OfflineAudioContext` oscillators, filtered noise, and envelopes)**.
- Zero external stock MP3s, zero third-party copyrighted audio loops, zero attribution traps.

---

## 4. Brand Marks, Stickers & Visual Assets
- **GritReach Beveled `GR` Monogram & `public/favicon.svg`:** Original monochrome vector geometry authored in-repo (`src/components/ui/BrandLogo.tsx`).
- **Quick Vector Stickers (`AiAutoEditPanel.jsx` / `MONO_STICKERS`):** Custom minimalist monochrome geometric `<svg>` paths (`Spark`, `Bolt`, `Arrow`, `Check`, `Star`, `Focus`) rendered locally to PNG.
- **Icons:** `lucide-react` (ISC License) exclusively — zero copied DaVinci, Blackmagic, Fairlight, Meta, or third-party proprietary trade-dress icons.
- **Landing Mountain Photo (`public/assets/hero-mountains*.webp`):** User-supplied photography staged directly under `public/assets/`. Ensure commercial licensing/ownership of user-supplied landing photography is retained before public commercial launch.
