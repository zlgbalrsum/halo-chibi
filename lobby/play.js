// 좌표는 무대 왼쪽 위부터 잰 CSS 픽셀이야. x, y는 두 발 사이 지점이야.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, p) => a + (b - a) * p;
const smooth = p => p * p * (3 - 2 * p);
const arc = p => 4 * p * (1 - p);
const random = (lo, hi) => mix(lo, hi, Math.random());
const angle = Math.PI * 2;
const rad = Math.PI / 180;
const pull = 32;
const springHz = angle * 3.1;
const swingHz = angle * 1.5;
const apart = 1.1;
const spans = { hello: 2, look: 2.4, peek: 1.76, listen: 1.65, face: 2.2, nod: .9, shake: 1, doze: 4.3, wake: .87 };
const lookingLeft = new Set(['chief', 'elder', 'feed', 'secretary', 'tech']);
const facing = a => (a.picture % 2 && (a.id === 'desk' || a.id === 'tech'))
  ? a.id === 'desk' ? -1 : 1 : lookingLeft.has(a.id) ? -1 : 1;

function stage({ width, height, floor, radio, steps = [], size }) {
  const edge = Math.min(size * .68, width / 2);
  const base = { lo: edge, hi: width - edge };
  const overhead = radio && floor - radio.y >= size + radio.height;
  let shelf = null, side = -1;
  if (radio?.width > 0 && radio.y < floor && radio.y > 0) {
    const left = Math.max(0, radio.x), right = Math.min(width, radio.x + radio.width);
    // 라디오 왼쪽이나 오른쪽 중 넓은 쪽으로 내려와. 다이얼 앞으로는 걷지 않아.
    side = left >= width - right ? -1 : 1;
    if (!overhead && Math.max(left, width - right) >= size) {
      if (side < 0) base.hi = Math.max(base.lo, left - size / 2);
      else base.lo = Math.min(base.hi, right + size / 2);
    }
    if (!radio.blocked && right - left >= size * .66 && radio.y >= size + 3) {
      // 라디오 위는 복도 끝의 여백이 아니라 실제 윗면 모서리에서 발을 재.
      const lo = left + size * .28;
      const hi = right - size * .28;
      if (hi >= lo) shelf = { lo, hi, y: radio.y, count: 1 + Math.floor((hi - lo) / (apart * size) + 1e-7) };
    }
  }
  const entry = endpoint(base, -side);
  // 가슴 높이보다 훨씬 높은 방송대는 로고와 시계 바로 아래라 직접 들었을 때만 올라가.
  const climb = shelf && !overhead && floor - shelf.y <= size * 2.4;
  return { width, height, floor, steps: steps ?? [], size, base, shelf, side, edge, entry, climb, overhead };
}

const along = (range, x) => clamp(x, range.lo, range.hi);
const fraction = (range, x) => (x - range.lo) / (range.hi - range.lo || 1);
const endpoint = (range, side) => side < 0 ? range.lo : range.hi;
const inside = (r, x) => r && x >= r.x && x < r.x + r.width;

// 짧은 표정은 걷기와 따로 재생해. 입 모양과 말풍선 시계에는 손대지 않아.
function perform({ kind, sign, t }, options, gain) {
  if (t < 0) return;
  const pulse = (start, peak, end) => smooth(clamp(Math.min((t - start) / (peak - start), (end - t) / (end - peak)), 0, 1));
  const hold = (start, end) => smooth(clamp(Math.min(t / start, (spans[kind] - t) / (spans[kind] - end)), 0, 1));
  let tilt = 0, blink = 0, scale = 1;
  if (kind === 'doze') {
    const nod = pulse(0, .64, .93), sleep = hold(1.55, 3.59), stir = pulse(3.61, 3.92, 4.3);
    tilt = nod * 2 + sleep * 5 + pulse(2.4, 2.8, 3.58) * 3 - 3 * stir;
    scale -= .03 * sleep + .025 * pulse(2.5, 2.8, 3.6);
    blink = .6 * nod + smooth(clamp(Math.min((t - .78) / .66, (3.83 - t) / .24), 0, 1));
  } else if (kind === 'wake') {
    tilt = -sign * 4 * hold(.29, .6);
    scale += .04 * pulse(0, .24, .46);
    blink = pulse(.4, .51, .63);
  } else if (kind === 'look' || kind === 'peek') {
    const peek = kind === 'peek';
    const change = smooth(clamp((t - (peek ? .76 : .95)) / (peek ? .32 : .45), 0, 1));
    tilt = sign * (peek ? 5 : -4) * (1 - 2 * change) * hold(.34, spans[kind] - .36);
    blink = peek ? pulse(.79, .92, 1.04) : pulse(1, 1.12, 1.26);
  } else if (kind === 'nod') {
    scale -= .055 * pulse(.15, .4, .74);
  } else if (kind === 'shake') {
    tilt = -3 * Math.sin(angle * t * 1.4) * hold(.17, .68);
  } else if (kind === 'listen' || kind === 'face') {
    tilt = sign * (kind === 'face' ? 5 : 3) * hold(.38, spans[kind] - .46);
    scale -= .018 * pulse(.54, .72, .96);
  } else if (kind === 'hello') {
    tilt = sign * 2.5 * hold(.5, 1.4);
  }
  options.angle += tilt * rad * gain;
  options.size *= 1 + (scale - 1) * gain;
  if (blink > 0) options.blink = Math.min(blink, 1);
}

// 방금 내려선 한 명을 중심으로 필요한 이웃만 밀어. 순서는 바꾸지 않아.
function seats(row, range, gap, center) {
  if (!row.length) return [];
  row.sort((a, b) => a.x - b.x || Number(a === center) - Number(b === center));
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
  let quiet = media.matches, meeting = null;
  let lastPaint = -1, order = 0, beat = 0;
  const signal = lifetime.signal;
  const floorAt = x => room.steps.find(r => inside(r, x))?.y ?? room.floor;
  const heightAt = (high, x) => high && room.shelf ? room.shelf.y : floorAt(x);
  const lane = high => high && room.shelf || room.base;
  // 작은 그림도 터치 폭은 44px야. 얼굴이 발보다 옆에 있는 두 사람의 간격을 남겨.
  const spacing = () => Math.max(apart * room.size, 46 + .2 * room.size);
  const look = () => sprites.getLook?.();
  const power = () => quiet ? 0 : look()?.gain ?? 1;
  const tempo = () => clamp((look()?.speed ?? 100) / 100, .5, 1.5);
  const lively = () => look()?.move === 'rich';
  const pace = () => lively() ? .6 : .42;
  const pauseLength = () => random(1.2, 4.5) * clamp((room.width / room.size - 1.36) / 3.5, .35, 1)
    / (lively() ? 2 : 1) / tempo();
  const spring = () => look()?.parts?.boing !== false && power() > 0;
  const elasticity = () => spring() ? Math.min(1.3, (look()?.power ?? 100) / 100) : 0;
  const settled = a => !a.air && !a.hand?.up;
  const rowOf = high => [...people.values()].filter(a => a.high === high && settled(a));
  const event = (a, kind, other) => {
    if (!destroyed && !paused && !document.hidden)
      onEvent?.({ kind, id: a.id, other: other?.id, x: a.x, y: a.y });
  };
  function idle(a, seconds = pauseLength()) {
    a.target = null;
    a.visit = null;
    a.acting = false;
    a.wait = now + seconds;
    a.walking = false;
  }
  function expression(a, pose, seconds) {
    if (!a.gesture?.direct) a.gesture = null;
    a.pose = pose;
    a.until = now + seconds;
    a.picture++;
  }
  function arrange(high, center, instant = false, impact = false) {
    if (high && !room.shelf) return;
    const row = rowOf(high);
    const gap = high || impact ? room.size * apart : spacing();
    const xs = seats(row, lane(high), gap, center);
    let nearest = room.size, bumped;
    row.forEach((a, i) => {
      const gap = Math.abs(a.x - xs[i]);
      if (impact && !high && a !== center && !a.hand) {
        const distance = Math.abs(a.x - center.x);
        const push = Math.abs((a.slide?.end ?? a.x) - xs[i]);
        if (distance < nearest && push >= room.size * .004) {
          bumped = a;
          nearest = distance;
        }
      }
      if (instant || !power()) {
        a.x = xs[i];
        a.y = heightAt(high, a.x);
        a.slide = null;
      } else if (gap > .05) {
        const duration = high ? Math.min(.36, .13 + .16 * gap / room.size) : .24;
        a.slide = { x: a.x, end: xs[i], t: 0, duration, impact, beat };
        idle(a, a.high ? Math.max(a.wait - now, 1.2) : pauseLength());
      } else a.slide = null;
    });
    return bumped;
  }

  // 한 번 뛴 뒤에는 도착점만 따라 옮겨. 화면 폭이 변해도 회전과 낙하 시간은 이어져.
  function launch(a, high, x, rise, duration, kind, spin = 0, notify = false) {
    idle(a);
    a.gesture = null;
    a.step = null;
    a.slide = null;
    const target = along(lane(high), x);
    a.air = { x: a.x, y: a.y, dx: target, high, rise, duration, kind, spin, notify,
      turn: a.angle, t: 0 };
    a.rebound = null;
    if (!power()) land(a);
  }
  function displace(a, other) {
    const { side, size, entry } = room;
    const edge = room.shelf ? endpoint(room.shelf, side) : a.x;
    const end = entry + side * size * .52;
    const height = Math.max(0, floorAt(end) - a.y);
    const approach = clamp(Math.abs(a.x - edge) / size * .26, .06, .28);
    expression(a, 'stumble', .95);
    launch(a, false, end, height * .53 + size * .045,
      Math.max(.36, (.18 + 3.12 * height / size) / 11.6), 'roll', side, !!other);
    if (a.air) Object.assign(a.air, { edge, approach, run: 0 });
    if (other) event(a, 'eject', other);
  }
  function land(a) {
    const flight = a.air;
    if (flight.warned?.brace === a) flight.warned.brace = null;
    a.air = null;
    a.high = !!(flight.high && room.shelf);
    const drop = flight.kind === 'drop';
    if (!drop) a.x = along(lane(a.high), flight.seat ?? flight.dx);
    a.y = heightAt(a.high, a.x);
    if (!drop || !a.rebound || !power()) a.angle = a.spin = a.stretch = a.rate = 0;
    a.landed = now;
    idle(a, drop ? 2.5 : flight.kind === 'stairs' ? .4 + pauseLength() : pauseLength());
    if (a.high && (drop || flight.kind === 'stairs')) {
      a.gaze = !drop;
      a.canNap = true;
      a.perch = 2 + Math.floor(Math.random() * (drop ? 2 : 3));
    }
    const row = rowOf(a.high).filter(b => b !== a);
    if (a.high && row.length >= room.shelf.count) {
      const out = row.sort((l, r) => room.side * (r.x - l.x))[0];
      displace(out, flight.notify ? a : null);
    }
    const near = arrange(a.high, a, false, drop);
    if (flight.seat != null && power() && !a.air) {
      const end = a.slide?.end ?? a.x;
      a.x = flight.dx;
      a.y = heightAt(a.high, a.x);
      a.slide = { x: a.x, end, t: 0, duration: Math.max(.28, Math.abs(end - a.x) / (room.size * 8)) };
    } else if (flight.resized && a.slide && Math.abs(a.slide.end - a.x) > 1.5 * room.size) {
      a.slide.impact = false;
      a.slide.duration = Math.max(.28, Math.abs(a.slide.end - a.x) / (room.size * 8));
    }
    if (near && flight.notify) {
      expression(near, 'stumble', .85);
      expression(a, 'dizzy', .72);
      event(near, 'bump', a);
    }
    if (flight.notify) event(a, a.high ? 'perch' : 'land');
  }
  function fly(a, dt) {
    const f = a.air;
    if (f.kind === 'drop') return fall(a, f, dt);
    if (f.delay > 0) { f.delay -= dt; return; }
    if (f.run < f.approach) {
      const p = Math.min(1, (f.run += dt) / f.approach);
      a.x = mix(f.x, f.edge, smooth(p));
      a.y = f.y - room.size * .035 * arc(p);
      if (p >= 1) f.x = f.edge;
      return;
    }
    const p = Math.min(1, (f.t += dt) / f.duration);
    if (p >= 1) {
      if (f.second) {
        f.rise *= .125;
        f.t = 0;
        f.duration = .185;
        f.second = false;
        a.y = heightAt(f.high, a.x);
        return;
      }
      return land(a);
    }
    a.x = mix(f.x, f.dx, f.kind === 'roll' ? p * (2 - p) : f.kind === 'stairs' ? p : smooth(p));
    a.y = clamp(mix(f.y, heightAt(f.high, f.dx), p) - arc(p) * f.rise,
      Math.min(room.size + 1, room.floor), room.floor);
    a.angle = f.turn * (1 - p) ** 2 + angle * f.spin * smooth(p);
  }

  // 놀이판은 아래쪽이 양수야. 속도는 치비 한 명의 폭을 1로 한 초당 이동량이야.
  function above(x) {
    const { shelf, side, base, overhead, size } = room;
    if (!shelf) return false;
    if (overhead) return x >= shelf.lo - .28 * size && x <= shelf.hi + .28 * size;
    return side * (x - (endpoint(base, -side) + endpoint(shelf, side)) / 2) <= 0;
  }
  const support = x => heightAt(above(x), x);
  const roof = () => Math.min(room.floor - .06 * room.size, room.size * 1.75);
  // 손을 놓거나 화면을 돌린 순간 발판 아래에 있으면 윗면까지 살짝 솟았다가 내려와.
  function aimDrop(a) {
    const f = a.air, below = (a.y - support(a.x)) / room.size;
    if (below > 0) {
      f.vx = 0;
      f.vy = Math.min(f.vy, -Math.sqrt(2 * pull * (below + .18)));
    }
    const left = flightTime(a, f.vy);
    f.high = above(a.x);
    f.duration = f.t + left;
    f.dx = a.x + room.size * left * f.vx;
  }
  function tension(a, dt, rest, kick = 0) {
    const force = (rest - a.stretch) * springHz ** 2 - .54 * springHz * a.rate + kick;
    a.rate += force * dt;
    a.stretch = clamp(a.stretch + a.rate * dt, -.34, .34);
  }
  function settleTurn(a, dt, fallSpeed) {
    const w = swingHz * 1.6;
    a.spin -= w * (w * a.angle + .84 * a.spin) * dt;
    a.angle += a.spin * dt;
    tension(a, dt, 0, .025 * pull * Math.sign(fallSpeed) * elasticity());
  }
  function flightTime(a, v) {
    const distance = Math.max(0, (support(a.x) - a.y) / room.size);
    const clearance = Math.max(0, (a.y - roof()) / room.size);
    const energy = v * v - 2 * pull * clearance;
    if (v < 0 && energy > 0) return (-v - Math.sqrt(energy)) / pull + Math.sqrt(2 * (distance + clearance) / pull);
    return (Math.sqrt(v * v + 2 * pull * distance) - v) / pull;
  }
  function fall(a, f, dt) {
    settleTurn(a, dt, f.vy);
    const { size, base, shelf, side } = room;
    const top = roof();
    let vertical = dt;
    a.y = Math.max(a.y, top);
    // 위에 닿은 순간부터는 위로 던진 힘을 빼고 남은 시간만 다시 떨어져.
    if (f.vy < 0) {
      const energy = f.vy ** 2 - 2 * pull * (a.y - top) / size;
      const hit = energy < 0 ? Infinity : (-f.vy - Math.sqrt(energy)) / pull;
      if (hit <= dt) {
        vertical -= hit;
        f.vy = 0;
        a.y = top;
      }
    }
    const from = a.x;
    a.x += f.vx * size * dt;
    a.y += size * vertical * (f.vy + pull * vertical / 2);
    f.vy += pull * vertical;
    const lo = shelf && side > 0 ? shelf.lo : base.lo;
    const hi = shelf && side < 0 ? shelf.hi : base.hi;
    const edge = clamp(a.x, lo, hi);
    if (edge !== a.x) {
      if ((a.x - edge) * f.vx > 0) f.vx *= above(edge) ? 0 : -.2;
      const move = (edge - a.x) * (1 - Math.exp(-14 * dt));
      const cap = size * 11 * dt;
      a.x += f.resized ? clamp(move, -cap, cap) : move;
    }
    // 윗면 위로는 자유롭게 통과하고, 낮게 던져 실제 옆면을 맞힌 때만 되튕겨.
    const testY = a.y - .02 * size;
    if (support(from) >= testY && support(a.x) < testY) {
      a.x = from;
      f.vx *= -.2;
    }
    f.t += dt;
    f.high = above(a.x);
    const left = flightTime(a, f.vy);
    f.dx = a.x + f.vx * size * left;
    // 떨어질 곳은 표정에만 써. 실제 옆으로 밀기는 발이 닿은 순간의 두 위치로 정해.
    const warned = f.warned;
    if (f.notify && left <= .35 && !above(f.dx)) {
      let gap = size;
      f.warned = null;
      for (const b of people.values()) {
        const d = Math.abs(b.x - f.dx);
        if (!settled(b) || b.high || b.hand || d >= gap) continue;
        gap = d;
        f.warned = b;
        b.brace = a;
      }
    } else f.warned = null;
    if (warned && warned !== f.warned && warned.brace === a) warned.brace = null;
    if (f.vy < 0 || a.y < support(a.x)) return;
    const hit = Math.max(3.3, f.vy);
    a.rebound = { v: spring() ? -Math.max(3.3, .36 * f.vy) : 0, y: 0, again: true, age: 0, beat, carry: 0 };
    a.rate -= .62 * hit * elasticity();
    land(a);
  }
  function rebound(a, dt) {
    const b = a.rebound;
    // 접촉한 한 장은 꼭 보여 주고 다음 장에 남은 시간을 써.
    if (beat === b.beat) { b.carry += dt; return; }
    const duration = b.carry + dt;
    b.carry = 0;
    const steps = Math.ceil(duration * 480), h = duration / steps;
    for (let i = 0; i < steps; i++) {
      settleTurn(a, h, 0);
      b.v += pull * h;
      b.y += b.v * h;
      if (b.y >= 0) {
        b.y = 0;
        if (b.again && b.v > 1.65) {
          a.rate -= .62 * b.v * elasticity();
          b.v = -1.65;
          b.again = false;
        } else b.v = 0;
      }
    }
    b.age += duration;
    a.y = heightAt(a.high, a.x) + b.y * room.size;
    if (!b.y && b.age >= 2 / 3 && Math.abs(a.angle) < .3 * rad && Math.abs(a.stretch) < .004 && Math.abs(a.rate) < .06) {
      a.spin = a.angle = a.stretch = a.rate = 0;
      a.rebound = null;
    }
  }

  function toRadio(a, notify) {
    const { shelf, size, side } = room;
    if (!shelf) return;
    const x = endpoint(shelf, side) - side * Math.min(size * .3, (shelf.hi - shelf.lo) / 2);
    const up = Math.max(0, a.y - shelf.y);
    launch(a, true, x, up / 4 + size * .4, .48, 'stairs', 0, notify);
    if (a.air) a.air.delay = .12;
  }
  // 먼저 출발한 이웃의 지금 자리부터 도착할 자리까지 비워 둬. 줄을 넘어가지 않아.
  function openPath(a) {
    const range = { ...lane(a.high) }, gap = spacing();
    for (const b of people.values()) {
      if (a === b || b.hand?.up || b.air?.kind === 'drop' || (b.air?.high ?? b.high) !== a.high) continue;
      const x = b.air?.dx ?? b.x, goal = b.slide?.end ?? b.target ?? x;
      if (x < a.x) range.lo = Math.max(range.lo, Math.max(x, goal) + gap);
      else range.hi = Math.min(range.hi, Math.min(x, goal) - gap);
    }
    return range;
  }
  function closest(a) {
    let distance = Infinity, side = 1;
    for (const b of people.values()) {
      if (b === a || b.hand?.up || b.air?.kind === 'drop') continue;
      const d = b.x - a.x;
      if (Math.abs(d) < distance) {
        side = Math.sign(d) || 1;
        distance = Math.abs(d);
      }
    }
    return { distance: distance / room.size, side };
  }
  function gesture(a, kind, sign = 1, direct = false, delay = 0) {
    idle(a, 0);
    a.gesture = { kind, sign, direct, t: -delay, last: closest(a).distance };
    if (kind === 'doze') event(a, 'sleep');
  }
  function progress(a, dt) {
    const g = a.gesture;
    g.t += dt * tempo();
    if (g.kind === 'doze') {
      const near = closest(a);
      if (!a.high || a.speaking) a.gesture = null;
      else if (near.distance < apart + .55 && g.last >= apart + .55) return gesture(a, 'wake', near.side);
      g.last = near.distance;
    }
    if (g.t >= spans[g.kind]) {
      a.gesture = null;
      idle(a);
    }
  }
  function go(a, x, haste = 1, visit = null) {
    a.target = x;
    a.visit = visit;
    a.haste = haste;
    a.wait = now;
    a.gesture = null;
  }
  function clearFor(high, x, who) {
    for (const a of people.values()) {
      if (a === who || a.hand?.up || (a.air?.high ?? a.high) !== high) continue;
      if (Math.abs(a.x - x) < spacing() || Math.abs((a.air?.dx ?? a.target ?? a.x) - x) < spacing()) return false;
    }
    return true;
  }
  function changeLevel(a, up) {
    const { side, size, shelf, entry } = room;
    if (!shelf || !room.climb) return idle(a, .6);
    const lip = endpoint(shelf, side);
    if (up && clearFor(true, lip - side * size * .3, a)) return toRadio(a, false);
    if (!up && clearFor(false, entry, a)) {
      launch(a, false, entry, (floorAt(entry) - shelf.y) / 4 + size * .1, .48, 'stairs');
      if (a.air) a.air.delay = .12;
      return;
    }
    idle(a, .6);
  }
  function visitStep(a, range) {
    const { steps, size } = room;
    for (let turn = 0; turn < 2; turn++, a.heading *= -1) {
      for (let k = 0; k < steps.length; k++) {
        const pad = steps[a.heading > 0 ? k : steps.length - k - 1];
        const desired = pad.x + pad.width / 2;
        const x = along(range, desired);
        if (Math.abs(x - desired) > .36 * size || (x - a.x) * a.heading < .2 * size) continue;
        go(a, x, Math.sqrt(1.7));
        return true;
      }
    }
    return false;
  }
  function choosePath(a) {
    const { shelf, size, side, steps, entry } = room;
    const path = openPath(a), span = lane(a.high), dice = Math.random();
    const fresh = a.fresh;
    a.fresh = false;
    if (!shelf && steps.length) {
      if (path.hi > path.lo && (fresh || dice < .7) && visitStep(a, path)) return;
      return gesture(a, dice > .88 ? 'hello' : 'look');
    }
    if (a.high && shelf) {
      if (a.gaze) {
        a.gaze = false;
        return gesture(a, 'look');
      }
      if (a.canNap && !meeting) {
        a.canNap = false;
        if (Math.random() < .48) return gesture(a, 'doze');
      }
      if (--a.perch <= 0) {
        const edge = endpoint(shelf, side);
        if (Math.abs(along(path, edge) - edge) < size * .01 && clearFor(false, entry, a)) {
          if (Math.abs(a.x - edge) < size * .05) return changeLevel(a, false);
          return go(a, edge, 1, 'down');
        }
        a.perch = 1;
      }
    } else if (room.climb && Math.random() < .25 && entry === along(path, entry) &&
        clearFor(true, endpoint(shelf, side) - side * size * .3, a)) {
      if (Math.abs(a.x - entry) < size * .05) return changeLevel(a, true);
      return go(a, entry, 1, 'up');
    }
    if (fresh && a.order === 0) return gesture(a, 'hello');
    if (dice < .7 && path.hi > path.lo) {
      let distance = Math.min(.9 * size, (span.hi - span.lo) / 3);
      if (Math.max(a.x - path.lo, path.hi - a.x) <= distance && path.hi - path.lo >= .9 * size)
        distance = (path.hi - path.lo) / 3;
      const west = Math.max(0, a.x - distance - path.lo);
      const east = Math.max(0, path.hi - a.x - distance);
      if (west + east > 0) {
        const d = random(0, west + east);
        return go(a, d < west ? path.lo + d : a.x + distance + d - west);
      }
    }
    gesture(a, dice > .88 ? 'hello' : 'look');
  }
  function walk(a, dt) {
    const { size } = room;
    if (a.slide) {
      const s = a.slide;
      if (s.impact && s.beat === beat) return;
      const p = Math.min(1, (s.t += dt) / s.duration);
      if (s.impact && !a.high) {
        const offset = (s.x - s.end) * Math.exp(-9 * s.t);
        a.x = s.end + offset;
        if (Math.abs(offset) < size * .004) { a.x = s.end; a.slide = null; }
        a.y = floorAt(a.x);
        return;
      }
      a.x = mix(s.x, s.end, smooth(p));
      a.y = heightAt(a.high, a.x) - (a.high ? Math.min(.055 * size, .065 * Math.abs(s.end - s.x)) * arc(p) : 0);
      if (p >= 1) a.slide = null;
      return;
    }
    if (a.rebound || a.hand) return;
    if (!power()) { if (a.walking) idle(a); return; }
    if (a.gesture) return progress(a, dt);
    if (!a.acting && (a.speaking || !roaming || a.focused || now < a.until || now < a.wait || a.group)) return;
    if (a.target === null) choosePath(a);
    if (a.target === null) return;
    const delta = a.target - a.x, dir = Math.sign(delta);
    if (Math.abs(delta) < .6) {
      if (a.visit) changeLevel(a, a.visit === 'up');
      else idle(a);
      return;
    }
    const free = (endpoint(openPath(a), dir) - a.x) * dir;
    if (free < .5) {
      if (a.acting && a.group && meeting?.done && now - meeting.start < 2.5) {
        a.walking = false;
        return;
      }
      idle(a);
      return;
    }
    const elapsed = dt * tempo();
    const speed = size * pace() * (facing(a) === dir ? 1 : .75) * a.haste;
    const dx = dir * Math.min(free, Math.abs(delta), elapsed * speed);
    const foot = a.x + dir * Math.min(free, Math.abs(delta), speed * .15);
    if (!a.high && !a.step && Math.abs(floorAt(foot) - floorAt(a.x)) > 1)
      a.step = { from: a.y, to: floorAt(foot), t: 0 };
    a.x += dx;
    a.y = heightAt(a.high, a.x);
    a.phase = (a.phase + Math.PI * elapsed * (lively() ? 3 : 2.4) * Math.sqrt(a.haste)) % angle;
    a.lean = dir * .42;
    a.walking = true;
  }
  function bounce(index) {
    const step = room?.steps[index];
    if (!step || paused || destroyed || document.hidden || !spring()) return;
    for (const a of people.values()) {
      if (!settled(a) || a.hand || a.high || a.slide || a.rebound || a.step || !inside(step, a.x)) continue;
      expression(a, 'congrats', .66);
      const rise = Math.min(a.y - room.size, room.size * Math.min(.75, .64 * elasticity()));
      if (rise > 2) {
        launch(a, false, a.x, rise, .48, 'hop');
        if (a.air) Object.assign(a.air, { delay: .112, second: true });
      }
      event(a, 'hop');
    }
    request();
  }
  function tap(a) {
    if (paused || destroyed || a.hand || !room) return;
    a.tap = now;
    expression(a, 'hello', 1.5);
    idle(a, 1.6);
    if (roaming && !meeting && power() && Math.random() < .4) {
      let delay = 0;
      for (const b of people.values()) {
        if (b === a || !settled(b) || b.hand || b.speaking || b.rebound || b.until > now || b.slide) continue;
        gesture(b, 'peek', a.x < b.x ? -1 : 1, false, delay);
        delay += .26;
      }
    }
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
  function mouth(id, level, speaking = level > 0) {
    const a = people.get(id);
    if (!a) return;
    a.mouth = clamp(level || 0, 0, 1);
    a.speaking = !!speaking;
    if (a.speaking) {
      if (!a.gesture?.direct) a.gesture = null;
      if (a.walking && !a.acting) idle(a, .3);
    }
    request();
  }

  // 모임은 빈 길까지만 걸어가. 명단에 없는 사람을 밀거나 위층까지 끌고 오지 않아.
  function rest() {
    meeting = null;
    for (const a of people.values()) {
      if (a.group || a.acting) idle(a, .3);
      if (a.gesture?.direct) a.gesture = null;
      a.group = false;
    }
  }
  function available(a) {
    return a && !a.hand && !a.air && !a.rebound && !a.slide && !a.step;
  }
  function gather(ids, firstId, done) {
    if (!room || paused || destroyed || !power() || !roaming) return false;
    const row = [...new Set(ids)].map(id => people.get(id));
    if (row.length < 2 || row.length > 4 ||
      row.some(a => !available(a) || a.high !== row[0].high || a.speaking)) return false;
    rest();
    row.sort((a, b) => a.x - b.x);
    const middle = row.reduce((n, a) => n + a.x, 0) / row.length;
    const gap = spacing(), span = lane(row[0].high);
    const start = clamp(middle - gap * (row.length - 1) / 2, span.lo, span.hi - gap * (row.length - 1));
    const goals = row.map((_, i) => start + gap * i);
    const first = row.findIndex(a => a.id === firstId);
    if (row.length === 2 && first >= 0) {
      const partner = row[1 - first], sign = first ? 1 : -1;
      const approach = Math.max(0, (row[1].x - row[0].x - gap - .9 * room.size) / 2);
      goals[1 - first] = partner.x + sign * approach;
      goals[first] = goals[1 - first] + sign * gap;
    }
    meeting = { row, start: now, done: typeof done === 'function' ? done : () => {} };
    row.forEach((a, i) => {
      a.group = true;
      a.fresh = false;
      a.gesture = null;
      idle(a, 0);
      const destination = along(span, goals[i]);
      const distance = Math.abs(destination - a.x) / room.size;
      if (distance > .05) {
        go(a, destination, distance > pace() * 2.5 ? 1.7 : 1);
        a.acting = true;
      }
    });
    request();
    return true;
  }
  function checkMeeting() {
    if (!meeting?.done) return;
    if (meeting.row.some(a => a.acting) && now - meeting.start < 2.5) return;
    const { done, row } = meeting;
    meeting.done = null;
    for (const a of row) idle(a, 0);
    done();
  }
  function act(id, action, other) {
    const a = people.get(id), mate = people.get(other);
    if (!available(a) || !room || !power() || paused || destroyed) return false;
    const move = typeof action === 'string' ? action : action?.do;
    if (move === 'listen' && a.walking) return false;
    const side = mate && mate !== a && mate.x < a.x ? -1 : 1;
    if (move === 'walk') {
      if (!mate || mate === a || mate.high !== a.high) return false;
      const path = openPath(a);
      const aim = action.to === 'mate' ? mate.x - side * spacing() : a.x - side * .9 * room.size;
      const x = clamp(aim, Math.min(a.x, path.lo), Math.max(a.x, path.hi));
      if (Math.abs(x - a.x) < room.size * .05) return false;
      go(a, x, action.fast ? 1.7 : 1);
      a.acting = true;
    } else if (move === 'hop') {
      if (!spring()) return false;
      launch(a, a.high, a.x, .08 * room.size * elasticity(), .48, 'hop');
      if (a.air) a.air.delay = .12;
    } else {
      const kind = move === 'wave' ? 'hello' : move;
      if (!Object.hasOwn(spans, kind) || kind === 'doze') return false;
      gesture(a, kind, side, true);
    }
    request();
    return true;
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
    const s = room.size, length = .76 * (1 + a.stretch) * s;
    h.x = a.x + Math.sin(a.angle) * length;
    h.y = a.y - Math.cos(a.angle) * length;
    h.left = h.right = h.x;
    h.dx = h.touch ? 0 : h.x - h.start.x;
    h.dy = h.touch ? -1.21 * s : h.y - h.start.y - .25 * s;
    a.rate = 4.6 * elasticity();
    a.spin = 0;
    if (a.air?.warned?.brace === a) a.air.warned.brace = null;
    a.air = null;
    a.rebound = null;
    a.slide = null;
    a.step = a.gesture = null;
    a.until = 0;
    h.frame = ++a.picture;
    a.button.style.cursor = 'grabbing';
    a.button.dataset.held = 'true';
    event(a, 'lift');
  }
  function carry(a, h, dt) {
    const s = room.size;
    const destX = clamp(h.last.x + h.dx, s / 2, room.width - s / 2);
    const destY = clamp(h.last.y + h.dy, roof() - s * .76, room.floor - s * .82);
    if (!power()) {
      h.x = a.x = destX;
      h.y = destY;
      a.y = h.y + .76 * s;
      a.angle = a.spin = a.stretch = a.rate = 0;
      return;
    }
    // 손잡이와 발끝은 다른 점이야. 손잡이를 따라잡을 때 생긴 가속으로 몸이 기울어.
    const chase = (gap, v) => springHz * (springHz * gap / s - 1.64 * v);
    const ax = chase(destX - h.x, h.vx), ay = chase(destY - h.y, h.vy);
    h.vx += ax * dt;
    h.vy += ay * dt;
    h.x += h.vx * dt * s;
    h.y += h.vy * dt * s;
    const idle = 8 * rad * clamp((now - h.moved) * 3 - 1, 0, 1);
    const drive = (46 * ax + swingHz ** 2 * clamp(h.vx * 5, -29, 29)) * rad;
    const weight = -(swingHz ** 2) * Math.sin(a.angle);
    const damping = .2 * swingHz * (idle * swingHz * Math.cos((now - h.began) * swingHz) - a.spin);
    a.spin += dt * (weight + damping + drive * Math.cos(a.angle));
    a.angle += dt * a.spin;
    if (Math.abs(a.angle) > 58 * rad) {
      a.angle = Math.sign(a.angle) * 58 * rad;
      a.spin *= -.25;
    }
    tension(a, dt, .05 * elasticity(), -.05 * ay * elasticity());
    const length = .76 * (1 + a.stretch) * s;
    const x = h.x - length * Math.sin(a.angle);
    a.x = clamp(x, .4 * s, room.width - .4 * s);
    h.x += a.x - x;
    a.y = h.y + length * Math.cos(a.angle);
    // 손잡이까지 반대로 움직였을 때만 한 번으로 세. 몸이 저절로 흔들리는 건 빼.
    h.left = Math.min(h.left, destX);
    h.right = Math.max(h.right, destX);
    if (Math.abs(a.angle) < 32 * rad) return;
    if (Math.abs(h.vx) >= 1.6) h.swing = now + 1 / 3;
    const dir = Math.sign(a.angle);
    const travel = dir > 0 ? destX - h.left : h.right - destX;
    if (dir === h.dir || travel < s * 1.6 / 6) return;
    h.swing = now + 1 / 3;
    h.dir = dir;
    h.left = h.right = destX;
    h.turns = h.turns.filter(t => now - t <= 1.6);
    h.turns.push(now);
    if (h.turns.length >= 4 && now >= a.shakeDue) {
      a.shakeDue = now + 3.5;
      h.turns.length = 0;
      event(a, 'shake');
    }
  }
  function down(a, e) {
    if (destroyed || paused || !room || a.hand || hands.has(e.pointerId)
        || e.button !== 0 || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (a.group) rest();
    a.gesture = null;
    const p = pointer(e);
    const h = a.hand = { id: e.pointerId, start: p, last: p, touch: e.pointerType === 'touch',
      t: now, vx: 0, vy: 0, turns: [], dir: 0 };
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
    if (e.type === 'pointermove' && e.isTrusted && e.pointerType === 'mouse' && !(e.buttons & 1))
      return release(a, true);
    const h = a.hand, p = pointer(e);
    const distance = Math.hypot(p.x - h.start.x, p.y - h.start.y);
    if (!h.up && distance < (e.pointerType === 'touch' ? 10 : 5)) return;
    if (!h.up) lift(a);
    const dx = p.x - h.last.x;
    if (dx || p.y !== h.last.y) {
      h.moved = now;
      h.last = p;
    }
    if (!power()) carry(a, h, 0);
    request();
  }
  function release(a, cancel) {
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
    a.air = { kind: 'drop', vx: cancel ? 0 : clamp(h.vx, -5, 5),
      vy: cancel ? 0 : clamp(h.vy, -7, 7), notify: !cancel, t: 0 };
    aimDrop(a);
    if (!cancel) event(a, 'let');
    if (!power() || paused || document.hidden) land(a);
    request();
  }
  function up(e) {
    const a = hands.get(e.pointerId);
    if (!a) return;
    if (e.type === 'pointerup') drag(e);
    release(a, e.type !== 'pointerup');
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
    const a = { id, high: false, order: people.size, fresh: true, heading: people.size % 2 ? 1 : -1,
      x: 0, y: 0, angle: 0, spin: 0, stretch: 0, rate: 0, lean: 0, phase: random(0, angle),
      pose: 'idle', until: 0, landed: -1, tap: -Infinity, shakeDue: 0, mouth: 0, speaking: false, picture: 0, rank: ++order };
    idle(a, (.3 + a.order * .9 + random(0, .6)) / tempo());
    a.button = buttonFor(a);
    return a;
  }
  function remove(a) {
    if (a.group) rest();
    if (a.air?.warned?.brace === a) a.air.warned.brace = null;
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
        if (a.hand && !a.hand.up && (width !== old.width || height !== old.height)) release(a, true);
        if (a.hand?.up) {
          const h = a.hand, rise = height / old.height;
          a.x = clamp(a.x * scale, room.edge, width - room.edge);
          a.y = clamp(a.y * rise, Math.min(size, room.floor), floorAt(a.x));
          // 커서와 손잡이는 화면 비율로, 둘 사이 거리는 치비 크기로 옮겨.
          h.x *= scale;
          h.y *= rise;
          h.left *= scale;
          h.right *= scale;
          h.last = { x: h.last.x * scale, y: h.last.y * rise };
          h.dx *= size / old.size;
          h.dy *= size / old.size;
        } else if (a.air?.kind === 'drop') {
          a.x = clamp(a.x * scale, room.edge, width - room.edge);
          a.y = clamp(a.y + room.floor - old.floor, roof(), room.floor);
          a.air.resized = true;
          aimDrop(a);
        } else if (!shelf && (a.air?.high ?? a.high)) {
          // 닿기 직전에 접힌 발판도 남은 한 프레임에 바닥까지 보내지 않아.
          a.x = clamp(a.x * scale, room.edge, width - room.edge);
          a.y = clamp(a.y + room.floor - old.floor, Math.min(size + 1, room.floor), room.floor);
          if (a.air?.kind === 'stairs' && !a.air.t) {
            a.air = null;
            a.high = false;
            a.x = along(base, a.x);
            a.y = floorAt(a.x);
          } else displace(a);
        } else if (a.air) {
          const f = a.air, p = f.t / f.duration;
          const q = f.kind === 'roll' ? p * (2 - p) : f.kind === 'stairs' ? p : smooth(p);
          const x = clamp(a.x * scale, room.edge, width - room.edge);
          const goal = mapX(f.seat ?? f.dx, f.high);
          // 착지 직전에는 남은 몇 장에 새 자리까지 순간이동하지 않아.
          // 비행 중 갈 수 있는 거리만 먼저 옮기고, 나머지는 착지한 뒤 짧게 비켜.
          const reach = Math.max(0, f.duration - f.t) * Math.max(size * 6, Math.abs(f.dx - f.x) * scale / f.duration);
          f.dx = clamp(goal, x - reach, x + reach);
          f.seat = f.dx === goal ? null : goal;
          const baseShift = f.high && old.shelf ? shelf.y - old.shelf.y : room.floor - old.floor;
          const y = clamp(a.y + mix(room.floor - old.floor, baseShift, p), Math.min(size + 1, room.floor), room.floor);
          if (f.run < f.approach) {
            // 이미 미끄러지기 시작했다면 옛 모서리로 되돌아가지 않아.
            f.run = f.approach;
          }
          // 현재 시점에서 같은 자리를 통과하도록 포물선 시작점을 다시 구해.
          f.x = q < 1 ? (x - q * f.dx) / (1 - q) : x;
          f.y = (y + arc(p) * f.rise - p * heightAt(f.high, f.dx)) / (1 - p);
          a.x = x;
          a.y = y;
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
      for (const a of people.values())
        if (a.rebound) a.y = heightAt(a.high, a.x) + a.rebound.y * size;
    }
    placeNew();
    paint();
    request();
  }

  function poseOf(a) {
    if (a.hand?.up) return a.hand.swing > now ? 'swing' : 'held';
    if (a.air?.kind === 'roll') return 'stumble';
    if (a.air?.kind === 'drop') return 'fall';
    if (a.brace?.air?.warned === a) return 'brace';
    if (now < a.until) return a.pose;
    if (a.gesture?.kind === 'hello') return 'hello';
    if (now - a.landed < .23 && !a.walking) return 'land';
    return 'idle';
  }
  function drawActor(a, z) {
    const { width, height, shelf } = room;
    const pose = poseOf(a);
    const carried = a.hand?.up;
    const airborne = !!(carried || a.air || a.rebound);
    const size = room.size, gain = power(), speed = tempo();
    const heldTime = carried ? (now - a.hand.began) * 1000 : undefined;
    const turn = airborne && gain ? a.angle : 0;
    let scale = 1;
    if (!airborne && spring()) {
      const dt = (now - a.tap) * speed;
      if (a.hand) scale -= .1 * gain * smooth(clamp((now - a.hand.t) / .09, 0, 1));
      else if (dt < .65) scale += .115 * gain * Math.exp(-6.6 * dt) * Math.sin(dt * angle * 2.5);
    }
    const arm = a.air?.kind === 'roll' ? .46 * size : 0;
    const contact = a.air?.kind === 'drop' ? smooth(Math.min(1, a.air.t / (a.air.duration || .001))) : 1;
    if (a.rebound) scale = 1 + .25 * a.stretch;
    const options = { id: a.id, pose, frame: carried ? a.hand.frame : a.picture, size: size * scale,
      x: a.x - Math.sin(turn) * arm, y: a.y - (1 - Math.cos(turn)) * arm,
      angle: turn, airborne, heldTime, reducedMotion: quiet, walking: !!gain && a.walking, phase: a.phase,
      lean: quiet ? 0 : a.lean, time: quiet ? 0 : now * 1000, mouth: a.mouth, speaking: a.speaking };
    if (a.gesture && !airborne && gain) perform(a.gesture, options, gain);
    const box = sprites.measure?.(options);
    if (box) {
      // 그림마다 다른 실제 손잡이를 같은 곳에 걸어. 가장자리만 화면 안으로 당겨.
      const falling = a.air?.kind === 'drop';
      const neck = .76 * size * (1 + a.stretch);
      const gripX = carried ? a.hand.x : a.x + neck * Math.sin(turn);
      const gripY = carried ? a.hand.y : a.y - neck * Math.cos(turn);
      const weight = carried ? 1 : falling ? 1 - contact : 0;
      const gx = Number.isFinite(box.gripX) ? (gripX - box.gripX) * weight : 0;
      let gy = Number.isFinite(box.gripY) ? (gripY - box.gripY) * weight : 0;
      if (falling || a.rebound) gy += contact * (a.y - box.bottom);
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
    a.point = { x: airborne ? a.x : options.x, y: a.y, size, top, bottom, headX, headY,
      held: !!carried, high: a.high, air: airborne, idle: available(a) && !a.speaking && !a.walking,
      speaking: a.speaking, walking: a.walking };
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
    if (a.gesture) b.dataset.play = a.gesture.kind;
    else if (b.dataset.play) delete b.dataset.play;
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
    for (const a of people.values()) {
      if (!a.walking) a.lean *= Math.exp(-dt * 8);
      if (a.hand) {
        const h = a.hand;
        if (!h.up && now - h.t >= .35) lift(a);
        if (h.up) carry(a, h, dt);
      } else if (a.air) fly(a, dt);
      else {
        walk(a, dt);
        if (a.step) {
          const step = a.step, p = Math.min(1, (step.t += dt) / .315);
          const ground = floorAt(a.x);
          const end = mix(step.to, ground, smooth(clamp((p - .6) / .4, 0, 1)));
          a.y = Math.min(ground, mix(step.from, end, p) - .14 * room.size * arc(p));
          if (p >= 1) a.step = null;
        }
        if (a.rebound) rebound(a, dt);
      }
    }
  }
  function request() {
    if (frame == null && room && people.size && !destroyed && !paused && !document.hidden)
      frame = requestAnimationFrame(tick);
  }
  function tick(time) {
    frame = null;
    const dt = clamp((time - (previous ?? time)) / 1000, 0, .1);
    previous = time;
    beat++;
    const precise = hands.size || [...people.values()].some(a => a.air?.kind === 'drop' || a.rebound);
    const steps = Math.max(1, Math.ceil(dt * (precise ? 480 : 90)));
    for (let i = 0; i < steps; i++) update(dt / steps);
    checkMeeting();
    const active = [...people.values()].some(a => a.air || a.rebound || a.slide || a.hand || a.walking || a.speaking || now - a.tap < .65);
    // 움직임을 끈 동안엔 화면이 그대로야. 마지막 장만 그리고 쉬어.
    const still = quiet || !power();
    const more = !still || active || [...people.values()].some(a => a.until + .25 > now || a.landed + .4 > now);
    if (active || !more || now - lastPaint >= (still ? .08 : .036)) paint();
    if (more) request();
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
    if (!roaming && meeting) rest();
    if (!roaming) for (const a of people.values()) {
      a.gesture = null;
      idle(a);
    }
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
  return { layout, setActors, react, mouth, bounce, gather, act, rest, walk: roam, pause, destroy,
    point: id => people.get(id)?.point };
}
