export type ListenMode = 'idle' | 'mic' | 'file' | 'demo'

type DemoHandle = {
  stop: () => void
}

const BASS = [55, 65.41, 73.42, 82.41, 98]
const MELODY = [220, 261.63, 329.63, 392, 440, 329.63, 261.63, 392]

function audioContextConstructor(): (new () => AudioContext) | null {
  const webkit = window as Window & { webkitAudioContext?: new () => AudioContext }
  return window.AudioContext ?? webkit.webkitAudioContext ?? null
}

function micMessage(error: unknown): string {
  const name = error instanceof DOMException ? error.name : ''
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'The microphone is blocked. On iPad, open Settings, then Safari, then Microphone, and allow this site. Then tap Use microphone again.'
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return 'No microphone was found. You can still play a song or watch the demo.'
  }
  return 'The microphone did not start. You can still play a song or watch the demo.'
}

function startDemoGraph(ctx: AudioContext, analyser: AnalyserNode): DemoHandle {
  const master = ctx.createGain()
  master.gain.value = 0.22
  master.connect(analyser)
  master.connect(ctx.destination)

  const noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.2), ctx.sampleRate)
  const noiseData = noise.getChannelData(0)
  for (let i = 0; i < noiseData.length; i++) noiseData[i] = Math.random() * 2 - 1

  let step = 0
  let next = ctx.currentTime + 0.05
  let stopped = false
  const eighth = 60 / 104 / 2
  let timer = 0

  const tone = (time: number, freq: number, type: OscillatorType, peak: number, hold: number) => {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, time)
    gain.gain.setValueAtTime(0.0001, time)
    gain.gain.exponentialRampToValueAtTime(peak, time + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + hold)
    osc.connect(gain)
    gain.connect(master)
    osc.start(time)
    osc.stop(time + hold + 0.02)
  }

  const kick = (time: number) => {
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(170, time)
    osc.frequency.exponentialRampToValueAtTime(48, time + 0.12)
    gain.gain.setValueAtTime(0.9, time)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.28)
    osc.connect(gain)
    gain.connect(master)
    osc.start(time)
    osc.stop(time + 0.3)
  }

  const hat = (time: number) => {
    const source = ctx.createBufferSource()
    source.buffer = noise
    const filter = ctx.createBiquadFilter()
    filter.type = 'highpass'
    filter.frequency.value = 6500
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.2, time)
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.05)
    source.connect(filter)
    filter.connect(gain)
    gain.connect(master)
    source.start(time)
    source.stop(time + 0.06)
  }

  const schedule = () => {
    if (stopped) return
    while (next < ctx.currentTime + 0.28) {
      const beat = step % 16
      if (beat % 4 === 0) kick(next)
      if (beat % 2 === 0) tone(next, BASS[(step >> 2) % BASS.length] ?? 55, 'triangle', 0.42, 0.32)
      if (beat % 2 === 1) tone(next, MELODY[step % MELODY.length] ?? 220, 'sine', 0.2, 0.18)
      if (beat % 2 === 0) hat(next)
      if (beat === 6 || beat === 14) tone(next, 880, 'sine', 0.08, 0.12)
      next += eighth
      step += 1
    }
    timer = window.setTimeout(schedule, 40)
  }
  timer = window.setTimeout(schedule, 0)

  return {
    stop() {
      stopped = true
      window.clearTimeout(timer)
      master.disconnect()
    },
  }
}

export type AudioEngine = {
  startMic: () => Promise<ListenMode>
  loadFile: (file: File) => Promise<ListenMode>
  startDemo: () => Promise<ListenMode>
  stop: () => void
  getMode: () => ListenMode
  getAnalyser: () => AnalyserNode | null
  getFileName: () => string | null
  destroy: () => void
}

export function createEngine(audio: HTMLAudioElement): AudioEngine {
  audio.preload = 'auto'
  audio.loop = true
  audio.setAttribute('playsinline', '')
  audio.setAttribute('webkit-playsinline', 'true')

  let ctx: AudioContext | null = null
  let analyser: AnalyserNode | null = null
  let mode: ListenMode = 'idle'
  let micStream: MediaStream | null = null
  let micNode: MediaStreamAudioSourceNode | null = null
  let mediaNode: MediaElementAudioSourceNode | null = null
  let demo: DemoHandle | null = null
  let objectUrl: string | null = null
  let fileName: string | null = null

  const resumeIfNeeded = () => {
    if (ctx && ctx.state === 'suspended') void ctx.resume()
  }

  const onPointer = () => resumeIfNeeded()
  const onVisible = () => {
    if (document.visibilityState === 'visible') resumeIfNeeded()
  }
  window.addEventListener('pointerdown', onPointer)
  document.addEventListener('visibilitychange', onVisible)

  function ensureContext(): AudioContext {
    if (ctx) {
      void ctx.resume()
      return ctx
    }
    const Ctor = audioContextConstructor()
    if (!Ctor) throw new Error('This browser cannot open an audio engine.')
    ctx = new Ctor()
    analyser = ctx.createAnalyser()
    analyser.fftSize = 2048
    analyser.smoothingTimeConstant = 0.62
    analyser.minDecibels = -96
    analyser.maxDecibels = -18
    void ctx.resume()
    return ctx
  }

  function stopMic() {
    micNode?.disconnect()
    micNode = null
    micStream?.getTracks().forEach((track) => track.stop())
    micStream = null
  }

  function stopDemo() {
    demo?.stop()
    demo = null
  }

  function stopFile() {
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
    if (objectUrl) URL.revokeObjectURL(objectUrl)
    objectUrl = null
    fileName = null
  }

  function hush(keep: ListenMode | 'none') {
    if (keep !== 'mic') stopMic()
    if (keep !== 'demo') stopDemo()
    if (keep !== 'file') stopFile()
  }

  function connectFileElement(context: AudioContext, node: AnalyserNode) {
    if (mediaNode) return
    mediaNode = context.createMediaElementSource(audio)
    mediaNode.connect(node)
    mediaNode.connect(context.destination)
  }

  return {
    getMode: () => mode,
    getAnalyser: () => analyser,
    getFileName: () => fileName,
    async startMic() {
      if (!window.isSecureContext) {
        throw new Error('The microphone needs a secure page. Open the GitHub Pages link, or play a song from this iPad.')
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('This browser has no microphone. Play a song, or watch the demo.')
      }
      const context = ensureContext()
      const resumePromise = context.resume()
      let stream: MediaStream
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
            channelCount: 1,
          },
          video: false,
        })
      } catch (first) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
        } catch {
          throw new Error(micMessage(first))
        }
      }
      await resumePromise
      stopMic()
      hush('mic')
      if (!analyser) throw new Error('The audio engine did not start.')
      micStream = stream
      micNode = context.createMediaStreamSource(stream)
      micNode.connect(analyser)
      mode = 'mic'
      return mode
    },
    async loadFile(file) {
      const context = ensureContext()
      const resumePromise = context.resume()
      if (!analyser) throw new Error('The audio engine did not start.')
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      objectUrl = URL.createObjectURL(file)
      fileName = file.name
      audio.src = objectUrl
      audio.loop = true
      try {
        connectFileElement(context, analyser)
        const playPromise = audio.play()
        await resumePromise
        await playPromise
      } catch {
        stopFile()
        throw new Error('That file would not play. Try an MP3, M4A, or WAV.')
      }
      hush('file')
      mode = 'file'
      return mode
    },
    async startDemo() {
      const context = ensureContext()
      const resumePromise = context.resume()
      if (!analyser) throw new Error('The audio engine did not start.')
      hush('none')
      demo = startDemoGraph(context, analyser)
      await resumePromise
      mode = 'demo'
      return mode
    },
    stop() {
      hush('none')
      mode = 'idle'
    },
    destroy() {
      window.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('visibilitychange', onVisible)
      hush('none')
      mode = 'idle'
      void ctx?.close()
      ctx = null
      analyser = null
      mediaNode = null
    },
  }
}
