import { useEffect, useState } from "react";
import { AlertCircle, Check } from "lucide-react";
import ResultCard from "./ResultCard.jsx";

const DIMENSION_PREFIX_RE = /^(hook|format|length|caption)\s*[:\-–]\s*(.+)$/i;

function parseMissingEntry(entry) {
  const text = String(entry || "").trim();
  const match = text.match(DIMENSION_PREFIX_RE);
  if (match) {
    return { tag: match[1], body: match[2].trim() };
  }
  return { tag: null, body: text };
}

/**
 * Displays actionable gaps across hook, format, length, and caption as an interactive checklist.
 */
export default function MissingDiagnosisCard({ items }) {
  const entries = Array.isArray(items) ? items.filter(Boolean) : [];
  const [checkedMap, setCheckedMap] = useState({});

  useEffect(() => {
    setCheckedMap({});
  }, [items]);

  const addressedCount = entries.reduce(
    (acc, _, idx) => (checkedMap[idx] ? acc + 1 : acc),
    0
  );

  function toggleItem(idx) {
    setCheckedMap((prev) => ({ ...prev, [idx]: !prev[idx] }));
  }

  return (
    <ResultCard
      icon={AlertCircle}
      title="What's Missing"
      subtitle={
        entries.length > 0
          ? `${addressedCount}/${entries.length} addressed · Hook, format, length & caption`
          : "Hook, format, length & caption"
      }
    >
      {entries.length > 0 ? (
        <ul className="pp-missing-list">
          {entries.map((entry, idx) => {
            const { tag, body } = parseMissingEntry(entry);
            const isChecked = Boolean(checkedMap[idx]);
            return (
              <li
                key={`${idx}-${body.slice(0, 24)}`}
                className={`pp-missing-item${isChecked ? " is-checked" : ""}`}
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={isChecked}
                  className="pp-missing-toggle"
                  onClick={() => toggleItem(idx)}
                >
                  <span className={`pp-checkbox${isChecked ? " is-checked" : ""}`} aria-hidden="true">
                    {isChecked && <Check size={11} strokeWidth={2.5} />}
                  </span>
                  {tag ? (
                    <span className="pp-missing-tag">{tag}</span>
                  ) : (
                    <span className="pp-missing-index">{String(idx + 1).padStart(2, "0")}</span>
                  )}
                  <span className="pp-missing-body">{body}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="pp-body-text">No specific gaps flagged.</p>
      )}
    </ResultCard>
  );
}
