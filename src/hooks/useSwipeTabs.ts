import { useEffect, useRef, type RefObject } from 'react'

export interface UseSwipeTabsOptions<T> {
  items: readonly T[]
  activeItem: T
  onChange: (next: T) => void
  disabled?: boolean
  /** When true, swiping past the first/last item lets an outer swipe host (e.g. AppShell) handle it. */
  edgePassthrough?: boolean
}

const EDGE_GUARD_PX = 24
const AXIS_LOCK_PX = 10
const COMMIT_DISTANCE_PX = 56
const FLICK_MIN_DISTANCE_PX = 24
const FLICK_MIN_VELOCITY = 0.32
const MAX_VISUAL_OFFSET_PX = 52
const DRAG_RESISTANCE = 0.26
const EDGE_RESISTANCE = 0.1
const RELEASE_EASE = 'transform 220ms cubic-bezier(0.23, 1, 0.32, 1)'

const INTERACTIVE_BLOCK_SELECTOR =
  'input, textarea, select, [contenteditable="true"], [role="slider"], [role="switch"], [role="dialog"], .modal-backdrop, .toast-card, [data-glass-host], [data-swipe-ignore]'

const claimedTouches = new Set<number>()

function shouldIgnoreSwipeTarget(target: EventTarget | null, boundary: HTMLElement): boolean {
  if (!(target instanceof Element)) return false
  if (target.closest(INTERACTIVE_BLOCK_SELECTOR)) return true

  let node: HTMLElement | null = target instanceof HTMLElement ? target : target.parentElement
  while (node && node !== boundary) {
    if (node.scrollWidth > node.clientWidth + 2) {
      const overflowX = getComputedStyle(node).overflowX
      if (overflowX === 'auto' || overflowX === 'scroll') return true
    }
    node = node.parentElement
  }
  return false
}

export function useSwipeTabs<T>({
  items,
  activeItem,
  onChange,
  disabled = false,
  edgePassthrough = false,
}: UseSwipeTabsOptions<T>): { ref: RefObject<HTMLDivElement | null> } {
  const ref = useRef<HTMLDivElement | null>(null)
  const latest = useRef({ items, activeItem, onChange, disabled, edgePassthrough })
  latest.current = { items, activeItem, onChange, disabled, edgePassthrough }

  useEffect(() => {
    const el = ref.current
    if (!el) return

    let activeTouchId: number | null = null
    let startX = 0
    let startY = 0
    let startTime = 0
    let lastX = 0
    let lastTime = 0
    let axis: 'none' | 'x' | 'y' = 'none'
    let owned = false
    let cleanupTimer: number | null = null

    const clearTransform = () => {
      el.style.transition = ''
      el.style.transform = ''
    }

    const snapBack = () => {
      if (!el.style.transform) return
      el.style.transition = RELEASE_EASE
      el.style.transform = 'translate3d(0, 0, 0)'
      if (cleanupTimer !== null) window.clearTimeout(cleanupTimer)
      cleanupTimer = window.setTimeout(() => {
        cleanupTimer = null
        clearTransform()
      }, 230)
    }

    const playEnterSlide = (direction: 1 | -1) => {
      const reduced =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      if (reduced) {
        clearTransform()
        return
      }
      if (cleanupTimer !== null) window.clearTimeout(cleanupTimer)
      el.style.transition = 'none'
      el.style.transform = `translate3d(${direction * 18}px, 0, 0)`
      void el.offsetWidth
      el.style.transition = 'transform 200ms cubic-bezier(0.23, 1, 0.32, 1)'
      el.style.transform = 'translate3d(0, 0, 0)'
      cleanupTimer = window.setTimeout(() => {
        cleanupTimer = null
        clearTransform()
      }, 210)
    }

    const resetTouch = (id: number | null) => {
      if (id !== null && owned) {
        claimedTouches.delete(id)
      }
      activeTouchId = null
      axis = 'none'
      owned = false
    }

    const onTouchStart = (e: TouchEvent) => {
      const cfg = latest.current
      if (cfg.disabled || cfg.items.length < 2) return
      if (e.touches.length !== 1) {
        resetTouch(activeTouchId)
        snapBack()
        return
      }
      const touch = e.touches[0]
      if (claimedTouches.has(touch.identifier)) return
      const vw = window.innerWidth || 0
      if (vw > EDGE_GUARD_PX * 3 && (touch.clientX < EDGE_GUARD_PX || touch.clientX > vw - EDGE_GUARD_PX)) {
        return
      }
      if (shouldIgnoreSwipeTarget(e.target, el)) return

      activeTouchId = touch.identifier
      startX = touch.clientX
      startY = touch.clientY
      lastX = touch.clientX
      startTime = e.timeStamp || Date.now()
      lastTime = startTime
      axis = 'none'
      owned = false
    }

    const onTouchMove = (e: TouchEvent) => {
      if (activeTouchId === null) return
      if (e.touches.length !== 1) {
        resetTouch(activeTouchId)
        snapBack()
        return
      }
      const touch = Array.from(e.touches).find((t) => t.identifier === activeTouchId)
      if (!touch) return
      if (!owned && claimedTouches.has(activeTouchId)) {
        resetTouch(activeTouchId)
        return
      }

      const dx = touch.clientX - startX
      const dy = touch.clientY - startY

      if (axis === 'none') {
        if (Math.abs(dx) < AXIS_LOCK_PX && Math.abs(dy) < AXIS_LOCK_PX) return
        if (Math.abs(dy) >= Math.abs(dx) || Math.abs(dx) < Math.abs(dy) * 1.2) {
          axis = 'y'
          return
        }
        const cfg = latest.current
        const idx = cfg.items.indexOf(cfg.activeItem)
        const dir: 1 | -1 = dx < 0 ? 1 : -1
        const hasTarget = idx >= 0 && idx + dir >= 0 && idx + dir < cfg.items.length
        if (!hasTarget && cfg.edgePassthrough) {
          axis = 'y'
          return
        }
        axis = 'x'
        owned = true
        claimedTouches.add(activeTouchId)
      }

      if (axis !== 'x') return

      lastX = touch.clientX
      lastTime = e.timeStamp || Date.now()

      const cfg = latest.current
      const idx = cfg.items.indexOf(cfg.activeItem)
      const dir: 1 | -1 = dx < 0 ? 1 : -1
      const hasTarget = idx >= 0 && idx + dir >= 0 && idx + dir < cfg.items.length
      const factor = hasTarget ? DRAG_RESISTANCE : EDGE_RESISTANCE
      const offset = Math.max(-MAX_VISUAL_OFFSET_PX, Math.min(MAX_VISUAL_OFFSET_PX, dx * factor))
      el.style.transition = 'none'
      el.style.transform = `translate3d(${offset.toFixed(1)}px, 0, 0)`
    }

    const onTouchEnd = (e: TouchEvent) => {
      if (activeTouchId === null) return
      const touch = Array.from(e.changedTouches).find((t) => t.identifier === activeTouchId)
      if (!touch) return

      const wasHorizontal = axis === 'x' && owned
      const dx = touch.clientX - startX
      const now = e.timeStamp || Date.now()
      const dt = Math.max(1, now - startTime)
      const recentDt = Math.max(1, now - lastTime)
      const vx = Math.abs(touch.clientX - lastX) / recentDt
      const avgVx = Math.abs(dx) / dt
      const speed = Math.max(vx, avgVx)

      resetTouch(activeTouchId)

      if (!wasHorizontal || e.type === 'touchcancel') {
        snapBack()
        return
      }

      const cfg = latest.current
      const idx = cfg.items.indexOf(cfg.activeItem)
      const dir: 1 | -1 = dx < 0 ? 1 : -1
      const nextIdx = idx + dir
      const passedDistance = Math.abs(dx) >= COMMIT_DISTANCE_PX
      const passedFlick = Math.abs(dx) >= FLICK_MIN_DISTANCE_PX && speed >= FLICK_MIN_VELOCITY

      if (idx >= 0 && nextIdx >= 0 && nextIdx < cfg.items.length && (passedDistance || passedFlick)) {
        cfg.onChange(cfg.items[nextIdx])
        playEnterSlide(dir)
        return
      }

      snapBack()
    }

    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: true })
    el.addEventListener('touchend', onTouchEnd, { passive: true })
    el.addEventListener('touchcancel', onTouchEnd, { passive: true })

    return () => {
      if (cleanupTimer !== null) window.clearTimeout(cleanupTimer)
      resetTouch(activeTouchId)
      clearTransform()
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('touchend', onTouchEnd)
      el.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [])

  return { ref }
}
