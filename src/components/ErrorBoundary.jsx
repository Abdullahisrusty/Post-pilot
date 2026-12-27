import { Component } from "react";

/**
 * Lightweight React ErrorBoundary matching the minimalist off-white/grey Post Pilot palette.
 * Isolates crashes in heavy views (e.g., VideoEditorView, ClipperView) without taking down the app.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch() {
    // Error intentionally swallowed from global crash; recovery UI shown below.
  }

  handleReset = () => {
    this.setState({ hasError: false });
    if (typeof this.props.onReset === "function") {
      this.props.onReset();
    }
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
              margin: "0 0 16px",
              fontSize: 13,
              lineHeight: 1.5,
              color: "var(--text-secondary, #64748b)",
            }}
          >
            Your saved workspace and drafts are safe. Reload this view to continue.
          </p>
          <button
            type="button"
            onClick={this.handleReset}
            className="pp-btn-primary"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "8px 18px",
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
