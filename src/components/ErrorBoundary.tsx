import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error): void {
    console.error('Application error:', error.message);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh w-full flex items-center justify-center p-6 bg-[#06070c] text-white">
          <div className="panel-surface max-w-sm w-full p-6 text-center space-y-4">
            <h2 className="font-display text-lg font-medium text-white m-0">
              Произошла ошибка интерфейса
            </h2>
            <p className="text-xs text-white/70 m-0">
              Обновите страницу, чтобы продолжить работу с пультом.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="btn-primary w-full"
            >
              Обновить страницу
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
