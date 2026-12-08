import { Component, Suspense, lazy, type ReactNode } from 'react'
import type { GlassLensProps } from './glass-lens'
import type { GlassSlideToConfirmProps } from './glass-slide-to-confirm'
import type { LiquidGlassSwitchProps } from './LiquidGlassSwitch'

const GlassLensImpl = lazy(() => import('./glass-lens'))
const GlassSlideToConfirmImpl = lazy(() => import('./glass-slide-to-confirm'))
const LiquidGlassSwitchImpl = lazy(() => import('./LiquidGlassSwitch'))

class GlassErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

export function LazyGlassLens(props: GlassLensProps) {
  return (
    <GlassErrorBoundary fallback={null}>
      <Suspense fallback={null}>
        <GlassLensImpl {...props} />
      </Suspense>
    </GlassErrorBoundary>
  )
}

export function LazyLiquidGlassSwitch(props: LiquidGlassSwitchProps) {
  const fallback = (
    <button
      type="button"
      role="switch"
      aria-checked={props.checked}
      aria-label={props.ariaLabel}
      className="settings-switch"
      disabled={props.disabled}
      onClick={() => props.onChange(!props.checked)}
    />
  )
  return (
    <GlassErrorBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <LiquidGlassSwitchImpl {...props} />
      </Suspense>
    </GlassErrorBoundary>
  )
}

export function LazyGlassSlideToConfirm(props: GlassSlideToConfirmProps) {
  const fallback = (
    <button
      type="button"
      className="btn btn-danger lg-slide-fallback-btn"
      disabled={props.disabled}
      onClick={() => void props.onConfirm()}
    >
      {props.children}
    </button>
  )
  return (
    <GlassErrorBoundary fallback={fallback}>
      <Suspense fallback={fallback}>
        <GlassSlideToConfirmImpl {...props} />
      </Suspense>
    </GlassErrorBoundary>
  )
}
