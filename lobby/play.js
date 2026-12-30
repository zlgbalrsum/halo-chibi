// 좌표는 무대 왼쪽 위부터 잰 CSS 픽셀이야. x, y는 두 발 사이 지점이야.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, p) => a + (b - a) * p;
const smooth = p => p * p * (3 - 2 * p);
const arc = p => 4 * p * (1 - p);
const random = (lo, hi) => mix(lo, hi, Math.random());
const angle = Math.PI * 2;

function stage({ width, height, floor, radio, steps = [], size }) {
  const edge = Math.min(size * .48 + 2, width / 2);
  const base = { lo: edge, hi: width - edge };
  const overhead = radio && floor - radio.y >= size + radio.height;
  let shelf = null, side = -1;
  if (radio?.width > 0 && radio.y < floor && radio.y > 0) {
    const left = Math.max(0, radio.x), right = Math.min(width, radio.x + radio.width);
    // 라디오 왼쪽이나 오른쪽 중 넓은 쪽으로 내려와. 다이얼 앞으로는 걷지 않아.
    side = left >= width - right ? -1 : 1;
    if (!overhead && Math.max(left, width - right) >= size) {
      if (side < 0) base.hi = left - edge;
      else base.lo = right + edge;
    }
    if (!radio.blocked && right - left >= size * .66 && radio.y >= size + 3) {
      const lo = Math.max(edge, left + size * .33);
      const hi = Math.min(width - edge, right - size * .33);
      if (hi >= lo) shelf = { lo, hi, y: radio.y, count: 1 + Math.floor((hi - lo) / size) };
    }
  }
  const entry = shelf ? along(base, endpoint(shelf, side) + side * size * .8) : endpoint(base, -side);
  // 가슴 높이보다 훨씬 높은 방송대는 로고와 시계 바로 아래라 직접 들었을 때만 올라가.
  const climb = shelf && !overhead && floor - shelf.y <= size * 2.4;
  return { width, height, floor, steps: steps ?? [], size, base, shelf, side, edge, entry, climb };
}

const along = (range, x) => clamp(x, range.lo, range.hi);
const fraction = (range, x) => (x - range.lo) / (range.hi - range.lo || 1);
const endpoint = (range, side) => side < 0 ? range.lo : range.hi;
const inside = (r, x) => r && x >= r.x && x < r.x + r.width;

// 방금 내려선 한 명을 중심으로 필요한 이웃만 밀어. 순서는 바꾸지 않아.
function seats(row, range, gap, center) {
  if (!row.length) return [];
  row.sort((a, b) => a.x - b.x);
  const n = row.length - 1, pivot = Math.max(0, row.indexOf(center));
  const d = Math.min(gap, (range.hi - range.lo) / (n || 1));
  const xs = row.map(a => along(range, a.x));
  xs[pivot] = clamp(xs[pivot], range.lo + pivot * d, range.hi - (n - pivot) * d);
  for (let i = pivot - 1; i >= 0; i--)
    xs[i] = clamp(xs[i], range.lo + i * d, xs[i + 1] - d);
  for (let i = pivot + 1; i <= n; i++)
    xs[i] = clamp(xs[i], xs[i - 1] + d, range.hi - (n - i) * d);
  return xs;
}

export function createPlay({ canvas, sprites, onEvent }) {
  const ctx = canvas.getContext('2d'), parent = canvas.parentElement;
  const media = window.matchMedia('(prefers-reduced-motion: reduce)');
  const people = new Map(), hands = new Map();
  const info = new Map(sprites.actors?.map(a => [a.id, a]));
  const lifetime = new AbortController();
  let room, now = 0, previous, frame, paused = false, roaming = true, destroyed = false;
  let quiet = media.matches, nextNap = random(26, 43);
  let lastPaint = -1, order = 0;
  const signal = lifetime.signal;
  const floorAt = x => room.steps.find(r => inside(r, x))?.y ?? room.floor;
  const heightAt = (high, x) => high && room.shelf ? room.shelf.y : floorAt(x);
  const lane = high => high && room.shelf || room.base;
  // 작은 그림도 터치 폭은 44px야. 얼굴이 발보다 옆에 있는 두 사람의 간격을 남겨.
  const spacing = () => Math.max(room.size, 46 + .2 * room.size);
  const look = () => sprites.getLook?.();
  const power = () => quiet ? 0 : look()?.gain ?? 1;
  const tempo = () => clamp((look()?.speed ?? 100) / 100, .5, 1.5);
  const spring = () => look()?.parts?.boing !== false && power() > 0;
  const settled = a => !a.air && !a.hand?.up;
  const rowOf = high => [...people.values()].filter(a => a.high === high && settled(a));
  const event = (a, kind, other) => {
    if (!destroyed && !paused && !document.hidden)
      onEvent?.({ kind, id: a.id, other: other?.id, x: a.x, y: a.y });
  };
  function idle(a, seconds = random(1.4, 3.8)) {
    a.target = null;
    a.wait = now + seconds;
    a.speed = 0;
    a.walking = false;
  }
  function expression(a, pose, seconds) {
    a.pose = pose;
    a.until = now + seconds;
    a.picture++;
  }
  function arrange(high, center, instant = false, arriving = null) {
    if (high && !room.shelf) return;
    const row = rowOf(high);
    if (arriving) {
      // 떠 있는 동안 착지할 자리를 잡아. 이웃은 땅에 발이 닿기 전에 한 걸음 비켜 줘.
      if (high && row.length >= room.shelf.count) return;
      row.push(arriving);
    }
    const xs = seats(row, lane(high), high ? room.size : spacing(), center);
    row.forEach((a, i) => {
      if (a === arriving) {
        arriving.x = xs[i];
        return;
      }
      if (instant || quiet) {
        a.x = xs[i];
        a.y = heightAt(high, a.x);
        a.slide = null;
      } else if (Math.abs(a.x - xs[i]) > .05) {
        a.slide = { x: a.x, end: xs[i], t: 0, duration: arriving?.duration ?? .24 };
        idle(a, a.high ? Math.max(a.wait - now, 8) : random(1.5, 3.1));
      } else if (arriving) a.slide = null;
    });
  }

  // 한 번 뛴 뒤에는 도착점만 따라 옮겨. 화면 폭이 변해도 회전과 낙하 시간은 이어져.
  function launch(a, high, x, rise, duration, kind, spin = 0, notify = false) {
    idle(a);
    a.slide = null;
    const target = along(lane(high), x);
    a.air = { x: a.x, y: a.y, dx: target, high, rise, duration, kind, spin, notify,
      turn: a.angle, t: 0 };
    if (kind === 'drop' && notify && !high) {
      const near = rowOf(false).sort((l, r) => Math.abs(l.x - target) - Math.abs(r.x - target))[0];
      if (near && Math.abs(near.x - target) < room.size * .64) {
        a.air.contact = near;
        expression(near, 'brace', duration);
      }
    }
    if (kind === 'drop' || high !== a.high) {
      const landing = { x: target, duration: Math.min(.3, duration * .82) };
      arrange(high, landing, false, landing);
      a.air.dx = landing.x;
    }
    if (quiet) land(a);
  }
  function displace(a, other) {
    const { side, size, entry } = room;
    const end = entry + side * size * .34;
    const height = Math.max(0, floorAt(end) - a.y);
    expression(a, 'stumble', .95);
    launch(a, false, end, height * .3 + size * .34,
      clamp(.45 + height / (size * 7), .47, .82), 'roll', side, !!other);
    if (other) event(a, 'bump', other);
  }
  function land(a) {
    const flight = a.air;
    a.air = null;
    a.high = !!(flight.high && room.shelf);
    a.x = along(lane(a.high), flight.dx);
    a.y = heightAt(a.high, a.x);
    a.angle = 0;
    a.landed = now;
    idle(a, a.high ? random(10, 18) : random(1.4, 3.3));
    const row = rowOf(a.high).filter(b => b !== a);
    if (a.high && row.length >= room.shelf.count) {
      const out = row.sort((l, r) => room.side * (r.x - l.x))[0];
      displace(out, flight.notify ? a : null);
    } else if (!a.high && flight.kind === 'drop' && flight.notify) {
      const near = flight.contact;
      if (row.includes(near) && !near.hand && Math.abs(near.x - a.x) <= spacing() + 1) {
        expression(near, 'stumble', .85);
        expression(a, 'dizzy', .72);
        event(near, 'bump', a);
      }
    }
    arrange(a.high, a);
    if (flight.after != null && !a.high && !a.slide) {
      a.target = along(room.base, flight.after);
      a.wait = now;
    }
    if (flight.notify) event(a, a.high ? 'perch' : 'land');
  }
  function fly(a, dt) {
    const f = a.air;
    const p = Math.min(1, (f.t += dt) / f.duration);
    if (p >= 1) return land(a);
    const fall = f.kind === 'roll' || f.kind === 'drop';
    a.x = mix(f.x, f.dx, fall ? p * (2 - p) : smooth(p));
    a.y = clamp(mix(f.y, heightAt(f.high, f.dx), p) - arc(p) * f.rise,
      Math.min(room.size + 1, room.floor), room.floor);
    a.angle = f.turn * (1 - p) ** 2 + angle * f.spin * smooth(p);
  }

  function toRadio(a, notify) {
    const { shelf, size, side } = room;
    if (!shelf) return;
    const x = endpoint(shelf, side) - side * size * .15;
    const up = Math.max(0, a.y - shelf.y);
    launch(a, true, x, up * .29 + size * .28, .58, 'hop', 0, notify);
  }
  // 먼저 출발한 이웃의 지금 자리부터 도착할 자리까지 비워 둬. 줄을 넘어가지 않아.
  function openPath(a) {
    const range = { ...room.base }, gap = spacing();
    for (const b of people.values()) {
      if (a === b || b.hand?.up || (b.air?.high ?? b.high)) continue;
      const x = b.air?.dx ?? b.x, goal = b.slide?.end ?? b.target ?? x;
      if (x < a.x) range.lo = Math.max(range.lo, Math.max(x, goal) + gap);
      else range.hi = Math.min(range.hi, Math.min(x, goal) - gap);
    }
    return range;
  }
  function choosePath(a) {
    const { base, shelf, size, side } = room;
    if (a.high) {
      if ([...people.values()].some(b => b.air || b.slide)) {
        idle(a, .7);
        return;
      }
      launch(a, false, room.entry + side * size * .4,
        Math.max(0, room.floor - a.y) * .28 + size * .24, .66, 'hop');
      return;
    }
    const free = room.climb && [...people.values()].filter(b => b.air?.high ?? b.high).length < shelf.count;
    // 누가 라디오 옆에 왔을 때만 올라가. 멀리서부터 한 곳으로 몰려가지 않아.
    const near = room.entry, path = openPath(a);
    a.visit = free && near === along(path, near) && Math.abs(a.x - near) < size * 1.7 && Math.random() < .32;
    const length = random(.9, 3.1) * size;
    let dir = a.turn || (Math.random() < .5 ? -1 : 1);
    if ((endpoint(path, dir) - a.x) * dir < size * .24) dir = -dir;
    if (!a.visit && (endpoint(path, dir) - a.x) * dir < size * .08) {
      idle(a, random(.7, 1.8));
      return;
    }
    a.target = a.visit ? near : along(path, a.x + dir * length);
    a.turn = -Math.sign(a.target - a.x);
    a.pace = random(.53, .88) * size;
  }
  function walk(a, dt) {
    const { size, base } = room;
    if (a.slide) {
      const p = Math.min(1, (a.slide.t += dt) / a.slide.duration);
      a.x = mix(a.slide.x, a.slide.end, smooth(p));
      a.y = heightAt(a.high, a.x);
      if (p >= 1) a.slide = null;
      return;
    }
    if (!roaming || !power() || a.hand || a.focused || now < a.until || a.mouth > 0 || now < a.wait) return;
    if (a.target === null) choosePath(a);
    if (a.target === null) return;
    const delta = a.target - a.x, dir = Math.sign(delta);
    if (Math.abs(delta) < .6) {
      if (a.visit && room.climb) toRadio(a, false);
      else idle(a);
      return;
    }
    const free = (endpoint(openPath(a), dir) - a.x) * dir;
    if (free < .5) {
      a.turn = -dir;
      idle(a, random(.72, 1.55));
      return;
    }
    a.speed = mix(a.speed, Math.min(a.pace, Math.abs(delta) * 6), 1 - Math.exp(-12 * dt));
    const dx = dir * Math.min(free, Math.abs(delta), dt * a.speed * tempo());
    const foot = along(base, a.x + dir * Math.min(free, size * .13, Math.abs(delta)));
    const step = floorAt(foot) - floorAt(a.x);
    if (Math.abs(step) > 1) {
      const target = a.target;
      launch(a, false, foot, size * .105 + Math.abs(step) * .35, .27, 'step');
      a.air.after = target;
      return;
    }
    a.x += dx;
    a.y = floorAt(a.x);
    a.phase = (a.phase + Math.abs(dx) / size * angle * 1.9) % angle;
    a.lean = dir * .42;
    a.walking = true;
  }
  function bounce(index) {
    const step = room?.steps[index];
    if (!step || paused || destroyed || document.hidden || !spring()) return;
    for (const a of people.values()) {
      if (!settled(a) || a.hand || a.high || !inside(step, a.x)) continue;
      expression(a, 'congrats', .66);
      const rise = clamp(a.y - room.size, 0, room.size * .71);
      if (!quiet && rise > 2) launch(a, false, a.x, rise, .49, 'hop');
      event(a, 'hop');
    }
    request();
  }
  function tap(a) {
    if (paused || destroyed || a.hand || !room) return;
    a.tap = now;
    expression(a, 'hello', 1.5);
    idle(a, 1.6);
    event(a, 'tap');
    request();
  }
  function react(id, pose, durationMs = 1700) {
    const a = people.get(id);
    if (!a) return;
    const seconds = pose ? Math.max(0, durationMs) / 1000 : 0;
    expression(a, pose || 'idle', seconds);
    idle(a, seconds);
    request();
  }
  function mouth(id, level) {
    const a = people.get(id);
    if (!a) return;
    a.mouth = clamp(level || 0, 0, 1);
    if (a.mouth) a.walking = false;
    request();
  }
  function nap() {
    nextNap = now + random(25, 46);
    const available = [...people.values()].filter(a => settled(a) && !a.hand && !a.focused
      && !a.slide && !a.mouth && a.until <= now);
    if (!available.length) return;
    const a = available[Math.floor(Math.random() * available.length)];
    idle(a, 11);
    expression(a, 'sleep', 10);
    event(a, 'sleep');
  }

  function pointer(e) {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * room.width / (r.width || room.width),
      y: (e.clientY - r.top) * room.height / (r.height || room.height) };
  }
  function lift(a) {
    const h = a.hand;
    if (!h || h.up) return;
    h.up = true;
    h.began = h.moved = now;
    h.dy -= room.size * .075;
    a.y += room.size * -.075;
    a.air = null;
    a.slide = null;
    a.angle = 0;
    a.until = 0;
    h.frame = ++a.picture;
    a.button.style.cursor = 'grabbing';
    a.button.dataset.held = 'true';
    event(a, 'lift');
  }
  function down(a, e) {
    if (destroyed || paused || !room || a.hand || hands.has(e.pointerId)
        || e.button !== 0 || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const p = pointer(e);
    const h = a.hand = { id: e.pointerId, start: p, last: p, originX: a.air?.dx ?? a.x,
      before: a.air?.high ?? a.high, dx: a.x - p.x, dy: a.y - p.y, t: now, tick: e.timeStamp,
      vx: 0, desired: 0, spin: 0, mark: p, ux: 0, uy: 0, shake: -Infinity, travel: -Infinity };
    hands.set(h.id, a);
    a.rank = ++order;
    idle(a);
    try { a.button.setPointerCapture(h.id); } catch { /* 창 밖 해제도 아래에서 받아. */ }
    if (a.air) lift(a);
    request();
  }
  function drag(e) {
    const a = hands.get(e.pointerId);
    if (!a) return;
    const h = a.hand, p = pointer(e), s = room.size;
    const distance = Math.hypot(p.x - h.start.x, p.y - h.start.y);
    if (!h.up && distance < (e.pointerType === 'touch' ? 8 : 5)) return;
    if (!h.up) lift(a);
    const dx = p.x - h.last.x;
    if (dx || p.y !== h.last.y) {
      const dt = Math.max(10, e.timeStamp - h.tick);
      h.vx = clamp(1000 * dx / dt, -s * 6, s * 6);
      h.desired = power() ? h.vx / s * .095 : 0;
      h.moved = now;
      h.tick = e.timeStamp;
      h.last = p;
    }
    a.x = clamp(p.x + h.dx, room.edge, room.width - room.edge);
    a.y = clamp(p.y + h.dy, Math.min(s, room.floor), floorAt(a.x));
    // 한 방향으로 빠르게 끌기만 해도 흔들었다고 반응하는 걸 막아.
    const rx = p.x - h.mark.x, ry = p.y - h.mark.y, run = Math.hypot(rx, ry);
    if (run >= s * .29) {
      if (rx * h.ux + ry * h.uy < -.48 * run && e.timeStamp - h.travel < 330 && e.timeStamp - h.shake > 780) {
        h.shake = e.timeStamp;
        h.swing = now + .62;
        event(a, 'shake');
      }
      h.mark = p;
      h.ux = rx / run;
      h.uy = ry / run;
      h.travel = e.timeStamp;
    }
    request();
  }
  function release(a, cancel, stamp = Infinity) {
    const h = a.hand;
    if (!h) return;
    hands.delete(h.id);
    a.hand = null;
    a.button.style.cursor = 'grab';
    delete a.button.dataset.held;
    if (a.button.hasPointerCapture?.(h.id)) a.button.releasePointerCapture(h.id);
    if (!h.up) {
      if (!cancel) tap(a);
      return;
    }
    a.angle = h.viewAngle ?? a.angle;
    const { size, shelf } = room;
    const above = !!shelf && (cancel ? h.before : a.x > shelf.lo - size * .34
      && a.x < shelf.hi + size * .34 && a.y < shelf.y + size * .62);
    const drift = !quiet && !above && stamp - h.tick < 95 ? h.vx * .075 : 0;
    const x = along(lane(above), cancel ? h.originX : a.x + drift);
    const drop = heightAt(above, x) - a.y;
    const duration = clamp(Math.sqrt(Math.abs(drop) / (size * 8)) + .065, .18, .72);
    if (!cancel) event(a, 'let');
    launch(a, above, x, Math.abs(drop) * .25 + size * .055, duration, 'drop', 0, !cancel);
    request();
  }
  function up(e) {
    const a = hands.get(e.pointerId);
    if (!a) return;
    if (e.type === 'pointerup') drag(e);
    release(a, e.type !== 'pointerup', e.timeStamp);
  }
  function cancelAll() {
    for (const a of [...hands.values()]) release(a, true);
  }
  function key(a, e) {
    if (paused || !room || e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.key === 'Enter' || e.key === ' ') && e.repeat) e.preventDefault();
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    if (a.air || a.hand) return;
    a.until = 0;
    if (e.key === 'ArrowUp' && !a.high && room.shelf) toRadio(a, true);
    else if (e.key === 'ArrowDown' && a.high) {
      const x = room.entry + room.side * room.size * .33;
      launch(a, false, x, room.size * .53, .56, 'hop', 0, true);
    } else {
      const dir = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
      const x = a.x + dir * room.size * .93;
      if (a.high && dir === room.side && x !== along(room.shelf, x)) displace(a);
      else launch(a, a.high, x, room.size * (dir ? .21 : .58), .31, 'hop');
      event(a, 'hop');
    }
    request();
  }
  function buttonFor(a) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'play-actor';
    button.dataset.actor = a.id;
    button.setAttribute('aria-label', (info.get(a.id)?.name ?? '치비') + ' 인사하기');
    button.setAttribute('aria-description', '꾹 누르거나 끌어서 들어 올려. 좌우 화살표는 이동, 위는 라디오, 아래는 바닥이야.');
    button.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight ArrowUp ArrowDown');
    Object.assign(button.style, { all: 'unset', position: 'absolute', top: '0', left: '0',
      boxSizing: 'border-box', borderRadius: '42%', touchAction: 'none', userSelect: 'none',
      webkitTapHighlightColor: 'transparent', cursor: 'grab', pointerEvents: 'auto' });
    button.addEventListener('pointerdown', e => down(a, e));
    button.addEventListener('lostpointercapture', up);
    button.addEventListener('contextmenu', e => e.preventDefault());
    button.addEventListener('click', e => {
      e.stopPropagation();
      if (!e.detail) tap(a);
    });
    button.addEventListener('keydown', e => key(a, e));
    button.addEventListener('focus', () => {
      a.focused = true;
      idle(a);
      button.style.outline = '3px solid Highlight';
      button.style.outlineOffset = '1px';
    });
    button.addEventListener('blur', () => {
      a.focused = false;
      button.style.outline = 'none';
    });
    parent.append(button);
    return button;
  }

  function createActor(id) {
    const a = { id, high: false, x: 0, y: 0, angle: 0, lean: 0, phase: random(0, angle),
      pose: 'idle', until: 0, landed: -1, tap: -Infinity, mouth: 0, picture: 0, rank: ++order };
    idle(a, random(.5, 2.7));
    a.button = buttonFor(a);
    return a;
  }
  function remove(a) {
    if (a.hand) {
      hands.delete(a.hand.id);
      a.hand = null;
    }
    people.delete(a.id);
    a.button.remove();
  }
  function setActors(ids) {
    if (destroyed) return;
    const wanted = new Set(ids);
    const resized = people.size !== wanted.size;
    for (const a of people.values()) if (!wanted.has(a.id)) remove(a);
    for (const id of wanted) if (!people.has(id)) people.set(id, createActor(id));
    if (room) {
      placeNew(resized);
      paint();
    }
    request();
  }
  function placeNew(resized = false) {
    const row = rowOf(false), { lo, hi } = room.base;
    if (!row.length) return;
    const spread = resized && row.length === people.size && !hands.size;
    const step = Math.max((hi - lo) / row.length, Math.min(spacing(), (hi - lo) / (row.length - 1 || 1)));
    const middle = (lo + hi) / 2;
    let changed = false;
    // 새 얼굴이 보이는 첫 장부터 자리를 비워. 양쪽 간격이 확보된 뒤에만 같이 옮겨.
    const gap = Math.min(spacing(), step);
    let limit = lo;
    if (spread) row.sort((a, b) => (a.placed ? a.x : hi + 1) - (b.placed ? b.x : hi + 1));
    row.forEach((a, i) => {
      if (a.placed && !spread) return;
      const x = middle + step * (i - (row.length - 1) / 2);
      if (!a.placed) changed = true;
      const start = a.placed ? a.x : x;
      a.x = spread && power() ? clamp(start, limit, hi - gap * (row.length - i - 1)) : x;
      limit = a.x + gap;
      a.placed = true;
      a.y = floorAt(a.x);
      a.slide = null;
      if (Math.abs(a.x - x) > .1) {
        a.slide = { x: a.x, end: x, t: 0, duration: .44 };
        idle(a, .95);
      }
    });
    if (changed && !spread) arrange(false, null, true);
  }
  function layout(next) {
    if (destroyed || !(next?.width > 0 && next.height > 0 && next.size > 0)) return;
    const old = room;
    room = stage(next);
    const { width, height, size, shelf, side, base } = room;
    const ratio = Math.min(window.devicePixelRatio || 1, 2.5, Math.sqrt(5000000 / (width * height)));
    const w = Math.round(width * ratio), h = Math.round(height * ratio);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    ctx.setTransform(w / width, 0, 0, h / height, 0, 0);
    if (old) {
      const scale = width / old.width;
      const mapX = (x, high) => {
        const before = high && old.shelf || old.base;
        const after = lane(high);
        return along(after, mix(after.lo, after.hi, fraction(before, x)));
      };
      for (const a of people.values()) {
        if (a.hand?.up) {
          a.x = clamp(a.x * scale, room.edge, width - room.edge);
          a.y = clamp(a.y * height / old.height, Math.min(size, room.floor), floorAt(a.x));
          a.hand.dx = a.x - a.hand.last.x;
          a.hand.dy = a.y - a.hand.last.y;
          a.hand.originX = mapX(a.hand.originX, a.hand.before);
        } else if (a.air) {
          const f = a.air, p = f.t / f.duration;
          const q = f.kind === 'roll' || f.kind === 'drop' ? p * (2 - p) : smooth(p);
          const x = clamp(a.x * scale, room.edge, width - room.edge);
          const y = clamp(a.y + room.floor - old.floor, Math.min(size + 1, room.floor), room.floor);
          const target = f.high && !shelf ? endpoint(base, -side) : mapX(f.dx, f.high);
          f.high = !!(f.high && shelf);
          f.dx = target;
          if (f.after != null) f.after = mapX(f.after, false);
          // 현재 시점에서 같은 자리를 통과하도록 포물선 시작점을 다시 구해.
          f.x = (x - q * f.dx) / (1 - q);
          f.y = (y + arc(p) * f.rise - p * heightAt(f.high, f.dx)) / (1 - p);
          a.x = x;
          a.y = y;
        } else if (a.high && !shelf) {
          displace(a);
        } else {
          a.x = mapX(a.x, a.high);
          a.y = heightAt(a.high, a.x);
          if (a.target != null) a.target = mapX(a.target, a.high);
          if (a.slide) {
            a.slide.x = mapX(a.slide.x, a.high);
            a.slide.end = mapX(a.slide.end, a.high);
          }
        }
      }
      if (shelf) {
        const high = rowOf(true).sort((a, b) => side * (b.x - a.x));
        while (high.length > shelf.count) displace(high.shift());
      }
      arrange(false, null, old.size !== size);
      arrange(true);
    }
    placeNew();
    paint();
    request();
  }

  function poseOf(a) {
    if (a.hand?.up) return a.hand.swing > now ? 'swing' : 'held';
    if (a.air?.kind === 'roll') return 'stumble';
    if (a.air?.kind === 'drop') return 'fall';
    if (now < a.until) return a.pose;
    if (now - a.landed < .23 && !a.walking) return 'land';
    return 'idle';
  }
  function drawActor(a, z) {
    const { width, height, shelf } = room;
    const pose = poseOf(a);
    const carried = a.hand?.up;
    const airborne = !!(carried || a.air);
    const size = room.size, gain = power(), speed = tempo();
    const heldTime = carried ? (now - a.hand.began) * 1000 : undefined;
    // 손이 멈추면 반 주기 뒤부터 대롱거려. 다리와 날개는 같은 시각에 맞춰 움직여.
    let turn = airborne && gain ? a.angle : 0;
    if (carried) {
      const amount = smooth(clamp((now - a.hand.moved) * speed * 3 - 1, 0, 1));
      turn += Math.sin(heldTime * .001 * angle * 1.5 * speed) * (8 * Math.PI / 180) * gain * amount;
      a.hand.viewAngle = turn;
    }
    let scale = 1;
    if (!airborne && spring()) {
      const dt = (now - a.tap) * speed;
      if (a.hand) scale -= .1 * gain * smooth(clamp((now - a.hand.t) / .09, 0, 1));
      else if (dt < .65) scale += .115 * gain * Math.exp(-6.6 * dt) * Math.sin(dt * angle * 2.5);
    }
    const arm = (carried ? .76 : .46) * size;
    const options = { id: a.id, pose, frame: carried ? a.hand.frame : a.picture, size: size * scale,
      x: a.x - Math.sin(turn) * arm, y: a.y - (1 - Math.cos(turn)) * arm,
      angle: turn, airborne, heldTime, reducedMotion: quiet, walking: !!gain && a.walking, phase: a.phase,
      lean: quiet ? 0 : a.lean, time: quiet ? 0 : now * 1000, mouth: a.mouth };
    const box = sprites.measure?.(options);
    if (box) {
      // 그림마다 다른 실제 손잡이를 같은 곳에 걸어. 가장자리만 화면 안으로 당겨.
      const gx = carried && Number.isFinite(box.gripX) ? a.x - box.gripX : 0;
      const gy = carried && Number.isFinite(box.gripY) ? a.y - arm - box.gripY : 0;
      options.x += clamp(gx, 1 - box.left, width - 1 - box.right);
      if (airborne) options.y += clamp(gy, 1 - box.top, height - 1 - box.bottom);
    }
    const ground = shelf && a.y <= shelf.y + .1 && a.x >= shelf.lo - .3 * size
      && a.x <= shelf.hi + .3 * size ? shelf.y : floorAt(a.x);
    const near = 1 / (1 + Math.max(0, ground - a.y) / size);
    ctx.fillStyle = 'rgba(34,36,68,' + (.21 * near) + ')';
    ctx.beginPath();
    ctx.ellipse(airborne ? a.x : options.x, ground - 1, size * .28 * near, size * .038 * near, 0, 0, Math.PI * 2);
    ctx.fill();
    const drawn = sprites.draw(ctx, options) ?? {};
    const { left = a.x - size * .38, right = a.x + size * .38,
      top = a.y - size, bottom = a.y, headX = a.x, headY = a.y - .73 * size } = drawn;
    a.point = { x: airborne ? a.x : options.x, y: a.y, size, top, bottom, headX, headY };
    const w = Math.max(44, Math.min(size * .72, right - left));
    const h = Math.max(44, Math.min(size, bottom - top));
    const x = clamp(mix((left + right) / 2, headX, .4) - w / 2, 0, width - w);
    const y = clamp(bottom - h, 0, height - h);
    const b = a.button;
    b.disabled = paused;
    b.style.pointerEvents = paused ? 'none' : 'auto';
    b.style.width = w + 'px';
    b.style.height = h + 'px';
    b.style.transform = 'translate(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px)';
    b.style.zIndex = String(z);
    b.dataset.pose = pose;
  }
  function paint() {
    if (destroyed || !room) return;
    ctx.clearRect(0, 0, room.width, room.height);
    const layer = a => a.hand?.up ? 3 : a.air ? 2 : a.high ? 1 : 0;
    const actors = [...people.values()].sort((a, b) => layer(a) - layer(b) || a.rank - b.rank);
    actors.forEach(a => drawActor(a, 4 + layer(a)));
    lastPaint = now;
  }

  function update(dt) {
    now += dt;
    if (roaming && power() && now >= nextNap) nap();
    for (const a of people.values()) {
      if (!a.walking) a.lean *= Math.exp(-dt * 8);
      if (a.hand) {
        const h = a.hand;
        if (!h.up && now - h.t > .29) lift(a);
        if (!h.up || !power()) continue;
        h.desired *= Math.exp(-dt * 6);
        h.spin += (h.desired - a.angle) * dt * 172;
        h.spin *= Math.exp(-dt * 7.2);
        a.angle = clamp(a.angle + h.spin * dt, -.87, .87);
      } else if (a.air) fly(a, dt);
      else walk(a, dt);
    }
  }
  function request() {
    if (frame == null && room && people.size && !destroyed && !paused && !document.hidden)
      frame = requestAnimationFrame(tick);
  }
  function tick(time) {
    frame = null;
    let dt = clamp((time - (previous ?? time)) / 1000, 0, .1);
    previous = time;
    // 30Hz 화면이나 프레임이 긴 상황에서도 발판을 통째로 건너뛰지 않아.
    while (dt > 0) {
      const part = Math.min(dt, 1 / 90);
      update(part);
      dt -= part;
    }
    const active = [...people.values()].some(a => a.air || a.slide || a.hand || a.walking || a.mouth || now - a.tap < .65);
    if (active || now - lastPaint >= (quiet ? .08 : .036)) paint();
    if (!quiet || active || [...people.values()].some(a => a.until + .25 > now || a.landed + .4 > now))
      request();
    else previous = undefined;
  }
  function stopFrame() {
    if (frame != null) cancelAnimationFrame(frame);
    frame = previous = undefined;
  }
  function pause(on) {
    paused = !!on;
    if (paused) {
      stopFrame();
      cancelAll();
    }
    paint();
    request();
  }
  function roam(on) {
    roaming = !!on;
    if (!roaming) for (const a of people.values()) idle(a);
    else nextNap = now + random(26, 43);
    request();
  }
  function destroy() {
    destroyed = true;
    stopFrame();
    lifetime.abort();
    for (const a of people.values()) remove(a);
    if (room) ctx.clearRect(0, 0, room.width, room.height);
  }
  canvas.style.pointerEvents = 'none';
  window.addEventListener('pointermove', drag, { signal });
  window.addEventListener('pointerup', up, { signal });
  window.addEventListener('pointercancel', up, { signal });
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape' && hands.size) {
      e.preventDefault();
      cancelAll();
    }
  }, { signal });
  window.addEventListener('blur', cancelAll, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopFrame();
      cancelAll();
    } else request();
  }, { signal });
  media.addEventListener('change', () => {
    quiet = media.matches;
    for (const a of people.values()) {
      if (quiet && a.air) land(a);
      if (quiet) idle(a);
    }
    paint();
    request();
  }, { signal });
  return { layout, setActors, react, mouth, bounce, walk: roam, pause, destroy,
    point: id => people.get(id)?.point };
}
