const rad = Math.PI / 180
const limit = (x, lo, hi) => Math.max(lo, Math.min(x, hi))
const rest = { x: 0, y: 0, sway: 0, turn: 0, pitch: 0 }

// 화면 주사율과 무관하게 손을 놓은 순간의 위치와 속도에서 이어 가.
function spring(t, from, speed, drag, rate) {
  return Math.exp(-drag * t) * (from * Math.cos(rate * t)
    + (speed + drag * from) * Math.sin(rate * t) / rate)
}

function measure(button, strap) {
  const w = button.offsetWidth, h = button.offsetHeight
  const rect = button.getBoundingClientRect()
  const c = Math.cos(4 * rad), s = Math.sin(4 * rad)
  const scale = rect.width / (w * c + h * s) || 1
  const left = rect.left / scale + w * c / 2 + h * s
  const top = rect.top / scale + w * s / 2
  const box = { w, h, scale, left, top, right: innerWidth / scale - left, bottom: innerHeight / scale - top }
  if (strap) {
    const m = new DOMMatrixReadOnly(getComputedStyle(strap).transform)
    const length = strap.offsetHeight
    const x = strap.offsetLeft + strap.offsetWidth / 2 + m.e - w / 2
    const y = strap.offsetTop + length + m.f
    const u = x - m.c * length, v = y - m.d * length
    box.cord = { x, y, length, m, anchorX: c * u - s * v, anchorY: s * u + c * v }
  }
  return box
}

export function attachReel(button, { onTurn, onSound = () => {} }) {
  const strap = button.querySelector('.strap')
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const stop = new AbortController()
  const opts = { signal: stop.signal, capture: true }
  const style = button.style
  const saved = { touchAction: style.touchAction, userSelect: style.userSelect }
  style.touchAction = 'none'
  style.userSelect = 'none'
  const home = style.transform, cordHome = strap?.style.transform
  const origin = strap?.style.transformOrigin
  if (strap) strap.style.transformOrigin = 'bottom center'
  let box, hand, pose = rest, frame = 0, timer = 0, muteClick = false

  function draw(p) {
    const angle = 4 + p.sway
    const m = new DOMMatrixReadOnly().rotate(p.pitch, p.turn, angle)
    const dx = Math.abs(m.a) * box.w / 2, dy = Math.abs(m.b) * box.w / 2
    // 네 귀퉁이가 화면을 벗어나지 않게 해. 원래 걸린 자리는 항상 허용해.
    const x = limit(p.x, Math.min(0, dx - Math.min(0, m.c * box.h) - box.left),
      Math.max(0, box.right - dx - Math.max(0, m.c * box.h)))
    const y = limit(p.y, Math.min(0, dy - box.top), Math.max(0, box.bottom - dy - m.d * box.h))
    pose = { ...p, x, y }
    style.transform = `translate(${x}px, ${y}px) rotate(${angle}deg) rotateY(${p.turn}deg) rotateX(${p.pitch}deg)`
    const l = box.cord
    if (!l) return
    // 위 끝은 천장에 고정하고, 카드가 기울어져 짧아 보이는 만큼 길이를 보정해.
    const ax = l.anchorX - x, ay = l.anchorY - y, det = m.a * m.d - m.b * m.c
    const u = (ax * m.d - ay * m.c) / det - l.x
    const v = (ay * m.a - ax * m.b) / det - l.y
    const length = Math.hypot(u, v) / Math.hypot(l.m.c, l.m.d)
    style.setProperty('--pull', (length - l.length) + 'px')
    strap.style.transform = `translate(${l.m.e}px, ${l.m.f}px) rotate(${Math.atan2(u, -v) / rad}deg)`
  }

  function reset() {
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    const id = hand?.id
    if (hand) muteClick = true
    hand = box = undefined
    pose = rest
    style.transform = home
    style.removeProperty('--pull')
    if (strap) strap.style.transform = cordHome
    if (id != null && button.hasPointerCapture(id)) button.releasePointerCapture(id)
  }

  function grab() {
    if (!hand || hand.drag) return
    clearTimeout(timer)
    hand.drag = muteClick = true
    onSound('grab')
    if (!calm.matches && pose === rest) draw({ ...rest, y: 5 })
  }

  function down(e) {
    if (hand || !e.isPrimary || e.button !== 0 || button.disabled || e.defaultPrevented) return
    muteClick = false
    cancelAnimationFrame(frame)
    box ??= measure(button, strap)
    hand = { id: e.pointerId, x: e.clientX, y: e.clientY, from: pose, at: performance.now(),
      dx: 0, dy: 0, vx: 0, vy: 0, lastPull: -Infinity, length: 0, drag: false }
    try { button.setPointerCapture(e.pointerId) } catch { return reset() }
    // 반동 도중에도 짧은 누름은 뒤집기로 남겨 둬.
    timer = setTimeout(grab, 300)
  }

  // 손이 멎으면 종이만 조금 더 기울었다가 줄 방향으로 가라앉아.
  function settleGrip(time) {
    const g = hand
    if (!g?.drag) return
    const speed = Math.exp(-Math.max(0, time - g.at) / 64)
    const tilt = Math.atan2(pose.x, box.h + Math.max(pose.y, 0)) / rad
    const lag = Math.exp(-Math.max(0, time - g.drawn) / 57)
    g.drawn = time
    let moving = false
    function follow(current, aim) {
      if (Math.abs(current - aim) < .04) return aim
      moving = true
      return aim + (current - aim) * lag
    }
    draw({ ...pose, sway: follow(pose.sway, limit(-tilt * .36 + g.vx * speed * .004, -21, 21)),
      turn: follow(pose.turn, limit(tilt * .35 - g.vx * speed * .005, -18, 18)),
      pitch: follow(pose.pitch, limit(-3 - g.vy * speed * .003, -8, 6)) })
    if (moving || speed * Math.hypot(g.vx, g.vy) > 4) frame = requestAnimationFrame(settleGrip)
  }

  function move(e) {
    const g = hand
    if (!g || e.pointerId !== g.id) return
    if (e.type === 'pointermove' && e.pointerType === 'mouse' && !(e.buttons & 1)) return reset()
    const dx = (e.clientX - g.x) / box.scale, dy = (e.clientY - g.y) / box.scale
    if (dx === g.dx && dy === g.dy) return
    const now = performance.now(), dt = Math.max(8, now - g.at), fade = Math.exp(-dt / 45)
    g.vx = g.vx * fade + (dx - g.dx) * (1 - fade) * 1000 / dt
    g.vy = g.vy * fade + (dy - g.dy) * (1 - fade) * 1000 / dt
    g.dx = dx
    g.dy = dy
    g.at = now
    if (!g.drag && Math.hypot(dx, dy) * box.scale < 6) return
    grab()
    const reach = Math.max(80, box.h * 2.6)
    const x = g.from.x + dx, y = g.from.y + (dy > 0 ? reach * Math.tanh(dy / reach) : dy * .32)
    draw({ ...pose, x, y })
    if (!calm.matches) {
      cancelAnimationFrame(frame)
      g.drawn = Math.max(g.drawn ?? now, now - 24)
      frame = requestAnimationFrame(settleGrip)
    }
    const length = Math.hypot(pose.x, pose.y)
    if (now - g.lastPull >= 92 && Math.abs(length - g.length) >= 4) {
      g.lastPull = now
      g.length = length
      onSound('pull')
    }
  }

  function flip() {
    reset()
    onSound('turn')
    onTurn()
  }

  function up(e) {
    if (!hand || hand.id !== e.pointerId) return
    move(e)
    clearTimeout(timer)
    cancelAnimationFrame(frame)
    const g = hand
    hand = undefined
    // 움직이던 버튼이 원위치로 가면 브라우저가 다음 터치 클릭을 생략하기도 해.
    if (!g.drag && g.from !== rest && e.pointerType === 'touch') {
      muteClick = true
      return flip()
    }
    if (!g.drag) return reset()
    onSound('release')
    if (calm.matches) return reset()
    const start = performance.now(), from = pose, fresh = Math.exp(-(start - g.at) / 76)
    const vx = limit(g.vx * fresh, -1150, 1150), vy = limit(g.vy * fresh, -1400, 1400)
    const force = Math.min(1, (Math.hypot(from.x, from.y) + Math.hypot(vx, vy) * .05) / Math.max(80, box.h * .6))
    const spin = Math.sign(-from.x - vx * .1 || g.x / box.scale - box.left || 1)
    const ceiling = Math.min(0, from.y)
    let turned = false, hooked = false
    function fly(time) {
      if (!button.isConnected || document.hidden) return reset()
      const t = Math.max(0, (time - start) / 1000)
      const y = spring(t, from.y, vy * .55, 5.9, 18)
      draw({ x: spring(t, from.x, vx * .48, 6, 12),
        y: y < ceiling ? ceiling + 13 * Math.tanh((y - ceiling) / 13) : y,
        sway: spring(t, from.sway, vx * .08 + spin * force * 84, 5.2, 11),
        turn: spring(t, from.turn, spin * (130 + 870 * force), 5.4, 14),
        pitch: spring(t, from.pitch, 260 * force + vy * .05, 6, 18) })
      if (!turned && force > .14 && t >= .06) { turned = true; onSound('turn') }
      if (!hooked && t > .32 && Math.hypot(pose.x, pose.y) < 5) { hooked = true; onSound('hook') }
      if (t >= 1.3) reset()
      else frame = requestAnimationFrame(fly)
    }
    frame = requestAnimationFrame(fly)
  }

  const cancel = e => { if (e.pointerId === hand?.id) reset() }
  button.addEventListener('pointerdown', down, opts)
  window.addEventListener('pointermove', move, opts)
  window.addEventListener('pointerup', up, opts)
  window.addEventListener('pointercancel', cancel, opts)
  button.addEventListener('lostpointercapture', cancel, opts)
  button.addEventListener('contextmenu', e => { if (hand) e.preventDefault() }, opts)
  button.addEventListener('dragstart', e => e.preventDefault(), opts)
  button.addEventListener('click', e => {
    if (e.detail && muteClick) { e.preventDefault(); e.stopImmediatePropagation(); return }
    flip()
  }, opts)
  window.addEventListener('keydown', e => { if (box && e.key === 'Escape') reset() }, opts)
  for (const type of ['blur', 'resize', 'pagehide']) window.addEventListener(type, reset, { signal: stop.signal })
  document.addEventListener('visibilitychange', reset, opts)
  calm.addEventListener('change', reset, opts)
  return { reset, destroy() {
    stop.abort()
    reset()
    Object.assign(style, saved)
    if (strap) strap.style.transformOrigin = origin
  } }
}
