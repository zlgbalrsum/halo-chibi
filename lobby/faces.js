// 원본 단추의 보내기 · 멈추기 · 저장 세 칸만 보여 줘.
const formal = ['보냅니다', '멈춥니다', '저장']
const friendly = ['보낼게', '멈출게', '저장해']
const polite = ['보낼게요', '멈출게요', '저장']
const short = ['보낸다', '멈춘다', '저장해']
const lines = {
  elder: friendly, audit: ['보낸다', '멈춘다', '저장!'], guard: friendly,
  chief: formal, feed: ['보냄다', '멈춤다', '저장!'], minister: formal,
  secretary: ['보내죠…', '멈추죠…', '저장'], review: formal, tech: short, desk: polite
}
const posts = {
  elder: '천국 대표', audit: '감사국 국장', guard: '경비부 부장', chief: '전산정보부 부장',
  feed: '홍보전략부', minister: '마왕', secretary: '비서실장', review: '심사부장',
  tech: '기술정비부 부장', desk: '시민상담부'
}
function sample(guide, press) {
  const id = press === 'same' ? guide : press
  if (!lines[id]) return ['보내기', '멈추기', '저장']
  if (guide === id || !lines[guide]) return lines[id]
  if (id === 'elder') return ['audit','guard','minister'].includes(guide)
    ? ['보내요', '멈춰요', '저장'] : ['보내렴', '멈추렴', '저장해']
  if (id === 'audit' && ['elder','minister'].includes(guide)) return formal
  if (id === 'guard' && ['elder','minister'].includes(guide)) return polite
  if (id === 'guard' && guide === 'audit') return formal
  if (id === 'feed' && guide === 'desk') return ['보내자', '멈추자', '저장해']
  if (id === 'minister' && guide === 'secretary') return ['보내', '멈춰', '저장해']
  if (id === 'secretary') return guide === 'review' ? short : formal
  if (id === 'tech' && ['elder','audit','minister'].includes(guide)) return ['보내죠', '멈추죠', '저장']
  if (id === 'desk' && guide === 'feed') return friendly
  return lines[id]
}

function add(parent, tag, cls, text = '') {
  const child = document.createElement(tag)
  child.className = cls
  if (tag === 'button') child.type = 'button'
  child.textContent = text
  parent.append(child)
  return child
}

export function mountFaces({top, roster, sprites, change, greet, stop, caption}) {
  const people = new Map(sprites.actors.map(a => [a.id, a]))
  const head = people.has('chief') ? 'chief' : people.keys().next().value
  const reduce = matchMedia('(prefers-reduced-motion: reduce)')
  const portraits = new Map()
  let lastLook, redraw
  let state = {guide:'turns', press:'same', cast:[], show:true, roam:true, voice:true, speechVolume:100}
  function paint(canvas, id, frame = 0, mouth = 0, speaking = false) {
    const ctx = canvas.getContext('2d'), size = canvas.width
    const pose = {id, pose:'hello', frame, x:size/2, y:size*.97, size:size*.93, still:!speaking, mouth, speaking, time:performance.now(), reducedMotion:reduce.matches, look:state}
    // 발과 그림 한가운데가 다른 자세도 양 날개가 다 보이게 해.
    const box = sprites.measure?.(pose)
    if (box) {
      const scale = Math.min(1, size*.95/Math.max(box.right-box.left, box.bottom-box.top))
      pose.size *= scale
      pose.x = size/2 + (pose.x - (box.left + box.right)/2) * scale
      pose.y = size/2 + (pose.y - (box.top + box.bottom)/2) * scale
    }
    ctx.clearRect(0, 0, size, size)
    sprites.draw(ctx, pose)
  }
  function portrait(parent, id, starter = false) {
    const canvas = add(parent, 'canvas', 'mascot-face')
    canvas.width = canvas.height = starter ? 224 : 160
    canvas.setAttribute('aria-hidden','true')
    if (!starter) {
      if (!portraits.has(id)) portraits.set(id, [])
      portraits.get(id).push(canvas)
    }
    return canvas
  }
  function repaint() {
    const key = JSON.stringify([state.style, state.width, state.ink, state.shadow, state.cells, state.night])
    if (key === lastLook) return
    lastLook = key
    cancelAnimationFrame(redraw)
    redraw = requestAnimationFrame(() => {
      for (const [id, [first, ...copies]] of portraits) {
        paint(first, id)
        for (const copy of copies) {
          const ctx = copy.getContext('2d')
          ctx.clearRect(0, 0, copy.width, copy.height)
          ctx.drawImage(first, 0, 0)
        }
      }
      if (dialog.open) for (const {canvas,id} of cards) paint(canvas, id, id === draft && turn ? turn-1 : 0)
    })
  }
  function bounce(canvas) {
    if (reduce.matches || state.move === 'off' || state.parts?.boing === false || !canvas?.animate) return
    for (const a of canvas.getAnimations()) a.cancel()
    canvas.animate([
      {transform:'scale(1)'}, {transform:'translateY(3%) scale(1.07,.92)'},
      {transform:'translateY(-10%) rotate(-4deg)'}, {transform:'scale(1)'}
    ], {duration:360, easing:'ease-out'})
  }
  function group(host, kind, title, others = []) {
    const group = add(host, 'div', 'mascot-pick')
    group.dataset.mascotPick = kind
    group.setAttribute('role','group')
    group.setAttribute('aria-label', title)
    add(group, 'b', 'mascot-label', title)
    const grid = add(group, 'div', 'mascot-faces')
    const buttons = []
    function choice(row, id, name, picture) {
      const button = add(row, 'button', picture ? 'mascot-one' : 'pick-chip')
      button.dataset.pick = id
      let canvas, order
      if (picture) {
        button.dataset.plate = ''
        canvas = portrait(button, id)
      }
      add(button, 'span', 'mascot-name', name)
      if (kind === 'cast') order = add(button, 'span', 'mascot-order')
      buttons.push({button,id,order})
      button.onclick = () => {
        bounce(canvas)
        if (kind === 'cast') {
          const old = state.cast
          change({cast: old.includes(id) ? old.filter(v => v !== id) : [...old, id]})
        } else if (state[kind] !== id) change({[kind]:id})
      }
    }
    for (const {id,name} of people.values()) choice(grid, id, name, true)
    if (others.length) {
      const row = add(group, 'div', 'mascot-others')
      for (const [id,name] of others) choice(row, id, name, false)
    }
    return {group, select(values) {
      for (const {button,id,order} of buttons) {
        const index = values.indexOf(id)
        button.setAttribute('aria-pressed', String(index >= 0))
        if (order) {
          order.hidden = index < 0
          order.textContent = index < 0 ? '' : String(index + 1)
        }
      }
    }}
  }

  const guide = group(top, 'guide', '안내 인물', [['turns','번갈아'],['none','없음']])
  const label = add(top, 'label', 'row mascot-plain', '말투 없이 보통 글')
  const plain = add(label, 'input', '')
  plain.type = 'checkbox'
  plain.dataset.mascotPlain = ''
  plain.onchange = () => change({plain:plain.checked})
  const press = group(top, 'press', '단추 인물', [['same','안내와 같게'],['plain','보통 글']])
  const previewText = add(press.group, 'div', 'mascot-sample')
  previewText.setAttribute('aria-live','polite')
  add(previewText, 'small', '', '지금 단추 글')
  const words = [0,1,2].map(() => add(previewText, 'p', ''))
  const again = add(top, 'div', 'mascot-again')
  add(again, 'b', 'mascot-label', '처음 고르기 화면')
  const reopen = add(again, 'button', '', '다시 보기')
  reopen.dataset.mascotAgain = ''
  reopen.onclick = () => open(reopen)
  const cast = group(roster, 'cast', '로비에 나올 인물')
  const empty = add(cast.group, 'p', 'chibi-lower', '아무도 안 고르면 안내 인물이 나와.')

  // 다시 볼 때는 확정할 때까지 안내 인물과 말투를 그대로 둬.
  const dialog = add(top, 'dialog', 'starter')
  dialog.dataset.starter = ''
  dialog.setAttribute('aria-labelledby', 'starter-title')
  const bar = add(dialog, 'div', 'starter-bar')
  add(bar, 'h2', '', '안내원을 골라 봐').id = 'starter-title'
  add(bar, 'i', 'rules')
  const close = add(bar, 'button', 'starter-close')
  close.setAttribute('aria-label','취소')
  close.innerHTML = '<svg aria-hidden="true"><use href="#close"/></svg>'
  const list = add(dialog, 'div', 'starter-cast')
  list.setAttribute('role', 'radiogroup')
  list.setAttribute('aria-label', '안내 인물')
  let draft, turn, origin
  const cards = sprites.actors.map(({id,name}, index) => {
    const card = add(list, 'button', 'starter-one')
    card.setAttribute('role','radio')
    card.dataset.starterPick = id
    card.dataset.plate = ''
    card.dataset.side = index < 5 ? 'angel' : 'demon'
    const canvas = portrait(card, id, true)
    const tag = add(card, 'span', 'starter-tag')
    add(tag, 'b', '', name)
    add(tag, 'small', '', posts[id])
    card.onclick = () => meet(id)
    card.onkeydown = e => {
      if (e.altKey || e.metaKey || e.ctrlKey) return
      const columns = getComputedStyle(list).gridTemplateColumns.split(' ').length
      const target = {ArrowLeft:index-1, ArrowRight:index+1, ArrowUp:index-columns,
        ArrowDown:index+columns, Home:0, End:cards.length-1}[e.key]
      if (target === undefined) return
      e.preventDefault()
      if (!cards[target] || (/^Arrow(Left|Right)$/.test(e.key) && Math.floor(target/columns) !== Math.floor(index/columns))) return
      cards[target].card.focus()
    }
    card.onfocus = () => {
      for (const entry of cards) entry.card.tabIndex = entry.card === card ? 0 : -1
    }
    return {card,id,canvas}
  })
  const memo = add(dialog, 'div', 'starter-memo')
  const speaker = add(memo, 'strong', '')
  const replay = add(memo, 'button', 'starter-sound')
  replay.dataset.sound = 'none'
  replay.innerHTML = '<svg aria-hidden="true"><use href="#sound"/></svg><span></span>'
  const bubble = add(memo, 'p', 'starter-bubble')
  bubble.setAttribute('role','status')
  const acts = add(dialog, 'div', 'starter-acts')
  const skip = add(acts, 'button', '', '건너뛰기')
  skip.dataset.starterSkip = ''
  const confirm = add(acts, 'button', 'primary')
  confirm.dataset.starterGo = ''
  const audible = () => state.voice && state.speechVolume > 0
  const talker = () => state.guide === 'turns' ? state.talker || head : state.guide
  function renderDraft() {
    const {name} = people.get(draft)
    dialog.dataset.picked = draft
    for (const {id,card} of cards) card.setAttribute('aria-checked', String(draft === id))
    speaker.textContent = name
    replay.disabled = !audible()
    replay.lastElementChild.textContent = audible() ? '인사 듣기' : '소리 꺼짐'
    replay.setAttribute('aria-label', replay.lastElementChild.textContent)
    replay.firstElementChild.firstElementChild.setAttribute('href', audible() ? '#sound' : '#mute')
    const phrase = caption(draft, turn || 1)
    const text = phrase ? '“' + phrase + '”' : ''
    if (bubble.textContent !== text) {
      bubble.textContent = text
      bubble.scrollTop = 0
    }
    const along = (name.charCodeAt(name.length-1) - 0xac00) % 28 ? '과' : '와'
    confirm.textContent = name + along + ' 시작'
  }
  function meet(id, repeat = false) {
    stop()
    turn = id !== draft ? 1 : repeat ? turn || 1 : turn % 3 + 1
    draft = id
    const {canvas} = cards.find(item => item.id === id)
    paint(canvas, id, turn-1)
    bounce(canvas)
    renderDraft()
    if (audible()) greet(id, turn)
  }
  function open(source = document.activeElement) {
    if (dialog.open) return
    origin = source
    draft = people.has(talker()) ? talker() : head
    turn = 0
    for (const {card,id,canvas} of cards) {
      card.tabIndex = id === draft ? 0 : -1
      paint(canvas, id)
    }
    renderDraft()
    const host = top.getClientRects().length ? top : document.body
    if (dialog.parentElement !== host) host.append(dialog)
    dialog.showModal()
    const chosen = cards.find(item => item.id === draft).card
    chosen.focus({preventScroll:true})
    chosen.scrollIntoView({block:'nearest'})
  }
  function finish(accept) {
    if (!dialog.open) return
    stop()
    dialog.close()
    if (accept) change({guide:draft, plain:false})
    if (origin?.isConnected) {
      origin.focus({preventScroll:true})
      if (origin === reopen) origin.scrollIntoView({block:'nearest'})
    }
  }
  replay.onclick = () => meet(draft, true)
  confirm.onclick = () => finish(true)
  close.onclick = skip.onclick = () => finish(false)
  dialog.oncancel = e => { e.preventDefault(); finish(false) }
  dialog.onkeydown = e => { if (e.key === 'Escape') e.stopPropagation() }
  function update(next) {
    const wasAudible = audible()
    state = {...state,...next}
    repaint()
    guide.select([state.guide])
    for (const box of [guide.group, press.group]) box.toggleAttribute('data-no-art', !state.show)
    label.hidden = state.guide === 'none'
    plain.checked = state.plain
    press.group.hidden = !!state.plain
    press.select([state.press])
    sample(talker(), state.press).forEach((text, i) => {
      if (words[i].textContent !== text) words[i].textContent = text
    })
    cast.select(state.cast)
    cast.group.hidden = !state.show || !state.roam
    empty.hidden = state.cast.length > 0
    if (dialog.open) {
      if (wasAudible && !audible()) stop()
      renderDraft()
    }
  }
  let lastFrame=0,active=''
  function preview(id){
    const el=document.getElementById('samplePortrait')
    if(el&&people.has(id))paint(el,id)
  }
  function speak(id,mouth,speaking){
    if(speaking && (reduce.matches || state.parts?.talk===false || state.move==='off')){
      if(active!==id)return
      speaking=false;mouth=0
    }
    const now=performance.now()
    if(speaking && active===id && now-lastFrame<28)return
    lastFrame=now
    active=speaking?id:''
    if(dialog.open){
      if(id!==draft)return
      const entry=cards.find(c=>c.id===id)
      if(entry)paint(entry.canvas,id,Math.max(0,turn-1),mouth,speaking)
    }else{
      const sample=document.getElementById('samplePortrait')
      if(sample)paint(sample,id,0,mouth,speaking)
      for(const canvas of portraits.get(id)||[]){
        if(canvas.closest('[data-mascot-pick=cast]')&&canvas.getClientRects().length)paint(canvas,id,0,mouth,speaking)
      }
    }
  }
  function destroy() {
    finish(false)
    cancelAnimationFrame(redraw)
    for (const node of [guide.group, label, press.group, again, cast.group, dialog]) node.remove()
  }
  update({})
  return {update, open, speak, preview, destroy}
}
