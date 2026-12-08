import { useEffect, useRef, type RefObject } from 'react'

export interface UseSwipeTabsOptions<T> {
  items: readonly T[]
  activeItem: T
  onChange: (next: T) => void
  disabled?: boolean
  /** When true, swiping past the first/last item lets an outer swipe host (e.g. AppShell) handle it. */
  edgePassthrough?: boolean
}

const EDGE_GUARD_PX = 18
const AXIS_LOCK_PX = 8
const COMMIT_DISTANCE_PX = 48
const FLICK_MIN_DISTANCE_PX = 20
const FLICK_MIN_VELOCITY = 0.25
const SOFT_DRAG_LIMIT_PX = 38
const EDGE_DRAG_LIMIT_PX = 16
const SOFT_SNAP_TRANSITION =
  'transform 280ms cubic-bezier(0.22, 1, 0.36, 1), opacity 240ms ease-out'
const SOFT_ENTER_TRANSITION =
  'transform 290ms cubic-bezier(0.22, 1, 0.36, 1), opacity 250ms ease-out'

const INTERACTIVE_BLOCK_SELECTOR =
  'input, textarea, select, [contenteditable="true"], [role="slider"], [role="switch"], [role="dialog"], .modal-backdrop, .toast-card, [data-glass-host], [data-swipe-ignore]'

const claimedTouches = new Set<number>()

function isBlockedInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  return Boolean(target.closest(INTERACTIVE_BLOCK_SELECTOR))
}

function hasHorizontalScrollRoom(
  target: EventTarget | null,
  boundary: HTMLElement,
  dx: number,
): boolean {
  if (!(target instanceof Element)) return false
  let node: HTMLElement | null = target instanceof HTMLElement ? target : target.parentElement
  while (node && node !== boundary) {
    if (node.scrollWidth > node.clientWidth + 6) {
      const overflowX = getComputedStyle(node).overflowX
      if (overflowX === 'auto' || overflowX === 'scroll') {
        const canScrollRight = node.scrollLeft + node.clientWidth < node.scrollWidth - 2
        const canScrollLeft = node.scrollLeft > 2
        if ((dx < 0 && canScrollRight) || (dx > 0 && canScrollLeft)) {
          return true
        }
      }
    }
    node = node.parentElement
  }
  return false
}

function softRubberOffset(dx: number, limit: number): number {
  const abs = Math.abs(dx)
  const damped = limit * (1 - 1 / (1 + abs / (limit * 2.6)))
  return dx < 0 ? -damped : damped
}

export function useSwipeTabs<T, E extends HTMLElement = HTMLDivElement>({
  items,
  activeItem,
  onChange,
  disabled = false,
  edgePassthrough = false,
}: UseSwipeTabsOptions<T>): {
  ref: RefObject<E | null>
  motionRef: RefObject<HTMLDivElement | null>
} {
  const ref = useRef<E | null>(null)
  const motionRef = useRef<HTMLDivElement | null>(null)
  const latest = useRef({ items, activeItem, onChange, disabled, edgePassthrough })
  latest.current = { items, activeItem, onChange, disabled, edgePassthrough }

  useEffect(() => {
    const el = ref.current
    if (!el) return

    let activeTouchId: number | null = null
    let touchTarget: EventTarget | null = null
    let startX = 0
    let startY = 0
    let startTime = 0
    let lastX = 0
    let lastTime = 0
    let lastMoveDx = 0
    let lastMoveDt = 1
    let axis: 'none' | 'x' | 'y' = 'none'
    let owned = false
    let cleanupTimer: number | null = null

    const getMotionEl = (): HTMLElement => motionRef.current ?? el

    const clearMotion = () => {
      const targetEl = getMotionEl()
      targetEl.style.transition = ''
      targetEl.style.transform = ''
      targetEl.style.opacity = ''
    }

    const snapBack = () => {
      const targetEl = getMotionEl()
      if (!targetEl.style.transform && !targetEl.style.opacity) return
      targetEl.style.transition = SOFT_SNAP_TRANSITION
      targetEl.style.transform = 'translate3d(0, 0, 0)'
      targetEl.style.opacity = '1'
      if (cleanupTimer !== null) window.clearTimeout(cleanupTimer)
      cleanupTimer = window.setTimeout(() => {
        cleanupTimer = null
        clearMotion()
      }, 290)
    }

    const playSoftEnter = (direction: 1 | -1) => {
      const targetEl = getMotionEl()
      if (cleanupTimer !== null) window.clearTimeout(cleanupTimer)
      targetEl.style.transition = 'none'
      targetEl.style.transform = `translate3d(${direction * 26}px, 0, 0)`
      targetEl.style.opacity = '0.38'
      void targetEl.offsetWidth
      targetEl.style.transition = SOFT_ENTER_TRANSITION
      targetEl.style.transform = 'translate3d(0, 0, 0)'
      targetEl.style.opacity = '1'
      cleanupTimer = window.setTimeout(() => {
        cleanupTimer = null
        clearMotion()
      }, 300)
    }

    const resetTouch = (id: number | null) => {
      if (id !== null && owned) {
        claimedTouches.delete(id)
      }
      activeTouchId = null
      touchTarget = null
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
      if (isBlockedInteractiveTarget(e.target)) return

      activeTouchId = touch.identifier
      touchTarget = e.target
      startX = touch.clientX
      startY = touch.clientY
      lastX = touch.clientX
      startTime = e.timeStamp || Date.now()
      lastTime = startTime
      lastMoveDx = 0
      lastMoveDt = 1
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
        if (Math.abs(dy) >= Math.abs(dx) || Math.abs(dx) < Math.abs(dy) * 1.05) {
          axis = 'y'
          return
        }
        if (hasHorizontalScrollRoom(touchTarget, el, dx)) {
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

      const moveNow = e.timeStamp || Date.now()
      if (touch.clientX !== lastX) {
        lastMoveDx = touch.clientX - lastX
        lastMoveDt = Math.max(1, moveNow - lastTime)
      }
      lastX = touch.clientX
      lastTime = moveNow

      const cfg = latest.current
      const idx = cfg.items.indexOf(cfg.activeItem)
      const dir: 1 | -1 = dx < 0 ? 1 : -1
      const hasTarget = idx >= 0 && idx + dir >= 0 && idx + dir < cfg.items.length
      const limit = hasTarget ? SOFT_DRAG_LIMIT_PX : EDGE_DRAG_LIMIT_PX
      const offset = softRubberOffset(dx, limit)
      const progress = Math.min(1, Math.abs(offset) / SOFT_DRAG_LIMIT_PX)
      const targetEl = getMotionEl()
      targetEl.style.transition = 'none'
      targetEl.style.transform = `translate3d(${offset.toFixed(1)}px, 0, 0)`
      targetEl.style.opacity = hasTarget ? (1 - progress * 0.14).toFixed(3) : '1'
    }

    const onTouchEnd = (e: TouchEvent) => {
      if (activeTouchId === null) return
      const touch = Array.from(e.changedTouches).find((t) => t.identifier === activeTouchId)
      if (!touch) return

      const wasHorizontal = axis === 'x' && owned
      const dx = touch.clientX - startX
      const now = e.timeStamp || Date.now()
      const dt = Math.max(1, now - startTime)
      const endDelta = touch.clientX - lastX
      const recentDelta = endDelta !== 0 ? endDelta : lastMoveDx
      const recentDt = endDelta !== 0 ? Math.max(1, now - lastTime) : lastMoveDt
      const sameDir = recentDelta === 0 || recentDelta * dx > 0
      const vx = sameDir ? Math.abs(recentDelta) / recentDt : 0
      const avgVx = Math.abs(dx) / dt
      const speed = sameDir ? Math.max(vx, avgVx) : 0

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
        playSoftEnter(dir)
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
      clearMotion()
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('touchend', onTouchEnd)
      el.removeEventListener('touchcancel', onTouchEnd)
    }
  }, [])

  return { ref, motionRef }
}
