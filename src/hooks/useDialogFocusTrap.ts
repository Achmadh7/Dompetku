import { useEffect, type RefObject } from 'react'

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ')

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.offsetParent !== null || el.getClientRects().length > 0,
  )
}

export function useDialogFocusTrap(params: {
  open: boolean
  containerRef: RefObject<HTMLElement | null>
  onClose?: () => void
  disabled?: boolean
}): void {
  const { open, containerRef, onClose, disabled = false } = params

  useEffect(() => {
    if (!open) return
    const previousActive =
      document.activeElement instanceof HTMLElement ? document.activeElement : null
    const container = containerRef.current

    if (container && !container.contains(document.activeElement)) {
      const focusables = getFocusableElements(container)
      if (focusables.length > 0) {
        focusables[0].focus()
      } else {
        container.focus()
      }
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!disabled && onClose) {
          e.preventDefault()
          onClose()
        }
        return
      }
      if (e.key !== 'Tab') return
      const currentContainer = containerRef.current
      if (!currentContainer) return
      const focusables = getFocusableElements(currentContainer)
      if (focusables.length === 0) return

      const first = focusables[0]
      const last = focusables[focusables.length - 1]
      const active = document.activeElement as HTMLElement | null

      if (e.shiftKey) {
        if (!active || active === first || !currentContainer.contains(active)) {
          e.preventDefault()
          last.focus()
        }
      } else if (!active || active === last || !currentContainer.contains(active)) {
        e.preventDefault()
        first.focus()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
      if (previousActive && previousActive.isConnected) {
        previousActive.focus()
      }
    }
  }, [open, containerRef, onClose, disabled])
}
