const hour = 3600000
const rest = { common: 2, some: 6, rare: 21 }
const few = { common: .75, some: 1.5, rare: 5 }
const weight = { common: 6, some: 3, rare: 1 }
const trigger = { pair: 'auto', sleep: 'still', press: 'bounce', hop: 'bounce' }
const one = list => list[Math.floor(Math.random() * list.length)]
const any = (value, test) => Array.isArray(value) ? value.some(test) : test(value)
const fits = (rule, value) => rule == null || any(rule, item => item === value)

function calendar(at, days) {
  const h = at.getHours(), m = at.getMonth() + 1
  const part = h < 5 ? 'dawn' : h < 11 ? 'morning' : h < 17 ? 'day' : h < 21 ? 'evening' : 'night'
  const season = m < 3 || m === 12 ? 'winter' : m < 6 ? 'spring' : m < 9 ? 'summer' : 'autumn'
  const today = [m, at.getDate()].map(n => String(n).padStart(2, '0')).join('-')
  function special(name) {
    const rule = days?.[name]
    if (typeof rule === 'string') return today === rule
    if (!Array.isArray(rule)) return today === rule?.[at.getFullYear()]
    const [start, end] = rule
    return start <= end ? start <= today && today <= end : today >= start || today <= end
  }
  return when => fits(when.part, part) && fits(when.season, season) && fits(when.dow, at.getDay())
    && (!when.day || any(when.day, special))
}

// 본앱의 가상 청사 날씨를 써. 실제 위치나 기기 밖의 날씨는 읽지 않아.
export function officeSky(at) {
  const month=at.getMonth()+1
  const season=month>=6&&month<=9?['heat','storm','rain']:month===12||month<=2?['cold','snow','snow']:['wind','fog','dust']
  const sky=['clear','cloud','rain','wind','fog','clear','cloud',...season]
  const days=Date.UTC(at.getFullYear(),month-1,at.getDate())/86400000
  return sky[Math.abs(days*7+Math.floor(at.getHours()/3)*3)%sky.length]
}

// 편성부터 고르면 분실물 방송이 많아도 시보와 요일 방송이 묻히지 않아.
function broadcast(radio, past, at) {
  const slots = {
    week: at.getDay() || 7, hour: at.getHours(), date: at.getDate(), weather:officeSky(at), office: 'any', lost: 'any'
  }
  if (at.getMonth() === 9 && at.getDate() === 31) slots.halloween = 'any'
  const eligible = radio.filter(row => Object.hasOwn(slots, row.kind) && String(row.slot) === String(slots[row.kind]))
  const fresh = eligible.filter(row => !past.includes(row))
  if (!fresh.length) return past.findLast(row => eligible.includes(row))
  const sections = [...new Set(fresh.map(row => row.kind))]
  const priority = kind => {
    const age = past.findIndex(row => row.kind === kind)
    if (kind === 'halloween' && (age < 0 || age >= 2)) return Infinity
    if (!past.length && (kind === 'office' || kind === 'lost')) return 0
    return age < 0 ? past.length + 1 : age
  }
  const top = Math.max(...sections.map(priority))
  const section = one(sections.filter(kind => priority(kind) === top))
  return one(fresh.filter(row => row.kind === section))
}

function choose(options, crowd, speakers) {
  const scores = options.map(row => {
    const when = row.when || {}
    let score = weight[row.rare] ?? 1
    if (when.day) score *= 4
    if (row.after) score *= 3
    for (const limit of [when.dow, when.part, when.season]) if (limit) score *= 1.5
    if (row.who.length === 1 && crowd > 1) score *= .5
    const last = speakers.findIndex(group => group.some(id => row.who.includes(id)))
    const quiet = last < 0 ? speakers.length : last
    return score * (last === 0 ? .15 : 1 + .25 * Math.max(0, quiet - 1))
  })
  let point = Math.random() * scores.reduce((a, b) => a + b, 0)
  return options.find((_, i) => (point -= scores[i]) < 0) ?? options.at(-1)
}

export function createProgram(index) {
  const groups = new Map(), played = new Map(), speakers = [], past = [], history = []
  let turn = 0, tapped, tapTime, taps, loaded
  const key='halo-lobby-episodes-v1'
  const lookup=new Map((index.talks||[]).map(row=>[row.id,row]))
  const radio=(index.radio||[]).filter(row=>row.lines?.length)
  const programs=new Map(radio.map(row=>[row.id,row]))
  function restore(){
    try{
      const raw=localStorage.getItem(key)
      if(raw===loaded)return true
      const data=raw===null?{seen:[],radio:[]}:JSON.parse(raw)
      if(!Array.isArray(data?.seen)||!Array.isArray(data.radio))return false
      const now=Date.now()
      played.clear()
      for(const pair of data.seen){
        if(!Array.isArray(pair))continue
        const [id,at]=pair
        if(lookup.has(id)&&Number.isFinite(at)&&at>0&&at<=now&&at>=now-365*24*hour)
          played.set(id,{at,turn:++turn})
      }
      past.splice(0,past.length,...data.radio.map(id=>programs.get(id)).filter(Boolean).slice(0,32))
      loaded=raw
      return true
    }catch{return false}
  }
  function save(){
    try{
      const since=Date.now()-365*24*hour
      const seen=[...played.entries()].filter(([_,x])=>x.at>=since).sort((a,b)=>a[1].turn-b[1].turn).map(([id,x])=>[id,x.at])
      const raw=JSON.stringify({seen,radio:past.map(r=>r.id)})
      localStorage.setItem(key,raw)
      loaded=raw
    }catch{}
  }
  restore()
  for (const row of index.talks ?? []) {
    if (!row.who?.length || !row.lines?.length) continue
    const on = row.kind ?? row.when?.on ?? 'auto'
    if (!groups.has(on)) groups.set(on, [])
    groups.get(on).push(row)
  }
  // 고르거나 불러오는 중에 취소한 편은 다음 이야기의 조건을 채우지 않아.
  function remember(row) {
    const writable=restore()
    if(programs.get(row.id)===row){
      if (past.includes(row)) past.splice(past.indexOf(row), 1)
      past.unshift(row)
      if (past.length > 32) past.pop()
    }else if(lookup.get(row.id)===row){
      played.set(row.id, { at: Date.now(), turn: ++turn })
      speakers.unshift(row.who)
      if (speakers.length > 4) speakers.pop()
    }else return
    if(writable)save()
    history.unshift(row.id)
    if (history.length > 12) history.pop()
  }
  function bulletin() {
    restore()
    return broadcast(radio, past, new Date()) ?? null
  }
  function chat(ids, kind = 'auto', id, other, gone = 0) {
    const stage = new Set(ids), pair = kind === 'pair'
    const on = trigger[kind] ?? kind
    if (!stage.size || !groups.has(on) || (id != null && !stage.has(id))) return null
    if (on === 'bump' && (!stage.has(other) || id == null || id === other)) return null
    if (pair && id != null && id === other) return null
    restore()
    const at = new Date(), now = at.getTime(), matches = calendar(at, index.days)
    if (on === 'tap') {
      taps = id === tapped && now - tapTime < 3000 ? taps + 1 : 1
      tapped = id
      tapTime = now
    }
    const delay = stage.size <= 2 ? few : rest
    let options = groups.get(on).filter(row => {
      const { who, when = {} } = row
      if (!who.every(actor => stage.has(actor)) || (when.only && stage.size !== who.length)) return false
      if (pair && (who.length !== 2 || (other != null && !who.includes(other)))) return false
      if (id != null && (on === 'auto' ? !who.includes(id) : row.lines[0].who !== id)) return false
      if (on === 'bump' && who[1] !== other) return false
      if (on === 'away' && gone < (when.gone ?? 3)) return false
      if (on === 'tap' && (when.taps ?? 1) > taps) return false
      if (!matches(when)) return false
      if (row.after) {
        const before = played.get(row.after)
        if (!before || now - before.at < (row.gap ?? 12) * hour) return false
      }
      const last = played.get(row.id)
      const days = row.rest ?? (kind === 'auto' ? delay[row.rare] ?? 2 : 0)
      return !last || now - last.at >= days * 24 * hour
    })
    if (!options.length) return null
    // 직접 부르면 새 대사부터, 다 들은 뒤에는 가장 오래 쉰 대사부터 돌아가.
    if (kind !== 'auto') {
      const order = row => played.get(row.id)?.turn ?? 0
      const oldest = Math.min(...options.map(order))
      options = options.filter(row => order(row) === oldest)
    }
    if (on === 'tap') {
      const most = Math.max(...options.map(row => row.when?.taps ?? 1))
      options = options.filter(row => (row.when?.taps ?? 1) === most)
    }
    return choose(options, stage.size, speakers)
  }
  return { bulletin, chat, remember, recent: () => history.slice() }
}
