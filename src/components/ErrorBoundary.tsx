import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

function sanitizeErrorMessage(error: unknown): string {
  const raw =
    error instanceof Error
      ? `${error.name ? `${error.name}: ` : ''}${error.message}`
      : typeof error === 'string'
        ? error
        : '';
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [oculto]')
    .replace(/sb_(?:publishable|secret)_[A-Za-z0-9_-]+/gi, '[chave oculta]')
    .slice(0, 240);
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: sanitizeErrorMessage(error),
    };
  }

  componentDidCatch(error: unknown) {
    console.error('ORERA UI ErrorBoundary caught error:', error);
  }

  handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-[#FBF9F5] p-6 text-center">
          <div className="max-w-md rounded-2xl border border-stone-200 bg-white p-8 shadow-sm">
            <h1 className="text-xl font-bold text-stone-950">
              Associação Rede de Raparigas em Acção (ORERA)
            </h1>
            <p className="mt-3 text-sm text-stone-600">
              Ocorreu uma falha temporária ao apresentar a página. Pode tentar novamente ou
              recarregar a aplicação.
            </p>
            {this.state.errorMessage && (
              <p className="mt-3 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-left font-mono text-[11px] text-stone-600 break-words">
                {this.state.errorMessage}
              </p>
            )}
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={this.handleRetry}
                className="rounded-lg border border-purple-200 bg-purple-50 px-4 py-2.5 text-sm font-semibold text-[#4C1D95] hover:bg-purple-100"
              >
                Tentar Novamente
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="rounded-lg bg-[#4C1D95] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#3B0764]"
              >
                Recarregar Plataforma
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
