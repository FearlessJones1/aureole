export const BIN_COUNT = 64
export const WAVE_COUNT = 96

export type ThemeId = 'gold' | 'violet' | 'tide' | 'rose' | 'glacier'

export type Theme = {
  id: ThemeId
  name: string
  background: string
  /** Translucent fill used to leave a short trail between frames. */
  trail: string
  /** Low, middle, and tip colors. Gold is amber → rich gold → pale glow. */
  stops: [string, string, string]
  glow: string
  ink: string
}

export const THEMES: readonly Theme[] = [
  {
    id: 'gold',
    name: 'Gold & Black',
    background: '#000000',
    trail: 'rgba(0, 0, 0, 0.28)',
    stops: ['#9a3412', '#e0b044', '#f8e7b4'],
    glow: '#f6e0a4',
    ink: '#f8e7b4',
  },
  {
    id: 'violet',
    name: 'Violet',
    background: '#07060d',
    trail: 'rgba(7, 6, 13, 0.3)',
    stops: ['#4c1d95', '#a78bfa', '#f5f3ff'],
    glow: '#ddd6fe',
    ink: '#f5f3ff',
  },
  {
    id: 'tide',
    name: 'Tide',
    background: '#031018',
    trail: 'rgba(3, 16, 24, 0.3)',
    stops: ['#0e7490', '#22d3ee', '#ecfeff'],
    glow: '#a5f3fc',
    ink: '#ecfeff',
  },
  {
    id: 'rose',
    name: 'Rose Ember',
    background: '#120208',
    trail: 'rgba(18, 2, 8, 0.3)',
    stops: ['#9f1239', '#fb7185', '#ffe4e6'],
    glow: '#fecdd3',
    ink: '#ffe4e6',
  },
  {
    id: 'glacier',
    name: 'Glacier',
    background: '#070b10',
    trail: 'rgba(7, 11, 16, 0.32)',
    stops: ['#1e3a5f', '#93c5fd', '#f8fafc'],
    glow: '#e2e8f0',
    ink: '#f8fafc',
  },
]

export const DEFAULT_THEME_ID: ThemeId = 'gold'

export function isThemeId(value: string): value is ThemeId {
  return THEMES.some((theme) => theme.id === value)
}

export function themeById(id: ThemeId): Theme {
  return THEMES.find((theme) => theme.id === id) ?? THEMES[0]!
}

export type Bands = {
  bass: number
  low: number
  mid: number
  presence: number
  air: number
  energy: number
  onset: number
  bins: Float32Array
  wave: Float32Array
}

export function createBands(): Bands {
  return {
    bass: 0,
    low: 0,
    mid: 0,
    presence: 0,
    air: 0,
    energy: 0,
    onset: 0,
    bins: new Float32Array(BIN_COUNT),
    wave: new Float32Array(WAVE_COUNT),
  }
}

function follow(prev: number, next: number, dt: number): number {
  const rate = next > prev ? 16 : 3.4
  const k = 1 - Math.exp(-dt * rate)
  return prev + (next - prev) * k
}

function rangeAverage(
  freq: Uint8Array<ArrayBuffer>,
  sampleRate: number,
  minHz: number,
  maxHz: number,
): number {
  const hzPerBin = sampleRate / 2 / freq.length
  const start = Math.max(1, Math.floor(minHz / hzPerBin))
  const end = Math.min(freq.length - 1, Math.ceil(maxHz / hzPerBin))
  if (end <= start) return 0
  let sum = 0
  for (let i = start; i <= end; i++) sum += freq[i] ?? 0
  return sum / (end - start + 1) / 255
}

export function byteBuffer(length: number): Uint8Array<ArrayBuffer> {
  return new Uint8Array(new ArrayBuffer(length))
}

export function readAnalyser(
  analyser: AnalyserNode,
  freq: Uint8Array<ArrayBuffer>,
  time: Uint8Array<ArrayBuffer>,
  bands: Bands,
  sensitivity: number,
  dt: number,
): void {
  analyser.getByteFrequencyData(freq)
  analyser.getByteTimeDomainData(time)

  const gain = Math.max(0.2, sensitivity)
  const sampleRate = analyser.context.sampleRate
  const bass = Math.min(1, rangeAverage(freq, sampleRate, 28, 140) * gain * 1.35)
  const low = Math.min(1, rangeAverage(freq, sampleRate, 140, 420) * gain * 1.2)
  const mid = Math.min(1, rangeAverage(freq, sampleRate, 420, 1800) * gain)
  const presence = Math.min(1, rangeAverage(freq, sampleRate, 1800, 5200) * gain)
  const air = Math.min(1, rangeAverage(freq, sampleRate, 5200, 12000) * gain * 1.15)
  const energy = Math.min(1, bass * 0.38 + low * 0.24 + mid * 0.2 + presence * 0.12 + air * 0.06)
  const flux = Math.max(0, energy - bands.energy)

  bands.bass = follow(bands.bass, bass, dt)
  bands.low = follow(bands.low, low, dt)
  bands.mid = follow(bands.mid, mid, dt)
  bands.presence = follow(bands.presence, presence, dt)
  bands.air = follow(bands.air, air, dt)
  bands.energy = follow(bands.energy, energy, dt)
  bands.onset = Math.min(1, bands.onset * Math.exp(-dt * 8) + flux * 7)

  const maxBin = Math.max(8, Math.floor(freq.length * 0.7))
  const minBin = 2
  for (let i = 0; i < BIN_COUNT; i++) {
    const t0 = i / BIN_COUNT
    const t1 = (i + 1) / BIN_COUNT
    const a = Math.min(maxBin - 1, Math.floor(minBin * (maxBin / minBin) ** t0))
    const b = Math.min(maxBin, Math.max(a + 1, Math.floor(minBin * (maxBin / minBin) ** t1)))
    let sum = 0
    for (let k = a; k < b; k++) sum += freq[k] ?? 0
    const raw = Math.min(1, (sum / (b - a) / 255) * gain * 1.15)
    bands.bins[i] = follow(bands.bins[i] ?? 0, raw, dt)
  }

  const step = time.length / WAVE_COUNT
  for (let i = 0; i < WAVE_COUNT; i++) {
    const sample = time[Math.min(time.length - 1, Math.floor(i * step))] ?? 128
    bands.wave[i] = sample / 128 - 1
  }
}

/** A still gold ring for the screen before any sound starts. */
export function paintIdle(bands: Bands): void {
  for (let i = 0; i < bands.bins.length; i++) {
    const t = i / (bands.bins.length - 1)
    bands.bins[i] = 0.07 + Math.sin(t * Math.PI) * 0.05
  }
  for (let i = 0; i < bands.wave.length; i++) {
    bands.wave[i] = Math.sin((i / bands.wave.length) * Math.PI * 2) * 0.06
  }
  bands.bass = 0.1
  bands.low = 0.08
  bands.mid = 0.06
  bands.presence = 0.04
  bands.air = 0.03
  bands.energy = 0.08
  bands.onset = 0
}
