/**
 * Generates a lightweight 8-second procedural 9:16 monochrome GritReach motion card
 * in the browser (Canvas + Web Audio + MediaRecorder) with zero external assets.
 */
export async function generateSampleClipFile({ durationSec = 8 } = {}) {
  if (typeof document === "undefined" || typeof MediaRecorder === "undefined") {
    throw new Error("Sample clip generation is not supported in this browser.");
  }

  const width = 720;
  const height = 1280;
  const fps = 30;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable.");
  }

  const mimeCandidates = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
    "video/mp4",
  ];
  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || "";

  const canvasStream = canvas.captureStream(fps);
  let audioCtx = null;
  let combinedStream = canvasStream;

  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
      const dest = audioCtx.createMediaStreamDestination();
      const now = audioCtx.currentTime;

      // Subtle low-volume minimalist beat pulse at 0s, 2s, 4s, 6s
      const pulseTimes = [0.1, 2.0, 4.0, 6.0];
      for (let i = 0; i < pulseTimes.length; i += 1) {
        const t = now + pulseTimes[i];
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(i % 2 === 0 ? 220 : 277.18, t);
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.08, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(t);
        osc.stop(t + 0.4);
      }

      const audioTracks = dest.stream.getAudioTracks();
      if (audioTracks.length > 0) {
        combinedStream = new MediaStream([...canvasStream.getVideoTracks(), ...audioTracks]);
      }
    }
  } catch {
    // Proceed with video-only stream if Web Audio is restricted
  }

  const chunks = [];
  const recorder = mimeType
    ? new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond: 1_800_000 })
    : new MediaRecorder(combinedStream);

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const stoppedPromise = new Promise((resolve, reject) => {
    recorder.onstop = resolve;
    recorder.onerror = (ev) => reject(ev?.error || new Error("MediaRecorder failed."));
  });

  const drawFrame = (elapsedSec) => {
    const progress = Math.max(0, Math.min(1, elapsedSec / durationSec));
    const beatIndex = Math.min(3, Math.floor(elapsedSec / 2));
    const beatTitles = [
      "HOOK IN 2 SECONDS",
      "TRIM & CUT SILENCES",
      "ADD WORD CAPTIONS",
      "EXPORT CLEAN 1080P",
    ];
    const beatSubs = [
      "01 · Sample timeline ready to edit",
      "02 · Split, speed up, or apply filters",
      "03 · Style punchy vertical subtitles",
      "04 · Zero watermarks on Free plan",
    ];

    // Minimalist dark charcoal -> off-black background
    ctx.fillStyle = "#111317";
    ctx.fillRect(0, 0, width, height);

    // Subtle editorial grid lines
    ctx.strokeStyle = "rgba(244, 242, 236, 0.06)";
    ctx.lineWidth = 1;
    for (let x = 90; x < width; x += 180) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 160; y < height; y += 220) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Animated focal ring
    const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * Math.PI);
    ctx.strokeStyle = `rgba(244, 242, 236, ${0.14 + pulse * 0.14})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(width / 2, height / 2 - 40, 145 + pulse * 14, 0, Math.PI * 2);
    ctx.stroke();

    // Top badge
    ctx.fillStyle = "rgba(244, 242, 236, 0.1)";
    ctx.fillRect(width / 2 - 120, 120, 240, 38);
    ctx.fillStyle = "#F4F2EC";
    ctx.font = "600 18px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("GRITREACH SAMPLE", width / 2, 145);

    // Main kinetic title
    ctx.fillStyle = "#F4F2EC";
    ctx.font = "700 44px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(beatTitles[beatIndex], width / 2, height / 2 - 36);

    // Subtitle
    ctx.fillStyle = "rgba(244, 242, 236, 0.72)";
    ctx.font = "500 22px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText(beatSubs[beatIndex], width / 2, height / 2 + 16);

    // Timecode readout
    ctx.fillStyle = "rgba(244, 242, 236, 0.85)";
    ctx.font = "600 24px ui-monospace, monospace";
    ctx.fillText(`${elapsedSec.toFixed(1)}s / ${durationSec.toFixed(1)}s`, width / 2, height - 180);

    // Bottom progress bar
    const barW = width - 160;
    const barX = 80;
    const barY = height - 130;
    ctx.fillStyle = "rgba(244, 242, 236, 0.16)";
    ctx.fillRect(barX, barY, barW, 8);
    ctx.fillStyle = "#F4F2EC";
    ctx.fillRect(barX, barY, barW * progress, 8);
  };

  drawFrame(0);
  recorder.start(250);

  const startMs = performance.now();
  await new Promise((resolve) => {
    const tick = () => {
      const elapsedSec = (performance.now() - startMs) / 1000;
      if (elapsedSec >= durationSec) {
        drawFrame(durationSec);
        resolve();
        return;
      }
      drawFrame(elapsedSec);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  if (recorder.state !== "inactive") {
    recorder.stop();
  }
  await stoppedPromise;

  if (audioCtx) {
    audioCtx.close().catch(() => {});
  }
  combinedStream.getTracks().forEach((t) => t.stop());

  const finalType = mimeType.includes("mp4") ? "video/mp4" : "video/webm";
  const ext = finalType === "video/mp4" ? "mp4" : "webm";
  const blob = new Blob(chunks, { type: finalType });
  return new File([blob], `gritreach-sample-8s.${ext}`, { type: finalType });
}
