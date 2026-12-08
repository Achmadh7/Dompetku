import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { GlassLens } from '../components/liquid-glass/glass-lens'
import { GlassSlideToConfirm } from '../components/liquid-glass/glass-slide-to-confirm'
import { LiquidGlassSwitch } from '../components/liquid-glass/LiquidGlassSwitch'

describe('Liquid Glass Controls (non-WebGL fallback & accessibility)', () => {
  it('GlassSlideToConfirm confirms via keyboard, respects disabled, and recovers on error', async () => {
    const onConfirm = vi.fn().mockResolvedValueOnce(undefined)
    const { rerender } = render(
      <GlassSlideToConfirm onConfirm={onConfirm} disabled>
        Geser untuk hapus semua data
      </GlassSlideToConfirm>,
    )

    const slider = screen.getByRole('slider', { name: 'Geser untuk hapus semua data' })
    fireEvent.keyDown(slider, { key: 'End' })
    expect(onConfirm).not.toHaveBeenCalled()

    rerender(
      <GlassSlideToConfirm onConfirm={onConfirm} errorLabel="Gagal, geser ulang">
        Geser untuk hapus semua data
      </GlassSlideToConfirm>,
    )
    fireEvent.keyDown(slider, { key: 'End' })
    await waitFor(() => {
      expect(onConfirm).toHaveBeenCalledTimes(1)
    })

    const failing = vi.fn().mockRejectedValueOnce(new Error('wrong password'))
    render(
      <GlassSlideToConfirm onConfirm={failing} errorLabel="Verifikasi gagal">
        Geser untuk hapus akun
      </GlassSlideToConfirm>,
    )
    const failSlider = screen.getByRole('slider', { name: 'Geser untuk hapus akun' })
    fireEvent.keyDown(failSlider, { key: 'Enter' })
    await waitFor(() => {
      expect(failing).toHaveBeenCalledTimes(1)
      expect(failSlider).toHaveAttribute('data-state', 'idle')
    })
  })

  it('LiquidGlassSwitch preserves role="switch", toggles cleanly, and respects disabled', () => {
    const onChange = vi.fn()
    const { rerender } = render(
      <LiquidGlassSwitch
        checked={false}
        onChange={onChange}
        ariaLabel="Ingatkan jatuh tempo"
      />,
    )

    const sw = screen.getByRole('switch', { name: 'Ingatkan jatuh tempo' })
    expect(sw).toHaveAttribute('aria-checked', 'false')
    fireEvent.click(sw)
    expect(onChange).toHaveBeenCalledWith(true)

    rerender(
      <LiquidGlassSwitch
        checked
        onChange={onChange}
        ariaLabel="Ingatkan jatuh tempo"
        disabled
      />,
    )
    expect(sw).toHaveAttribute('aria-checked', 'true')
    fireEvent.click(sw)
    expect(onChange).toHaveBeenCalledTimes(1)
  })

  it('GlassLens mounts cleanly inside tablist without breaking tab accessibility', () => {
    const onSelect = vi.fn()
    render(
      <div role="tablist" data-glass-host="">
        <GlassLens value="a" />
        <button type="button" role="tab" aria-selected="true" onClick={() => onSelect('a')}>
          <span data-glass-highlight="" />
          Keuangan
        </button>
        <button type="button" role="tab" aria-selected="false" onClick={() => onSelect('b')}>
          Pengingat
        </button>
      </div>,
    )

    const second = screen.getByRole('tab', { name: 'Pengingat' })
    fireEvent.click(second)
    expect(onSelect).toHaveBeenCalledWith('b')
  })

  it('keeps GlassLens highlight background-color explicit and dock tooltips out of flex flow', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/liquid-glass.css'), 'utf8')
    const highlightBlock = css.match(/\.lg-lens-highlight\s*\{[^}]*\}/)?.[0] ?? ''
    expect(highlightBlock).toMatch(/background-color:\s*#e0f2fe/i)
    expect(css).not.toMatch(/\.apple-dock-tip\s*\{[^}]*position:\s*relative/i)
    expect(css).toContain('span:not([data-glass-highlight])')
  })
})
