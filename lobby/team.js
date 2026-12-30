// 본편처럼 소 크기를 기준으로 자리를 세고, 실제 크기로 걸을 틈을 확인해.
function space(choice, {width, height, mobile, floorWidth = width - (mobile ? 24 : 28)}) {
  const large = Math.max(44, Math.min(width * .28, height * .125, 97))
  const small = Math.max(44, Math.min(57, large - 20))
  const medium = Math.min(77, (small + large) / 2)
  const unit = [small, medium, large][choice] ?? medium
  // 본편 한 칸에서 그림이 차지하는 비율이야. 공유판은 투명 여백 없이 그려.
  const size = Math.max(44, unit * .86)
  if (!(floorWidth > 0 && width > 0 && height > 0)) return {size, seats: 0}
  const wide = Math.round(floorWidth) / 57
  const count = 1 + [5, 8, 11, 13].filter(min => wide >= min).length
  const free = floorWidth / unit - 1 - 2 * .18 - .9 / 3
  const room = 1 + Math.floor(Math.max(0, free) / 1.1)
  return {size, seats: Math.min(count, room)}
}

const historyKey = 'halo-lobby-turns-v1'

export function createTeam(actors) {
  const all = [...new Set(actors.map(actor => actor.id))]
  // 최근에 선 순서만 번호로 남겨. 이름이나 설정은 저장하지 않아.
  let past = []
  try {
    const saved = JSON.parse(localStorage.getItem(historyKey))
    if (Array.isArray(saved)) past = [...new Set(saved.filter(n => Number.isInteger(n) && n >= 0 && n < all.length))]
  } catch {}

  // 창을 열 때 한 번만 뽑아. 폭이 줄었다 돌아와도 먼저 서던 순서를 지켜.
  const order = all.map((id, i) => ({id, last: past.indexOf(i), draw: Math.random()}))
    .sort((a, b) => a.last - b.last || a.draw - b.draw).map(row => row.id)
  const turns = order.slice(0, 4)
  // 두 명씩 출근해도 둘 다 안내를 맡을 수 있게 해.
  if (turns.length > 1 && Math.random() < .5) turns.unshift(turns.splice(1, 1)[0])
  let priority = order

  function guide({guide = 'turns'}) {
    if (guide === 'none') return ''
    if (guide === 'turns') return turns[0] ?? ''
    if (all.includes(guide)) return guide
    return all.includes('chief') ? 'chief' : all[0] ?? ''
  }

  function select(state, box) {
    const {size, seats} = space(state.size, box)
    const talker = guide(state)
    const cast = Array.isArray(state.cast) ? [...new Set(state.cast.filter(id => all.includes(id)))] : []
    const automatic = (state.guide ?? 'turns') === 'turns' ? turns : [talker].filter(Boolean)
    const team = cast.length ? cast : automatic
    // 새로 고른 한 명에게 자리를 내주고, 선택을 되돌리면 전에 서던 사람을 다시 불러.
    if (!cast.length) priority = order
    else if (cast.includes(box.chosen) && priority[0] !== box.chosen) {
      priority = [box.chosen, ...priority.filter(id => id !== box.chosen)]
    }
    if (!seats || state.show === false || state.roam === false) return {size, ids: [], talker}

    // 화면은 고른 순서로, 다음 출근은 뽑힌 순서로 정해야 뒷사람도 고르게 나와.
    const picked = !cast.length && seats === 1 ? team.slice(0, 1) : priority.filter(id => team.includes(id)).slice(0, seats)
    const ids = team.filter(id => picked.includes(id))
    const shown = picked.map(id => all.indexOf(id))
    const next = past.filter(n => !shown.includes(n)).concat(shown)
    if (next.join() !== past.join()) {
      past = next
      try { localStorage.setItem(historyKey, JSON.stringify(past)) } catch {}
    }
    return {size, ids, talker}
  }

  return {select, guide}
}
