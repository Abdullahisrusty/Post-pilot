import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  BarChart3,
  Bug,
  Calendar,
  Clapperboard,
  Cloud,
  Cookie,
  CreditCard,
  Download,
  FileText,
  Film,
  Keyboard,
  Link2,
  LogOut,
  Moon,
  RotateCcw,
  Scissors,
  ShieldCheck,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  UserCheck,
  Wand2,
  X,
} from "lucide-react";
import { BRAND_NAME } from "../../config/brand";
import PostPilotLogo from "./PostPilotLogo.jsx";
import PopWindowButton from "./PopWindowButton.jsx";
import { VIEW_BANDS } from "./constants.js";
import { useLiquidGlass } from "./useLiquidGlass.js";
import { openCookieSettings } from "../../lib/consent";
import { useBodyScrollLock } from "../../lib/useBodyScrollLock";

/**
 * 3-line Menu slide-over panel housing dark/light mode, glass settings,
 * creator defaults, account shortcuts, subscription window trigger, and shortcuts.
 */
export default function AppMenuDrawer({
  isOpen,
  settings,
  onUpdateSettings,
  authUser,
  onOpenAuth,
  onLogout,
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
  onOpenDeleteAccount,
  onOpenFeedback,
  onClose,
}) {
  const [clearedNote, setClearedNote] = useState(false);
  const [exportingData, setExportingData] = useState(false);
  const { ref: glassRef, glassProps } = useLiquidGlass(0.2);

  useBodyScrollLock(isOpen);

  async function handleDownloadMyData() {
    if (!authUser || exportingData) return;
    setExportingData(true);
    try {
      const res = await fetch("/api/account/export", { credentials: "same-origin" });
      if (!res.ok) throw new Error("Export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `gritreach-my-data-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 500);
    } finally {
      setExportingData(false);
    }
  }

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
    selectedPlanId === "pro" || selectedPlanId === "studio" ? "Pro Plan" : "Free Plan";

  return (
    <div
      className="pp-drawer-backdrop glass-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="App settings and menu"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside ref={glassRef} {...glassProps} className="pp-drawer pp-glass glass-sheet glass-sheet-anim">
        <header className="pp-drawer-header">
          <div className="pp-brand">
            <span className="pp-brand-mark" aria-hidden="true">
              <PostPilotLogo size={14} />
            </span>
            <span className="pp-brand-name">{BRAND_NAME} Menu</span>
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

        <div className="pp-drawer-body pp-menu-animated">
          {/* Account Card */}
          <div className="pp-drawer-plan-card pp-stair-item" style={{ "--st": 0 }}>
            <div className="pp-drawer-plan-info">
              <span className="pp-drawer-section-label">Your Account</span>
              <div className="pp-drawer-plan-name">
                {authUser ? authUser.name : "Guest mode"}
              </div>
              {authUser?.email ? (
                <span className="pp-setting-sub">{authUser.email}</span>
              ) : (
                <span className="pp-setting-sub">Sign in to unlock editing &amp; AI tools</span>
              )}
            </div>
            {authUser ? (
              <button
                type="button"
                className="pp-btn-ghost pp-drawer-upgrade-btn"
                onClick={() => {
                  onClose();
                  onLogout?.();
                }}
              >
                <LogOut size={13} aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            ) : (
              <button
                type="button"
                className="pp-btn-primary pp-drawer-upgrade-btn"
                onClick={() => {
                  onClose();
                  onOpenAuth?.();
                }}
              >
                <Cloud size={13} aria-hidden="true" />
                <span>Sign In</span>
              </button>
            )}
          </div>

          {/* Plan & Subscription Box */}
          <div className="pp-drawer-plan-card pp-stair-item" style={{ "--st": 1 }}>
            <div className="pp-drawer-plan-info">
              <span className="pp-drawer-section-label">Your Plan</span>
              <div className="pp-drawer-plan-name">
                {planLabel}
                {authUser?.cancelAtPeriodEnd ? " · Ending" : ""}
              </div>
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
              <span>{selectedPlanId === "pro" || selectedPlanId === "studio" ? "Manage Plan" : "Plans"}</span>
            </button>
          </div>

          {/* Workspace Windows */}
          <div className="pp-drawer-section">
            <span className="pp-drawer-section-label pp-stair-item" style={{ "--st": 2 }}>
              Workspace Windows
            </span>

            {[
              { id: "analyzer", label: "Check Idea", meta: "Free", icon: Wand2 },
              { id: "clipper", label: "Clip Videos", meta: "Cut long videos", icon: Scissors },
              { id: "editor", label: "Edit Videos", meta: "Timeline & music", icon: SlidersHorizontal },
              {
                id: "projects",
                label: "Your Videos",
                meta: `${projectsCount} saved`,
                icon: Film,
              },
              { id: "planner", label: "Calendar", meta: "Plan post dates", icon: Calendar },
              { id: "studio", label: "Scripts & Teleprompter", meta: "Hooks & rules", icon: Clapperboard },
              { id: "insights", label: "Stats & Estimator", meta: "Progress & views", icon: BarChart3 },
            ].map((win, idx) => {
              const Icon = win.icon;
              return (
                <PopWindowButton
                  key={win.id}
                  type="button"
                  style={{ "--st": 3 + idx }}
                  className={`pp-drawer-link-row pp-stair-item${activeView === win.id ? " is-active" : ""}`}
                  aria-current={activeView === win.id ? "page" : undefined}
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
                </PopWindowButton>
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
              className="pp-drawer-link-row"
              onClick={() => {
                onClose();
                onOpenFeedback?.();
              }}
            >
              <span className="pp-drawer-link-left">
                <Bug size={14} aria-hidden="true" />
                <span>Report Bug / Feedback</span>
              </span>
              <span className="pp-drawer-link-meta">Send note</span>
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

            {authUser && (
              <>
                <button
                  type="button"
                  className="pp-drawer-link-row"
                  disabled={exportingData}
                  onClick={handleDownloadMyData}
                >
                  <span className="pp-drawer-link-left">
                    <Download size={14} aria-hidden="true" />
                    <span>{exportingData ? "Preparing data..." : "Download My Data"}</span>
                  </span>
                  <span className="pp-drawer-link-meta">JSON</span>
                </button>

                <button
                  type="button"
                  className="pp-drawer-link-row is-danger"
                  onClick={() => {
                    onClose();
                    onOpenDeleteAccount?.();
                  }}
                >
                  <span className="pp-drawer-link-left">
                    <Trash2 size={14} aria-hidden="true" />
                    <span>Delete My Account</span>
                  </span>
                  <span className="pp-drawer-link-meta">Erase data</span>
                </button>
              </>
            )}
          </div>

          {/* Legal & Policies (ascending reverse stagger: Cookie Settings -> Grievance -> Refund -> Terms -> Privacy -> Legal heading) */}
          <div className="pp-drawer-section">
            <span className="pp-drawer-section-label pp-legal-stair" style={{ "--lst": 5 }}>
              Legal &amp; Policies
            </span>

            <Link
              to="/privacy"
              className="pp-drawer-link-row pp-legal-stair"
              style={{ "--lst": 4 }}
              onClick={onClose}
            >
              <span className="pp-drawer-link-left">
                <ShieldCheck size={14} aria-hidden="true" />
                <span>Privacy Policy</span>
              </span>
              <span className="pp-drawer-link-meta">DPDP</span>
            </Link>

            <Link
              to="/terms"
              className="pp-drawer-link-row pp-legal-stair"
              style={{ "--lst": 3 }}
              onClick={onClose}
            >
              <span className="pp-drawer-link-left">
                <FileText size={14} aria-hidden="true" />
                <span>Terms &amp; Conditions</span>
              </span>
              <span className="pp-drawer-link-meta">Rules</span>
            </Link>

            <Link
              to="/refund-policy"
              className="pp-drawer-link-row pp-legal-stair"
              style={{ "--lst": 2 }}
              onClick={onClose}
            >
              <span className="pp-drawer-link-left">
                <RotateCcw size={14} aria-hidden="true" />
                <span>Refund &amp; Cancellation</span>
              </span>
              <span className="pp-drawer-link-meta">7-day</span>
            </Link>

            <Link
              to="/grievance"
              className="pp-drawer-link-row pp-legal-stair"
              style={{ "--lst": 1 }}
              onClick={onClose}
            >
              <span className="pp-drawer-link-left">
                <UserCheck size={14} aria-hidden="true" />
                <span>Grievance Officer</span>
              </span>
              <span className="pp-drawer-link-meta">IT Rules</span>
            </Link>

            <button
              type="button"
              className="pp-drawer-link-row pp-legal-stair"
              style={{ "--lst": 0 }}
              onClick={() => {
                onClose();
                openCookieSettings();
              }}
            >
              <span className="pp-drawer-link-left">
                <Cookie size={14} aria-hidden="true" />
                <span>Cookie Settings</span>
              </span>
              <span className="pp-drawer-link-meta">Manage</span>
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
