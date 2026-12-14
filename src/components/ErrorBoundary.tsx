import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('BatchMail render error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[var(--paper)] text-[var(--ink)] flex items-center justify-center p-6">
          <div className="fg-box fg-shadow-indigo max-w-md w-full p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border-[1.5px] border-[var(--ink)] bg-[var(--red)] text-white shadow-[2.5px_2.5px_0_var(--ink)]">
                <AlertCircle className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-display text-[17px] font-extrabold text-[var(--ink)]">
                  Something went wrong
                </h1>
                <p className="text-xs text-[var(--mute)]">
                  BatchMail hit an unexpected issue while rendering.
                </p>
              </div>
            </div>
            <p className="rounded-lg border border-[var(--line-strong)] bg-[var(--paper)] px-3 py-2 font-mono text-xs text-[var(--red-ink)] break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-primary-kinetic inline-flex h-9 items-center gap-2 px-4 text-xs font-bold"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Reload BatchMail</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
