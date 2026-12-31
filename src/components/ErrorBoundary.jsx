import { Component } from "react";

/**
 * Lightweight React ErrorBoundary matching the minimalist GritReach palette.
 * Isolates crashes in heavy views and provides reliable recovery (clearing
 * corrupted UI view state & stuck scroll locks, or performing a clean reload
 * for root-level/chunk failures so users never get trapped in a crash loop).
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error && typeof error.message === "string" ? error.message.slice(0, 140) : "",
    };
  }

  componentDidCatch(error, info) {
    try {
      console.error("[GritReach ErrorBoundary]", error, info?.componentStack || "");
    } catch {
      // Ignore console failures
    }
    // Release any stuck body scroll lock if a modal/sheet crashed while open
    if (typeof document !== "undefined") {
      document.body.style.position = "";
      document.body.style.top = "";
      document.body.style.left = "";
      document.body.style.right = "";
      document.body.style.width = "";
      document.body.style.overflow = "";
      document.documentElement.style.overflow = "";
    }
  }

  handleReset = () => {
    try {
      localStorage.removeItem("postpilot_last_view_v1");
      sessionStorage.removeItem("gr_chunk_reload_v1");
    } catch {
      // Ignore storage failures
    }

    if (typeof this.props.onReset === "function") {
      this.setState({ hasError: false, errorMessage: "" });
      this.props.onReset();
      return;
    }

    if (this.props.isRoot && typeof window !== "undefined") {
      if (window.location.pathname !== "/" || window.location.search) {
        window.location.replace("/");
      } else {
        window.location.reload();
      }
      return;
    }

    this.setState({ hasError: false, errorMessage: "" });
  };

  render() {
    if (this.state.hasError) {
      const label = this.props.label || "this view";
      return (
        <div
          role="alert"
          style={{
            margin: "24px auto",
            maxWidth: 460,
            padding: "22px 24px",
            borderRadius: 16,
            border: "1px solid var(--border-default, #dddcd6)",
            background: "var(--bg-surface, #ffffff)",
            color: "var(--text-primary, #14181f)",
            textAlign: "center",
          }}
        >
          <h2 style={{ margin: "0 0 6px", fontSize: 16, fontWeight: 700 }}>
            Something went wrong in {label}
          </h2>
          <p
            style={{
              margin: "0 0 14px",
              fontSize: 13,
              lineHeight: 1.5,
              color: "var(--text-secondary, #64748b)",
            }}
          >
            Your saved workspace and drafts are safe. Reload this view to continue.
          </p>
          {this.state.errorMessage && (
            <p
              style={{
                margin: "0 0 16px",
                fontSize: 11,
                fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
                color: "var(--text-secondary, #64748b)",
                opacity: 0.85,
                wordBreak: "break-word",
              }}
            >
              {this.state.errorMessage}
            </p>
          )}
          <button
            type="button"
            onClick={this.handleReset}
            className="pp-btn-primary"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              minHeight: 44,
              padding: "10px 20px",
              borderRadius: 999,
              border: 0,
              cursor: "pointer",
              fontWeight: 600,
              fontSize: 13,
            }}
          >
            Reload view
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
