import { useEffect, useState } from "react";
import {
  BarChart3,
  Calendar,
  Clapperboard,
  CreditCard,
  Download,
  Film,
  Keyboard,
  Link2,
  Moon,
  Scissors,
  Sliders,
  Sparkles,
  Sun,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import PostPilotLogo from "./PostPilotLogo.jsx";
import { VIEW_BANDS } from "./constants.js";
import { useLiquidGlass } from "./useLiquidGlass.js";

/**
 * 3-line Menu slide-over panel housing dark/light mode, glass settings,
 * creator defaults, account shortcuts, subscription window trigger, and shortcuts.
 */
export default function AppMenuDrawer({
  isOpen,
  settings,
  onUpdateSettings,
  igProfile,
  connectedCount,
  historyCount,
  projectsCount,
  activeView,
  selectedPlanId,
  onNavigateView,
  onOpenConnectView,
  onOpenIgModal,
  onOpenPricing,
  onExportWorkspace,
  onClearHistory,
  onClose,
}) {
  const [clearedNote, setClearedNote] = useState(false);
  const { ref: glassRef, glassProps } = useLiquidGlass(0.2);

  useEffect(() => {
    if (!isOpen) return undefined;
    setClearedNote(false);
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isDark = settings.theme !== "light";
  const planLabel =
    selectedPlanId === "pro" ? "Creator Pro (Preview)" : selectedPlanId === "studio" ? "Studio (Preview)" : "Starter · Free";

  return (
    <div
      className="pp-drawer-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="App settings and menu"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside ref={glassRef} {...glassProps} className="pp-drawer pp-glass">
        <header className="pp-drawer-header">
          <div className="pp-brand">
            <span className="pp-brand-mark" aria-hidden="true">
              <PostPilotLogo size={14} />
            </span>
            <span className="pp-brand-name">PostPilot Menu</span>
          </div>
          <button
            type="button"
            className="pp-icon-btn"
            onClick={onClose}
            aria-label="Close menu"
          >
            <X size={16} />
          </button>
        </header>

        <div className="pp-drawer-body">
          {/* Plan & Subscription Box */}
          <div className="pp-drawer-plan-card">
            <div className="pp-drawer-plan-info">
              <span className="pp-drawer-section-label">Plan</span>
              <div className="pp-drawer-plan-name">{planLabel}</div>
            </div>
            <button
              type="button"
              className="pp-btn-primary pp-drawer-upgrade-btn"
              onClick={() => {
                onClose();
                onOpenPricing();
              }}
            >
              <CreditCard size={13} aria-hidden="true" />
              <span>Plans</span>
            </button>
          </div>

          {/* Workspace Windows */}
          <div className="pp-drawer-section">
            <span className="pp-drawer-section-label">Workspace Windows</span>

            {[
              { id: "analyzer", label: "Analyzer", meta: "Idea & clip audit", icon: Wand2 },
              { id: "clipper", label: "Long Video & URL Clipper", meta: "AI peaks & trim", icon: Scissors },
              {
                id: "projects",
                label: "Your Videos (Projects)",
                meta: `${projectsCount} saved`,
                icon: Film,
              },
              { id: "planner", label: "Content Planner", meta: "Calendar & queue", icon: Calendar },
              { id: "studio", label: "Script & Teleprompter", meta: "Hooks & specs", icon: Clapperboard },
              { id: "insights", label: "Creator Insights", meta: "Telemetry & sims", icon: BarChart3 },
            ].map((win) => {
              const Icon = win.icon;
              return (
                <button
                  key={win.id}
                  type="button"
                  className={`pp-drawer-link-row${activeView === win.id ? " is-active" : ""}`}
                  onClick={() => {
                    onClose();
                    onNavigateView?.(win.id);
                  }}
                >
                  <span className="pp-drawer-link-left">
                    <Icon size={14} aria-hidden="true" />
                    <span>{win.label}</span>
                  </span>
                  <span className="pp-drawer-link-meta">{win.meta}</span>
                </button>
              );
            })}
          </div>

          {/* Appearance */}
          <div className="pp-drawer-section">
            <span className="pp-drawer-section-label">Appearance</span>

            <div className="pp-setting-row">
              <div className="pp-setting-copy">
                <div className="pp-setting-title">
                  {isDark ? <Moon size={13} aria-hidden="true" /> : <Sun size={13} aria-hidden="true" />}
                  <span>{isDark ? "Dark Mode" : "Light Mode"}</span>
                </div>
                <span className="pp-setting-sub">
                  Switch between dark charcoal and crisp editorial light
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={isDark}
                className={`pp-switch${isDark ? " is-on" : ""}`}
                onClick={() =>
                  onUpdateSettings({
                    theme: isDark ? "light" : "dark",
                    themeExplicit: true,
                  })
                }
                aria-label="Toggle dark mode"
              >
                <span className="pp-switch-thumb" />
              </button>
            </div>

            <div className="pp-setting-row">
              <div className="pp-setting-copy">
                <div className="pp-setting-title">
                  <Sparkles size={13} aria-hidden="true" />
                  <span>Liquid Glass Wobble</span>
                </div>
                <span className="pp-setting-sub">
                  Low-sensitivity iOS 26 tilt &amp; cursor sheen on cards
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings.glassMotion !== false}
                className={`pp-switch${settings.glassMotion !== false ? " is-on" : ""}`}
                onClick={() =>
                  onUpdateSettings({ glassMotion: settings.glassMotion === false })
                }
                aria-label="Toggle liquid glass wobble"
              >
                <span className="pp-switch-thumb" />
              </button>
            </div>
          </div>

          {/* Creator Defaults */}
          <div className="pp-drawer-section">
            <span className="pp-drawer-section-label">
              <Sliders size={11} aria-hidden="true" />
              <span>Workspace Defaults</span>
            </span>

            <div className="pp-field">
              <label htmlFor="pp-default-niche" className="pp-setting-sub">
                Default creator niche
              </label>
              <input
                id="pp-default-niche"
                type="text"
                className="pp-input"
                value={settings.defaultNiche || ""}
                onChange={(e) => onUpdateSettings({ defaultNiche: e.target.value })}
                placeholder="e.g. Personal finance, tech, fitness"
              />
            </div>

            <div className="pp-field">
              <span className="pp-setting-sub">Default usual views baseline</span>
              <div className="pp-drawer-bands">
                {VIEW_BANDS.map((b) => {
                  const active = settings.defaultBand === b.value;
                  return (
                    <button
                      key={b.value}
                      type="button"
                      className={`pp-view-pill${active ? " is-active" : ""}`}
                      onClick={() =>
                        onUpdateSettings({ defaultBand: active ? "" : b.value })
                      }
                    >
                      {b.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="pp-setting-row">
              <div className="pp-setting-copy">
                <div className="pp-setting-title">
                  <span>Auto-open Hook &amp; Caption Lab</span>
                </div>
                <span className="pp-setting-sub">
                  Show spoken hook clock &amp; caption fold by default
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(settings.autoOpenLab)}
                className={`pp-switch${settings.autoOpenLab ? " is-on" : ""}`}
                onClick={() =>
                  onUpdateSettings({ autoOpenLab: !settings.autoOpenLab })
                }
                aria-label="Toggle auto-open hook and caption lab"
              >
                <span className="pp-switch-thumb" />
              </button>
            </div>
          </div>

          {/* Connections & Data */}
          <div className="pp-drawer-section">
            <span className="pp-drawer-section-label">Accounts &amp; Data</span>

            <button
              type="button"
              className="pp-drawer-link-row"
              onClick={() => {
                onClose();
                onOpenConnectView();
              }}
            >
              <span className="pp-drawer-link-left">
                <Link2 size={14} aria-hidden="true" />
                <span>Connected Social Apps</span>
              </span>
              <span className="pp-drawer-link-meta">{connectedCount}/3 linked</span>
            </button>

            <button
              type="button"
              className="pp-drawer-link-row"
              onClick={() => {
                onClose();
                onOpenIgModal();
              }}
            >
              <span className="pp-drawer-link-left">
                <span className="pp-ig-dot" aria-hidden="true" />
                <span>Instagram Profile</span>
              </span>
              <span className="pp-drawer-link-meta">
                {igProfile?.handle ? `@${igProfile.handle}` : "Not linked"}
              </span>
            </button>

            <button
              type="button"
              className="pp-drawer-link-row"
              onClick={() => {
                onExportWorkspace?.();
              }}
            >
              <span className="pp-drawer-link-left">
                <Download size={14} aria-hidden="true" />
                <span>Export workspace backup (JSON)</span>
              </span>
              <span className="pp-drawer-link-meta">{projectsCount} projects</span>
            </button>

            <button
              type="button"
              className="pp-drawer-link-row is-danger"
              onClick={() => {
                onClearHistory();
                setClearedNote(true);
              }}
            >
              <span className="pp-drawer-link-left">
                <Trash2 size={14} aria-hidden="true" />
                <span>{clearedNote ? "Local history cleared" : "Clear saved history"}</span>
              </span>
              <span className="pp-drawer-link-meta">{historyCount} saved</span>
            </button>
          </div>

          {/* Keyboard Shortcuts */}
          <div className="pp-drawer-footer">
            <div className="pp-shortcut-list">
              <span className="pp-shortcut-item">
                <Keyboard size={12} aria-hidden="true" />
                <span>⌘/Ctrl + Enter</span>
                <span className="pp-shortcut-desc">Analyze</span>
              </span>
              <span className="pp-shortcut-item">
                <span>Esc</span>
                <span className="pp-shortcut-desc">Close window</span>
              </span>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
