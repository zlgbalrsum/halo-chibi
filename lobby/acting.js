// 대화마다 새로 받은 참여자 목록에만 듣던 차례를 기억해.
const heard = new WeakMap()
const turnAway = new Set(['away', 'back', 'flee', 'side'])
const done = () => {}

// 같은 거리면 앞줄에 대답해. 혼잣말이면 무대의 다른 사람을 끌어들이지 않아.
function partner(line, ids, lines) {
  const here = lines.indexOf(line)
  if (here >= 0) {
    for (let distance = 1; distance < lines.length; distance++) {
      for (const row of [lines[here - distance], lines[here + distance]]) {
        if (row && row.who !== line.who && ids.includes(row.who)) return row.who
      }
    }
  }
  return ids.find(id => id !== line.who)
}

function ready(point) {
  return point && !point.held && !point.air
}

export function actLine(play, line, ids, lines = []) {
  const {who, act} = line
  if (lines[0] === line) heard.delete(ids)
  const me = play.point(who)
  if (!ids.includes(who) || !ready(me)) {
    heard.delete(ids)
    return done
  }
  const mate = partner(line, ids, lines)
  const other = mate == null ? null : play.point(mate)

  if (!line.in) {
    if (act === 'nod' || act === 'shake') play.act(who, act)
    const last = heard.get(ids)
    if (!ready(other) || turnAway.has(act)) {
      heard.delete(ids)
    } else if (!last || last.who !== who || last.mate !== mate) {
      if (other.idle !== false && play.act(mate, 'listen', who)) heard.set(ids, {who, mate})
      else heard.delete(ids)
    }
  }

  switch (act) {
    case 'near': case 'chase': case 'away': case 'flee':
      if (ready(other) && me.high === other.high) {
        const to = act === 'near' || act === 'chase' ? 'mate' : 'away'
        play.act(who, {do: 'walk', to, fast: act === 'chase' || act === 'flee'}, mate)
      }
      break
    case 'lean': case 'stare':
      if (!line.in && ready(other)) play.act(who, 'face', mate)
      else play.act(who, 'look')
      break
    case 'turn':
      play.act(who, 'look')
      break
    case 'wave': case 'hop':
      play.act(who, act)
      break
    // sit·still·back·side는 제자리에서 표정만 유지해.
  }
  // 모든 동작은 줄 시작과 함께 무대에 넘겨. 다음 줄에 남기는 예약은 없어.
  return done
}
