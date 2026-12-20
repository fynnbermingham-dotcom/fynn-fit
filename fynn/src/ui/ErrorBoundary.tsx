import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** Shown under the message, e.g. a button that closes the page. */
  action?: ReactNode;
}

interface State {
  error: Error | undefined;
}

/**
 * Keeps one broken screen from taking down the whole app. The user's data is
 * never touched by a rendering error, so the message says so.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: undefined };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Screen crashed', error, info.componentStack);
  }

  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash" role="alert">
        <div className="crash__title">Something went wrong on this screen</div>
        <p className="crash__text">Your saved food and diary are safe. Try again, or close this screen.</p>
        <div className="btn-row">
          <button type="button" className="btn btn--tinted" onClick={() => this.setState({ error: undefined })}>
            Try again
          </button>
          {this.props.action}
        </div>
      </div>
    );
  }
}
