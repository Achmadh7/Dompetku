import { useEffect, useRef } from 'react'
import { useTheme } from '../hooks/useTheme'

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
}

/**
 * Lightweight canvas particle-net background inspired by the Vanta.NET mockup.
 * Respects prefers-reduced-motion and requires zero external 3D runtime.
 */
export function VantaNetCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const { resolvedTheme } = useTheme()

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let animId = 0
    let width = window.innerWidth
    let height = window.innerHeight

    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const resize = () => {
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.floor(width * dpr)
      canvas.height = Math.floor(height * dpr)
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()

    const count = width < 640 ? 22 : 40
    const maxDist = width < 640 ? 120 : 155
    const particles: Particle[] = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.35,
      vy: (Math.random() - 0.5) * 0.35,
    }))

    const dotColor = resolvedTheme === 'dark' ? 'rgba(20, 184, 166, 0.55)' : 'rgba(15, 118, 110, 0.35)'
    const lineRgb = resolvedTheme === 'dark' ? '20, 184, 166' : '15, 118, 110'
    const maxAlpha = resolvedTheme === 'dark' ? 0.24 : 0.16

    const drawFrame = () => {
      ctx.clearRect(0, 0, width, height)

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i]
        if (!reducedMotion) {
          p.x += p.vx
          p.y += p.vy
          if (p.x < 0 || p.x > width) p.vx *= -1
          if (p.y < 0 || p.y > height) p.vy *= -1
        }

        ctx.fillStyle = dotColor
        ctx.beginPath()
        ctx.arc(p.x, p.y, 2, 0, Math.PI * 2)
        ctx.fill()

        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j]
          const dx = p.x - q.x
          const dy = p.y - q.y
          const dist = Math.hypot(dx, dy)
          if (dist < maxDist) {
            const alpha = (1 - dist / maxDist) * maxAlpha
            ctx.strokeStyle = `rgba(${lineRgb}, ${alpha.toFixed(3)})`
            ctx.lineWidth = 1
            ctx.beginPath()
            ctx.moveTo(p.x, p.y)
            ctx.lineTo(q.x, q.y)
            ctx.stroke()
          }
        }
      }

      if (!reducedMotion) {
        animId = window.requestAnimationFrame(drawFrame)
      }
    }

    drawFrame()
    window.addEventListener('resize', resize)

    return () => {
      window.removeEventListener('resize', resize)
      if (animId) window.cancelAnimationFrame(animId)
    }
  }, [resolvedTheme])

  return <canvas ref={canvasRef} className="vanta-canvas" aria-hidden="true" />
}
