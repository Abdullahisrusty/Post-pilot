import { Clock, Trash2 } from "lucide-react";

/**
 * Compact bar displaying real past analyses saved locally in the browser.
 */
export default function RecentHistoryBar({ items, activeId, onSelect, onClear }) {
  if (!Array.isArray(items) || items.length === 0) return null;

  return (
    <div className="pp-history-bar" aria-label="Recent analyses">
      <div className="pp-history-label">
        <Clock size={12} aria-hidden="true" />
        <span>Recent</span>
      </div>

      <div className="pp-history-pills">
        {items.map((item) => {
          const isActive = item.id === activeId;
          return (
            <button
              key={item.id}
              type="button"
              className={`pp-history-pill${isActive ? " is-active" : ""}`}
              onClick={() => onSelect(item)}
              title={item.ideaLabel}
            >
              <span className="pp-history-pill-text">{item.ideaLabel}</span>
              {item.result?.niche && (
                <span className="pp-history-pill-tag">{item.result.niche}</span>
              )}
            </button>
          );
        })}
      </div>

      <button
        type="button"
        className="pp-history-clear"
        onClick={onClear}
        title="Clear local history"
        aria-label="Clear recent analyses"
      >
        <Trash2 size={12} aria-hidden="true" />
      </button>
    </div>
  );
}
