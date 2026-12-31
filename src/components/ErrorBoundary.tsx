import React from 'react';

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  {children: React.ReactNode},
  State
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {hasError: false, errorMessage: ''};
  }

  static getDerivedStateFromError(error: Error): State {
    return {hasError: true, errorMessage: error.message || 'Unexpected error'};
  }

  componentDidCatch(error: Error) {
    console.error('SARA HLM ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let parsedDetail = this.state.errorMessage;
      try {
        const parsed = JSON.parse(this.state.errorMessage);
        if (parsed && parsed.error) {
          parsedDetail = `${parsed.operationType?.toUpperCase() || 'DATA'} error on ${parsed.path || 'resource'}: ${parsed.error}`;
        }
      } catch {
        // Keep raw error message
      }

      return (
        <div className="min-h-screen bg-[#070B14] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-lg w-full border border-slate-800 bg-[#0E1525] rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-display font-semibold text-white">
              SARA HLM encountered an error
            </h2>
            <p className="text-sm text-slate-300 leading-relaxed break-words">
              {parsedDetail}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-500 transition-colors"
            >
              Reload workspace
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
