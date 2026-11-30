import type { AudioEngine } from '../audio/engine.ts'
import { createDrawState, drawFrame } from './draw.ts'
import { byteBuffer, createBands, paintIdle, readAnalyser, type Theme } from './model.ts'

export type StageHooks = {
  getTheme: () => Theme
  getSensitivity: () => number
  onLevel: (energy: number) => void
}

export type Stage = {
  destroy: () => void
}

export function mountStage(
  canvas: HTMLCanvasElement,
  engine: AudioEngine,
  hooks: StageHooks,
): Stage {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser cannot draw on a canvas.')

  const bands = createBands()
  const drawState = createDrawState()
  const freq = () => engine.getAnalyser()
  let freqBuf: Uint8Array<ArrayBuffer> | null = null
  let timeBuf: Uint8Array<ArrayBuffer> | null = null
  let last = performance.now()
  let lastLevel = 0
  let lastTheme = ''
  let paintedIdle = false
  let raf = 0

  const fit = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const rect = canvas.getBoundingClientRect()
    const width = Math.max(1, Math.round(rect.width * dpr))
    const height = Math.max(1, Math.round(rect.height * dpr))
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
      lastTheme = ''
      paintedIdle = false
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    return { width: rect.width, height: rect.height }
  }

  const frame = (now: number) => {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
    last = now
    const { width, height } = fit()
    if (width < 2 || height < 2) return

    const theme = hooks.getTheme()
    const running = engine.getMode() !== 'idle'
    if (theme.id !== lastTheme) {
      ctx.fillStyle = theme.background
      ctx.fillRect(0, 0, width, height)
      lastTheme = theme.id
      paintedIdle = false
    }

    const analyser = freq()
    if (running && analyser) {
      paintedIdle = false
      let frequency = freqBuf
      let waveform = timeBuf
      if (!frequency || !waveform || frequency.length !== analyser.frequencyBinCount) {
        frequency = byteBuffer(analyser.frequencyBinCount)
        waveform = byteBuffer(analyser.fftSize)
        freqBuf = frequency
        timeBuf = waveform
      }
      const step = dt || 0.016
      readAnalyser(analyser, frequency, waveform, bands, hooks.getSensitivity(), step)
      drawFrame(ctx, width, height, bands, theme, drawState, step, true)
      if (now - lastLevel > 120) {
        lastLevel = now
        hooks.onLevel(bands.energy)
      }
      return
    }

    if (!paintedIdle) {
      paintIdle(bands)
      drawFrame(ctx, width, height, bands, theme, drawState, 0, false)
      paintedIdle = true
      hooks.onLevel(0)
    }
  }

  raf = requestAnimationFrame(frame)
  const observer = new ResizeObserver(() => {
    lastTheme = ''
  })
  observer.observe(canvas)
  observer.observe(canvas.parentElement ?? canvas)

  return {
    destroy() {
      cancelAnimationFrame(raf)
      observer.disconnect()
    },
  }
}
