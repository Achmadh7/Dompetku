import { act, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { useSwipeTabs } from '../hooks/useSwipeTabs'

function createTouchEvent(
  type: 'touchstart' | 'touchmove' | 'touchend' | 'touchcancel',
  x: number,
  y: number,
  id = 1,
): Event {
  const evt = new Event(type, { bubbles: true, cancelable: true })
  const touch = { identifier: id, clientX: x, clientY: y }
  Object.defineProperty(evt, 'touches', {
    value: type === 'touchend' || type === 'touchcancel' ? [] : [touch],
  })
  Object.defineProperty(evt, 'changedTouches', { value: [touch] })
  return evt
}

function performSwipe(el: Element, fromX: number, toX: number, fromY = 200, toY = 200, id = 1) {
  act(() => {
    el.dispatchEvent(createTouchEvent('touchstart', fromX, fromY, id))
    el.dispatchEvent(createTouchEvent('touchmove', (fromX + toX) / 2, (fromY + toY) / 2, id))
    el.dispatchEvent(createTouchEvent('touchmove', toX, toY, id))
    el.dispatchEvent(createTouchEvent('touchend', toX, toY, id))
  })
}

describe('useSwipeTabs', () => {
  it('switches tabs on horizontal swipe left/right and ignores vertical scroll', () => {
    const onChange = vi.fn()
    function Harness() {
      const [tab, setTab] = useState<'a' | 'b' | 'c'>('b')
      const { ref } = useSwipeTabs({
        items: ['a', 'b', 'c'] as const,
        activeItem: tab,
        onChange: (next) => {
          setTab(next)
          onChange(next)
        },
      })
      return (
        <div ref={ref} data-testid="swipe-area">
          active:{tab}
        </div>
      )
    }

    render(<Harness />)
    const area = screen.getByTestId('swipe-area')

    // Vertical scroll should not change tab
    performSwipe(area, 200, 208, 120, 320, 1)
    expect(onChange).not.toHaveBeenCalled()

    // Swipe left -> next tab ('c')
    performSwipe(area, 260, 160, 200, 205, 2)
    expect(onChange).toHaveBeenLastCalledWith('c')

    // Swipe right -> previous tab ('b')
    performSwipe(area, 120, 220, 200, 202, 3)
    expect(onChange).toHaveBeenLastCalledWith('b')
  })

  it('ignores edge-guard touches and interactive controls (inputs, sliders, switches)', () => {
    const onChange = vi.fn()
    function Harness() {
      const { ref } = useSwipeTabs({
        items: ['a', 'b'] as const,
        activeItem: 'a',
        onChange,
      })
      return (
        <div ref={ref} data-testid="swipe-area">
          <input aria-label="Nominal" />
          <div role="slider" aria-label="Konfirmasi" />
          <button type="button" role="switch" aria-checked="false" aria-label="Toggle" />
        </div>
      )
    }

    Object.defineProperty(window, 'innerWidth', { value: 390, configurable: true })
    render(<Harness />)

    // Edge guard (< 24px from left edge)
    performSwipe(screen.getByTestId('swipe-area'), 10, 140, 200, 200, 10)
    // Interactive children
    performSwipe(screen.getByLabelText('Nominal'), 220, 100, 200, 200, 11)
    performSwipe(screen.getByRole('slider', { name: 'Konfirmasi' }), 220, 100, 200, 200, 12)
    performSwipe(screen.getByRole('switch', { name: 'Toggle' }), 220, 100, 200, 200, 13)

    expect(onChange).not.toHaveBeenCalled()
  })

  it('handles nested sub-tabs first and passes through at first/last boundary to parent tabs', () => {
    const onOuter = vi.fn()
    const onInner = vi.fn()

    function NestedHarness() {
      const [outer, setOuter] = useState<'anggaran' | 'dompet' | 'pengaturan'>('dompet')
      const [inner, setInner] = useState<'wallets' | 'tagihan'>('wallets')
      const outerSwipe = useSwipeTabs({
        items: ['anggaran', 'dompet', 'pengaturan'] as const,
        activeItem: outer,
        onChange: (next) => {
          setOuter(next)
          onOuter(next)
        },
      })
      const innerSwipe = useSwipeTabs({
        items: ['wallets', 'tagihan'] as const,
        activeItem: inner,
        onChange: (next) => {
          setInner(next)
          onInner(next)
        },
        edgePassthrough: true,
      })
      return (
        <div ref={outerSwipe.ref} data-testid="outer">
          <div ref={innerSwipe.ref} data-testid="inner">
            {outer}:{inner}
          </div>
        </div>
      )
    }

    render(<NestedHarness />)
    const inner = screen.getByTestId('inner')

    // Swipe left inside 'wallets' -> moves inner to 'tagihan', outer untouched
    performSwipe(inner, 260, 150, 200, 200, 20)
    expect(onInner).toHaveBeenCalledWith('tagihan')
    expect(onOuter).not.toHaveBeenCalled()

    // Swipe left again at last inner tab ('tagihan') -> passes through to outer ('pengaturan')
    performSwipe(inner, 260, 150, 200, 200, 21)
    expect(onOuter).toHaveBeenCalledWith('pengaturan')
  })

  it('cancels swipe when user drags left then reverses back right before release', () => {
    const onChange = vi.fn()
    function CancelHarness() {
      const { ref } = useSwipeTabs({
        items: ['beranda', 'analitik'] as const,
        activeItem: 'beranda',
        onChange,
      })
      return <div ref={ref} data-testid="swipe-area" />
    }
    render(<CancelHarness />)
    const area = screen.getByTestId('swipe-area')

    act(() => {
      area.dispatchEvent(createTouchEvent('touchstart', 300, 200, 30))
      area.dispatchEvent(createTouchEvent('touchmove', 230, 202, 30))
      area.dispatchEvent(createTouchEvent('touchmove', 265, 202, 30))
      area.dispatchEvent(createTouchEvent('touchend', 265, 202, 30))
    })

    expect(onChange).not.toHaveBeenCalled()
  })

  it('plays directional soft enter on click tab switch and opacity-only fade on sub-route transitionKey change', () => {
    vi.useFakeTimers()
    function ClickHarness({
      tab,
      routeKey,
      disabled = false,
    }: {
      tab: 'a' | 'b' | 'c'
      routeKey?: string
      disabled?: boolean
    }) {
      const { ref, motionRef } = useSwipeTabs({
        items: ['a', 'b', 'c'] as const,
        activeItem: tab,
        onChange: vi.fn(),
        disabled,
        transitionKey: routeKey,
      })
      return (
        <div ref={ref}>
          <div ref={motionRef} data-testid="motion-box">
            {tab}:{routeKey ?? tab}
          </div>
        </div>
      )
    }

    const { rerender } = render(<ClickHarness tab="a" routeKey="/a" />)
    const box = screen.getByTestId('motion-box')
    expect(box.style.transition).toBe('')

    rerender(<ClickHarness tab="c" routeKey="/c" />)
    expect(box.style.transform).toMatch(/^translate3d\(0(px)?,\s*0(px)?,\s*0(px)?\)$/)
    expect(box.style.opacity).toBe('1')
    expect(box.style.transition).toContain('250ms')

    act(() => {
      vi.advanceTimersByTime(270)
    })
    expect(box.style.transition).toBe('')
    expect(box.style.transform).toBe('')

    rerender(<ClickHarness tab="a" routeKey="/laporan" disabled />)
    expect(box.style.transform).toBe('')
    expect(box.style.opacity).toBe('1')
    expect(box.style.transition).toContain('220ms')

    act(() => {
      vi.advanceTimersByTime(270)
    })

    function OrderedHarness({ routeKey, disabled }: { routeKey: string; disabled: boolean }) {
      const { ref, motionRef } = useSwipeTabs({
        items: ['/beranda', '/analitik', '/anggaran', '/dompet'] as const,
        activeItem: '/beranda',
        onChange: vi.fn(),
        disabled,
        transitionKey: routeKey,
        transitionItems: ['/beranda', '/analitik', '/anggaran', '/dompet', '/laporan', '/pengaturan/kategori'],
      })
      return (
        <div ref={ref}>
          <div ref={motionRef} data-testid="ordered-box">
            {routeKey}
          </div>
        </div>
      )
    }

    const ordered = render(<OrderedHarness routeKey="/dompet" disabled={false} />)
    const orderedBox = ordered.getByTestId('ordered-box')

    ordered.rerender(<OrderedHarness routeKey="/laporan" disabled />)
    expect(orderedBox.style.transform).toMatch(/^translate3d\(0(px)?,\s*0(px)?,\s*0(px)?\)$/)
    expect(orderedBox.style.transition).toContain('250ms')

    act(() => {
      vi.advanceTimersByTime(270)
    })

    ordered.rerender(<OrderedHarness routeKey="/pengaturan/kategori" disabled />)
    expect(orderedBox.style.transform).toMatch(/^translate3d\(0(px)?,\s*0(px)?,\s*0(px)?\)$/)
    expect(orderedBox.style.transition).toContain('250ms')

    act(() => {
      vi.advanceTimersByTime(270)
    })
    vi.useRealTimers()
  })
})
