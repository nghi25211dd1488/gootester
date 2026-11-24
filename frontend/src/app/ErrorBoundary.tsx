import React from "react";

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: unknown): State {
    const msg = error instanceof Error ? error.message : "An unexpected interface error occurred.";
    return { hasError: true, errorMessage: msg };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <main className="gt-container-public" role="main">
          <div className="gt-stack-md">
            <h1 className="gt-page-title">Something went wrong</h1>
            <p className="gt-muted">{this.state.errorMessage}</p>
            <div className="gt-row">
              <button
                type="button"
                onClick={() => {
                  this.setState({ hasError: false, errorMessage: "" });
                  window.location.reload();
                }}
              >
                Reload page
              </button>
              <a href="/">Return home</a>
            </div>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
