// 본앱의 치비 꾸미기와 같은 처음 값과 눈금이야.
export const lookDefaults = {
  style: 'sticker', ink: null, width: { sticker: 4, ink: 3, dot: 1, dotEdge: 1 },
  shadow: 35, cells: 64, move: 'soft',
  parts: { boing: true, blink: true, tail: true, halo: true, talk: true },
  speed: 100, power: 100
}

const styles = { sticker: '오린 스티커', ink: '진한 윤곽', dot: '도트', dotEdge: '도트 + 흰 테' }
const parts = { boing: '누르면 뾰잉', blink: '눈 깜빡임', tail: '꼬리 살랑', halo: '머리 위 고리 둥실', talk: '말할 때 입 옹알' }
const moves = { off: '끄기', soft: '보통', rich: '더 많이' }
const edges = { auto: '자동', own: '직접' }
const ranges = {
  power: ['세기', 20, 100, 10, '%'], speed: ['빠르기', 50, 150, 10, '%'],
  cells: ['도트 칸', 32, 128, 8, '칸'], width: ['선 굵기', 1, 8, 1, ''], shadow: ['그림자', 0, 100, 5, '%']
}
const dotted = style => style === 'dot' || style === 'dotEdge'
const autoInk = ({ style, night }) => style === 'ink' || style === 'dot'
  ? night ? '#9fbdf0' : style === 'ink' ? '#213980' : '#16181f'
  : '#ffffff'
const rewind = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4v6h6M3 10a9 9 0 1 1 2 8M12 7v5l3 2"/></svg>'
const each = (items, fn) => Object.entries(items).map(([key, name]) => fn(key, name)).join('')

function choices(key, label, list) {
  return `<div class="row tc-row tc-choice"><span>${label}</span><div role="group" aria-label="${label}">
    ${each(list, (tag, text) => `<button type="button" data-chibi-${key}="${tag}">${text}</button>`)}
  </div></div>`
}

function slider(key) {
  const [name] = ranges[key]
  return `<div class="tc-row tc-slider" data-slider="${key}">
    <label for="tc-${key}">${name}</label>
    <span class="tc-track"><input id="tc-${key}" type="range" data-chibi-${key}><i aria-hidden="true"></i><output aria-hidden="true"></output></span>
    <span class="tc-number">
      <button type="button" data-nudge="-1" aria-label="${name} 줄이기" tabindex="-1">−</button>
      <input type="text" autocomplete="off" inputmode="numeric" enterkeyhint="done" aria-label="${name} 직접 입력" data-number="${key}">
      <i aria-hidden="true"></i>
      <button type="button" data-nudge="1" aria-label="${name} 늘리기" tabindex="-1">+</button>
    </span>
    <button type="button" data-chibi-reset="${key}" aria-label="${name} 처음 값으로">${rewind}</button>
  </div>`
}

function fields() {
  return `<section class="tc-body" aria-label="치비 모양과 움직임">
    <div class="chibi-look">
      <div class="chibi-papers" role="img" aria-label="본보기">
        ${each({ day: '낮', night: '밤' }, (tone, label) => `<figure data-chibi-paper="${tone}"><canvas width="256" height="256"></canvas><figcaption>${label}</figcaption></figure>`)}
      </div>
      <button type="button" data-chibi-act="other"><svg aria-hidden="true"><use href="#flip"/></svg>다른 그림</button>
    </div>
    ${choices('move', '치비 움직임', moves)}
    <section class="tc-fold">
      <button type="button" data-chibi-act="parts" aria-controls="tc-parts" aria-expanded="false">
        <strong>움직일 곳</strong><span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 9 7 7 7-7"/></svg>
      </button>
      <div id="tc-parts" hidden>
        ${each(parts, (key, name) => `<label class="tc-row row">${name}<input type="checkbox" role="switch" data-chibi-part="${key}"></label>`)}
        ${slider('power')}${slider('speed')}
      </div>
    </section>
    <p class="tc-calm" role="status" hidden>기기의 움직임 줄이기가 켜져 있어 치비도 멈춰 있어요.</p>
    <div class="row tc-art">방식<div class="chibi-styles" role="group" aria-label="방식">
      ${each(styles, (key, name) => `<button type="button" data-chibi-style="${key}"><canvas width="160" height="160" aria-hidden="true"></canvas><span>${name.replace('흰 테', '<span class="tc-white">흰 테</span>')}</span></button>`)}
    </div></div>
    ${slider('cells')}
    ${choices('edge', '외곽선 색', edges)}
    <div class="row tc-row tc-ink"><span>고른 색</span>
      <button type="button" data-chibi-ink aria-label="고른 색 고르기" aria-haspopup="dialog" aria-expanded="false" aria-controls="tc-mixer"><i></i></button>
      <input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="7" aria-label="고른 색 번호" data-code>
      <div id="tc-mixer" popover="manual" role="dialog" aria-label="고른 색 고르기" hidden>
        <div class="tc-plane" role="slider" aria-label="색의 진하기와 밝기" aria-valuemin="0" aria-valuemax="100" tabindex="0"><i></i></div>
        <input type="range" class="tc-hue" min="0" max="359" step="1" aria-label="색깔">
      </div>
    </div>
    ${slider('width')}${slider('shadow')}
  </section>
  <div class="tc-reset"><button type="button" data-chibi-act="reset">${rewind}처음 값으로</button></div>`
}

function readColor(text) {
  const s = text.trim().replace(/^#/, '').toLowerCase()
  if (/^[\da-f]{6}$/.test(s)) return '#' + s
  if (/^[\da-f]{3}$/.test(s)) return '#' + [...s].map(char => char + char).join('')
}

// 진하기나 밝기가 0이어도 색판에서 잡고 있던 색상은 계속 기억해.
function toHSV(hex) {
  const [r, g, b] = hex.match(/[\da-f]{2}/gi).map(n => parseInt(n, 16) / 255)
  const v = Math.max(r, g, b), delta = v - Math.min(r, g, b)
  const hue = !delta ? 0 : v === r ? ((g - b) / delta + 6) % 6 : v === g ? (b - r) / delta + 2 : (r - g) / delta + 4
  return [hue * 60, v ? delta / v : 0, v]
}

function toHex(h, s, v) {
  return '#' + [5, 3, 1].map(n => {
    const k = (n + h / 60) % 6
    return Math.round(255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)))).toString(16).padStart(2, '0')
  }).join('')
}

function mixer(container, signal, preview, change) {
  const chip = container.querySelector('[data-chibi-ink]'), panel = container.querySelector('#tc-mixer')
  const plane = panel.querySelector('.tc-plane'), hue = panel.querySelector('.tc-hue')
  let h, s, v, pointer, pending
  function position() {
    if (panel.hidden) return
    const r = chip.getBoundingClientRect()
    const top = r.top > panel.offsetHeight + 12 ? r.top - panel.offsetHeight - 6 : r.bottom + 6
    panel.style.left = Math.max(8, Math.min(innerWidth - panel.offsetWidth - 8, r.x + r.width / 2 - panel.offsetWidth / 2)) + 'px'
    panel.style.top = Math.max(8, Math.min(innerHeight - panel.offsetHeight - 8, top)) + 'px'
  }
  function show(send) {
    const color = toHex(h, s, v)
    panel.style.setProperty('--tc-hue', toHex(h, 1, 1))
    panel.style.setProperty('--tc-color', color)
    panel.style.setProperty('--tc-deep', s * 100 + '%')
    panel.style.setProperty('--tc-light', (1 - v) * 100 + '%')
    plane.setAttribute('aria-valuenow', Math.round(s * 100))
    plane.setAttribute('aria-valuetext', '진하기 ' + Math.round(s * 100) + '%, 밝기 ' + Math.round(v * 100) + '%')
    hue.value = Math.round(h)
    if (send) {
      pending = color
      preview(color)
    }
  }
  function keep() {
    if (!pending) return
    const ink = pending
    pending = undefined
    preview(null)
    change({ ink })
  }
  function close(back = false) {
    if (panel.hidden) return
    pointer = undefined
    panel.hidePopover?.()
    panel.hidden = true
    chip.setAttribute('aria-expanded', 'false')
    keep()
    if (back) chip.focus({ preventScroll: true })
  }
  function toggle(color) {
    if (!panel.hidden) return close(true)
    ;[h, s, v] = toHSV(color)
    show(false)
    chip.setAttribute('aria-expanded', 'true')
    panel.hidden = false
    panel.showPopover?.()
    position()
    plane.focus({ preventScroll: true })
  }
  const unit = n => Math.min(1, Math.max(0, n))
  function point(e) {
    if (e.pointerId !== pointer) return
    const r = plane.getBoundingClientRect()
    s = unit((e.clientX - r.left) / r.width)
    v = 1 - unit((e.clientY - r.top) / r.height)
    show(true)
  }
  plane.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return
    pointer = e.pointerId
    plane.setPointerCapture(pointer)
    point(e)
  }, { signal })
  plane.addEventListener('pointermove', point, { signal })
  plane.addEventListener('lostpointercapture', () => { pointer = undefined; keep() }, { signal })
  hue.addEventListener('input', () => { h = hue.valueAsNumber; show(true) }, { signal })
  hue.addEventListener('change', keep, { signal })
  panel.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      close(true)
    } else if (e.target === plane) {
      const by = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]
      if (!by) return
      e.preventDefault()
      const step = e.shiftKey ? .1 : .01
      s = unit(s + by[0] * step)
      v = unit(v + by[1] * step)
      show(true)
      keep()
    }
  }, { signal })
  const outside = e => { if (!panel.hidden && !panel.contains(e.target) && !chip.contains(e.target)) close() }
  document.addEventListener('pointerdown', outside, { capture: true, signal })
  document.addEventListener('focusin', outside, { capture: true, signal })
  window.addEventListener('resize', position, { signal })
  container.closest('.options')?.addEventListener('scroll', position, { signal })
  return { toggle, close }
}

export function mountTailor(container, { sprites, change, reset }) {
  container.innerHTML = fields()
  const one = selector => container.querySelector(selector)
  const all = selector => [...container.querySelectorAll(selector)]
  const controller = new AbortController()
  const { signal } = controller
  const listen = (event, callback) => container.addEventListener(event, callback, { signal })
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  let reduced=calm.matches
  const body = one('.tc-body'), sample = one('.chibi-papers')
  const fold = one('[data-chibi-act=parts]'), inside = one('#tc-parts')
  const chip = one('[data-chibi-ink]'), code = one('[data-code]')
  let tryingInk = null
  const tint = mixer(container, signal, color => {
    tryingInk = color
    if (!color) return
    chip.style.setProperty('--tc-color', color)
    code.value = color.toUpperCase()
    queue()
  }, change)
  const papers = all('[data-chibi-paper] canvas'), thumbs = all('[data-chibi-style] canvas')
  const rows = all('[data-slider]').map(row => ({
    row, key: row.dataset.slider, rail: row.querySelector('[type=range]'), box: row.querySelector('[data-number]'),
    unit: row.querySelector('.tc-number i'), back: row.querySelector('[data-chibi-reset]')
  }))
  let state = { ...lookDefaults, show: true }, own = false, typing = null, grip
  let actor, pose = 'hello', frame = 0, order = [], started = 0, turn = 0
  let visible = false, tick = 0, painted = 0, dirty = true

  function greet() {
    started = performance.now()
    queue()
  }
  function another() {
    if (!actor) return
    if (!order.length) {
      order = Object.entries(actor.poses || { hello: 1 }).flatMap(([name, count]) =>
        Array.from({ length: count }, (_, i) => [name, i]))
        .filter(([name, i]) => name !== pose || i !== frame)
    }
    const [name, index] = order.splice(Math.floor(Math.random() * order.length), 1)[0] || ['hello', 0]
    const number = ++turn
    function ready() {
      if (number !== turn || signal.aborted) return
      pose = name
      frame = index
      greet()
    }
    if (sprites.preload) sprites.preload(actor.id, name, index).then(ready, () => {
      if (number !== turn || signal.aborted) return
      pose = 'hello'
      frame = 0
      greet()
    })
    else ready()
  }
  function draw(canvas, look, time, still) {
    const ctx = canvas.getContext('2d'), side = canvas.width
    ctx.clearRect(0, 0, side, side)
    const elapsed = Math.max(0, time - started) * look.speed / 100
    const hello = !still && elapsed < 1050
    const lift = hello && look.parts.boing ? Math.abs(Math.sin(elapsed / 130)) * Math.exp(-elapsed / 280) * look.power / 100 : 0
    const picture = { id: actor.id, pose, frame, look, time, still, x: side / 2, y: side * .94, size: side * .8,
      mouth: hello && look.parts.talk ? Math.abs(Math.sin(elapsed / 66)) : 0 }
    const b = sprites.measure?.(picture)
    if (b) {
      picture.x += (side - b.left - b.right) / 2
      picture.y += (side - b.top - b.bottom) / 2
    }
    if (b && Math.max(b.right - b.left, b.bottom - b.top) > side * .91) {
      const fit = side * .91 / Math.max(b.right - b.left, b.bottom - b.top)
      picture.size *= fit
      picture.x = side / 2 + (picture.x - side / 2) * fit
      picture.y = side / 2 + (picture.y - side / 2) * fit
    }
    picture.y -= lift * side * .078
    sprites.draw(ctx, picture)
  }
  function paint(now) {
    tick = 0
    if (!visible || !actor || !state.show || document.hidden || signal.aborted) return
    const still = reduced || state.move === 'off'
    if (dirty || now - painted >= (dotted(state.style) ? 80 : state.move === 'rich' ? 32 : 49)) {
      papers.forEach((canvas, i) => draw(canvas, { ...state, ink: tryingInk || state.ink, night: !!i }, now, still))
      if (dirty) thumbs.forEach(canvas => draw(canvas, { ...state, style: canvas.parentElement.dataset.chibiStyle }, now, true))
      dirty = false
      painted = now
    }
    if (!still) tick = requestAnimationFrame(paint)
  }
  function queue() {
    dirty = true
    if (!tick && visible && !signal.aborted) tick = requestAnimationFrame(paint)
  }
  const observer = new IntersectionObserver(entries => {
    visible = entries.some(entry => entry.isIntersecting)
    if (!visible) tint.close()
    queue()
  })
  observer.observe(body)
  document.addEventListener('visibilitychange', queue, { signal })
  calm.addEventListener('change', e => {reduced=e.matches;update(state)}, { signal })
  const scroller = container.closest('.options')
  function keepVisible() {
    const active = document.activeElement
    if (!scroller || !container.contains(active) || !active.offsetWidth || active.closest('#tc-mixer')) return
    const area = scroller.getBoundingClientRect(), box = active.getBoundingClientRect()
    const paper = one('.chibi-look')
    const top = getComputedStyle(paper).position === 'sticky' && !paper.contains(active) && !body.hidden
      ? area.top + paper.offsetHeight : area.top
    if (box.top < top + 3) scroller.scrollTop += box.top - top - 5
    else if (box.bottom > area.bottom - 3) scroller.scrollTop += box.bottom - area.bottom + 5
  }
  const size = new ResizeObserver(keepVisible)
  if (scroller) size.observe(scroller)

  function setting(key) {
    const [, min, max, step, unit] = ranges[key]
    if (key === 'width') {
      const dots = dotted(state.style)
      return { min, max: dots ? 4 : max, step, unit: dots ? '칸' : '', value: state.width[state.style], first: lookDefaults.width[state.style] }
    }
    return { min, max, step, unit, value: state[key], first: lookDefaults[key] }
  }
  function update(next) {
    state = next
    if (state.ink) own = false
    const chosen = sprites.actors.find(a => a.id === (state.guide==='turns'?state.talker:state.guide)) || sprites.actors.find(a => a.id === 'chief') || sprites.actors[0]
    if (actor !== chosen) {
      turn++
      actor = chosen
      pose = 'hello'
      frame = 0
      order = []
      sample.setAttribute('aria-label', (actor?.name || '치비') + ' 낮과 밤 본보기')
      greet()
    }
    body.hidden = !state.show
    const moving = state.move !== 'off'
    one('.tc-fold').hidden = !moving || reduced
    one('.tc-calm').hidden = !moving || !reduced
    const on = Object.keys(parts).filter(key => state.parts[key])
    fold.querySelector('span').textContent = on.length === Object.keys(parts).length ? '모두' : on.map(key => parts[key]).join(' · ') || '없음'
    for (const item of all('[data-chibi-part]')) item.checked = state.parts[item.dataset.chibiPart]
    const customInk = own || !!state.ink
    for (const [key, current] of [['move', state.move], ['style', state.style], ['edge', customInk ? 'own' : 'auto']]) {
      const attr = 'data-chibi-' + key
      for (const button of all('[' + attr + ']')) button.setAttribute('aria-pressed', button.getAttribute(attr) === current)
    }
    one('.tc-ink').hidden = !customInk
    if (!customInk || !state.show) tint.close()
    const currentInk = tryingInk || state.ink || autoInk(state)
    chip.style.setProperty('--tc-color', currentInk)
    chip.toggleAttribute('data-unset', !state.ink)
    if (typing !== code) code.value = currentInk.toUpperCase()
    for (const { row, key, rail, box, unit, back } of rows) {
      row.hidden = key === 'cells' && !dotted(state.style)
      const s = setting(key), blank = !s.value && key === 'shadow'
      Object.assign(rail, { min: s.min, max: s.max, step: s.step, value: s.value })
      rail.setAttribute('aria-valuetext', blank ? '끔' : s.value + s.unit)
      row.style.setProperty('--tc-first', (s.first - s.min) / (s.max - s.min))
      row.style.setProperty('--tc-value', (s.value - s.min) / (s.max - s.min))
      row.querySelector('output').textContent = s.value + s.unit
      if (typing !== box) box.value = blank ? '' : s.value
      box.placeholder = blank ? '끔' : ''
      unit.textContent = blank ? '' : s.unit
      back.disabled = s.first === s.value
    }
    queue()
  }
  function numberPatch(key, n) {
    const s = setting(key), rounded = s.min + Math.round((n - s.min) / s.step) * s.step
    const value = Math.min(s.max, Math.max(s.min, rounded))
    if (value === s.value) return
    return key === 'width' ? { width: { ...state.width, [state.style]: value } } : { [key]: value }
  }
  function setNumber(key, n) {
    const patch = numberPatch(key, n)
    if (patch) change(patch)
  }
  // 폰에선 위아래 밀기와 가로 끌기를 나눠. 손을 뗄 때 한 번만 반영해.
  function moveAt(n) {
    const patch = numberPatch(grip.key, n)
    if (patch) update({ ...state, ...patch })
  }
  function release(e) {
    if (grip?.id !== e.pointerId) return
    const { key, track, before } = grip, value = setting(key).value
    grip = undefined
    track.removeAttribute('data-held')
    update(before)
    if (e.type !== 'pointercancel') setNumber(key, value)
  }
  function commit(box) {
    if (box !== typing) return
    typing = null
    if (box === code) {
      const ink = readColor(code.value)
      if (ink && ink !== state.ink) change({ ink })
    } else {
      const key = box.dataset.number
      const raw = box.value.normalize('NFKC').trim().replace(/\s*[칸%]$/, '').replace(/[−–—]/g, '-').replace(',', '.')
      if (!raw) setNumber(key, setting(key).first)
      else if (/^[-+]?(\d+\.?\d*|\.\d+)$/.test(raw) && Number.isFinite(Number(raw))) setNumber(key, Number(raw))
    }
    update(state)
  }
  listen('pointerdown', e => {
    const track = e.target.closest('.tc-track')
    if (!track || grip || !e.isPrimary || e.button !== 0) return
    const key = track.closest('[data-slider]').dataset.slider
    if (typing) typing.blur()
    const s = setting(key), box = track.getBoundingClientRect()
    const mouse = e.pointerType === 'mouse'
    grip = { key, track, before: state, id: e.pointerId, x: e.clientX, y: e.clientY,
      span: (s.max - s.min) / Math.max(1, box.width - 20), from: s.value, moving: mouse }
    track.setPointerCapture(e.pointerId)
    if (mouse) {
      track.querySelector('input').focus({ preventScroll: true })
      track.setAttribute('data-held', '')
      const at = s.min + (e.clientX - box.left - 10) * grip.span
      if (Math.abs(at - s.value) > 10 * grip.span) {
        grip.from = at
        moveAt(at)
      }
    }
  })
  listen('pointermove', e => {
    if (grip?.id !== e.pointerId) return
    const x = e.clientX - grip.x, y = e.clientY - grip.y
    if (!grip.moving) {
      if (Math.abs(y) > Math.max(6, Math.abs(x))) {
        grip = undefined
        return
      }
      if (Math.abs(x) < 6) return
      grip.moving = true
      grip.x = e.clientX
      grip.track.setAttribute('data-held', '')
      return
    }
    moveAt(grip.from + x * grip.span)
  })
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) listen(event, release)
  listen('input', ({ target }) => {
    if (target.matches('input[type=text]')) typing = target
    else if (target.matches('[data-chibi-part]')) {
      change({ parts: { ...state.parts, [target.dataset.chibiPart]: target.checked } })
      greet()
    } else if (target.matches('.tc-track input')) setNumber(target.closest('[data-slider]').dataset.slider, target.valueAsNumber)
  })
  listen('focusout', e => commit(e.target))
  listen('focusin', ({ target }) => {
    if (target.type === 'text') target.select()
    if (target.matches(':focus-visible')) keepVisible()
  })
  listen('mousedown', e => {
    if (e.target.closest('[data-nudge]')) e.preventDefault()
  })
  listen('keydown', e => {
    const el = e.target
    if (e.isComposing || !el.matches('input')) return
    if (e.key === 'Escape' && el === typing) {
      e.preventDefault()
      e.stopPropagation()
      typing = null
      update(state)
      el.select()
    } else if (e.key === 'Enter' && el.type === 'text') {
      e.preventDefault()
      commit(el)
      if (matchMedia('(pointer:coarse)').matches) el.blur()
      else el.select()
    } else if (el.matches('[data-number], .tc-track input') && !(e.altKey || e.metaKey || e.ctrlKey)) {
      const by = { ArrowUp: 1, ArrowDown: -1, ArrowLeft: -1, ArrowRight: 1, PageUp: 10, PageDown: -10 }[e.key]
      if (!by || el.type === 'text' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return
      e.preventDefault()
      commit(el)
      const key = el.closest('[data-slider]').dataset.slider, s = setting(key)
      setNumber(key, s.value + by * s.step * (e.shiftKey ? 10 : 1))
      if (el.type === 'text') el.select()
    }
  })
  listen('click', e => {
    const button = e.target.closest('button')
    if (!button) {
      if (sample.contains(e.target)) greet()
      return
    }
    const { chibiAct: act, chibiMove: move, chibiStyle: style, chibiEdge: edge, chibiReset: key, nudge } = button.dataset
    if (button === chip) tint.toggle(state.ink || autoInk(state))
    else if (act === 'other') another()
    else if (act === 'parts') {
      inside.hidden = !inside.hidden
      fold.setAttribute('aria-expanded', String(!inside.hidden))
    } else if (act === 'reset') {
      own = false
      container.closest('#side')?.querySelector('#show')?.focus({ preventScroll: true })
      reset()
      update(state)
      container.closest('#side')?.querySelector('#show')?.scrollIntoView({ block: 'nearest' })
    } else if (move) {
      if (state.move !== move) change({ move })
      greet()
    } else if (style && style !== state.style) change({ style })
    else if (edge) {
      own = edge === 'own'
      if (!own && state.ink) change({ ink: null })
      else update(state)
    } else if (key) {
      one('#tc-' + key).focus({ preventScroll: true })
      setNumber(key, setting(key).first)
    } else if (nudge) {
      const row = button.closest('[data-slider]'), field = row.dataset.slider
      commit(row.querySelector('[data-number]'))
      const s = setting(field)
      setNumber(field, s.value + Number(nudge) * s.step)
    }
  })
  return {
    update,
    destroy() {
      tint.close()
      controller.abort()
      observer.disconnect()
      size.disconnect()
      cancelAnimationFrame(tick)
      container.replaceChildren()
    }
  }
}
