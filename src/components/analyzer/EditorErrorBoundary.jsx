import { Component } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";

/**
 * Isolates panel rendering errors inside the Video Editor so a single panel
 * issue displays a calm recovery card instead of blanking the whole workspace.
 */
export default class EditorErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || "Something went wrong in this panel.",
    };
  }

  componentDidCatch(error, info) {
    if (typeof this.props.onError === "function") {
      this.props.onError(error, info);
    }
  }

  handleReset = () => {
    this.setState({ hasError: false, errorMessage: "" });
    if (typeof this.props.onReset === "function") {
      this.props.onReset();
    }
  };

  render() {
    if (this.state.hasError) {
      const panelName = this.props.panelName || "Editor Panel";
      return (
        <div className="pp-panel-fallback" role="alert">
          <div className="pp-panel-fallback-icon">
            <AlertTriangle size={18} strokeWidth={1.6} />
          </div>
          <strong>{panelName} hit a snag</strong>
          <p>{this.state.errorMessage}</p>
          <button
            type="button"
            className="pp-btn-primary pp-btn-xs"
            onClick={this.handleReset}
          >
            <RotateCcw size={12} strokeWidth={1.6} />
            <span>Reset Panel</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
