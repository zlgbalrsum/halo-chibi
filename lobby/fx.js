// 길이(ms)와 최대 진폭. 당기는 소리는 줄이 움직일 때만 짧게 내.
const cues = {
  grab: [68, .13], pull: [108, .086], release: [285, .145],
  turn: [157, .096], hook: [103, .127],
  click: [93, .135], land: [111, .124], hop: [126, .115]
}
const tau = 2 * Math.PI

function impact(t, pitch, fade) {
  if (t <= 0) return 0
  const angle = tau * pitch * t
  return Math.min(1, t * 900) * Math.exp(-fade * t) *
    (Math.sin(angle) + .36 * Math.sin(angle * 2.34) + .19 * Math.sin(angle * .67))
}

function makeEffect(ctx, name) {
  const [ms, peak] = cues[name]
  const hz = ctx.sampleRate
  const buffer = ctx.createBuffer(1, Math.ceil(ms * hz / 1000), hz)
  const wave = buffer.getChannelData(0)
  let high = 0, low = 0, max = .001
  const a = 1 - Math.exp(-tau * 4300 / hz), b = 1 - Math.exp(-tau * 840 / hz)
  for (let i = 0; i < wave.length; i++) {
    const t = i / hz, u = i / (wave.length - 1)
    high += (2 * Math.random() - 1 - high) * a
    low += (high - low) * b
    const paper = high - low
    const snap = paper * Math.exp(-205 * t)
    let x
    switch (name) {
      case 'grab':
        x = impact(t, 1120, 98) + .48 * impact(t - .015, 770, 95) + 1.3 * snap
        break
      case 'pull':
        x = paper * Math.sin(Math.PI * u) * (1 + .38 * Math.sin(tau * (44 + 100 * t) * t))
        break
      case 'release': {
        const phase = tau * (360 * t + 9 * (1 - Math.exp(-43 * t)) - .42 * Math.sin(52 * t) * Math.exp(-9 * t))
        x = Math.exp(-18 * t) * (Math.sin(phase) + .23 * Math.sin(2.13 * phase)) + .49 * snap
        break
      }
      case 'turn':
        x = paper * Math.sin(Math.PI * u) ** 2 * (1.5 - u) + .18 * impact(t - .088, 720, 97)
        break
      case 'hook':
        x = impact(t, 920, 84) + .74 * impact(t - .021, 1560, 76) + .85 * snap
        break
      case 'click':
        x = impact(t, 640, 56) + 1.1 * snap
        break
      case 'land':
        x = impact(t, 215, 47) + .35 * impact(t - .019, 320, 68) + .4 * snap
        break
      case 'hop':
        x = Math.sin(tau * (345 + 1840 * t) * t) * Math.exp(-31 * t) + .35 * snap
    }
    wave[i] = x * Math.min(1, t * 850, (wave.length - i - 1) / (hz * .007))
    max = Math.max(max, Math.abs(wave[i]))
  }
  for (let i = 0; i < wave.length; i++) wave[i] *= peak / max
  return buffer
}

export function createFX() {
  const buffers = new Map(), live = new Map(), last = new Map()
  let ctx, output, pending, closed = false, level = .3
  const quiet = () => closed || !level || document.hidden

  function cut(src) {
    live.delete(src)
    src.onended = null
    src.disconnect()
    src.stop()
  }
  function silence() {
    pending = null
    last.clear()
    for (const src of live.keys()) cut(src)
  }
  function emit(name) {
    for (const [src, cue] of live) {
      if (name === 'grab' && !['click', 'land', 'hop'].includes(cue) ||
          name === 'release' && cue === 'pull') cut(src)
    }
    if (live.size >= 4) cut(live.keys().next().value)
    if (!buffers.has(name)) buffers.set(name, makeEffect(ctx, name))
    const src = ctx.createBufferSource()
    src.buffer = buffers.get(name)
    src.connect(output)
    src.onended = () => { live.delete(src); src.disconnect() }
    live.set(src, name)
    src.start()
  }
  function play(name) {
    if (!ctx || quiet() || !Object.hasOwn(cues, name)) return
    const now = performance.now()
    if (now - (last.get(name) ?? -Infinity) < (name === 'pull' ? 72 : 42)) return
    last.set(name, now)
    if (ctx.state !== 'running') {
      pending = { name, now }
      return
    }
    pending = null
    emit(name)
  }
  async function unlock() {
    if (closed || document.hidden) return false
    if (ctx?.state === 'running') return true
    if (navigator.userActivation?.isActive === false) return false
    try {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' })
        output = ctx.createGain()
        output.gain.value = level
        output.connect(ctx.destination)
        ctx.onstatechange = () => { if (ctx.state !== 'running') silence() }
      }
      await ctx.resume()
      if (closed || ctx.state !== 'running') return false
      const next = pending
      pending = null
      if (next && !quiet() && performance.now() - next.now < 120) emit(next.name)
      return true
    } catch {
      pending = null
      return false
    }
  }
  function volume(n) {
    level = Math.min(1, Math.max(0, Number(n) || 0))
    if (output) output.gain.value = level
    if (!level) silence()
  }
  function visible() { if (document.hidden) silence() }
  function destroy() {
    if (closed) return
    closed = true
    silence()
    buffers.clear()
    document.removeEventListener('visibilitychange', visible)
    window.removeEventListener('pagehide', silence)
    if (ctx) {
      ctx.onstatechange = null
      output?.disconnect()
      ctx.close().catch(() => {})
    }
  }
  document.addEventListener('visibilitychange', visible)
  window.addEventListener('pagehide', silence)
  return { unlock, play, volume, destroy }
}
