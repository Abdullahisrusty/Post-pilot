import { VIEW_BANDS } from "./constants.js";

/**
 * Segmented selector for optional baseline views per post.
 * Clicking an active band deselects it.
 */
export default function UsualViewsSelector({ value, onChange, disabled = false }) {
  return (
    <div className="pp-views-grid" role="group" aria-label="Usual views per post">
      {VIEW_BANDS.map((band) => {
        const isActive = value === band.value;
        return (
          <button
            key={band.value}
            type="button"
            disabled={disabled}
            aria-pressed={isActive}
            className={`pp-view-pill${isActive ? " is-active" : ""}`}
            onClick={() => onChange(isActive ? "" : band.value)}
          >
            {band.label}
          </button>
        );
      })}
    </div>
  );
}
