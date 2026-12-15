import { Component, type ErrorInfo, type ReactNode } from 'react'
import { RotateCw } from 'lucide-react'
import { GlastraMark } from './art/Marks'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Renderer error boundary caught an error', error, info)
  }

  render(): ReactNode {
    if (!this.state.hasError) return this.props.children

    return (
      <div className="app-backdrop flex h-full flex-col items-center justify-center px-6 text-center">
        <GlastraMark size={52} className="mb-6 opacity-90" />
        <h1 className="text-xl font-semibold text-ink-900">界面遇到了一点问题 / The interface hit a snag</h1>
        <p className="mt-2 max-w-md text-[12.5px] leading-relaxed text-ink-500">
          可以重新加载界面，你的设置不会丢失。
          <br />
          Reload the interface; your settings are safe.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-6 inline-flex h-10 items-center gap-2 rounded-xl bg-[linear-gradient(135deg,#c5547b,#a94064)] px-4 text-[13px] font-medium text-white shadow-[0_12px_26px_-14px_rgba(169,64,100,0.9)]"
        >
          <RotateCw size={15} />
          重新加载 / Reload
        </button>
      </div>
    )
  }
}
