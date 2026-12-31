// 치비 게임에 들어 있던 로비 곡이야. 앞뒤 여유를 빼고 본앱과 같은 16초를 이어.
const track = new URL('./office.mp3', import.meta.url)
const loopStart = 0.25, loopEnd = 16.25
const clamp = n => Math.max(0, Math.min(1, Number(n) || 0))

async function readMusic(ctx, controller) {
  const timer = setTimeout(() => controller.abort(), 10000)
  try {
    const response = await fetch(track, {
      signal: controller.signal, mode: 'same-origin', credentials: 'omit', redirect: 'error'
    })
    if (!response.ok) return null
    const bytes = await response.arrayBuffer()
    if (controller.signal.aborted || bytes.byteLength !== 231884) return null
    return await ctx.decodeAudioData(bytes)
  } finally {
    clearTimeout(timer)
  }
}

export function createTune() {
  let session, destroyed = false, away = false, retryAt = 0
  let level = 0.32, quiet = false
  const hidden = () => away || document.hidden

  function adjust() {
    if (!session) return
    const { ctx, output } = session
    const now = ctx.currentTime
    output.gain.cancelScheduledValues(now)
    if (hidden() || !level) output.gain.setValueAtTime(0, now)
    else output.gain.setTargetAtTime(level * (quiet ? 0.2 : 1), now, quiet ? 0.12 : 0.5)
  }

  function stop() {
    if (!session) return
    const { ctx, output, source, controller } = session
    session = null
    controller.abort()
    source?.stop()
    source?.disconnect()
    output.disconnect()
    ctx.close().catch(() => {})
  }

  async function start(s) {
    const attempt = ++s.attempt
    let timer
    try {
      // 첫 누름 안에서 깨워야 휴대폰에서도 소리를 허용해.
      const resumed = s.ctx.resume().catch(() => {})
      const timeout = new Promise(resolve => { timer = setTimeout(resolve, 1500) })
      await Promise.race([resumed, timeout])
      if (session !== s) return false
      if (hidden()) return true
      if (s.ctx.state !== 'running') return false
      if (!s.source) {
        const buffer = await (s.loading ??= readMusic(s.ctx, s.controller).catch(()=>null))
        if (session !== s) return false
        if (!buffer || buffer.duration < loopEnd) { s.loading = null; retryAt=Date.now()+60000; throw new Error() }
        retryAt=0
        if (hidden()) return true
        if (!s.source) {
          const node = s.ctx.createBufferSource()
          node.buffer = buffer
          node.loop = true
          node.loopStart = loopStart
          node.loopEnd = loopEnd
          node.connect(s.output)
          node.start(0, loopStart)
          s.source = node
        }
      }
      adjust()
      return true
    } catch {
      if (session === s && attempt === s.attempt && !hidden()) stop()
      return false
    } finally {
      clearTimeout(timer)
    }
  }

  async function enable(on, volume = 0.32) {
    if (destroyed) return false
    if (!on) {
      stop()
      return true
    }
    level = clamp(volume)
    if (!session) {
      if (hidden()) return false
      try {
        const ctx = new (window.AudioContext || window.webkitAudioContext)()
        const output = ctx.createGain()
        output.gain.value = 0
        output.connect(ctx.destination)
        session = { ctx, output, controller: new AbortController(), attempt: 0 }
      } catch {
        return false
      }
    }
    return hidden() || start(session)
  }

  function visibility() {
    if (!session) return
    if (!hidden()) return void start(session)
    // 다시 보일 때 같은 박자에서 이어지게 재생 시계도 멈춰.
    adjust()
    session.ctx.suspend().catch(() => {})
  }
  function leave() { away = true; visibility() }
  function back() { away = false; visibility() }
  function destroy() {
    destroyed = true
    stop()
    document.removeEventListener('visibilitychange', visibility)
    window.removeEventListener('pagehide', leave)
    window.removeEventListener('pageshow', back)
  }
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('pagehide', leave)
  window.addEventListener('pageshow', back)
  return {
    enable,
    failed: () => Date.now()<retryAt,
    running: () => !!session?.source && session.ctx.state === 'running',
    volume(n) { level = clamp(n); adjust() },
    duck(on) { quiet = !!on; adjust() },
    destroy
  }
}
