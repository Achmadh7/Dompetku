import { act, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ToastHost } from '../components/ToastHost'
import {
  clearToasts,
  pauseToasts,
  resumeToasts,
  showToast,
} from '../services/toastService'

function mockViewport(isMobile: boolean) {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: query === '(max-width: 639px)' ? isMobile : false,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })) as typeof window.matchMedia
}

describe('toastService & ToastHost', () => {
  const originalMatchMedia = window.matchMedia

  beforeEach(() => {
    vi.useFakeTimers()
    clearToasts()
    mockViewport(false)
  })

  afterEach(() => {
    clearToasts()
    vi.useRealTimers()
    window.matchMedia = originalMatchMedia
    vi.restoreAllMocks()
  })

  it('caps active stack at 3, deduplicates by id, and respects pause/resume timers', () => {
    render(
      <MemoryRouter>
        <ToastHost />
      </MemoryRouter>,
    )

    act(() => {
      showToast({ id: 'a', tone: 'info', title: 'Notifikasi 1', durationMs: 3000 })
      showToast({ id: 'b', tone: 'success', title: 'Notifikasi 2', durationMs: 3000 })
      showToast({ id: 'c', tone: 'warning', title: 'Notifikasi 3', durationMs: 3000 })
      showToast({ id: 'd', tone: 'error', title: 'Notifikasi 4', durationMs: 3000 })
    })

    // Let requestAnimationFrame mount state settle inside act
    act(() => {
      vi.advanceTimersByTime(32)
    })

    // Oldest ('Notifikasi 1') exits so max 3 remain active after exit animation
    act(() => {
      vi.advanceTimersByTime(220)
    })
    expect(screen.queryByText('Notifikasi 1')).not.toBeInTheDocument()
    expect(screen.getByText('Notifikasi 4')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Notifikasi 4')

    // Deduplicate same id
    act(() => {
      showToast({ id: 'd', tone: 'error', title: 'Notifikasi 4 Baru', durationMs: 3000 })
    })
    expect(screen.queryByText('Notifikasi 4')).not.toBeInTheDocument()
    expect(screen.getByText('Notifikasi 4 Baru')).toBeInTheDocument()

    // Pause prevents expiry; resume lets it dismiss
    act(() => {
      pauseToasts()
      vi.advanceTimersByTime(5000)
    })
    expect(screen.getByText('Notifikasi 4 Baru')).toBeInTheDocument()

    act(() => {
      resumeToasts()
      vi.advanceTimersByTime(3500)
    })
    expect(screen.queryByText('Notifikasi 4 Baru')).not.toBeInTheDocument()
  })

  it('places toasts at top on mobile (< 640px), bottom-right on desktop, and executes action + Escape', () => {
    mockViewport(true)
    const onUndo = vi.fn()

    const { unmount } = render(
      <MemoryRouter initialEntries={['/dompet']}>
        <Routes>
          <Route path="/dompet" element={<div>Halaman Dompet</div>} />
          <Route path="/anggaran" element={<div>Halaman Anggaran</div>} />
        </Routes>
        <ToastHost />
      </MemoryRouter>,
    )

    act(() => {
      showToast({
        tone: 'info',
        title: 'Dompet OVO diarsipkan',
        action: { label: 'Urungkan', onClick: onUndo },
        durationMs: 5000,
      })
    })

    const region = screen.getByLabelText('Notifikasi aplikasi')
    expect(region).toHaveClass('is-mobile-top')

    fireEvent.click(screen.getByRole('button', { name: 'Urungkan' }))
    expect(onUndo).toHaveBeenCalledTimes(1)
    act(() => {
      vi.advanceTimersByTime(220)
    })

    unmount()
    mockViewport(false)

    render(
      <MemoryRouter initialEntries={['/beranda']}>
        <Routes>
          <Route path="/beranda" element={<div>Halaman Beranda</div>} />
          <Route path="/anggaran" element={<div>Halaman Anggaran</div>} />
        </Routes>
        <ToastHost />
      </MemoryRouter>,
    )

    act(() => {
      showToast({
        tone: 'warning',
        title: 'Anggaran terlampaui',
        action: { label: 'Cek', to: '/anggaran' },
        durationMs: 5000,
      })
    })

    expect(screen.getByLabelText('Notifikasi aplikasi')).toHaveClass('is-desktop-bottom')
    fireEvent.click(screen.getByRole('button', { name: 'Cek' }))
    expect(screen.getByText('Halaman Anggaran')).toBeInTheDocument()
    act(() => {
      vi.advanceTimersByTime(220)
    })

    act(() => {
      showToast({ tone: 'info', title: 'Tutup pakai Escape', durationMs: 5000 })
      vi.advanceTimersByTime(32)
    })
    fireEvent.keyDown(window, { key: 'Escape' })
    act(() => {
      vi.advanceTimersByTime(220)
    })
    expect(screen.queryByText('Tutup pakai Escape')).not.toBeInTheDocument()
  })
})
