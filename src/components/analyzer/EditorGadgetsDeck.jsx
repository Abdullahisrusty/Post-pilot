import { useRef, useState } from "react";
import { Disc3, Music2, Upload } from "lucide-react";
import {
  BEAT_CD_DISCS,
  playCdTrayServo,
  renderBeatDiscToFile,
} from "./sfxSynthesizer.js";

/**
 * Clean Studio Hardware Motorized CD-ROM Music Tray:
 * Ejecting or pulling the tray slides out the disc platter, lets you load synthesized
 * Beat CDs or drop an MP3/WAV file, and jumps to the Music & Audio mixer.
 */
export default function EditorGadgetsDeck({
  playing,
  hasMusic,
  musicName = "",
  onOpenMusicWindow,
  onLoadMusicFile,
  onRequestUploadMusic,
}) {
  const [trayOpen, setTrayOpen] = useState(true);
  const [trayPullPx, setTrayPullPx] = useState(0);
  const [activeDiscId, setActiveDiscId] = useState("synthwave");
  const [loadingDisc, setLoadingDisc] = useState("");

  const trayDragRef = useRef({ active: false, startY: 0, moved: false });

  function toggleTray(forceOpen) {
    const next = typeof forceOpen === "boolean" ? forceOpen : !trayOpen;
    playCdTrayServo(next);
    setTrayOpen(next);
    if (next) {
      onOpenMusicWindow?.();
    }
  }

  function handleTrayPointerDown(e) {
    trayDragRef.current = { active: true, startY: e.clientY, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  }

  function handleTrayPointerMove(e) {
    const st = trayDragRef.current;
    if (!st.active) return;
    const dy = e.clientY - st.startY;
    if (Math.abs(dy) > 6) st.moved = true;
    setTrayPullPx(Math.max(-16, Math.min(36, dy)));
    if (!trayOpen && dy >= 22) {
      st.active = false;
      setTrayPullPx(0);
      toggleTray(true);
    } else if (trayOpen && dy <= -22) {
      st.active = false;
      setTrayPullPx(0);
      toggleTray(false);
    }
  }

  function handleTrayPointerUp() {
    trayDragRef.current.active = false;
    setTrayPullPx(0);
  }

  async function handleInsertDisc(disc) {
    setLoadingDisc(disc.id);
    setActiveDiscId(disc.id);
    try {
      const wavFile = await renderBeatDiscToFile(disc.id);
      onLoadMusicFile?.(wavFile);
      onOpenMusicWindow?.();
    } finally {
      setLoadingDisc("");
    }
  }

  return (
    <div className="pp-gadgets-deck">
      <section className="pp-gadget-box">
        <div className="pp-gadget-head">
          <span className="pp-gadget-kicker">
            <Disc3 size={13} strokeWidth={1.5} /> CD-ROM · MUSIC TRAY
          </span>
          <button
            type="button"
            className={`pp-cd-eject-btn${trayOpen ? " is-open" : ""}`}
            onClick={() => toggleTray()}
            title="Eject or close CD tray — opens the Music & Audio mixer"
          >
            {trayOpen ? "CLOSE ▲" : "EJECT ⏏"}
          </button>
        </div>

        <div
          className={`pp-cd-drive-slot${trayOpen ? " is-ejected" : ""}`}
          onPointerDown={handleTrayPointerDown}
          onPointerMove={handleTrayPointerMove}
          onPointerUp={handleTrayPointerUp}
          onClick={() => {
            if (!trayDragRef.current.moved) toggleTray();
          }}
          title="Pull tray down or click to eject CD & jump to Music mixer"
        >
          <div className="pp-cd-drive-led" aria-hidden="true" />
          <span className="pp-cd-drive-label">
            {hasMusic ? `LOADED: ${musicName || "AUDIO DISC"}` : "PULL TRAY FOR MUSIC →"}
          </span>
        </div>

        {trayOpen && (
          <div
            className="pp-cd-tray-platter"
            style={{ transform: `translateY(${Math.max(0, trayPullPx * 0.4)}px)` }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const f = e.dataTransfer?.files?.[0];
              if (f && f.type?.startsWith("audio/")) {
                onLoadMusicFile?.(f);
                onOpenMusicWindow?.();
              }
            }}
          >
            <div className={`pp-cd-disc${playing && hasMusic ? " is-spinning" : ""}`}>
              <div className="pp-cd-disc-sheen" />
              <div className="pp-cd-spindle" />
            </div>

            <div className="pp-cd-mini-rack">
              {BEAT_CD_DISCS.map((disc) => (
                <button
                  key={disc.id}
                  type="button"
                  className={`pp-mini-disc-btn${activeDiscId === disc.id && hasMusic ? " is-loaded" : ""}`}
                  onClick={() => handleInsertDisc(disc)}
                  disabled={Boolean(loadingDisc)}
                  title={`Load synthesized ${disc.title} (${disc.bpm} BPM) onto Audio track`}
                >
                  <span
                    className="pp-mini-disc-dot"
                    style={{ background: disc.tint }}
                    aria-hidden="true"
                  />
                  <span>{loadingDisc === disc.id ? "Loading..." : disc.title}</span>
                </button>
              ))}
            </div>

            <div className="pp-cd-tray-actions">
              <button
                type="button"
                className="pp-btn-ghost pp-btn-xs"
                onClick={onRequestUploadMusic}
              >
                <Upload size={12} strokeWidth={1.5} />
                <span>Load MP3 / WAV</span>
              </button>
              <button
                type="button"
                className="pp-btn-primary pp-btn-xs"
                onClick={onOpenMusicWindow}
              >
                <Music2 size={12} strokeWidth={1.5} />
                <span>Audio Mixer →</span>
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
