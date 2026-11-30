import type { Bands, Theme } from './model.ts'

export type DrawState = {
  spin: number
  time: number
  wasHot: boolean
  particles: Particle[]
  rings: Ring[]
}

type Particle = {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  size: number
  active: boolean
}

type Ring = {
  age: number
  active: boolean
}

const PARTICLE_COUNT = 72
const RING_COUNT = 6

export function createDrawState(): DrawState {
  return {
    spin: 0,
    time: 0,
    wasHot: false,
    particles: Array.from({ length: PARTICLE_COUNT }, () => ({
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      life: 0,
      size: 1,
      active: false,
    })),
    rings: Array.from({ length: RING_COUNT }, () => ({ age: 0, active: false })),
  }
}

function rgba(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16)
  const r = (value >> 16) & 255
  const g = (value >> 8) & 255
  const b = value & 255
  return `rgba(${r}, ${g}, ${b}, ${alpha})`
}

function spawnParticle(state: DrawState, x: number, y: number, angle: number, speed: number): void {
  const particle = state.particles.find((item) => !item.active)
  if (!particle) return
  particle.active = true
  particle.x = x
  particle.y = y
  particle.vx = Math.cos(angle) * speed
  particle.vy = Math.sin(angle) * speed
  particle.life = 1
  particle.size = 1.2 + Math.random() * 2.4
}

function spawnRing(state: DrawState): void {
  const ring = state.rings.find((item) => !item.active)
  if (!ring) return
  ring.active = true
  ring.age = 0
}

export function drawFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  bands: Bands,
  theme: Theme,
  state: DrawState,
  dt: number,
  raised: boolean,
): void {
  if (width < 2 || height < 2) return

  state.time += dt
  state.spin += dt * (0.12 + bands.energy * 0.55)

  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1
  ctx.fillStyle = dt === 0 ? theme.background : theme.trail
  ctx.fillRect(0, 0, width, height)

  const cx = width / 2
  const cy = height * (raised ? 0.4 : 0.48)
  const radius = Math.min(width, height) * (raised ? 0.3 : 0.27)
  const breath = 0.5 + 0.5 * Math.sin(state.time * 1.6)
  const glowRadius = radius * (0.42 + bands.bass * 0.85 + (dt === 0 ? 0 : breath * 0.04))

  const glow = ctx.createRadialGradient(cx, cy, radius * 0.05, cx, cy, glowRadius)
  glow.addColorStop(0, rgba(theme.stops[2], 0.28 + bands.bass * 0.55))
  glow.addColorStop(0.38, rgba(theme.stops[1], 0.16 + bands.mid * 0.22))
  glow.addColorStop(1, rgba(theme.stops[0], 0))
  ctx.fillStyle = glow
  ctx.beginPath()
  ctx.arc(cx, cy, glowRadius, 0, Math.PI * 2)
  ctx.fill()

  ctx.save()
  ctx.translate(cx, cy)

  ctx.strokeStyle = rgba(theme.stops[1], 0.28)
  ctx.lineWidth = 1
  const ticks = 72
  const tickInner = radius * 0.98
  const tickOuter = radius * 1.05
  for (let i = 0; i < ticks; i++) {
    const angle = (i / ticks) * Math.PI * 2
    ctx.globalAlpha = i % 6 === 0 ? 0.55 : 0.18
    ctx.beginPath()
    ctx.moveTo(Math.cos(angle) * tickInner, Math.sin(angle) * tickInner)
    ctx.lineTo(Math.cos(angle) * tickOuter, Math.sin(angle) * tickOuter)
    ctx.stroke()
  }
  ctx.globalAlpha = 1

  const bars = 72
  const half = bars / 2
  ctx.rotate(state.spin)
  for (let i = 0; i < bars; i++) {
    const mirror = i < half ? i : bars - 1 - i
    const binIndex = Math.min(
      bands.bins.length - 1,
      Math.floor((mirror / (half - 1)) * (bands.bins.length - 1)),
    )
    const value = bands.bins[binIndex] ?? 0
    const angle = (i / bars) * Math.PI * 2
    const inner = radius * 0.58
    const length = 8 + value * radius * 0.92
    const sweep = Math.cos(angle - state.time * 0.8)
    ctx.save()
    ctx.rotate(angle)
    const gradient = ctx.createLinearGradient(0, inner, 0, inner + length)
    gradient.addColorStop(0, theme.stops[0])
    gradient.addColorStop(0.55, theme.stops[1])
    gradient.addColorStop(1, theme.stops[2])
    ctx.strokeStyle = gradient
    ctx.globalAlpha = 0.28 + value * 0.72 + Math.max(0, sweep) * 0.08
    ctx.lineWidth = 2 + value * 2.2
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(0, inner)
    ctx.lineTo(0, inner + length)
    ctx.stroke()
    if (value > 0.45) {
      ctx.fillStyle = theme.stops[2]
      ctx.globalAlpha = (value - 0.45) * 1.4
      ctx.beginPath()
      ctx.arc(0, inner + length, 1.6 + value * 1.8, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }
  ctx.globalAlpha = 1

  ctx.beginPath()
  ctx.strokeStyle = rgba(theme.stops[2], 0.8)
  ctx.lineWidth = 1.4
  for (let i = 0; i < bands.wave.length; i++) {
    const angle = (i / bands.wave.length) * Math.PI * 2 - Math.PI / 2
    const wobble = (bands.wave[i] ?? 0) * radius * (0.08 + bands.energy * 0.12)
    const r = radius * 0.36 + wobble
    const x = Math.cos(angle) * r
    const y = Math.sin(angle) * r
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.closePath()
  ctx.stroke()

  ctx.beginPath()
  ctx.arc(0, 0, radius * 0.58, 0, Math.PI * 2)
  ctx.strokeStyle = rgba(theme.stops[1], 0.45)
  ctx.lineWidth = 1.25
  ctx.stroke()

  ctx.restore()

  const hot = bands.onset > 0.38 && dt > 0
  if (hot && !state.wasHot) {
    spawnRing(state)
    const burst = 4 + Math.round(bands.bass * 6)
    for (let i = 0; i < burst; i++) {
      const angle = Math.random() * Math.PI * 2
      const speed = 36 + Math.random() * 110 + bands.bass * 70
      spawnParticle(
        state,
        cx + Math.cos(angle) * radius * 0.34,
        cy + Math.sin(angle) * radius * 0.34,
        angle,
        speed,
      )
    }
  }
  state.wasHot = hot

  for (const ring of state.rings) {
    if (!ring.active) continue
    ring.age += dt
    const life = 1 - ring.age / 1.15
    if (life <= 0) {
      ring.active = false
      continue
    }
    ctx.beginPath()
    ctx.arc(cx, cy, radius * (0.5 + ring.age * 0.85), 0, Math.PI * 2)
    ctx.strokeStyle = rgba(theme.glow, life * 0.55)
    ctx.lineWidth = 2
    ctx.stroke()
  }

  ctx.globalCompositeOperation = 'lighter'
  for (const particle of state.particles) {
    if (!particle.active) continue
    particle.x += particle.vx * dt
    particle.y += particle.vy * dt
    particle.life -= dt * 0.65
    if (particle.life <= 0) {
      particle.active = false
      continue
    }
    ctx.fillStyle = rgba(theme.stops[2], particle.life * 0.85)
    ctx.beginPath()
    ctx.arc(particle.x, particle.y, particle.size * particle.life, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalCompositeOperation = 'source-over'
  ctx.globalAlpha = 1

  const vignette = ctx.createRadialGradient(cx, cy, radius * 0.8, cx, cy, Math.max(width, height) * 0.72)
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)')
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.62)')
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, width, height)
}
