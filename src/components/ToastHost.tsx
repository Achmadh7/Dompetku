import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
} from 'lucide-react'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { useNavigate } from 'react-router-dom'
import {
  dismissToast,
  pauseToasts,
  resumeToasts,
  subscribeToasts,
  type ToastItem,
  type ToastTone,
} from '../services/toastService'

const TONE_ICON: Record<ToastTone, typeof Info> = {
  success: CheckCircle2,
  warning: AlertTriangle,
  error: AlertCircle,
  info: Info,
}

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 639px)').matches
      : false,
  )

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(max-width: 639px)')
    const onChange = () => setIsMobile(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  return isMobile
}

export function ToastHost() {
  const navigate = useNavigate()
  const isMobile = useIsMobileViewport()
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [mountedIds, setMountedIds] = useState<Record<string, boolean>>({})
  const [expanded, setExpanded] = useState(false)
  const [heights, setHeights] = useState<Record<string, number>>({})
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({})
  const dragRef = useRef<{
    id: string
    startX: number
    startTime: number
    dx: number
  } | null>(null)

  useEffect(() => subscribeToasts(setToasts), [])

  useEffect(() => {
    const activeSet = new Set(toasts.map((t) => t.id))
    const unmounted = toasts.filter((t) => !mountedIds[t.id] && !t.exiting)
    if (unmounted.length > 0) {
      const raf = requestAnimationFrame(() => {
        setMountedIds((prev) => {
          const next: Record<string, boolean> = {}
          for (const key of Object.keys(prev)) {
            if (activeSet.has(key)) next[key] = prev[key]
          }
          for (const t of unmounted) next[t.id] = true
          return next
        })
      })
      return () => cancelAnimationFrame(raf)
    }

    setMountedIds((prev) => {
      const keys = Object.keys(prev)
      if (keys.every((k) => activeSet.has(k))) return prev
      const next: Record<string, boolean> = {}
      for (const k of keys) {
        if (activeSet.has(k)) next[k] = prev[k]
      }
      return next
    })
  }, [toasts, mountedIds])

  useLayoutEffect(() => {
    if (toasts.length === 0) return
    const measured: Record<string, number> = {}
    let changed = false
    for (const item of toasts) {
      const h = cardRefs.current[item.id]?.offsetHeight ?? 0
      if (h > 0) {
        measured[item.id] = h
        if (heights[item.id] !== h) changed = true
      }
    }
    if (changed) {
      setHeights((prev) => ({ ...prev, ...measured }))
    }
  }, [toasts, heights])

  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden) {
        pauseToasts()
      } else {
        resumeToasts()
      }
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [])

  useEffect(() => {
    if (toasts.length === 0) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (document.querySelector('[role="dialog"]')) return
      const front = toasts.find((t) => !t.exiting)
      if (front) dismissToast(front.id)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [toasts])

  if (toasts.length === 0) return null

  const activeList = toasts.filter((t) => !t.exiting)
  const dir = isMobile ? 1 : -1

  let cumulativeOffset = 0
  const positionById = new Map<
    string,
    { y: number; scale: number; opacity: number; zIndex: number; hidden: boolean }
  >()

  activeList.forEach((item, index) => {
    const h = heights[item.id] || 60
    if (index === 0) {
      positionById.set(item.id, { y: 0, scale: 1, opacity: 1, zIndex: 30, hidden: false })
      cumulativeOffset += h + 8
    } else if (index < 3) {
      if (expanded) {
        positionById.set(item.id, {
          y: cumulativeOffset * dir,
          scale: 1,
          opacity: 1,
          zIndex: 30 - index,
          hidden: false,
        })
        cumulativeOffset += h + 8
      } else {
        positionById.set(item.id, {
          y: 10 * index * dir,
          scale: Number((1 - index * 0.045).toFixed(3)),
          opacity: Number((1 - index * 0.16).toFixed(2)),
          zIndex: 30 - index,
          hidden: false,
        })
      }
    } else {
      positionById.set(item.id, {
        y: 16 * dir,
        scale: 0.9,
        opacity: 0,
        zIndex: 10,
        hidden: true,
      })
    }
  })

  const handlePointerDown = (item: ToastItem, e: ReactPointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null
    if (target?.closest('button')) return
    dragRef.current = {
      id: item.id,
      startX: e.clientX,
      startTime: Date.now(),
      dx: 0,
    }
    const card = cardRefs.current[item.id]
    if (card) {
      card.style.transition = 'none'
      card.setPointerCapture?.(e.pointerId)
    }
    pauseToasts()
  }

  const handlePointerMove = (item: ToastItem, e: ReactPointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current
    if (!drag || drag.id !== item.id) return
    drag.dx = e.clientX - drag.startX
    const card = cardRefs.current[item.id]
    if (card) {
      card.style.transform = `translate3d(${drag.dx}px, 0, 0)`
      card.style.opacity = String(Math.max(0.25, 1 - Math.abs(drag.dx) / 160))
    }
  }

  const handlePointerFinish = (item: ToastItem) => {
    const drag = dragRef.current
    if (!drag || drag.id !== item.id) return
    const elapsed = Math.max(1, Date.now() - drag.startTime)
    const velocity = Math.abs(drag.dx) / elapsed
    const shouldDismiss = Math.abs(drag.dx) >= 64 || velocity > 0.11
    const card = cardRefs.current[item.id]
    dragRef.current = null
    if (shouldDismiss) {
      if (card) {
        const direction = drag.dx < 0 ? -1 : 1
        card.style.transition = 'transform 180ms var(--ease-out), opacity 160ms ease'
        card.style.transform = `translate3d(${direction * Math.max(160, Math.abs(drag.dx) + 80)}px, 0, 0)`
        card.style.opacity = '0'
      }
      dismissToast(item.id)
    } else if (card) {
      card.style.transition = ''
      card.style.transform = ''
      card.style.opacity = ''
    }
    resumeToasts()
  }

  return (
    <div
      className={`toast-viewport${isMobile ? ' is-mobile-top' : ' is-desktop-bottom'}`}
      aria-label="Notifikasi aplikasi"
    >
      <div
        className="toast-stack"
        onMouseEnter={() => {
          setExpanded(true)
          pauseToasts()
        }}
        onMouseLeave={() => {
          setExpanded(false)
          resumeToasts()
        }}
      >
        {toasts.map((item) => {
          const Icon = TONE_ICON[item.tone]
          const isMounted = Boolean(mountedIds[item.id])
          const dataState = item.exiting ? 'exiting' : isMounted ? 'open' : 'entering'
          const pos = positionById.get(item.id)

          const dynamicStyle: CSSProperties | undefined =
            !item.exiting && isMounted && pos
              ? {
                  zIndex: pos.zIndex,
                  opacity: pos.opacity,
                  transform: `translate3d(0, ${pos.y}px, 0) scale(${pos.scale})`,
                  pointerEvents: pos.hidden ? 'none' : 'auto',
                }
              : undefined

          return (
            <div
              key={item.id}
              ref={(el) => {
                cardRefs.current[item.id] = el
              }}
              role={item.tone === 'error' ? 'alert' : 'status'}
              aria-live={item.tone === 'error' ? 'assertive' : 'polite'}
              className={`toast-card tone-${item.tone}`}
              data-state={dataState}
              style={dynamicStyle}
              onPointerDown={(e) => handlePointerDown(item, e)}
              onPointerMove={(e) => handlePointerMove(item, e)}
              onPointerUp={() => handlePointerFinish(item)}
              onPointerCancel={() => handlePointerFinish(item)}
              onLostPointerCapture={() => handlePointerFinish(item)}
            >
              <div className="toast-icon" aria-hidden="true">
                <Icon size={17} />
              </div>

              <div className="toast-body">
                <div className="toast-title">{item.title}</div>
                {item.description && <div className="toast-sub">{item.description}</div>}
              </div>

              <div className="toast-actions">
                {item.action && (
                  <button
                    type="button"
                    className="toast-action-btn"
                    onClick={() => {
                      const act = item.action
                      dismissToast(item.id)
                      if (act?.onClick) act.onClick()
                      if (act?.to) navigate(act.to)
                    }}
                  >
                    {item.action.label}
                  </button>
                )}

                <button
                  type="button"
                  className="toast-close-btn"
                  aria-label="Tutup notifikasi"
                  onClick={() => dismissToast(item.id)}
                >
                  <X size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
