import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { formatCurrency } from '../lib/formatters'

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  )

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  return reduced
}

interface CurtainMaskProps {
  masked: boolean
  maskText?: string
  srText?: string
  align?: 'start' | 'end'
  children: ReactNode
}

export function CurtainMask({
  masked,
  maskText = 'Rp ••••••',
  srText,
  align = 'start',
  children,
}: CurtainMaskProps) {
  return (
    <>
      {srText !== undefined && <span className="sr-only">{masked ? maskText : srText}</span>}
      <span
        aria-hidden={srText !== undefined ? true : undefined}
        className={`curtain-box${align === 'end' ? ' align-end' : ''}${masked ? ' is-hidden' : ''}`}
      >
        <span className="curtain-real">{children}</span>
        <span className="curtain-mask">{maskText}</span>
      </span>
    </>
  )
}

interface AnimatedNumberProps {
  value: number
  format?: (n: number) => string
  masked?: boolean
  maskText?: string
  align?: 'start' | 'end'
  className?: string
  style?: CSSProperties
}

export function AnimatedNumber({
  value,
  format = (n) => formatCurrency(n),
  masked,
  maskText = 'Rp ••••••',
  align = 'start',
  className,
  style,
}: AnimatedNumberProps) {
  const reducedMotion = usePrefersReducedMotion()
  const safeValue = Number.isFinite(value) ? value : 0
  const formatted = format(safeValue)
  const chars = Array.from(formatted)
  const totalLen = chars.length

  const mergedClass = className ? `tabular ${className}` : 'tabular'

  const odometerNode = reducedMotion ? (
    <span aria-hidden="true">{formatted}</span>
  ) : (
    <span aria-hidden="true" className="odometer">
      {chars.map((ch, idx) => {
        const rightPos = totalLen - 1 - idx
        if (ch >= '0' && ch <= '9') {
          const digit = Number(ch)
          return (
            <span key={`d-${rightPos}`} className="odo-slot">
              <span
                className="odo-track"
                style={{ transform: `translateY(-${digit * 10}%)` }}
              >
                <span>0</span>
                <span>1</span>
                <span>2</span>
                <span>3</span>
                <span>4</span>
                <span>5</span>
                <span>6</span>
                <span>7</span>
                <span>8</span>
                <span>9</span>
              </span>
            </span>
          )
        }
        return (
          <span key={`c-${rightPos}-${ch}`} className="odo-char">
            {ch === ' ' ? '\u00A0' : ch}
          </span>
        )
      })}
    </span>
  )

  if (masked !== undefined) {
    return (
      <span className={mergedClass} style={style}>
        <CurtainMask masked={masked} maskText={maskText} srText={formatted} align={align}>
          {odometerNode}
        </CurtainMask>
      </span>
    )
  }

  return (
    <span className={mergedClass} style={style}>
      <span className="sr-only">{formatted}</span>
      {odometerNode}
    </span>
  )
}
