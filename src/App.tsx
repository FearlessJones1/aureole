import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { createEngine, type AudioEngine, type ListenMode } from './lib/audio/engine.ts'
import { Button } from './components/ui/button.tsx'
import { Slider } from './components/ui/slider.tsx'
import {
  DEFAULT_THEME_ID,
  THEMES,
  isThemeId,
  themeById,
  type ThemeId,
} from './lib/visualizer/model.ts'
import { mountStage } from './lib/visualizer/stage.ts'

const THEME_KEY = 'aureole-theme'

function loadTheme(): ThemeId {
  try {
    const saved = localStorage.getItem(THEME_KEY)
    if (saved && isThemeId(saved)) return saved
  } catch {
    /* Private browsing can block storage. Gold stays the default. */
  }
  return DEFAULT_THEME_ID
}

function statusFor(mode: ListenMode, fileName: string | null): string {
  if (mode === 'mic') return 'Listening. Speak, sing, or play a song in the room.'
  if (mode === 'file') {
    return fileName ? `Playing ${fileName}. It loops until you stop.` : 'Playing. It loops until you stop.'
  }
  if (mode === 'demo') return 'A short pattern is playing, so you can see the light move.'
  return 'Tap once to start. The microphone and the song stay on this device.'
}

export default function App() {
  const shellRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const audioRef = useRef<HTMLAudioElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const engineRef = useRef<AudioEngine | null>(null)
  const themeRef = useRef<ThemeId>(DEFAULT_THEME_ID)
  const sensitivityRef = useRef(1.25)

  const [themeId, setThemeId] = useState<ThemeId>(loadTheme)
  const [sensitivity, setSensitivity] = useState(1.25)
  const [mode, setMode] = useState<ListenMode>('idle')
  const [fileName, setFileName] = useState<string | null>(null)
  const [level, setLevel] = useState(0)
  const [visible, setVisible] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)

  useEffect(() => {
    themeRef.current = themeId
    sensitivityRef.current = sensitivity
  }, [themeId, sensitivity])

  useEffect(() => {
    const shell = shellRef.current
    const canvas = canvasRef.current
    const audio = audioRef.current
    if (!shell || !canvas || !audio) return

    const fit = () => {
      const viewport = window.visualViewport
      const height = viewport?.height ?? window.innerHeight
      const width = viewport?.width ?? window.innerWidth
      shell.style.height = `${height}px`
      shell.style.width = `${width}px`
    }
    fit()
    window.visualViewport?.addEventListener('resize', fit)
    window.visualViewport?.addEventListener('scroll', fit)
    window.addEventListener('resize', fit)

    const engine = createEngine(audio)
    engineRef.current = engine
    const stage = mountStage(canvas, engine, {
      getTheme: () => themeById(themeRef.current),
      getSensitivity: () => sensitivityRef.current,
      onLevel: (energy) => {
        setLevel((current) => (Math.abs(current - energy) < 0.02 ? current : energy))
      },
    })

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setVisible(true)
    }
    window.addEventListener('keydown', onKey)

    return () => {
      window.visualViewport?.removeEventListener('resize', fit)
      window.visualViewport?.removeEventListener('scroll', fit)
      window.removeEventListener('resize', fit)
      window.removeEventListener('keydown', onKey)
      stage.destroy()
      engine.destroy()
      engineRef.current = null
    }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, themeId)
    } catch {
      /* Ignore storage failures. The choice still applies for this visit. */
    }
  }, [themeId])

  async function run(action: () => Promise<ListenMode>) {
    const engine = engineRef.current
    if (!engine || pending) return
    setPending(true)
    setError(null)
    try {
      const next = await action()
      setMode(next)
      setFileName(engine.getFileName())
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Something went wrong.')
    } finally {
      setPending(false)
    }
  }

  function chooseSong() {
    fileRef.current?.click()
  }

  function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    void run(() => engineRef.current!.loadFile(file))
  }

  function stop() {
    engineRef.current?.stop()
    setMode('idle')
    setFileName(null)
    setError(null)
    setLevel(0)
  }

  async function toggleFullscreen() {
    const shell = shellRef.current
    if (!shell) return
    const element = shell as HTMLElement & { webkitRequestFullscreen?: () => void }
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null
      webkitExitFullscreen?: () => Promise<void> | void
    }
    const active = document.fullscreenElement ?? doc.webkitFullscreenElement
    try {
      if (active) {
        if (document.exitFullscreen) await document.exitFullscreen()
        else await doc.webkitExitFullscreen?.()
        return
      }
      if (element.requestFullscreen) {
        await element.requestFullscreen()
        return
      }
      if (element.webkitRequestFullscreen) {
        element.webkitRequestFullscreen()
        return
      }
      setVisible(false)
      setNote('Safari on iPad keeps its own toolbar. Controls are hidden. Add this page to your Home Screen for a fuller view.')
    } catch {
      setVisible(false)
      setNote('Full screen was not available, so the controls are hidden instead.')
    }
  }

  const theme = themeById(themeId)
  const running = mode !== 'idle'

  return (
    <div
      ref={shellRef}
      className="app"
      data-mode={mode}
      data-theme={themeId}
      onClick={() => {
        if (!visible) setVisible(true)
      }}
    >
      <canvas ref={canvasRef} className="stage" aria-hidden="true" />
      <audio ref={audioRef} playsInline preload="auto" />
      <input
        ref={fileRef}
        className="file-input"
        type="file"
        accept="audio/*,.mp3,.m4a,.aac,.wav,.caf,.mp4,.ogg,.flac"
        onChange={onFile}
      />

      {visible ? (
        <div className="veil">
          <div className="topbar">
            {running ? <p className="wordmark">Aureole</p> : <span />}
            <div className="tools">
              <Button type="button" variant="outline" className="tool" onClick={() => void toggleFullscreen()}>
                Full screen
              </Button>
              <Button type="button" variant="outline" className="tool" onClick={() => setVisible(false)}>
                Hide controls
              </Button>
            </div>
          </div>

          {running ? (
            <section className="dock" aria-label="Playback">
              <div
                className="meter"
                role="meter"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(level * 100)}
                aria-label="Sound level"
              >
                <span style={{ width: `${Math.round(level * 100)}%` }} />
              </div>
              <p className="status" aria-live="polite">{statusFor(mode, fileName)}</p>
              {error ? <p className="error" role="alert">{error}</p> : null}
              {note ? <p className="note">{note}</p> : null}

              <div className="themes" role="radiogroup" aria-label="Color theme">
                {THEMES.map((item) => (
                  <Button
                    key={item.id}
                    type="button"
                    role="radio"
                    aria-checked={item.id === themeId}
                    variant={item.id === themeId ? 'default' : 'outline'}
                    className="theme"
                    onClick={() => setThemeId(item.id)}
                  >
                    <span
                      className="swatch"
                      style={{
                        background: `linear-gradient(135deg, ${item.stops[0]}, ${item.stops[1]}, ${item.stops[2]})`,
                      }}
                    />
                    {item.name}
                  </Button>
                ))}
              </div>

              <label className="sensitivity">
                <span>Sensitivity</span>
                <Slider
                  min={0.6}
                  max={2.4}
                  step={0.05}
                  value={[sensitivity]}
                  onValueChange={(value) => setSensitivity(value[0] ?? 1.25)}
                  aria-label="Sensitivity"
                />
              </label>

              <div className="actions">
                <Button type="button" className="action" disabled={pending} onClick={() => void run(() => engineRef.current!.startMic())}>
                  Use microphone
                </Button>
                <Button type="button" variant="outline" className="action" disabled={pending} onClick={chooseSong}>
                  Play a song
                </Button>
                <Button type="button" variant="outline" className="action" disabled={pending} onClick={() => void run(() => engineRef.current!.startDemo())}>
                  Watch a demo
                </Button>
                <Button type="button" variant="outline" className="action" onClick={stop}>
                  Stop
                </Button>
              </div>
            </section>
          ) : (
            <main className="hero">
              <p className="eyebrow">Voice and music</p>
              <h1>Aureole</h1>
              <p className="lead">
                Light that follows a voice. Speak into the microphone, play a song on this iPad, or set a speaker beside it.
              </p>
              <div className="actions">
                <Button type="button" className="action" disabled={pending} onClick={() => void run(() => engineRef.current!.startMic())}>
                  Use microphone
                </Button>
                <Button type="button" variant="outline" className="action" disabled={pending} onClick={chooseSong}>
                  Play a song
                </Button>
                <Button type="button" variant="outline" className="action" disabled={pending} onClick={() => void run(() => engineRef.current!.startDemo())}>
                  Watch a demo
                </Button>
              </div>
              {error ? <p className="error" role="alert">{error}</p> : null}
              {note ? <p className="note">{note}</p> : null}
              <p className="fine">Nothing is uploaded. There is no account. Gold &amp; Black is the color, and you can change it once the light is moving.</p>
            </main>
          )}
        </div>
      ) : (
        <button type="button" className="reveal" onClick={() => setVisible(true)}>
          Show controls
        </button>
      )}
      <span className="sr-only" data-theme-name={theme.name} />
    </div>
  )
}
