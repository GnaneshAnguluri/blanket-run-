import React, { Component } from "react";
import { ShieldAlert } from "lucide-react";

export class AppErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  state = { hasError: false, message: "" };
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || "" };
  }
  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <main className="login">
        <article className="access-panel" role="alert">
          <ShieldAlert className="access-icon" />
          <h1>Something went wrong</h1>
          <p>An unexpected error interrupted this page. Reload or return to the homepage.</p>
          {this.state.message && <small>{this.state.message}</small>}
          <div className="row mt-12">
            <button type="button" className="primary" onClick={() => location.reload()}>
              Reload page
            </button>
            <button type="button" onClick={() => { location.href = "/"; }}>
              Go to homepage
            </button>
          </div>
        </article>
      </main>
    );
  }
}
