const sizes = ['소', '중', '대']
const turn = 52
const icons = {
  song: '<path d="M8.8 17.5V5.3L20 3v12.3"/><g fill="currentColor" stroke="none"><circle cx="6" cy="17.8" r="3"/><circle cx="17.3" cy="15.7" r="3"/></g>',
  voice: '<ellipse cx="12" cy="3.5" rx="5.4" ry="1.65"/><path d="M6 7.6h12a3.5 3.5 0 0 1 3.5 3.5v4a3.5 3.5 0 0 1-3.5 3.5h-7.5l-5 3.2v-3.3a3.5 3.5 0 0 1-3-3.4v-4A3.5 3.5 0 0 1 6 7.6Z"/><path d="M8 13.25h.01M12 13.25h.01M16 13.25h.01" stroke-width="2.5"/>',
  listen: '<rect x="2.5" y="8.5" width="19" height="12" rx="2"/><path d="M7 8.3 17.5 3M15 12.5h3M15 16.5h3"/><circle cx="8.7" cy="14.5" r="3.1" fill="currentColor" stroke="none"/>',
  preview: '<path d="M2.5 9h4L12 4v16l-5.5-5h-4ZM16 9q3 3 0 6"/><path d="M18.8 5.8q6.3 6.2 0 12.4" stroke="var(--rx-blue)"/>',
  stop: '<path d="M8 2.5h8L21.5 8v8L16 21.5H8L2.5 16V8Z"/><rect x="8" y="8" width="8" height="8" fill="currentColor" stroke="none"/>'
}
function icon(name) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${icons[name]}</svg>`
}
function channel(id, name) {
  return `<div class="rx-channel">
    <button type="button" id="${id}" aria-label="${name}"><span>${icon(id)}</span></button>
    <b aria-hidden="true">${name}</b>
    <input id="${id}Range" type="range" min="0" max="100" step="1" aria-label="${name} 크기">
  </div>`
}

function bindDial(dial) {
  const face = dial.parentElement
  const wheel = face.querySelector('.rx-wheel')
  const marks = face.querySelectorAll('.rx-marks i')
  let hand
  function draw(value) {
    dial.value = String(value)
    dial.setAttribute('aria-valuetext', sizes[value])
    wheel.style.rotate = (value - 1) * turn + 'deg'
    marks.forEach((el, i) => el.toggleAttribute('data-on', i === value))
  }
  function choose(value) {
    if (value === dial.valueAsNumber) return
    dial.value = String(value)
    dial.dispatchEvent(new Event('input', {bubbles: true}))
  }
  function point(e) {
    const box = wheel.getBoundingClientRect()
    const dx = e.clientX - box.left - box.width / 2
    const dy = e.clientY - box.top - box.height / 2
    if (Math.hypot(dx, dy) < box.width * .175) return
    hand.picked = true
    const angle = Math.atan2(dx, -dy) * 180 / Math.PI
    choose(angle < -turn / 2 ? 0 : angle > turn / 2 ? 2 : 1)
  }
  dial.addEventListener('input', () => draw(dial.valueAsNumber))
  // 가운데를 톡 누를 때 브라우저가 가로 막대 값까지 보내지 않게 해.
  dial.addEventListener('touchstart', e => e.preventDefault(), {passive: false})
  dial.addEventListener('pointerdown', e => {
    if (hand || e.button) return
    e.preventDefault()
    dial.setPointerCapture(e.pointerId)
    dial.focus({preventScroll: true})
    hand = {id: e.pointerId, picked: false}
    point(e)
  })
  dial.addEventListener('pointermove', e => {
    if (hand?.id === e.pointerId) point(e)
  })
  dial.addEventListener('pointerup', e => {
    if (hand?.id !== e.pointerId) return
    const tapped = !hand.picked
    hand = undefined
    if (tapped) choose((dial.valueAsNumber + 1) % sizes.length)
  })
  function release(e) {
    if (hand?.id === e.pointerId) hand = undefined
  }
  dial.addEventListener('pointercancel', release)
  dial.addEventListener('lostpointercapture', release)
  dial.addEventListener('wheel', e => {
    if (!e.deltaY || e.ctrlKey) return
    e.preventDefault()
    choose(Math.min(2, Math.max(0, dial.valueAsNumber - Math.sign(e.deltaY))))
  }, {passive: false})
  return draw
}

export function mountReceiver(container) {
  container.innerHTML = `
    <div class="rx-body" role="group" aria-label="로비 소리">
      <div class="rx-grille" aria-hidden="true"><i></i><i></i><span><i></i><i></i><i></i><i></i></span></div>
      <div class="rx-channels">${channel('song', '배경 음악')}${channel('voice', '치비 말소리')}</div>
      <div class="rx-air">
        <button type="button" id="listen">${icon('listen')}사내방송</button>
        <button type="button" id="next"></button>
      </div>
      <div class="rx-size" title="치비 크기">
        <input type="range" id="dial" min="0" max="2" step="1" aria-label="치비 크기">
        <span class="rx-marks" aria-hidden="true"><i>소</i><i>중</i><i>대</i></span>
        <span class="rx-wheel" aria-hidden="true"></span>
        <small aria-hidden="true">치비 크기</small>
      </div>
    </div>`
  const find = id => container.querySelector('#' + id)
  const drawDial = bindDial(find('dial'))
  const next = find('next')
  const drawLevel = rail => {
    rail.style.setProperty('--rx-level', rail.valueAsNumber / 100)
    rail.setAttribute('aria-valuetext', rail.value + '%')
  }
  for (const id of ['songRange', 'voiceRange']) {
    const rail = find(id)
    rail.addEventListener('input', () => drawLevel(rail))
  }
  function power(id, label, on) {
    const button = find(id)
    button.setAttribute('aria-pressed', on)
    button.title = label + (on ? ' 끄기' : ' 켜기')
  }
  function update({song, voice, listen, musicVolume, speechVolume, size, playing}) {
    power('song', '배경 음악', song)
    power('voice', '치비 말소리', voice)
    power('listen', '사내방송', listen)
    container.toggleAttribute('data-music', song && musicVolume > 0)
    container.toggleAttribute('data-live', playing)
    for (const [id, level] of [['songRange', musicVolume], ['voiceRange', speechVolume]]) {
      const rail = find(id)
      rail.value = String(level)
      drawLevel(rail)
    }
    next.title = playing ? '사내방송 멈추기' : '사내방송 미리 듣기'
    const text = playing ? '멈추기' : '미리 듣기'
    if (next.textContent !== text) next.innerHTML = icon(playing ? 'stop' : 'preview') + text
    drawDial(size)
  }
  update({song: false, voice: true, listen: false, musicVolume: 50, speechVolume: 50, size: 1, playing: false})
  return {update}
}
