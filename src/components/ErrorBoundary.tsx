import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F8F9] text-[#0F1B24] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E0E6EA] rounded-lg p-8 space-y-4">
            <h1 className="font-display text-2xl font-medium">Something went wrong</h1>
            <p className="text-sm text-[#465764] leading-relaxed">
              The application encountered an unexpected database or permission error. Please reload the page and make sure you are signed in with a verified Google account.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0F5C4D] hover:bg-[#0B463B] rounded-md transition-colors cursor-pointer"
            >
              Reload App
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
