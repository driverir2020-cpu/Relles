import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Kingdom PUBG ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#07080A] text-[#F4F5F7] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#0E1015] border border-white/10 rounded-2xl p-6 text-center">
            <h1 className="font-display text-xl font-bold text-white">Something went wrong</h1>
            <p className="mt-2 text-sm text-[#98A0B0]">
              We hit an unexpected issue loading the feed. Please refresh to resume watching.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 px-5 py-2.5 text-sm font-semibold rounded-lg bg-[#E5A93C] text-[#07080A] hover:bg-[#F5B731] transition-colors"
            >
              Reload Platform
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
