// 좌표는 CSS 픽셀, 시간은 밀리초야. 회전과 걸음 주기는 라디안으로 받아.
const directory = new URL('./sprites/', import.meta.url)
const aliases = {
  idle: 'hello', walk: 'hello', wave: 'hello', greet: 'hello', sleep: 'goodnight',
  talk: 'announce', lift: 'held', drop: 'fall', jump: 'brace', nod: 'yes', happy: 'praise'
}
const free = new Set(['held', 'swing', 'fall'])
const sleepy = new Set(['goodnight', 'night', 'faint'])
const festive = new Set(['hello', 'praise', 'thanks', 'congrats'])
const bounded = (value, a = 0, b = 1) => Math.max(a, Math.min(b, value))
const list = value => Array.isArray(value) ? value : [value]
const modulo = (n, count) => (Math.trunc(n) % count + count) % count
const colors = {
  sticker: ['#ffffff','#ffffff'], ink: ['#213980','#9fbdf0'],
  dot: ['#16181f','#9fbdf0'], dotEdge: ['#ffffff','#ffffff']
}
const first = {
  style: 'sticker', ink: null, width: { sticker:4, ink:3, dot:1, dotEdge:1 },
  shadow:35, cells:64, move:'soft', power:100, speed:100, night:false,
  parts:{ boing:true, blink:true, tail:true, halo:true, talk:true }
}
function change(base, patch = {}) {
  return { ...base, ...patch, width:{ ...base.width, ...patch.width }, parts:{ ...base.parts, ...patch.parts } }
}
function rgb(hex) {
  return [1,3,5].map(i => parseInt(hex.slice(i,i+2),16))
}
function light([r,g,b]) {
  const linear = n => n < 10.32 ? n / 3294.6 : ((n / 255 + .055) / 1.055) ** 2.4
  return .05 + .2126*linear(r) + .7152*linear(g) + .0722*linear(b)
}
function styleOf(look) {
  const style = Object.hasOwn(colors,look.style) ? look.style : 'sticker'
  const night = !!look.night, dot = style === 'dot' || style === 'dotEdge', inner = style === 'dotEdge'
  const cells = Math.round(bounded(look.cells,32,128)/8)*8
  const ink = /^#[a-f\d]{6}$/i.test(look.ink) ? look.ink : colors[style][+night]
  const line = rgb(ink), paper = night ? .068 : 1.032
  const contrast = light(line) / paper
  const rim = Math.max(contrast,1/contrast) < 1.6 ? rgb(night ? '#8fa6c6' : '#c4cddc') : null
  const width = Math.round(bounded(look.width[style] ?? first.width[style],1,dot ? 4 : 8))
  const shadow = bounded(look.shadow / 100)
  const drop = night ? [0,0,0] : [20,34,64]
  const edgeCells = width + (rim ? 1 : 0) + (inner ? 1 : 0)
  const offset = Math.max(1,Math.round(cells/64))
  const edge = dot ? edgeCells/(cells-offset*2) : 1.2 * (.006*width + (rim ? 1/320 : 0))
  return { ...look, style, dot, inner, cells, line, rim, shadow, drop, edgeCells, offset, width, edge,
    key:[style, ink, width, shadow, cells, night].join('/'), gain:look.move==='off' ? 0 : bounded(look.power,20,100)/100 * (look.move==='rich' ? 1.45 : 1) }
}

async function read(name) {
  const res = await fetch(new URL(name, directory))
  if (!res.ok) throw new Error('치비 그림을 다시 불러와 줘.')
  return res
}

async function bitmap(blob) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(blob) } catch { /* 기본 이미지로 다시 열어. */ }
  }
  const image = new Image()
  image.src = URL.createObjectURL(blob)
  try {
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(image.src)
  }
}

// 압축된 그림은 자세끼리 한 번에 받아. 풀어 놓은 그림은 자주 쓰는 것만 남겨.
function collection(files) {
  const sheets = new Map(), opened = new Map(), pending = new Map(), retry = new WeakMap()
  let pixels = 0
  function sheet(n) {
    if (!sheets.has(n)) {
      const data = read(files[n]).then(response => response.blob()).catch(error => {
        sheets.delete(n)
        throw error
      })
      sheets.set(n, data)
    }
    return sheets.get(n)
  }
  function find(entry) {
    const art = opened.get(entry)
    if (art) {
      opened.delete(entry)
      opened.set(entry, art)
    }
    return art
  }
  async function unpack(entry) {
    const [n, ...at] = entry.u
    const file = await sheet(n)
    const pieces = await Promise.all(at.slice(1).map((end, i) => bitmap(file.slice(at[i], end, 'image/webp'))))
    const [base, lid, mid] = pieces
    const area = pieces.reduce((sum, p) => sum + p.width * p.height, 0) + Math.ceil(base.width * 1.24) ** 2
    const art = { base, lid, mid, pieces, area }
    pixels += area
    opened.set(entry, art)
    for (const [key, old] of opened) {
      if (pixels <= 8500000) break
      if (key.u[0] === 0 || key === entry) continue
      opened.delete(key)
      pixels -= old.area
      for (const part of old.pieces) part.close?.()
    }
    return art
  }
  function load(entry) {
    const hit = find(entry)
    if (hit) return Promise.resolve(hit)
    if (!pending.has(entry)) {
      const data = unpack(entry).catch(error => {
        retry.set(entry, performance.now() + 4000)
        throw error
      }).finally(() => pending.delete(entry))
      pending.set(entry, data)
    }
    return pending.get(entry)
  }
  function request(entry) {
    const hit = find(entry)
    if (!hit && !pending.has(entry) && !(retry.get(entry) > performance.now())) load(entry).catch(() => {})
    return hit
  }
  async function warm() {
    const queue = files.map((_, n) => n)
    async function next() {
      while (queue.length) await sheet(queue.shift())
    }
    await Promise.all([next(), next()])
  }
  return { load, request, warm }
}

// 본앱의 흰 스티커. 검은 날개도 빛깔과 상관없이 불투명도로만 구별해.
// 작은 틈은 넓혔다 다시 줄여 메워. 한 그림의 모든 표정이 같은 받침을 써.
function distance(field, n) {
  for (const sign of [1, -1]) {
    const dv = sign * n, u = sign === 1 ? 1 : n - 2
    for (let y = u; y > 0 && y < n - 1; y += sign) {
      let i = y * n + u
      for (let x = 1; x < n - 1; x++, i += sign) {
        if (field[i]) field[i] = Math.min(field[i], field[i - sign] + 1, field[i - dv] + 1,
          field[i - dv - 1] + Math.SQRT2, field[i - dv + 1] + Math.SQRT2)
      }
    }
  }
}

function backing(entry, art, look) {
  const [l, t, r, b] = entry.b
  const side = Math.max(r - l, b - t) * 1.2
  const pad = Math.ceil(side * .114)
  const n = art.base.width + pad * 2
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = n
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  pen.drawImage(art.base, pad, pad)
  const mask = pen.getImageData(0, 0, n, n)
  const field = new Float32Array(n * n), rgba = mask.data
  for (let i = 0; i < field.length; i++) field[i] = rgba[i * 4 + 3] > 110 ? 0 : n
  distance(field, n)
  const close = side * .014, rim = look.rim ? side / 320 : 0
  const reach = side * .006 * look.width + close + rim
  const ink = look.line, border = look.rim || ink
  for (let i = 0; i < field.length; i++) field[i] = field[i] <= reach ? n : 0
  distance(field, n)
  for (let i = 0; i < field.length; i++) {
    const d = field[i] - close
    const line = rim ? bounded(rim + .5 - d) : 0
    const j = i * 4
    for (let k = 0; k < 3; k++) rgba[j+k] = ink[k] + (border[k]-ink[k])*line
    rgba[j + 3] = 255 * bounded(d + .5)
  }
  pen.putImageData(mask, 0, 0)
  const paper = document.createElement('canvas')
  paper.width = paper.height = n
  const p = paper.getContext('2d')
  p.shadowColor = 'rgba(' + look.drop + ',' + look.shadow + ')'
  p.shadowBlur = side * .022
  p.shadowOffsetX = side * .003
  p.shadowOffsetY = side * (.008 + look.shadow * .01)
  p.drawImage(canvas, 0, 0)
  return { paper, pad }
}

// 점마다 가장자리 색과 몸 색을 따로 둬. 테두리가 얇은 까만 날개를 덮지 않아.
function pixelSheet(entry, look) {
  const [left,top,right,bottom] = entry.b
  const n = look.cells, pad = look.edgeCells + look.offset
  const cell = Math.max(right-left,bottom-top) / (n - 2*pad)
  const x = (left+right-n*cell)/2, y = (top+bottom-n*cell)/2
  const page = document.createElement('canvas')
  page.width = page.height = n
  const c = page.getContext('2d',{ willReadFrequently:true })
  c.imageSmoothingQuality = 'high'
  const n4 = [1,-1,n,-n], n8 = [...n4,n+1,n-1,-n+1,-n-1]
  function paint(source, before) {
    c.clearRect(0,0,n,n)
    c.drawImage(source,(-x-before)/cell,(-y-before)/cell,source.width/cell,source.height/cell)
    const image = c.getImageData(0,0,n,n), data = image.data
    const area = new Uint8Array(n*n)
    const put = (i, rgb, alpha = 255) => {
      data[4*i] = rgb[0]
      data[4*i+1] = rgb[1]
      data[4*i+2] = rgb[2]
      data[4*i+3] = alpha
    }
    for (let i=0; i<area.length; i++) {
      const p = i*4
      if (data[p+3] < 108) { data[p+3] = 0; continue }
      area[i] = 1
      data[p+3] = 255
      for (let k=0; k<3; k++) data[p+k] = Math.round(data[p+k]/12)*12
    }
    function expand(neighbours, color) {
      const previous = area.slice()
      for (let i=0; i<area.length; i++) {
        if (previous[i]) continue
        for (const dx of neighbours) {
          const j = i+dx
          if (!previous[j] || Math.abs((i%n)-(j%n))>1) continue
          area[i] = 1
          put(i, color)
          break
        }
      }
    }
    if (look.inner) expand(n4, [22,24,31])
    for (let i=0; i<look.width; i++) expand(look.inner || (i%2) ? n8 : n4,look.line)
    if (look.rim) expand(n8,look.rim)
    if (look.shadow) {
      const shift = look.offset * (n+1)
      for (let i=shift; i<area.length; i++)
        if (i%n >= look.offset && !area[i] && area[i-shift]) put(i,look.drop,204*look.shadow)
    }
    c.putImageData(image,0,0)
    return page
  }
  return { x,y, side:cell*n, paint }
}

function material(entry, art, look) {
  const stock = art.stock ||= new Map()
  if (!stock.has(look.key)) {
    if (stock.size >= 4) stock.delete(stock.keys().next().value)
    stock.set(look.key,look.dot ? pixelSheet(entry,look) : backing(entry,art,look))
  }
  return stock.get(look.key)
}

// 움직이는 부분과 제자리인 몸 사이 거리를 자세마다 한 번만 재.
function movingPart(entry, kind) {
  const tail = kind === 'tail', points = tail ? entry.t.slice(2) : entry.o.slice(0,2)
  const xs = points.filter((_,i) => !(i%2)), ys = points.filter((_,i) => i%2)
  const [cx,cy,rx,ry,tilt,shine] = entry.o || []
  const cos = tail ? 1 : Math.cos(tilt*Math.PI/180), sin = tail ? 0 : Math.sin(tilt*Math.PI/180)
  const radius = tail ? entry.t[0] * 1.55 + 8 : 0
  const dx = tail ? radius : Math.hypot(rx*cos,ry*sin) + 13
  const dy = tail ? radius : Math.hypot(ry*cos,rx*sin) + 13
  const x0 = Math.floor(Math.min(...xs) - dx - 2), y0 = Math.floor(Math.min(...ys) - dy - 2)
  const w = Math.ceil(Math.max(...xs)+dx+2) - x0, h = Math.ceil(Math.max(...ys)+dy+2) - y0
  const index = [], weights = []
  for (let j=1; j<h-1; j++) for (let i=1; i<w-1; i++) {
    const x = x0+i+.5, y = y0+j+.5
    let weight = 0
    if (tail) {
      for (let k=1; k<xs.length; k++) {
        const r = (x-xs[k])**2 + (y-ys[k])**2
        if (r < radius*radius)
          weight = Math.max(weight, (1-r/(radius*radius))**2 * (k/(xs.length-1))**1.4)
      }
      // 바닥에 닿는 꼬리 끝은 바닥에 두고 그 위만 살짝 움직여.
      weight *= bounded((entry.b[3]-y-2)/14)
    } else {
      const u = (x-cx)*cos + (y-cy)*sin, v = (y-cy)*cos - (x-cx)*sin
      const span = (u/(rx+11))**2 + (v/(ry+11))**2
      weight = bounded((1-span)*1.8)
    }
    if (weight > .005) { index.push(j*w+i); weights.push(weight) }
  }
  const ax = xs.at(-1) - xs[0], ay = ys.at(-1) - ys[0]
  const amount = tail ? (2 + entry.t[1]*7) / Math.max(1,Math.hypot(ax,ay)) : 1
  return { x0,y0,w,h, index:Uint32Array.from(index), weights:Float32Array.from(weights),
    dx:tail ? -ay*amount : 0, dy:tail ? ax*amount : shine ? 0 : -2.9, light:!tail }
}

// 작은 조각에서만 고리의 들썩임과 꼬리의 흔들림을 계산해. 흰 둘레도 같이 따라와.
function flutter() {
  const board = document.createElement('canvas')
  const ctx = board.getContext('2d',{willReadFrequently:true})
  function shift(part,pad,tick) {
    const { x0,y0,w,h,index,weights,dx,dy,light } = part
    const patch = ctx.getImageData(pad+x0,pad+y0,w,h)
    const source = patch.data, target = part.buffer ||= ctx.createImageData(w,h)
    const result = target.data
    result.set(source)
    for (let k=0; k<index.length; k++) {
      const p = index[k], power = weights[k] * tick
      const x = bounded(p%w - dx*power,0,w-1.001)
      const y = bounded(Math.floor(p/w) - dy*power,0,h-1.001)
      const col = Math.floor(x), row = Math.floor(y), u = x-col, v = y-row
      const base = (col+row*w)*4
      for (let ch=0; ch<4; ch++) {
        const a = base+ch, b = a+w*4
        const value = (source[a]*(1-u)+source[a+4]*u)*(1-v)+(source[b]*(1-u)+source[b+4]*u)*v
        result[p*4+ch] = light && ch!==3 ? value + Math.max(0, power)*.2*(255-value) : value
      }
    }
    ctx.putImageData(target,pad+x0,pad+y0)
  }
  return (mat,art,entry,face,tail,halo) => {
    const pad = mat.pad || 10, side = face.width + 2*pad
    if (board.width !== side) board.width = board.height = side
    ctx.clearRect(0,0,side,side)
    if (mat.paper) ctx.drawImage(mat.paper,0,0)
    ctx.drawImage(face,pad,pad)
    if (tail) shift(art.tail ||= movingPart(entry,'tail'),pad,tail)
    if (halo) shift(art.halo ||= movingPart(entry,'halo'),pad,halo)
    return board
  }
}

function closeLids(time, offset) {
  const period = 3400 + offset * 113
  const tick = (time + offset * 997) % period
  return bounded(Math.min(tick / 76, (230 - tick) / 102))
}

// 눈과 입은 원래 그려 둔 자리 안에서만 바뀌어. 그림 전체를 다시 읽지 않아.
function facePainter() {
  const layer = document.createElement('canvas')
  const pen = layer.getContext('2d')
  return function paint(entry, art, shut, voice) {
    const { base, lid, mid } = art
    const eyes = shut > .66 ? lid : shut > .23 ? mid || lid : null
    if (!eyes && !(entry.m && voice > .02)) return base
    if (layer.width !== base.width || layer.height !== base.height) {
      layer.width = base.width
      layer.height = base.height
    }
    pen.clearRect(0, 0, layer.width, layer.height)
    pen.drawImage(base, 0, 0)
    pen.save()
    pen.globalCompositeOperation = 'source-atop'
    if (eyes) pen.drawImage(eyes, ...entry.l)
    if (entry.m && voice > .02) {
      const [x, y, deg, above, below, left, right, type, width, depth] = entry.m
      const tilt = deg * Math.PI / 180
      pen.translate(x, y)
      pen.rotate(tilt)
      pen.beginPath()
      pen.rect(-left, -above, left + right, above + below)
      pen.clip()
      if (type === 1) {
        // 이미 벌린 입은 위쪽을 고정하고 턱을 따라 조금 더 벌려.
        pen.translate(0, -above * .74)
        pen.scale(1, 1 + voice * Math.min(.6, 4 / (above + below)))
        pen.translate(0, above * .74)
        pen.rotate(-tilt)
        pen.drawImage(base, -x, -y)
      } else {
        const [line, inside] = entry.c
        pen.lineWidth = 1.3
        pen.strokeStyle = 'rgb(' + line + ')'
        pen.fillStyle = 'rgb(' + inside + ')'
        pen.beginPath()
        pen.ellipse(0, 0, Math.min(width, left, right) * .92, Math.min(above, below, depth) * voice, 0, 0, Math.PI * 2)
        pen.fill()
        pen.stroke()
      }
    }
    pen.restore()
    return layer
  }
}

function transform(entry, pose, options, offset, look) {
  const { x, y, size, angle = 0, phase = 0, walking, lean = 0, time = performance.now() } = options
  const air = options.airborne ?? free.has(pose)
  const quiet = sleepy.has(aliases[pose] || pose)
  const still = air || options.still || options.reducedMotion || !look.gain
  const speed = bounded(look.speed,50,150)/100
  const beat = time * .001 * speed + offset * 1.173
  const voice = look.parts.talk && !options.reducedMotion ? bounded((options.mouth || 0)*look.gain) : 0
  const step = walking && !quiet && !still ? Math.sin(phase) : 0
  const rhythm = Math.sin(beat * (quiet ? 1.15 : 2.1))
  const rise = still ? 0 : (rhythm * (quiet ? .016 : .009) + (look.parts.boing ? .024 * step * step : 0) + voice * .014) * look.gain
  const greet = pose === 'hello' && !walking && !still ? Math.sin(beat * 4) * .032 : 0
  const [l, t, r, bottom] = entry.b
  const edge = options.sticker === false ? 0 : size * look.edge
  const unit = (look.dot ? size - edge*2 : size) / Math.max(r - l, bottom - t)
  const width = (1 - .42 * rise) * unit, height = (1 + rise) * unit
  const rest = !air && entry.z ? Math.atan(entry.z * height / width) : 0
  const turn = angle + rest + (still || quiet ? 0 : .042 * bounded(lean, -1, 1) + .056 * step + greet + rhythm * .008) * look.gain
  const sin = Math.sin(turn), cos = Math.cos(turn)
  const a = cos * width, b = sin * width, c = -sin * height, d = cos * height
  const tx = x - entry.f * a - bottom * c
  let ty = y - entry.f * b - bottom * d
  let left = Infinity, right = -Infinity, top = Infinity, base = -Infinity
  // 몸이 바닥에서 돌아가도 가장 낮은 점을 새로 찾아. 공중 회전축은 발을 따라가.
  const points = entry.p
  for (let i = 0; i < points.length; i += 2) {
    const px = points[i], py = points[i + 1]
    const u = a * px + c * py, v = b * px + d * py
    if (u < left) left = u
    if (u > right) right = u
    if (v < top) top = v
    if (v > base) base = v
  }
  if (options.sticker !== false) {
    left -= edge
    right += edge
    top -= edge
    base += edge
  }
  if (!air) {
    // 축소하면서 사라진 한두 픽셀짜리 장식은 받침에서 빼.
    const density = options.pixelRatio || window.devicePixelRatio || 1
    const foot = !edge && entry.q?.[Math.min(3, Math.floor(.8 / (unit * density)))]
    if (foot) {
      let visible = -Infinity
      for (let i = 0; i < foot.length; i += 2) visible = Math.max(visible, b * foot[i] + d * foot[i + 1])
      const gap = base - visible
      base -= Math.max(0, gap - .24 / density) * .8
    }
    ty = y - base
  }
  const [hx, hy] = entry.h, [gx, gy] = entry.g
  const bounds = {
    left: left + tx, right: right + tx, top: top + ty, bottom: base + ty,
    headX: hx * a + hy * c + tx, headY: hx * b + hy * d + ty,
    gripX: gx * a + gy * c + tx, gripY: gx * b + gy * d + ty
  }
  const blink = !look.parts.blink || !look.gain ? 0 : options.blink ?? (quiet ? 1 : still ? 0 : closeLids(time*speed, offset))
  return { a, b, c, d, tx, ty, bounds, voice, blink, beat, still }
}

function sparkle(ctx, bounds, size, beat) {
  const wave = (beat * .56) % 1
  if (wave > .49) return
  const light = Math.sin(wave * Math.PI / .49)
  const x = bounds.right - size * .06
  const y = bounds.top + size * (.33 - wave * .27)
  ctx.save()
  ctx.translate(x, y)
  const radius = size * .056 * light
  ctx.scale(radius, radius)
  ctx.fillStyle = '#fff6c9'
  ctx.strokeStyle = '#d49248'
  ctx.lineWidth = .18
  ctx.beginPath()
  ctx.moveTo(0, -1.23)
  for (let i = 0; i < 4; i++) {
    ctx.quadraticCurveTo(.09, -.09, 1.23, 0)
    ctx.rotate(Math.PI / 2)
  }
  ctx.closePath()
  ctx.stroke()
  ctx.fill()
  ctx.restore()
}

export async function createSprites() {
  const { files, people } = await (await read('index.json')).json()
  const cache = collection(files)
  const paint = facePainter()
  const move = flutter()
  let settings = first, current = styleOf(settings)
  function setLook(look) {
    settings = look ? change(settings,look) : first
    current = styleOf(settings)
  }
  const appearance = options => options.look ? styleOf(change(settings,options.look)) : current
  const byId = new Map(people.map((actor, i) => [actor.id, { ...actor, offset: i + 1 }]))
  const actors = people.map(({ id, name, poses }) => ({
    id, name, poses: Object.fromEntries(Object.entries(poses).map(([k, v]) => [k, v.length]))
  }))
  function select(id, pose = 'idle', frame = 0) {
    const actor = byId.get(id)
    if (!actor) return
    const chosen = actor.poses[aliases[pose] || pose]
    const frames = Array.isArray(chosen) ? chosen : actor.poses.hello
    const start = pose === 'idle' || pose === 'walk' || pose === 'announce' || pose === 'talk'
      ? Math.max(0, frames.findIndex(it => it.m)) : 0
    return { entry: frames[modulo(start + frame, frames.length)], offset: actor.offset }
  }
  async function preload(ids = [...byId.keys()], pose = 'idle', frame = 0) {
    const jobs = []
    for (const id of list(ids)) for (const kind of list(pose)) {
      const picked = select(id, kind, frame)
      if (picked) jobs.push(cache.load(picked.entry))
    }
    await Promise.all(jobs)
  }
  function measure(options) {
    const s = select(options.id, options.pose, options.frame)
    return s && transform(s.entry, options.pose, options, s.offset, appearance(options)).bounds
  }
  function draw(ctx, options) {
    const { id, pose = 'idle', frame = 0, size } = options
    const picked = select(id, pose, frame)
    if (!picked || !(size > 0)) return
    const { entry, offset } = picked
    const art = cache.request(entry)
    const look = appearance(options)
    const { a, b, c, d, tx, ty, bounds, blink, voice, beat, still } = transform(entry, pose, options, offset, look)
    if (!art) return draw(ctx, { ...options, frame: 0, pose: 'idle' })
    ctx.save()
    ctx.transform(a, b, c, d, tx, ty)
    ctx.imageSmoothingEnabled = !look.dot
    ctx.imageSmoothingQuality = 'high'
    const face = paint(entry, art, blink, voice)
    if (options.sticker === false) ctx.drawImage(face,0,0)
    else {
      const mat = material(entry,art,look)
      const gain = still ? 0 : look.gain * (sleepy.has(aliases[pose] || pose) ? .25 : 1)
      const tail = entry.t && look.parts.tail ? Math.round(Math.sin(beat*3.696)*gain*10)/10 : 0
      const halo = entry.o && look.parts.halo ? Math.round(Math.sin(beat*2.57)*gain*10)/10 : 0
      if (look.dot) {
        const key = [blink>.66 ? 2 : blink>.23 ? 1 : 0, Math.round(voice*12),tail,halo].join('/')
        if (mat.key !== key) {
          mat.frame = tail || halo ? mat.paint(move(mat,art,entry,face,tail,halo),10) : mat.paint(face,0)
          mat.key = key
        }
        ctx.drawImage(mat.frame,mat.x,mat.y,mat.side,mat.side)
      } else if (halo || tail) {
        ctx.drawImage(move(mat,art,entry,face,tail,halo),-mat.pad,-mat.pad)
      } else {
        ctx.drawImage(mat.paper,-mat.pad,-mat.pad)
        ctx.drawImage(face,0,0)
      }
    }
    ctx.restore()
    if (!still && festive.has(pose)) sparkle(ctx, bounds, size, beat)
    return bounds
  }
  await Promise.all(people.flatMap(person => person.poses.hello.map(cache.load)))
  return { actors, preload, draw, measure, setLook, warm: cache.warm }
}
