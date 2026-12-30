const rest = { x: 0, y: 0, lean: 0, turn: 0, pitch: 0 }
const DEG = Math.PI / 180
const limit = (n, a, b) => Math.max(a, Math.min(b, n))
const wrap = (turn) => turn - Math.round(turn / 360) * 360

// 카드 네 귀퉁이를 실제 회전면에서 재. 옆면을 잡아 다시 당겼을 때도 종이가 화면에 남아.
function corners(h, p) {
  const a = (h.tilt + p.lean) * DEG, b = p.turn * DEG, c = p.pitch * DEG
  const u = Math.cos(a), v = Math.sin(a), m = Math.cos(b), n = Math.sin(b), r = Math.cos(c), s = Math.sin(c)
  const points = []
  for (const x of [-h.width / 2, h.width / 2]) for (const y of [h.top, h.top + h.height]) {
    const scale = h.lens / (h.lens - (y * s - x * n * r)), across = x * m, down = y * r + x * n * s
    points.push({ x: (across * u - down * v) * scale + h.home.x, y: (across * v + down * u) * scale + h.home.y })
  }
  return points
}

function inside(h, p) {
  const points = corners(h, p)
  // 꾸미기 옆 사무실 안에 실제 종이와 누르는 면의 모서리를 모두 남겨.
  if (h.office) points.push(...corners(h, { ...p, turn: 0, pitch: 0 }))
  const x = points.map(v => v.x), y = points.map(v => v.y)
  return { ...p,
    x: limit(p.x, (h.office?.left ?? 0) + 2 - Math.min(...x), h.right - 2 - Math.max(...x)),
    y: limit(p.y, (h.office?.top ?? 0) + 2 - Math.min(...y), h.bottom - 2 - Math.max(...y)) }
}

// 잡은 손은 따라가되 끝까지 잡아당기면 릴이 버텨. 옆으로 휙 당기면 아래가 살짝 늦게 따라와.
function pullPass(h, hand, speed) {
  const power = h.share, reach = Math.min(h.bottom * .61, h.height * 3.6)
  const x = hand.x, y = hand.y > 0 ? reach * Math.tanh(hand.y / reach) : hand.y * .26
  const side = -Math.atan2(x, h.height + Math.max(y, 0)) / DEG
  return inside(h, { x, y,
    lean: limit(side * .42 + speed.x * .008, -22, 28) * power,
    turn: limit(-side * .28 - speed.x * .009, -19, 19) * power,
    pitch: limit(-3 - speed.y * .004, -9, 7) * power })
}

// 감쇠 용수철 해. 단위는 초와 화면 화소야.
function spring(t, from, speed, fade, rate) {
  return Math.exp(-fade * t) * (from * Math.cos(rate * t) + (speed + from * fade) * Math.sin(rate * t) / rate)
}

// 소리와 회전 모두 실제로 놓는 순간의 빠르기와 늘어난 길이를 같이 써.
function pullForce(h, from, speed) {
  return Math.min(1, (Math.hypot(from.x, from.y) + .065 * Math.hypot(speed.x, speed.y)) / Math.max(96, h.height * .6))
}

function tossPass(h, from, speed, side) {
  const vx = limit(speed.x, -1400, 1400), vy = limit(speed.y, -1600, 1600)
  const force = pullForce(h, from, { x: vx, y: vy })
  const sign = Math.sign(-from.x - vx * .1 || side || 1)
  const start = wrap(from.turn), spin = h.fullTurn && force > .45 ? sign * 360 : 0
  const impulse = h.share * sign * (spin ? 0 : 580 + force * 1250)
  const lift = Math.max(1, Math.min(h.height * .14, h.home.y * .65)), sway = 1 + force * .18, high = Math.min(0, from.y)
  return (seconds) => {
    if (seconds >= 1.43) return rest
    const t = Math.max(0, seconds)
    const x = spring(t, from.x, vx * .5, 5.8, 11 * sway)
    const y = spring(t, from.y, vy * .6, 5.3, 17 * sway)
    // 끈이 다 감기면 걸쇠가 멎고 카드만 앞뒤로 한 번 더 돌아.
    return inside(h, { x,
      y: y < high ? high + lift * Math.tanh((y - high) / lift) : y,
      lean: spring(t, from.lean, (vx * .09 + sign * force * 82) * h.share, 4.6, 11.2),
      pitch: spring(t, from.pitch, (vy * .05 + force * 125) * h.share, 5.8, 19),
      turn: wrap(spin + spring(t, start - spin, impulse, 5.9, spin ? 6.7 : 12)) })
  }
}

// 끈 양끝 중 위쪽은 천장에, 아래쪽은 회전하는 카드의 걸쇠에 고정해.
function tether(h, p) {
  const angle = h.tilt + p.lean, a = angle * DEG, rest = h.tilt * DEG
  const x = h.home.x + p.x - h.anchor.x, y = h.home.y + p.y - h.anchor.y
  return {
    dx: p.x + h.joint * (Math.sin(a) - Math.sin(rest)),
    dy: p.y + h.joint * (Math.cos(rest) - Math.cos(a)),
    length: Math.hypot(x, y), rotate: Math.atan2(-x, y) / DEG - angle,
    shine: Math.abs(Math.sin(2 * p.turn * DEG)) * .24,
  }
}

// 본편의 기본 꾸미기(움직임 많음, 사원증 가득)와 같은 배율이야.
const holdMs = 450 * .75, movePx = 10
const zoomOf = node => Number(node.currentCSSZoom) || parseFloat(getComputedStyle(node).zoom) || 1

function measure(node, card, clip, strap) {
  const style = getComputedStyle(node), paper = getComputedStyle(card)
  const metal = getComputedStyle(clip), cord = getComputedStyle(strap)
  const { a, b } = new DOMMatrixReadOnly(style.transform)
  const rect = node.getBoundingClientRect(), zoom = zoomOf(node)
  const width = parseFloat(paper.width), height = parseFloat(paper.height)
  const clipHeight = parseFloat(metal.height), joint = parseFloat(metal.top) + clipHeight * .41
  const offset = parseFloat(style.height) / 2 - joint
  const home = { x: (rect.left + rect.width / 2) / zoom + b * offset, y: (rect.top + rect.height / 2) / zoom - a * offset }
  const anchor = { x: home.x, y: -parseFloat(metal.width) * .65 }
  const cordGap = joint - (parseFloat(cord.top) + parseFloat(cord.height))
  const bounds = node.closest('#office')?.getBoundingClientRect()
  const office = bounds && { left: bounds.left / zoom, top: bounds.top / zoom, width: bounds.width }
  return { width, height, joint, tilt: Math.atan2(b, a) / DEG, top: card.offsetTop - joint, home, anchor,
    lens: 1140, zoom, share: 1, fullTurn: true, clipHeight, cordGap, cordHeight: parseFloat(cord.height),
    office, right: Math.min(bounds?.right ?? Infinity, document.documentElement.clientWidth) / zoom,
    bottom: Math.min(bounds?.bottom ?? Infinity, document.documentElement.clientHeight) / zoom }
}

// 본편은 고리와 집게가 별개야. 로비판의 한 장짜리 도안은 잡는 동안만 41% 축에서 나눠.
function hang(node, card, clip, strap, h) {
  const snap = clip.querySelector('i')
  const back = node.classList.contains('turned') ? 180 : 0
  const cleanup = []
  function keep(part, names) {
    const before = names.split(' ').map(name => [name, part.style[name]])
    cleanup.push(() => { for (const [name, value] of before) part.style[name] = value })
  }
  keep(node, 'transform zIndex')
  keep(card, 'transform transformOrigin')
  keep(clip, 'transform transformOrigin height bottom backgroundPosition backgroundSize')
  keep(strap, 'transform transformOrigin')
  keep(snap, 'position top left width height backgroundImage backgroundPosition backgroundRepeat backgroundSize transform transformOrigin')
  const transition = card.style.transition
  card.style.transition = 'none'
  card.style.transformOrigin = '50% ' + (-h.top) + 'px'
  node.style.zIndex = '8'
  strap.style.transformOrigin = '50% calc(100% + ' + h.cordGap + 'px)'
  const image = getComputedStyle(clip).backgroundImage
  const size = '100% ' + h.clipHeight + 'px'
  Object.assign(clip.style, { height: h.clipHeight * .41 + 'px', bottom: 'calc(100% - ' + h.joint + 'px)',
    backgroundPosition: 'center top', backgroundSize: size, transformOrigin: '50% 100%' })
  Object.assign(snap.style, { position: 'absolute', top: '100%', left: '0', width: '100%', height: h.clipHeight * .59 + 'px',
    backgroundImage: image, backgroundPosition: 'center bottom', backgroundSize: size,
    backgroundRepeat: 'no-repeat', transformOrigin: '50% 0' })
  return {
    draw(p) {
      const link = tether(h, p)
      const face = `perspective(${h.lens}px) rotateX(${p.pitch}deg) rotateY(${p.turn}deg)`
      node.style.transform = `translate(${link.dx}px, ${link.dy}px) rotate(${h.tilt + p.lean}deg)`
      node.style.setProperty('--pull', (link.length - h.cordGap - h.cordHeight) + 'px')
      strap.style.transform = clip.style.transform = `translateX(-50%) rotate(${link.rotate}deg)`
      snap.style.transform = `rotate(${-link.rotate}deg) ${face}`
      card.style.transform = `${face} rotateY(${back}deg)`
    },
    restore() {
      for (const restore of cleanup) restore()
      node.style.removeProperty('--pull')
      // 원래 면을 먼저 돌려놓고 평소의 클릭 전환을 다시 켜.
      void card.offsetWidth
      card.style.transition = transition
    }
  }
}

export function attachReel(node, { onTurn, onSound = () => {}, onReturn = () => {} }) {
  const strap = node.querySelector('.strap'), clip = node.querySelector('.clip'), card = node.querySelector('.flip')
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const stop = new AbortController(), opts = { capture: true, signal: stop.signal }
  const crossed = new Set()
  const touchAction = node.style.touchAction
  node.style.touchAction = 'pinch-zoom'
  let held, box, motion, resize, turning, pose = rest, muteClick = false
  let frame = 0, timer = 0, last = 0, lastDraw = 0, length = 0

  function draw(p) {
    pose = p
    motion.draw(p)
  }
  function pause() {
    cancelAnimationFrame(frame)
    clearTimeout(timer)
    frame = timer = 0
  }
  function reset() {
    pause()
    resize?.disconnect()
    const id = held?.id
    if (held) muteClick = true
    held = box = undefined
    motion?.restore()
    motion = undefined
    pose = rest
    delete node.dataset.reeling
    if (id != null && node.hasPointerCapture(id)) node.releasePointerCapture(id)
  }
  function checkLayout() {
    if (!box) return
    if (box.zoom !== zoomOf(node) || (box.office && box.office.width !== node.closest('#office')?.getBoundingClientRect().width)) reset()
  }
  function chase(t) {
    frame = 0
    const g = held
    if (!g?.caught || !box) return
    const dt = Math.max(0, t - last), lag = Math.exp(-dt / 29)
    last = t
    const fresh = Math.exp(-Math.max(0, t - g.at) / 65)
    const tug = Math.min(12, box.height * .08) * box.share * Math.max(0, 1 - Math.hypot(g.dx, g.dy) / 32)
    const aim = pullPass(box, { x: g.start.x + g.dx, y: g.start.y + g.dy + tug }, { x: g.vx * fresh, y: g.vy * fresh })
    let moving = false
    const follow = (a, b, left = lag) => {
      if (Math.abs(b - a) < .04) return b
      moving = true
      return b + (a - b) * left
    }
    draw(inside(box, { x: follow(pose.x, aim.x), y: follow(pose.y, aim.y), lean: follow(pose.lean, aim.lean),
      turn: follow(pose.turn, aim.turn, Math.exp(-dt / 95)), pitch: follow(pose.pitch, aim.pitch) }))
    if (moving || (Math.abs(g.vx) + Math.abs(g.vy)) * fresh > 4) frame = requestAnimationFrame(chase)
  }
  function drag() {
    if (!held || !box || held.caught) return
    if (!node.isConnected || !node.getClientRects().length || node.closest('[inert]')) return reset()
    clearTimeout(timer)
    held.caught = true
    muteClick = true
    try { node.setPointerCapture(held.id) } catch { return reset() }
    if (node.parentElement && typeof ResizeObserver !== 'undefined') {
      resize ??= new ResizeObserver(checkLayout)
      resize.observe(node.parentElement)
    }
    motion ??= hang(node, card, clip, strap, box)
    node.dataset.reeling = 'held'
    draw(pose)
    last = lastDraw = performance.now()
    length = tether(box, pose).length
    onSound('grab')
    frame = requestAnimationFrame(chase)
  }
  function down(e) {
    if (crossed.has(e.pointerId)) return
    if (e.isPrimary && !held) muteClick = false
    if (node.disabled || !e.isPrimary || e.button !== 0 || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey || e.defaultPrevented ||
        calm.matches || turning?.playState === 'running' || held) return
    checkLayout()
    pause()
    box ??= measure(node, card, clip, strap)
    held = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now(), start: pose,
      dx: 0, dy: 0, vx: 0, vy: 0, caught: false, trusted: e.isTrusted }
    if (motion) drag()
    else timer = window.setTimeout(drag, holdMs)
  }
  function move(e) {
    if (!held || !box || held.id !== e.pointerId) return
    if (e.pointerType === 'mouse' && !(e.buttons & 1)) return reset()
    const g = held, px = e.clientX - g.x, py = e.clientY - g.y
    const dx = px / box.zoom, dy = py / box.zoom
    if (g.dx === dx && g.dy === dy) return
    const at = performance.now(), ms = Math.max(8, at - g.at), fade = Math.exp(-ms / 48)
    g.vx = g.vx * fade + (dx - g.dx) * 1000 / ms * (1 - fade)
    g.vy = g.vy * fade + (dy - g.dy) * 1000 / ms * (1 - fade)
    g.dx = dx
    g.dy = dy
    g.at = at
    if (!g.caught && Math.hypot(px, py) >= movePx) drag()
    else if (g.caught && !frame) {
      last = at
      frame = requestAnimationFrame(chase)
    }
    // 손이 멎고 종이만 따라오는 동안엔 릴이 울리지 않아.
    if (g.caught && box && at - lastDraw >= 80) {
      const next = tether(box, pose).length, change = Math.abs(next - length)
      const power = Math.min(1, change * 20 / (at - lastDraw) + Math.hypot(g.vx, g.vy) / 1600)
      if (change >= 3 && at - lastDraw >= 125 - 45 * power) {
        onSound('pull')
        lastDraw = at
        length = next
      }
    }
  }
  function up(e) {
    crossed.delete(e.pointerId)
    if (!held || held.id !== e.pointerId) return
    const g = held
    held = undefined
    pause()
    if (!g.caught || !box) return reset()
    node.dataset.reeling = 'free'
    const start = performance.now(), fresh = Math.exp(-(start - g.at) / 80)
    const speed = { x: g.vx * fresh, y: g.vy * fresh }
    const current = motion
    const flight = tossPass(box, pose, speed, g.x / box.zoom - box.home.x)
    onSound('release')
    const reply = g.trusted && e.isTrusted && Math.hypot(g.dx, g.dy) > movePx
    let seated = false, turns = 0
    const run = (t) => {
      const next = flight((t - start) / 1000)
      if (!node.isConnected || document.hidden) return reset()
      // 뒷면이 실제로 보였다가 돌아올 때만 바람 소리가 나. 살짝 손댄 경우는 건너뛰어.
      if (turns < 2 && next !== rest && (Math.abs(next.turn) > 90) !== (Math.abs(pose.turn) > 90)) {
        onSound('turn')
        turns++
      }
      if (!seated && t - start > 390 && Math.hypot(next.x, next.y) < 4 && Math.abs(next.turn) < 8) {
        onSound('hook')
        if (reply) onReturn()
        seated = true
      }
      if (motion !== current || held) return
      if (next === rest) return reset()
      draw(next)
      frame = requestAnimationFrame(run)
    }
    frame = requestAnimationFrame(run)
  }

  const cancel = e => { if (held?.id === e.pointerId) reset() }
  node.addEventListener('pointerdown', down, opts)
  node.addEventListener('lostpointercapture', e => { if (e.target === node) cancel(e) }, opts)
  node.addEventListener('contextmenu', e => { if (held) e.preventDefault() }, opts)
  node.addEventListener('dragstart', e => e.preventDefault(), opts)
  node.addEventListener('click', e => {
    if (e.detail && muteClick) {
      e.preventDefault()
      e.stopImmediatePropagation()
      return
    }
    if (box) reset()
    onSound('turn')
    onTurn()
    // 창 크기 변화만으로도 원근 거리 전환이 생겨. 직접 뒤집은 전환만 기다려.
    turning = card.getAnimations().find(a => a.transitionProperty === 'transform')
  }, opts)
  window.addEventListener('pointermove', move, opts)
  window.addEventListener('pointerup', up, opts)
  window.addEventListener('pointercancel', e => {
    crossed.delete(e.pointerId)
    cancel(e)
  }, opts)
  // 손가락과 마우스가 겹치면 둘 다 놓은 뒤에만 다시 잡아.
  window.addEventListener('pointerdown', e => {
    if (held && held.id !== e.pointerId) {
      crossed.add(held.id)
      reset()
    }
    if (crossed.size) crossed.add(e.pointerId)
  }, opts)
  window.addEventListener('keydown', e => { if (box && e.key === 'Escape') reset() }, opts)
  const leave = () => { crossed.clear(); reset() }
  for (const type of ['blur', 'resize', 'pagehide']) window.addEventListener(type, leave, { signal: stop.signal })
  document.addEventListener('visibilitychange', leave, opts)
  calm.addEventListener('change', leave, opts)
  return { reset, destroy() {
    stop.abort()
    leave()
    node.style.touchAction = touchAction
  } }
}
