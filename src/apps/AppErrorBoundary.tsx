import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';

interface Props {
  appName: string;
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/** Per-window error boundary: one failing app never takes down the desktop or other windows. */
export class AppErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.warn(`FoundyOS recovered from a ${this.props.appName} error.`, error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="app-crash" role="alert" data-testid="app-crash">
          <h2>{this.props.appName} ran into a problem</h2>
          <p>Other apps and your files are safe. You can try reopening this app.</p>
          <pre>{this.state.error.message}</pre>
          <button
            type="button"
            className="primary-button"
            onClick={() => this.setState({ error: null })}
          >
            Try again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
