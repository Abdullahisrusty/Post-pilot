import { useState } from "react";
import {
  Activity,
  Check,
  Film,
  Loader2,
  Mic,
  Plus,
  Sparkles,
  Volume2,
} from "lucide-react";

const VO_QUICK_CHIPS = [
  "[pause 0.5s]",
  "[drop voice]",
  "[lean in]",
  "[punch keyword]",
];

/**
 * Right-rail AI Director's Deck with a strict 3-tab switch (Voice & VO | Storyline | Production)
 * rendering one focused view at a time to keep the workspace calm.
 */
export default function ScriptDirectorDeck({
  blueprint,
  activeBeatLabel = "active beat",
  selectedNarrationStyle,
  restyleBusy = false,
  checkedBroll = {},
  onSelectNarrationStyle,
  onRetoneActiveBeat,
  onInsertVoChip,
  onInsertPatternInterrupt,
  onToggleBrollCheck,
}) {
  const [deckTab, setDeckTab] = useState("voice"); // 'voice' | 'story' | 'prod'

  if (!blueprint) return null;

  const narration = blueprint.narration || {};
  const voiceover = blueprint.voiceover || {};
  const storyline = blueprint.storyline || {};
  const production = blueprint.production || {};
  const styleOptions = Array.isArray(narration.alternativeStyles)
    ? narration.alternativeStyles
    : [narration.recommendedStyle || "Conversational"];

  const brollList = Array.isArray(production.brollChecklist) ? production.brollChecklist : [];
  const checkedCount = brollList.reduce((acc, item) => (checkedBroll[item.id] ? acc + 1 : acc), 0);

  return (
    <aside className="pp-director-deck pp-card pp-glass" aria-label="AI Director's Deck">
      <div className="pp-director-tabs" role="tablist" aria-label="Director tools">
        <button
          type="button"
          role="tab"
          aria-selected={deckTab === "voice"}
          className={`pp-seg-tab${deckTab === "voice" ? " is-active" : ""}`}
          onClick={() => setDeckTab("voice")}
        >
          <Mic size={12} aria-hidden="true" />
          <span>Voice &amp; VO</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={deckTab === "story"}
          className={`pp-seg-tab${deckTab === "story" ? " is-active" : ""}`}
          onClick={() => setDeckTab("story")}
        >
          <Activity size={12} aria-hidden="true" />
          <span>Storyline</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={deckTab === "prod"}
          className={`pp-seg-tab${deckTab === "prod" ? " is-active" : ""}`}
          onClick={() => setDeckTab("prod")}
        >
          <Film size={12} aria-hidden="true" />
          <span>Production</span>
        </button>
      </div>

      <div className="pp-director-body">
        {deckTab === "voice" && (
          <div className="pp-director-stack">
            <div className="pp-director-block">
              <div className="pp-director-head">
                <span className="pp-section-eyebrow">Recommended Style</span>
                <span className="pp-meta-pill pp-market-query-pill">
                  {voiceover.targetWpm || 150} WPM
                </span>
              </div>
              <strong className="pp-director-lead">
                {narration.recommendedStyle || "Conversational Breakdown"}
              </strong>
              {narration.styleReason && (
                <p className="pp-director-copy">{narration.styleReason}</p>
              )}

              <div className="pp-director-sub">
                <span className="pp-label">Switch Narration Style</span>
                <div className="pp-pill-group">
                  {styleOptions.map((st) => (
                    <button
                      key={st}
                      type="button"
                      className={`pp-view-pill${selectedNarrationStyle === st ? " is-active" : ""}`}
                      onClick={() => onSelectNarrationStyle?.(st)}
                    >
                      {st}
                    </button>
                  ))}
                </div>
                {selectedNarrationStyle && (
                  <button
                    type="button"
                    className="pp-btn-ghost pp-btn-xs pp-director-action-btn"
                    onClick={() => onRetoneActiveBeat?.(selectedNarrationStyle)}
                    disabled={restyleBusy}
                  >
                    {restyleBusy ? (
                      <Loader2 size={12} className="pp-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles size={12} aria-hidden="true" />
                    )}
                    <span>Re-tone &ldquo;{activeBeatLabel}&rdquo; as {selectedNarrationStyle}</span>
                  </button>
                )}
              </div>
            </div>

            <div className="pp-director-block">
              <span className="pp-section-eyebrow">Voiceover Direction</span>
              {voiceover.toneProfile && (
                <p className="pp-director-copy">{voiceover.toneProfile}</p>
              )}

              {Array.isArray(voiceover.pacingArc) && voiceover.pacingArc.length > 0 && (
                <div className="pp-director-arc-list">
                  {voiceover.pacingArc.map((step, i) => (
                    <div key={`${step.phase}-${i}`} className="pp-director-arc-row">
                      <div className="pp-director-arc-top">
                        <strong>{step.phase}</strong>
                        {step.energy && <span className="pp-optional-badge">{step.energy}</span>}
                      </div>
                      {step.note && <span>{step.note}</span>}
                    </div>
                  ))}
                </div>
              )}

              {Array.isArray(voiceover.micAndBreathTips) && voiceover.micAndBreathTips.length > 0 && (
                <ul className="pp-director-bullets">
                  {voiceover.micAndBreathTips.map((tip, i) => (
                    <li key={i}>{tip}</li>
                  ))}
                </ul>
              )}

              <div className="pp-director-sub">
                <span className="pp-label">Insert VO cue into &ldquo;{activeBeatLabel}&rdquo;</span>
                <div className="pp-pill-group">
                  {VO_QUICK_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      className="pp-chip-copy"
                      onClick={() => onInsertVoChip?.(chip)}
                    >
                      <Plus size={11} aria-hidden="true" />
                      <span>{chip}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {deckTab === "story" && (
          <div className="pp-director-stack">
            <div className="pp-director-block">
              <div className="pp-director-head">
                <span className="pp-section-eyebrow">Narrative Arc</span>
                {storyline.estimatedDuration && (
                  <span className="pp-meta-pill pp-market-query-pill">
                    {storyline.estimatedDuration}
                  </span>
                )}
              </div>
              <strong className="pp-director-lead">{storyline.arcType || "Tension -> Proof"}</strong>
              {storyline.coreTension && (
                <p className="pp-director-copy">{storyline.coreTension}</p>
              )}
            </div>

            {Array.isArray(storyline.dropoffRisks) && storyline.dropoffRisks.length > 0 && (
              <div className="pp-director-block">
                <span className="pp-section-eyebrow">Retention Drop-Off Risks</span>
                <div className="pp-director-arc-list">
                  {storyline.dropoffRisks.map((d, i) => (
                    <div key={i} className="pp-director-arc-row">
                      <div className="pp-director-arc-top">
                        <strong>{d.timestampHint || `Checkpoint ${i + 1}`}</strong>
                      </div>
                      {d.risk && <span>{d.risk}</span>}
                      {d.fix && (
                        <small className="pp-director-fix">
                          <strong>Fix:</strong> {d.fix}
                        </small>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {Array.isArray(storyline.patternInterrupts) && storyline.patternInterrupts.length > 0 && (
              <div className="pp-director-block">
                <span className="pp-section-eyebrow">Pattern Interrupts (Click to Insert Beat)</span>
                <div className="pp-director-chips-col">
                  {storyline.patternInterrupts.map((pi, i) => (
                    <button
                      key={i}
                      type="button"
                      className="pp-director-insert-btn"
                      onClick={() => onInsertPatternInterrupt?.(pi)}
                    >
                      <Plus size={12} aria-hidden="true" />
                      <span>{pi}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {deckTab === "prod" && (
          <div className="pp-director-stack">
            <div className="pp-director-block">
              <div className="pp-director-head">
                <span className="pp-section-eyebrow">Visual &amp; B-Roll Checklist</span>
                {brollList.length > 0 && (
                  <span className="pp-optional-badge">
                    {checkedCount}/{brollList.length} filmed
                  </span>
                )}
              </div>
              {production.visualStyle && (
                <p className="pp-director-copy">{production.visualStyle}</p>
              )}

              {brollList.length > 0 && (
                <ul className="pp-missing-list">
                  {brollList.map((item) => {
                    const isChecked = Boolean(checkedBroll[item.id]);
                    return (
                      <li
                        key={item.id}
                        className={`pp-missing-item${isChecked ? " is-checked" : ""}`}
                      >
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={isChecked}
                          className="pp-missing-toggle"
                          onClick={() => onToggleBrollCheck?.(item.id)}
                        >
                          <span
                            className={`pp-checkbox${isChecked ? " is-checked" : ""}`}
                            aria-hidden="true"
                          >
                            {isChecked && <Check size={11} strokeWidth={2.5} />}
                          </span>
                          <span className="pp-missing-tag">{item.beatRef || "Shot"}</span>
                          <span className="pp-missing-body">{item.shot}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>

            <div className="pp-director-block">
              <div className="pp-director-head">
                <span className="pp-section-eyebrow">
                  <Volume2 size={12} style={{ verticalAlign: "-2px", marginRight: 5 }} />
                  Sound &amp; Editing Rhythm
                </span>
                {production.soundDesign?.bpmRange && (
                  <span className="pp-optional-badge">{production.soundDesign.bpmRange}</span>
                )}
              </div>
              {production.soundDesign?.musicVibe && (
                <p className="pp-director-copy">
                  <strong>Music:</strong> {production.soundDesign.musicVibe}
                </p>
              )}
              {Array.isArray(production.soundDesign?.sfxCues) &&
                production.soundDesign.sfxCues.length > 0 && (
                  <ul className="pp-director-bullets">
                    {production.soundDesign.sfxCues.map((s, i) => (
                      <li key={i}>
                        <strong>{s.moment}:</strong> {s.cue}
                      </li>
                    ))}
                  </ul>
                )}
              {production.editingRhythm && (
                <p className="pp-director-copy" style={{ marginTop: 6 }}>
                  <strong>Cut Rhythm:</strong> {production.editingRhythm}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
