// Adapted from bilalgursen/liquid-glass Switch.tsx (MIT) using native role="switch" without @ui-sdk.
import { useRef, type PointerEvent } from 'react'

import { drawTrack, scaleOptics } from './controls/glass/draw'
import { PRESS, pressedLens, saturate, sliderOptics, stepSpring, type Spring } from './controls/glass/physics'
import { useGlassCanvas } from './controls/glass/useGlassCanvas'

export interface LiquidGlassSwitchProps {
  checked: boolean
  onChange: (checked: boolean) => void
  ariaLabel: string
  disabled?: boolean
  color?: string
  size?: 'sm' | 'md' | 'lg'
}

const TRACK = { w: 137, h: 60 }
const KNOB = { w: 81, h: 51 }
const PAD = (TRACK.h - KNOB.h) / 2
const MARGIN = { x: 44, top: 32, bottom: 72 }
const HEIGHTS = { sm: 22, md: 28, lg: 34 }
const FLICK = { speed: 0.11, window: 80 }

export function LiquidGlassSwitch({
  checked,
  onChange,
  ariaLabel,
  disabled = false,
  color = '#0369A1',
  size = 'md',
}: LiquidGlassSwitchProps) {
  const unit = HEIGHTS[size] / TRACK.h
  const w = TRACK.w * unit
  const h = TRACK.h * unit
  const travel = TRACK.w - KNOB.w - PAD * 2

  const sim = useRef({
    pos: { x: checked ? 1 : 0, v: 0 } as Spring,
    press: { x: 0, v: 0 } as Spring,
    pressed: false,
    dragPos: null as number | null,
  })
  const drag = useRef<{
    id: number
    startX: number
    startPos: number
    moved: boolean
    trail: { x: number; t: number }[]
  } | null>(null)
  const skipNextClick = useRef(false)

  const { canvasRef, ready } = useGlassCanvas({
    width: (TRACK.w + MARGIN.x * 2) * unit,
    height: (TRACK.h + MARGIN.top + MARGIN.bottom) * unit,
    unit,
    cursorLight: true,
    step(dt, reduced) {
      const s = sim.current
      const target = s.dragPos ?? (checked ? 1 : 0)
      if (reduced) {
        s.pos = { x: target, v: 0 }
        s.press = { x: s.pressed ? 1 : 0, v: 0 }
        return false
      }
      const travelling = s.dragPos === null && Math.abs(s.pos.x - target) > 0.08
      const a =
        s.dragPos !== null
          ? stepSpring(s.pos, target, 40, 1, dt)
          : stepSpring(s.pos, target, 15, 0.72, dt)
      const b = stepSpring(s.press, s.pressed || travelling ? 1 : 0, PRESS.omega, PRESS.zeta, dt)
      return a || b
    },
    draw(bg, _fg, tokens) {
      const s = sim.current
      drawTrack(bg, {
        x: MARGIN.x * unit,
        y: (MARGIN.top + TRACK.h / 2) * unit,
        length: w,
        height: h,
        fillEnd: (MARGIN.x + TRACK.w) * unit,
        track: tokens.track,
        accent: color ?? tokens.accent,
        fillOpacity: saturate(s.pos.x),
      })
      const lensScale = 1.48
      const k = (KNOB.h * lensScale) / 120
      const o = { ...scaleOptics(sliderOptics, k), refraction: 24, cornerRadius: 999 }
      const lens = pressedLens(
        s.press.x,
        KNOB,
        { w: KNOB.w * lensScale, h: KNOB.h * lensScale },
        1,
        o,
      )
      return {
        ...lens,
        x: MARGIN.x + PAD + KNOB.w / 2 + s.pos.x * travel,
        y: MARGIN.top + TRACK.h / 2,
        stretchX: 1,
        stretchY: 1,
        shiftX: 0,
        frostCenter: '#ffffff',
        frostEdge: '#e6edf4',
      }
    },
  })

  const localX = (e: PointerEvent<HTMLButtonElement>) =>
    e.clientX - e.currentTarget.getBoundingClientRect().left

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (disabled || e.button !== 0 || drag.current) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    sim.current.pressed = true
    drag.current = {
      id: e.pointerId,
      startX: localX(e),
      startPos: checked ? 1 : 0,
      moved: false,
      trail: [{ x: localX(e), t: e.timeStamp }],
    }
  }

  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current
    if (!d || e.pointerId !== d.id) return
    d.trail.push({ x: localX(e), t: e.timeStamp })
    while (d.trail.length > 2 && e.timeStamp - d.trail[0].t > FLICK.window) d.trail.shift()
    const dx = localX(e) - d.startX
    if (!d.moved && Math.abs(dx) < 3) return
    d.moved = true
    sim.current.dragPos = saturate(d.startPos + dx / (travel * unit))
  }

  const onPointerUp = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current
    if (d && e.pointerId !== d.id) return
    drag.current = null
    const s = sim.current
    s.pressed = false
    if (!d) return
    if (e.type === 'pointercancel') {
      s.dragPos = null
      return
    }
    const first = d.trail[0]
    const span = e.timeStamp - first.t
    const speed = span > 0 && span <= FLICK.window * 2 ? (localX(e) - first.x) / span : 0
    const next = !d.moved
      ? !checked
      : Math.abs(speed) >= FLICK.speed
        ? speed > 0
        : (s.dragPos ?? 0) > 0.5
    s.dragPos = null
    skipNextClick.current = true
    if (next !== checked) onChange(next)
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      data-glass-ready={ready ? '' : undefined}
      className={`settings-switch lg-switch-btn${ready ? ' is-webgl' : ''}`}
      style={{ width: Math.round(w), height: Math.round(h) }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClick={() => {
        if (skipNextClick.current) {
          skipNextClick.current = false
          return
        }
        if (!disabled) onChange(!checked)
      }}
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="lg-switch-canvas"
        style={{
          left: -MARGIN.x * unit,
          top: -MARGIN.top * unit,
          width: (TRACK.w + MARGIN.x * 2) * unit,
          height: (TRACK.h + MARGIN.top + MARGIN.bottom) * unit,
        }}
      />
    </button>
  )
}

export default LiquidGlassSwitch
