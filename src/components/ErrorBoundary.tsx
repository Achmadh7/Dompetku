import { Component, type ErrorInfo, type ReactNode } from 'react'

interface ErrorBoundaryState {
  hasError: boolean
  message: string
}

const GENERIC_PROD_ERROR = 'Terjadi kesalahan tak terduga. Silakan muat ulang aplikasi.'

export function getSafeBoundaryErrorMessage(error: Error, isProd = import.meta.env.PROD): string {
  if (isProd) {
    return GENERIC_PROD_ERROR
  }
  return error.message || GENERIC_PROD_ERROR
}

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: getSafeBoundaryErrorMessage(error),
    }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    if (!import.meta.env.PROD) {
      console.error('ErrorBoundary caught:', error, info)
    }
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100dvh',
            display: 'grid',
            placeItems: 'center',
            padding: 24,
          }}
        >
          <div className="glass-card card-pad" style={{ maxWidth: 440, textAlign: 'center' }}>
            <h2 style={{ margin: '0 0 8px' }}>Terjadi Kesalahan</h2>
            <p style={{ margin: '0 0 16px', color: 'var(--text-muted)', fontSize: 14 }}>
              {this.state.message}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => window.location.reload()}
            >
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}
