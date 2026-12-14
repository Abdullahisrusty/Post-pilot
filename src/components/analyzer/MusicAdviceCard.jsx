import { useEffect, useRef, useState } from "react";
import { Check, Copy, Info, Music } from "lucide-react";
import ResultCard from "./ResultCard.jsx";

/**
 * Displays music mood direction, copyable Instagram audio search terms, and commercial-library note.
 */
export default function MusicAdviceCard({ mood, searchWords }) {
  const [copiedTerm, setCopiedTerm] = useState("");
  const timerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  async function handleCopy(term) {
    if (!navigator.clipboard?.writeText) return;
    try {
      await navigator.clipboard.writeText(term);
      setCopiedTerm(term);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopiedTerm(""), 1600);
    } catch {
      // Clipboard access can be denied in restricted contexts; ignore silently.
    }
  }

  const terms = Array.isArray(searchWords) ? searchWords.filter(Boolean) : [];

  return (
    <ResultCard icon={Music} title="Music & Audio">
      <p className="pp-body-text">{mood || "—"}</p>

      {terms.length > 0 && (
        <div className="pp-subblock">
          <div className="pp-subblock-label">
            <span>Instagram audio search terms</span>
            <span>Click to copy</span>
          </div>
          <div className="pp-chips">
            {terms.map((term) => {
              const isCopied = copiedTerm === term;
              return (
                <button
                  key={term}
                  type="button"
                  className={`pp-chip-copy${isCopied ? " is-copied" : ""}`}
                  onClick={() => handleCopy(term)}
                  title={`Copy "${term}"`}
                >
                  <span>{term}</span>
                  {isCopied ? (
                    <Check size={12} aria-hidden="true" />
                  ) : (
                    <Copy size={12} aria-hidden="true" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="pp-callout-note">
        <Info size={14} aria-hidden="true" />
        <span>
          Using a business account? Choose from Instagram&apos;s commercial music library, as many
          trending tracks aren&apos;t cleared for business use.
        </span>
      </div>
    </ResultCard>
  );
}
