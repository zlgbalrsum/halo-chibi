// 이 로비의 목소리만 따로 보관해. 다른 경로의 게임과 저장소를 공유하지 않아.
const base = new URL('./', import.meta.url)
const shelf = 'halo-public-lobby-voice-v1:' + base.pathname
const packet = /^voice\/([a-f0-9]{24})\.bin$/
const size = n => n < 1000 ? n + ' B' : n < 1e6 ? Math.ceil(n / 1000) + ' KB' : (n / 1e6).toFixed(1) + ' MB'
let current

// 같은 대사를 여러 동작이 함께 써. 묶음 안에 빈틈이나 다른 구간과의 겹침이 없는지도 봐.
function catalog(index) {
  const files = new Map()
  if (index?.v !== 1 || !index.clips) return
  for (const clip of Object.values(index.clips)) {
    const { src, offset, length } = clip || {}
    const match = typeof src === 'string' && packet.exec(src)
    if (!match || !Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(length) ||
        length < 1 || offset + length > 2 * 1024 * 1024) return
    const url = new URL(src, base).href
    if (!files.has(url)) files.set(url, { url, hash: match[1], bytes: 0, spans: new Map() })
    const spans = files.get(url).spans
    if (spans.has(offset) && spans.get(offset) !== length) return
    spans.set(offset, length)
  }
  for (const file of files.values()) {
    for (const [start, length] of [...file.spans].sort(([a], [b]) => a - b)) {
      if (start !== file.bytes) return
      file.bytes += length
    }
    delete file.spans
  }
  if (files.size) return files
}

// 배포 도구와 똑같이 SHA-256의 앞 24자리를 파일명과 대조해.
async function checked(response, file) {
  if (response?.status !== 200) return
  const reader = response?.body?.getReader()
  if (!reader) return
  const data = new Uint8Array(file.bytes)
  let pos = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (pos + value.length > data.length) {
      await reader.cancel()
      return
    }
    data.set(value, pos)
    pos += value.length
  }
  if (pos !== data.length) return
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
  const hash = Array.from(digest.slice(0, 12), n => n.toString(16).padStart(2, '0')).join('')
  if (hash === file.hash) return new Response(data, { headers: {
    'Content-Type': 'application/octet-stream', 'Content-Length': String(pos), 'X-Lobby-Voice': hash
  } })
}

// 재생 쪽에서만 호출해. 저장소가 막혀 있거나 바뀌면 평소처럼 한 묶음씩 읽어.
export async function storedVoice(url) {
  const owner = current
  try {
    const file = owner?.files.get(new URL(url, base).href)
    if (!file) return
    await owner.ready
    if (current !== owner || !owner.saved.has(file.url)) return
    const response = await caches.match(file.url, { cacheName: shelf })
    const valid = await checked(response, file)
    if (current !== owner || !owner.saved.has(file.url)) return
    if (valid) return valid
    owner.missing(file)
  } catch {
    // 저장소 오류가 재생을 막지 않게 해.
  }
}

export function mountStock(container, index) {
  const files = catalog(index)
  const saved = new Set()
  const invalid = new Set(), extras = new Map()
  const total = files ? [...files.values()].reduce((sum, file) => sum + file.bytes, 0) : 0
  const net = navigator.connection
  const canTell = typeof net?.type === 'string' && !!net.addEventListener
  let closed = false, phase = 'scan', done = 0
  let running, wifi = false, channel
  const owner = { files, saved, missing }
  current = files && owner

  function field(tag, name) {
    const el = document.createElement(tag)
    el.className = 'stock-' + name
    container.append(el)
    return el
  }
  const heading = field('strong', 'heading')
  heading.tabIndex = -1
  heading.textContent = '목소리 미리 받기'
  const amount = field('span', 'amount')
  const note = field('p', 'note')
  note.setAttribute('role', 'status')
  const progress = field('progress', 'progress')
  progress.setAttribute('aria-label', '목소리 미리 받기')
  progress.max = total || 1
  const actions = field('div', 'actions')
  const quiet = field('p', 'quiet')
  quiet.hidden = true
  quiet.textContent = '지금은 치비 말소리가 꺼져 있어.'

  function count() {
    progress.value = done
    progress.hidden = !(done || phase === 'load' || phase === 'wait') || done === total
    amount.textContent = !total ? '' : done && done < total
      ? size(done) + ' / ' + size(total)
      : '총 ' + size(total)
  }
  function show(step, reason = '', trigger) {
    if (closed) return
    const focused = !!trigger || actions.contains(document.activeElement) || document.activeElement === heading
    const before = trigger?.detail > 0 && trigger.currentTarget.getBoundingClientRect()
    const openedAt = trigger?.timeStamp
    phase = container.dataset.stock = step
    count()
    actions.replaceChildren()
    actions.classList.toggle('stock-from-wifi', step === 'ask' && wifi)
    function button(act, label, fn) {
      const el = document.createElement('button')
      el.type = 'button'
      el.dataset.stockAct = act
      el.textContent = label
      el.onclick = fn
      actions.append(el)
    }
    const confirm = step === 'ask' || step === 'erase'
    if (confirm) {
      // 확인은 반대편에 둬. 창 크기나 스크롤이 바뀌어도 원래 단추 자리의 연타는 받지 않아.
      // 키보드와 보조 기기의 좌표 없는 클릭, 새 위치를 직접 누른 클릭은 그대로 받아.
      const accept = event => {
        if (before && event.detail > 0 && event.timeStamp - openedAt < 500 &&
            event.clientX >= before.left && event.clientX <= before.right &&
            event.clientY >= before.top && event.clientY <= before.bottom) return
        run(step === 'erase')
      }
      button('cancel', '취소', () => show('idle'))
      if (step === 'erase') {
        const bytes = [...extras.values()].reduce((sum, n) => sum + n, done)
        note.textContent = '이 브라우저에서 미리 받은 목소리 ' + size(bytes) + '만 지울까?'
        button('confirm-erase', '지우기', accept)
      } else {
        note.textContent = wifi
          ? '이 창에서 와이파이로만 ' + size(total - done) + ' 받을까?'
          : size(total - done) + ' 지금 받을까? 모바일 데이터를 쓸 수 있어.'
        button('confirm', '받기', accept)
      }
    } else if (step === 'load' || step === 'wait') {
      note.textContent = step === 'wait' ? '와이파이를 기다리고 있어.' : '치비 목소리를 받고 있어.'
      button('stop', '중단', () => {
        if (running) running.abort()
        else show('paused')
      })
    } else if (step === 'scan' || step === 'clearing' || step === 'unavailable') {
      note.textContent = reason || (step === 'scan' ? '저장한 목소리를 확인하고 있어.' : '목소리를 지우고 있어.')
    } else {
      note.textContent = reason || (step === 'paused' ? '받기를 멈췄어.' : step === 'cleared' ? '미리 받은 목소리를 지웠어.'
        : done === total ? '목소리를 모두 받아 뒀어.' : done || extras.size ? '남은 목소리만 이어서 받을 수 있어.'
          : '이 브라우저에 받아 두면 말소리가 바로 나와.')
      if (done !== total) {
        button('now', step === 'error' ? '다시 받기' : done ? '이어서 받기' : '지금 받기', e => ask(false, e))
        if (canTell && net.type !== 'unknown') button('wifi', '와이파이에서만', e => ask(true, e))
      }
      if (done || extras.size) button('erase', '미리 받은 것만 지우기', e => show('erase', '', e))
    }
    if (focused) {
      const next = actions.firstChild || heading
      next.focus({ preventScroll: true })
      container.scrollIntoView({ block: 'nearest' })
    }
  }

  function missing(file) {
    if (saved.delete(file.url)) {
      done -= file.bytes
      invalid.add(file.url)
      extras.set(file.url, file.bytes)
      if (!running && phase === 'idle') show('idle')
      else count()
    }
  }
  function ask(onlyWifi, event) {
    wifi = onlyWifi
    show('ask', '', event)
  }
  function escape(e) {
    if (e.key === 'Escape' && (phase === 'ask' || phase === 'erase')) {
      e.stopPropagation()
      show('idle')
    }
  }

  // 저장된 표지만 훑어. 첫 화면에서 100 MB 넘는 음성을 통째로 읽지 않아.
  async function inventory(cache) {
    const candidates = cache ? (await cache.keys()).filter(({ url }) =>
      url.startsWith(base.href) && packet.test(url.slice(base.href.length))) : []
    const keys = [], present = [], unused = new Map()
    for (const key of candidates) {
      const file = files.get(key.url)
      const r = await cache.match(key)
      const bytes = Number(r?.headers.get('Content-Length'))
      if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > 2 * 1024 * 1024 ||
          r.headers.get('X-Lobby-Voice') !== packet.exec(key.url.slice(base.href.length))[1]) continue
      keys.push(key)
      if (bytes === file?.bytes && !invalid.has(key.url)) present.push(file)
      else unused.set(key.url, bytes)
    }
    if (closed) return
    saved.clear()
    done = 0
    for (const item of present) {
      saved.add(item.url)
      done += item.bytes
    }
    extras.clear()
    for (const [url, bytes] of unused) extras.set(url, bytes)
    return keys
  }
  async function inspect() {
    try {
      if (!files) return show('unavailable', '목소리 목록을 확인할 수 없어. 다시 열어 줘.')
      if (!crypto.subtle || !window.caches || base.origin !== location.origin) throw Error()
      const cache = await caches.has(shelf) ? await caches.open(shelf) : undefined
      if (await inventory(cache)) show('idle')
    } catch {
      show('unavailable', '이 브라우저에선 미리 받을 수 없어. 필요할 때마다 들을 수 있어.')
    }
  }
  // 다른 창에서 받거나 지운 뒤에는 이 창도 표지를 다시 읽어. 내용은 창끼리 보내지 않아.
  function refresh() {
    if (closed || running || phase === 'scan') return
    wifi = false
    show('scan')
    owner.ready = inspect()
  }

  const waiting = () => wifi && net?.type !== 'wifi'
  function changed() {
    if (phase === 'wait' && !waiting()) run(false)
    else if (phase === 'load' && waiting()) running?.abort('wifi')
  }
  async function run(erase) {
    if (closed || running) return
    if (!erase && waiting()) return show('wait')
    const job = running = new AbortController()
    const signal = job.signal
    let modified = false
    show(erase ? 'clearing' : 'load')
    async function work() {
      const cache = await caches.open(shelf)
      const keys = await inventory(cache)
      signal.throwIfAborted()
      count()
      if (erase) {
        for (const key of keys) {
          signal.throwIfAborted()
          if (await cache.delete(key)) modified = true
        }
        invalid.clear()
        if ((await inventory(cache))?.length) throw Error()
        return show('cleared')
      }
      for (const file of files.values()) {
        if (saved.has(file.url)) continue
        if (waiting()) job.abort('wifi')
        signal.throwIfAborted()
        const timer = setTimeout(() => job.abort('timeout'), 30000)
        let response
        try {
          response = await checked(await fetch(file.url, {
            signal, mode: 'same-origin', credentials: 'omit', redirect: 'error', cache: 'no-store'
          }), file)
        } finally {
          clearTimeout(timer)
        }
        signal.throwIfAborted()
        if (!response) throw Error()
        await cache.put(file.url, response)
        modified = true
        invalid.delete(file.url)
        extras.delete(file.url)
        saved.add(file.url)
        done += file.bytes
        count()
      }
      show('idle')
    }
    try {
      if (navigator.locks) await navigator.locks.request(shelf, { ifAvailable: true }, lock =>
        lock ? work() : show('error', '다른 창에서 작업 중이야. 잠시 뒤 다시 해 줘.'))
      else await work()
    } catch (error) {
      if (closed) return
      if (signal.reason === 'wifi') show('wait')
      else if (signal.aborted && signal.reason !== 'timeout') show('paused')
      else show('error', erase ? '지우지 못했어. 다시 해 줘.'
        : error?.name === 'QuotaExceededError' ? '저장 공간이 부족해. 공간을 비우고 다시 받아 줘.'
          : '목소리를 받지 못했어. 연결을 확인하고 다시 받아 줘.')
    } finally {
      running = undefined
      if (!closed && modified) channel?.postMessage('changed')
      if (!closed && phase === 'wait' && !waiting()) run(false)
    }
  }

  container.addEventListener('keydown', escape)
  if (canTell) net.addEventListener('change', changed)
  try {
    if (window.BroadcastChannel) {
      channel = new BroadcastChannel(shelf)
      channel.onmessage = refresh
    }
  } catch {
    // 창끼리 알릴 수 없어도 이 창에서는 받아 둘 수 있어.
  }
  show('scan')
  owner.ready = inspect()
  return {
    update(state) {
      quiet.hidden = state.voice !== false && state.speechVolume !== 0
    },
    destroy() {
      closed = true
      if (current === owner) current = undefined
      running?.abort()
      channel?.close()
      container.removeEventListener('keydown', escape)
      if (canTell) net.removeEventListener('change', changed)
      container.replaceChildren()
      delete container.dataset.stock
    }
  }
}
