import FFT from 'fft.js'
export const rate = 12000
const size = 1024,
  hop = 600,
  bands = 48
const fft = new FFT(size)
const windowFn = Float32Array.from(
  { length: size },
  (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size),
)

// Subtract the local spectral average to reduce room / speaker coloration.
export function fingerprint(samples: Float32Array) {
  const frames = Math.max(0, 1 + Math.floor((samples.length - size) / hop))
  const out = new Float32Array(frames * bands)
  const values = new Float32Array(size),
    spectrum = fft.createComplexArray()
  const edges = Array.from({ length: bands + 1 }, (_, i) =>
    Math.round(14 * 2 ** (i / 10)),
  )
  const energy = new Float32Array(bands)
  for (let f = 0; f < frames; f++) {
    for (let i = 0; i < size; i++)
      values[i] = samples[f * hop + i] * windowFn[i]
    fft.realTransform(spectrum, values)
    for (let k = 0; k < bands; k++) {
      let power = 0
      for (let i = edges[k]; i < edges[k + 1]; i++)
        power += spectrum[2 * i] ** 2 + spectrum[2 * i + 1] ** 2
      energy[k] = Math.log(1e-6 + power / (edges[k + 1] - edges[k]))
    }
    let norm = 0
    for (let k = 1; k < bands - 1; k++) {
      const value = energy[k] - (energy[k - 1] + energy[k + 1]) / 2
      out[f * bands + k] = value
      norm += value * value
    }
    norm = Math.sqrt(norm) || 1
    for (let k = 0; k < bands; k++) out[f * bands + k] /= norm
  }
  return out
}
export function match(reference: Float32Array, clip: Float32Array) {
  if (clip.length < bands * 40 || reference.length < clip.length) return null
  const scores = []
  let best = 0,
    offset = 0
  for (let i = 0; i <= reference.length - clip.length; i += bands) {
    let score = 0
    for (let j = 0; j < clip.length; j++) score += reference[i + j] * clip[j]
    score *= bands / clip.length
    scores.push(score)
    if (score > best) {
      best = score
      offset = i / bands
    }
  }
  // Avoid jumping on silence, unrelated music or a repeated chorus.
  if (
    best < 0.24 ||
    scores.some((s, i) => Math.abs(i - offset) > 20 && s > best - 0.06)
  )
    return null
  return (offset * hop) / rate
}
