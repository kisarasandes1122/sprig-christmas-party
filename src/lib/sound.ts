/**
 * Tiny synthesised sounds (no audio files to download).
 * The AudioContext is created on the first call, which must come from a tap.
 */
let ctx: AudioContext | null = null

function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

/** Call inside a click handler so iOS allows sound later in the spin. */
export function unlockAudio() {
  audio()
}

function blip(freq: number, endFreq: number, at: number, length: number, volume: number, type: OscillatorType) {
  const a = audio()
  if (!a) return
  const t = a.currentTime + at
  const osc = a.createOscillator()
  const gain = a.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t)
  osc.frequency.exponentialRampToValueAtTime(endFreq, t + length)
  gain.gain.setValueAtTime(volume, t)
  gain.gain.exponentialRampToValueAtTime(0.0001, t + length)
  osc.connect(gain).connect(a.destination)
  osc.start(t)
  osc.stop(t + length + 0.02)
}

/** Short click as a slice passes the pointer. */
export function tick() {
  blip(1700, 700, 0, 0.035, 0.06, 'square')
}

/** Little rising arpeggio for the reveal. */
export function fanfare() {
  ;[523.25, 659.25, 783.99, 1046.5].forEach((f, i) => blip(f, f * 1.01, i * 0.09, 0.22, 0.07, 'triangle'))
}
