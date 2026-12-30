// 읽는 중인 파일도 공유해. 먼저 쓴 것부터 비워서 오래 켜 둬도 커지지 않아.
import {storedVoice} from './stock.js'
function cache(bytes, playing) {
  const items = new Map()
  function drop(key) {
    const item = items.get(key)
    items.delete(key)
    item.controller.abort()
  }
  function trim() {
    let size = 0
    for (const item of items.values()) size += item.size
    while (items.size > 12 || size > bytes) {
      const keys = items.keys()
      let oldest = keys.next().value
      if (items.size > 1 && oldest === playing()) oldest = keys.next().value
      size -= items.get(oldest).size
      drop(oldest)
    }
  }
  return {
    get(key, read) {
      const hit = items.get(key)
      if (hit) {
        items.delete(key)
        items.set(key, hit)
        return hit.data
      }
      const item = { size: 0, controller: new AbortController() }
      items.set(key, item)
      trim()
      item.data = read(item.controller).catch(() => null).then(data => {
        if (items.get(key) !== item) return null
        if (!data) {
          drop(key)
          return null
        }
        item.size = data.byteLength ?? data.length * data.numberOfChannels * 4
        trim()
        return data
      })
      return item.data
    },
    clear(all) {
      for (const [key, item] of items) if (all || !item.size) drop(key)
    }
  }
}

const level = n => Math.min(1, Math.max(0, Number(n) || 0))
const clipId = c => [c.src, c.offset, c.length].join(':')
const packLimit = 2 * 1024 * 1024

export function createSound(index) {
  let context, waking, active
  let loudness = 1, batch = 0, closed = false
  const packs = cache(12 * packLimit, () => active?.src)
  const clips = cache(12 * 1024 * 1024, () => active?.id)
  const quiet = () => closed || document.hidden || loudness === 0

  function clip(key) {
    const c = index?.clips?.[key]
    if (!c || typeof c.src !== 'string' || !/^voice\/[\w.-]+\.bin$/.test(c.src)) return
    if (Number.isSafeInteger(c.offset) && c.offset >= 0 &&
        Number.isSafeInteger(c.length) && c.length > 0 && c.offset + c.length <= packLimit) return c
  }

  function pack(src) {
    return packs.get(src, async controller => {
      const timeout = setTimeout(() => controller.abort(), 9000)
      try {
        const response = await storedVoice(new URL(src, import.meta.url)) ?? await fetch(new URL(src, import.meta.url), {
          signal: controller.signal, mode: 'same-origin', redirect: 'error', credentials: 'omit'
        })
        if (!response.ok || Number(response.headers.get('content-length')) > packLimit) return null
        const data = await response.arrayBuffer()
        return data.byteLength <= packLimit ? data : null
      } finally {
        clearTimeout(timeout)
      }
    })
  }

  function decode(c) {
    const { src, offset, length } = c
    return clips.get(clipId(c), async ({ signal }) => {
      const bytes = await pack(src)
      if (signal.aborted || !bytes || bytes.byteLength < offset + length) return null
      return context.decodeAudioData(bytes.slice(offset, offset + length))
    })
  }

  async function prepare(keys = []) {
    if (quiet()) return
    const id = ++batch
    const queue = []
    for (const key of typeof keys === 'string' ? [keys] : keys) {
      const c = clip(key)
      if (c && !queue.includes(c)) queue.push(c)
      if (queue.length === 12) break
    }
    async function next() {
      while (id === batch && !quiet() && queue.length) {
        const c = queue.shift()
        await (context ? decode(c) : pack(c.src))
      }
    }
    await Promise.all([next(), next()])
  }

  // 버튼이나 드래그의 사용자 입력 안에서 바로 호출해.
  async function unlock(automatic=false) {
    if (closed || document.hidden) return false
    if (context?.state === 'running') return true
    if (!automatic && navigator.userActivation?.isActive === false) return false
    try {
      if (!context || context.state === 'closed') {
        context = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' })
        context.onstatechange = () => {
          if (active?.source && context.state !== 'running') stop()
        }
      }
      const resumed = context.resume().then(() => !closed && context.state === 'running', () => false)
      let timer
      const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(false), 1200) })
      waking = Promise.race([resumed, timeout]).finally(() => clearTimeout(timer))
      return waking
    } catch {
      return false
    }
  }

  function stop() {
    active?.finish('stopped')
  }

  async function play(key, { volume = loudness, onStart, onMeter, signal } = {}) {
    if (quiet() || !level(volume) || signal?.aborted) return 'stopped'
    const c = clip(key)
    if (!c) return 'missing'
    if (!context) return 'blocked'
    stop()
    return new Promise(resolve => {
      const job = active = { finish, level: level(volume), src: c.src, id: clipId(c) }
      const abort = () => finish('stopped')
      signal?.addEventListener('abort', abort, { once: true })
      let frame, timer
      function finish(status) {
        if (active !== job) return
        active = null
        clearTimeout(timer)
        cancelAnimationFrame(frame)
        signal?.removeEventListener('abort', abort)
        if (job.source) {
          job.source.onended = null
          if (job.started && status !== 'done') job.source.stop()
          job.source.disconnect()
          job.gain.disconnect()
          job.meter?.disconnect()
        }
        resolve(status)
        if (job.started) onMeter?.(0,false)
      }
      async function start() {
        if (context.state !== 'running') await waking
        if (active !== job) return
        if (context.state !== 'running') return finish('blocked')
        timer = setTimeout(() => finish('missing'), 10000)
        const buffer = await decode(c)
        if (active !== job) return
        if (quiet()) return abort()
        if (!buffer) return finish('missing')
        if (context.state !== 'running') return finish('blocked')
        clearTimeout(timer)
        const gain = job.gain = context.createGain()
        const source = job.source = context.createBufferSource()
        source.buffer = buffer
        gain.gain.value = job.level
        gain.connect(context.destination)
        if (onMeter) {
          const meter = job.meter = context.createAnalyser()
          meter.fftSize = 1024
          source.connect(meter)
          meter.connect(gain)
          const samples = new Uint8Array(meter.fftSize)
          const data=buffer.getChannelData?.(0),rate=buffer.sampleRate
          const started=context.currentTime, span=Math.ceil(rate/30)
          function measure() {
            if (active !== job) return
            meter.getByteTimeDomainData(samples)
            let sum = 0
            // 본편처럼 음량 막대와 상관없이 현재 발음의 1/30초를 읽어.
            let amp=0
            if(data?.length&&rate>0){
              const lo=Math.max(0,Math.floor((context.currentTime-started)*rate)),hi=Math.min(data.length,lo+span)
              for(let i=lo;i<hi;i++)sum+=data[i]*data[i]
              if(hi>lo)amp=Math.sqrt(sum/(hi-lo))*12
            }else{
              for(const sample of samples)sum+=(sample-128)**2
              amp=Math.sqrt(sum/samples.length)/20
            }
            frame=requestAnimationFrame(measure)
            onMeter(level((amp-.08)/.92),true,Math.max(0,context.currentTime-started))
          }
          frame = requestAnimationFrame(measure)
        } else source.connect(gain)
        source.onended = () => finish('done')
        source.start()
        job.started = true
        timer = setTimeout(abort, buffer.duration * 1000 + 1500)
        onStart?.(buffer.duration)
      }
      start().catch(() => finish('blocked'))
    })
  }

  function silence() {
    batch++
    stop()
    clips.clear(closed)
    packs.clear(closed)
  }
  function visibility() {
    if (document.hidden) silence()
  }
  function volume(value) {
    loudness = level(value)
    if (!loudness) silence()
    else if (active) {
      active.level = loudness
      active.gain?.gain.setTargetAtTime(loudness, context.currentTime, 0.01)
    }
  }
  function dispose() {
    if (closed) return
    closed = true
    silence()
    document.removeEventListener('visibilitychange', visibility)
    window.removeEventListener('pagehide', silence)
    if (context) {
      context.onstatechange = null
      context.close().catch(() => {})
    }
  }
  document.addEventListener('visibilitychange', visibility)
  window.addEventListener('pagehide', silence)
  return { unlock, prepare, play, volume, stop, dispose }
}
