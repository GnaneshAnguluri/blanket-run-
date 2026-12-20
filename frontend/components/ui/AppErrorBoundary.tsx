import React, { Component } from "react";
import { ShieldAlert } from "lucide-react";

type BoundaryProps = {
  children: React.ReactNode;
  compact?: boolean;
  onReset?: () => void;
};

type BoundaryState = {
  hasError: boolean;
  message: string;
};

export class AppErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { hasError: true, message: error?.message || "" };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error("AppErrorBoundary caught error:", error, info.componentStack);
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, message: "" });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.hasError) return this.props.children;
    const panel = (
      <article className="access-panel" role="alert">
        <ShieldAlert className="access-icon" />
        <h1>Something went wrong</h1>
        <p>
          {this.props.compact
            ? "An unexpected error interrupted this view. Try again or reload the page."
            : "An unexpected error interrupted this page. Reload or return to the homepage."}
        </p>
        {this.state.message && <small>{this.state.message}</small>}
        <div className="row mt-12">
          {this.props.compact ? (
            <button type="button" className="primary" onClick={this.handleReset}>
              {this.props.onReset ? "Back to overview" : "Try again"}
            </button>
          ) : (
            <button type="button" className="primary" onClick={() => location.reload()}>
              Reload page
            </button>
          )}
          {this.props.compact ? (
            <button type="button" onClick={() => location.reload()}>
              Reload page
            </button>
          ) : (
            <button type="button" onClick={() => { location.href = "/"; }}>
              Go to homepage
            </button>
          )}
        </div>
      </article>
    );
    if (this.props.compact) return panel;
    return <main className="login">{panel}</main>;
  }
}
