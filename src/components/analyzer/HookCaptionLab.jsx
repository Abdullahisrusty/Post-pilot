import { Clock, FileText } from "lucide-react";

const SLOW_INTRO_PATTERNS = [
  /^(hey|hi|hello)\s+(guys|everyone|friends|all|y'all|there)\b/i,
  /^(welcome\s+back|in\s+this\s+(video|reel|short)|today\s+(i|we)'?(m|re|\s+will|\s+want\s+to)?\s+(going\s+to|gonna)?)/i,
  /^(so\s+basically|let\s+me\s+tell\s+you|did\s+you\s+know\s+that)\b/i,
];

const IG_FOLD_LIMIT = 125;
const YT_TITLE_LIMIT = 55;
const WORDS_PER_SEC = 2.5;

function analyzeOpeningLine(ideaText) {
  const trimmed = String(ideaText || "").trim();
  if (!trimmed) {
    return {
      firstLine: "",
      wordCount: 0,
      spokenSec: 0,
      slowIntroMatch: null,
    };
  }

  const firstSentence = trimmed.split(/(?<=[.!?\n])\s+/)[0].trim();
  const words = firstSentence.split(/\s+/).filter(Boolean);
  const wordCount = words.length;
  const spokenSec = Number((wordCount / WORDS_PER_SEC).toFixed(1));
  const slowIntroMatch = SLOW_INTRO_PATTERNS.find((re) => re.test(firstSentence)) || null;

  return {
    firstLine: firstSentence,
    wordCount,
    spokenSec,
    slowIntroMatch,
  };
}

/**
 * Real-time spoken hook timing meter and Instagram/YouTube caption fold inspector.
 */
export default function HookCaptionLab({ idea, caption, onCaptionChange, disabled }) {
  const hookStats = analyzeOpeningLine(idea);
  const trimmedCaption = caption.trim();
  const hashtagMatches = trimmedCaption.match(/#[\w\u0900-\u097F]+/g) || [];
  const overIgFold = caption.length > IG_FOLD_LIMIT;
  const overYtTitle = caption.length > YT_TITLE_LIMIT;

  const hookFitsWindow = hookStats.wordCount > 0 && hookStats.spokenSec <= 3.0;
  const hookBorderline = hookStats.spokenSec > 3.0 && hookStats.spokenSec <= 4.5;

  return (
    <div className="pp-lab-drawer" aria-label="Hook timing and caption fold lab">
      <p className="pp-lab-explainer">
        Viewers decide in <strong>3 seconds</strong> whether to keep watching, and Instagram hides
        captions after <strong>125 letters</strong>. Use this box to check both before posting.
      </p>

      {/* Spoken Hook Timing Meter */}
      <div className="pp-lab-section">
        <div className="pp-lab-header">
          <span className="pp-lab-title">
            <Clock size={12} aria-hidden="true" />
            <span>3-Second Spoken Hook Clock</span>
          </span>
          {hookStats.wordCount > 0 ? (
            <span
              className={`pp-lab-pill ${
                hookFitsWindow ? "is-ok" : hookBorderline ? "is-warn" : "is-danger"
              }`}
            >
              {hookStats.wordCount} words · ~{hookStats.spokenSec}s spoken
            </span>
          ) : (
            <span className="pp-lab-pill is-muted">Type your opening line above</span>
          )}
        </div>

        {hookStats.wordCount > 0 && (
          <p className="pp-lab-note">
            {hookStats.slowIntroMatch ? (
              <span className="pp-lab-warn-text">
                Slow opening detected in line 1 — skip greetings like &ldquo;Hey guys&rdquo; and
                start straight with the main point.
              </span>
            ) : hookFitsWindow ? (
              "Good! Your opening sentence takes under 3 seconds to say out loud, so viewers won't scroll away."
            ) : (
              "Takes over 3 seconds to speak — shorten line 1 to 7 words or fewer so viewers don't swipe past."
            )}
          </p>
        )}
      </div>

      {/* Caption & Platform Fold Preview */}
      <div className="pp-lab-section">
        <div className="pp-lab-header">
          <label htmlFor="pp-caption-draft" className="pp-lab-title">
            <FileText size={12} aria-hidden="true" />
            <span>Caption / Shorts Title Draft</span>
            <span className="pp-optional-badge">included in analysis</span>
          </label>
          <span className="pp-lab-counters">
            <span className={overYtTitle ? "is-warn" : ""}>
              YouTube {caption.length}/{YT_TITLE_LIMIT}
            </span>
            <span aria-hidden="true">·</span>
            <span className={overIgFold ? "is-warn" : ""}>
              Instagram {caption.length}/{IG_FOLD_LIMIT}
            </span>
            {hashtagMatches.length > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className={hashtagMatches.length > 6 ? "is-warn" : ""}>
                  {hashtagMatches.length} tags
                </span>
              </>
            )}
          </span>
        </div>

        <input
          id="pp-caption-draft"
          type="text"
          className="pp-input"
          value={caption}
          onChange={(e) => onCaptionChange(e.target.value)}
          disabled={disabled}
          placeholder="Draft your IG caption hook or YT Shorts title (checked for fold cut-off & SEO)..."
        />

        {trimmedCaption && (
          <div className="pp-fold-preview">
            <span className="pp-fold-label">IG feed fold:</span>
            <span className="pp-fold-text">
              {overIgFold ? (
                <>
                  {caption.slice(0, IG_FOLD_LIMIT)}
                  <span className="pp-fold-cutoff">...more</span>
                </>
              ) : (
                caption
              )}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
