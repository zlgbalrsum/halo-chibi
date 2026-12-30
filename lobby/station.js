import {createTeam} from './team.js'
import {createSprites} from './sprite.js'
import {createPlay} from './play.js'
import {attachReel} from './reel.js'
import {mountReceiver} from './receiver.js'
import {mountLedger} from './ledger.js'
import {mountTailor,lookDefaults} from './tailor.js'
import {mountFaces} from './faces.js'
import {mountStock} from './stock.js'
import {openAir} from './air.js'

const $=id=>document.getElementById(id), rect=e=>e.getBoundingClientRect()
const office=$('office'),stage=$('stage'),side=$('side'),radio=$('receiver')
const roles=['천국 대표','감사국 국장','경비부 부장','전산정보부 부장','홍보전략부','마왕','비서실장','심사부장','기술정비부 부장','시민상담부']
const first={...lookDefaults,guide:'turns',plain:false,press:'same',cast:[],
  show:true,roam:true,banter:true,often:'mid',size:1,at:{tip:true,listen:true,empty:true,answer:true},
  voice:true,song:true,listen:true,musicVolume:50,speechVolume:50,night:false}
const model='halo-lobby-v1'
const back=[]
let team, chosen=''
let lastControl=null
document.addEventListener('focusin',e=>{lastControl=e.target===document.body?lastControl:e.target})
let themes=[],historyKey='',lastChange=0
let persisted,refreshThemes=()=>{}
function previous(){
  const raw=localStorage.getItem(model)
  if(raw===null)return {state:{},themes:[]}
  const value=JSON.parse(raw)
  if(!value||typeof value.state!=='object'||!value.state||Array.isArray(value.state)||value.themes!=null&&!Array.isArray(value.themes))throw new Error()
  return {state:value.state,themes:value.themes||[]}
}
let sprites,actors,play,air,tailor,faces,stock,receiver,live=[],alertClock,leader='chief',scene=''
const state=structuredClone(first)
const modal=()=>!!document.querySelector('dialog[open]')||!side.hidden
const narrow=()=>matchMedia('(max-width:1110px)').matches
const phone=()=>getComputedStyle($('pocket')).display!=='none'
const bound=(n,l,h)=>Math.max(l,Math.min(h,n))
function report(msg){
  const box=$('alert')
  box.textContent=msg
  box.hidden=false
  clearTimeout(alertClock)
  alertClock=setTimeout(()=>box.hidden=true,3300)
}
function clock(){
  const d=new Date(),pad=n=>String(n).padStart(2,'0')
  $('date').textContent=[...(phone()?[]:[d.getFullYear()]),pad(d.getMonth()+1),pad(d.getDate())].join('.')
  document.querySelector('time').textContent=pad(d.getHours())+':'+pad(d.getMinutes())
}
function save(addTheme){
  let current
  try{current=previous()}catch{
    report('저장한 내용을 읽지 못해. 기존 기록을 지키려고 이 창에만 적용했어.')
    return false
  }
  const cards=current.themes.slice()
  if(addTheme){
    if(cards.length>=12){report('테마가 12개 있어. 더 저장하려면 이전 테마를 정리해 줘.');return false}
    cards.push(addTheme)
  }
  const copy={...current.state}
  for(const [key,val] of Object.entries(state)){
    if(!persisted||JSON.stringify(persisted[key])!==JSON.stringify(val))copy[key]=val
  }
  try{
    localStorage.setItem(model,JSON.stringify({state:copy,themes:cards}))
    persisted=structuredClone(state)
    if(JSON.stringify(themes)!==JSON.stringify(cards)){
      themes=cards
      refreshThemes()
    }
    return true
  }catch{report('브라우저에 저장할 수 없어. 이 창에서만 유지할게.');return false}
}
function load(){
  try{
    const data=previous()
    for(const [key,d] of Object.entries(first)){
      const v=data.state[key]
      if(key==='cast'){
        if(Array.isArray(v))state.cast=[...new Set(v.filter(x=>actors.has(x)))]
      }else if(key==='ink')state.ink=/^#[a-f0-9]{6}$/i.test(v)?v:null
      else if(typeof d==='object'&&v&&typeof v==='object'){
        for(const k of Object.keys(d))if(typeof v[k]===typeof d[k])state[key][k]=v[k]
      }else if(typeof d===typeof v)state[key]=v
    }
    themes=data.themes.filter(x=>x?.state&&typeof x.name==='string').slice(-12)
    persisted=structuredClone(state)
  }catch{report('저장한 모양을 못 읽어서 처음 값으로 열었어.')}
}
function draw(c,id,mouth=0,speaking=false){
  if(!actors.has(id))return
  const ctx=c.getContext('2d')
  ctx.clearRect(0,0,c.width,c.height)
  sprites.draw(ctx,{id,x:c.width/2,y:c.height*.96,size:c.height*.84,pose:'announce',frame:0,time:performance.now(),mouth,speaking,reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches})
}
function representative(){leader=team.guide(state)}
function layout(){
  if(!play)return
  const box=rect(stage),width=box.width,height=box.height,mobile=phone()
  const wasRadio=radio.contains(lastControl)
  if(!mobile){
    radio.classList.remove('open')
    $('pocket').setAttribute('aria-expanded','false')
    if(lastControl===$('pocket'))$('song').focus({preventScroll:true})
  }
  office.inert=narrow()&&!side.hidden
  if(office.inert&&office.contains(lastControl))$('closeSide').focus({preventScroll:true})
  else if(mobile&&wasRadio&&!radio.classList.contains('open'))$('pocket').focus({preventScroll:true})
  const foot=rect($('floor')).top-box.top
  const steps=mobile?[...document.querySelectorAll('nav button')].map(b=>{
    const s=rect(b)
    return {x:s.left-box.left,y:s.top-box.top,width:s.width,height:s.height}
  }):[]
  const a=rect(radio),b=rect($('badge'))
  const reserved=mobile?0:Math.max(0,box.right-a.left)
  const floorWidth=mobile?width-24:width-reserved-14+Math.min(17,.18*height*.125)
  const {size,ids:next}=team.select(state,{width:innerWidth,height:innerHeight,mobile,floorWidth,chosen})
  chosen=''
  const l=!mobile&&a.y-b.bottom>size+10
  const shelf=mobile?null:{x:a.x-box.x,y:a.y-box.y,width:a.width,height:a.height,blocked:!l}
  const change=next.join()!==live.join()
  if(change){
    live=next
    air?.roster?.(live)
  }
  const signature=JSON.stringify([width,height,foot,size,steps,shelf,live,devicePixelRatio])
  if(scene!==signature){
    scene=signature
    play.layout({width,height,floor:foot,steps,size,radio:shelf})
    play.setActors(live)
  }
  play.walk(state.move!=='off'&&state.roam)
  play.pause(office.inert)
  clock()
}
function sync(){
  document.documentElement.classList.toggle('dark',state.night)
  $('night').querySelector('use').setAttribute('href',state.night?'#sun':'#moon')
  $('night').title=state.night?'낮으로':'밤으로'
  $('night').setAttribute('aria-label',$('night').title)
  $('undo').disabled=!back.length
  for(const [id,key] of Object.entries({show:'show',walk:'roam',banter:'banter',speak:'voice'}))$(id).checked=state[key]
  const places=Object.keys(state.at).filter(k=>state.at[k])
  $('placesLabel').textContent=places.length===4?'모두':places.length?places.length+'곳':'없음'
  for(const item of document.querySelectorAll('[data-at]'))item.checked=!!state.at[item.dataset.at]
  $('more').hidden=!state.show
  $('roamSettings').hidden=!state.roam
  $('frequency').hidden=!state.banter
  for(const b of $('sizes').children)b.setAttribute('aria-pressed',+b.dataset.size===state.size)
  for(const b of document.querySelectorAll('[data-often]'))b.setAttribute('aria-pressed',b.dataset.often===state.often)
  $('voices').value=state.speechVolume
  $('current').textContent=state.speechVolume+'%'
  sprites.setLook(state)
  representative()
  layout()
  const who=live[0]||leader||'chief'
  $('sampleName').textContent=actors.get(who).name+' · 들어 보기'
  faces.preview(who)
  $('sample').disabled=!state.voice||!state.speechVolume
  $('pair').disabled=!live.length
  $('pair').textContent=live.length>1?'치비 대화 듣기':'치비에게 말 걸기'
  faces.update({...state,talker:leader})
  stock?.update(state)
  tailor.update({...state,talker:leader})
  air.update()
}
function change(patch){
  const key=Object.keys(patch).join()
  if(Object.entries(patch).every(([k,v])=>JSON.stringify(v)===JSON.stringify(state[k])))return
  const steady=['speechVolume','musicVolume','power','speed','shadow','ink','cells'].includes(key)
  if(!steady||historyKey!==key||Date.now()-lastChange>450){
    back.push({state:structuredClone(state),last:live.at(-1)})
    if(back.length>30)back.shift()
  }
  historyKey=key
  lastChange=Date.now()
  if(patch.cast)chosen=patch.cast.find(id=>!state.cast.includes(id))||patch.cast.at(-1)||''
  Object.assign(state,patch)
  sync()
  return save()
}
function controls(){
  function settings(open){
    if(open){
      radio.classList.remove('open')
      $('pocket').setAttribute('aria-expanded','false')
    }
    side.hidden=!open
    if(open)air.hush?.()
    else if(air.previewing?.())air.stop()
    $('settings').setAttribute('aria-expanded',open)
    layout()
    if(open)$('closeSide').focus({preventScroll:true})
    else $('settings').focus({preventScroll:true})
  }
  function pocket(open){
    radio.classList.toggle('open',open)
    $('pocket').setAttribute('aria-expanded',open)
    if(open&&document.activeElement===$('pocket')&&$('pocket').matches(':focus-visible'))$('song').focus({preventScroll:true})
  }
  $('settings').onclick=()=>{if(state.parts.boing&&state.move!=='off')play.bounce(3);settings(side.hidden)}
  $('closeSide').onclick=()=>settings(false)
  $('pocket').onclick=()=>pocket(!radio.classList.contains('open'))
  $('pocket').onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();pocket(true);$('song').focus({preventScroll:true})}}
  $('night').onclick=()=>change({night:!state.night})
  document.addEventListener('pointerdown',e=>{
    if(modal()&&document.querySelector('dialog[open]'))return
    if(office.inert&&!side.contains(e.target))settings(false)
    if(!radio.contains(e.target)&&!$('pocket').contains(e.target))pocket(false)
  },true)
  window.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||e.defaultPrevented||document.querySelector('dialog[open]'))return
    if(!side.hidden&&document.activeElement===$('find')&&$('find').value){
      e.preventDefault()
      $('find').value=''
      $('find').dispatchEvent(new Event('input'))
    }else if(!side.hidden)settings(false)
    else if(radio.classList.contains('open')){pocket(false);$('pocket').focus()}
    else air.stop()
  })
  for(const key of ['listen','voice','song'])$(key).onclick=()=>{
    if(key==='listen')report(state.listen?'사내방송을 껐어.':!state.voice||state.speechVolume===0?'말소리가 꺼져 있어. 방송은 자막으로 보여 줄게.':'사내방송을 켰어. 첫 방송을 시작할게.')
    if(key==='song'&&state.song&&state.musicVolume>0&&!air.running()){air.playMusic();return}
    if(key==='song'&&!state.song&&state.musicVolume===0)report('배경 음악 막대를 오른쪽으로 밀어 줘.')
    change({[key]:!state[key]})
  }
  const knob=$('voices')
  let thumb
  function volumeAt(x){
    const bounds=rect(knob)
    return Math.round(100*bound((x-bounds.left-7)/(bounds.width-14),0,1))
  }
  function drawVolume(n){knob.value=n;$('current').textContent=n+'%'}
  function release(cancel){
    if(!thumb)return
    const before=thumb
    thumb=undefined
    if(knob.hasPointerCapture(before.id))knob.releasePointerCapture(before.id)
    if(cancel)drawVolume(state.speechVolume)
    else change({speechVolume:+knob.value})
  }
  knob.oninput=()=>{if(!thumb)change({speechVolume:+knob.value})}
  knob.onpointerdown=e=>{
    if(e.pointerType==='mouse'||thumb||e.button!==0)return
    e.preventDefault()
    thumb={id:e.pointerId,x:e.clientX,y:e.clientY,horizontal:false}
    knob.setPointerCapture(e.pointerId)
  }
  knob.onpointermove=e=>{
    if(e.pointerId!==thumb?.id)return
    const dx=Math.abs(e.clientX-thumb.x),dy=Math.abs(e.clientY-thumb.y)
    if(!thumb.horizontal&&dy>6&&dy>dx){release(true);return}
    if(dx>6)thumb.horizontal=true
    if(thumb.horizontal)drawVolume(volumeAt(e.clientX))
  }
  knob.onpointerup=e=>{if(e.pointerId===thumb?.id){drawVolume(volumeAt(e.clientX));release(false)}}
  knob.onpointercancel=knob.onlostpointercapture=e=>{if(e.pointerId===thumb?.id)release(true)}
  window.addEventListener('blur',()=>release(true))
  let lastVoice=state.speechVolume
  $('voiceRange').onchange=e=>{
    const n=+e.target.value
    if(n&&n!==lastVoice)air.reply(n>lastVoice?'louder':'quieter')
    lastVoice=n
  }
  $('voiceRange').onpointerdown=()=>lastVoice=state.speechVolume
  for(const [id,key] of Object.entries({dial:'size',voiceRange:'speechVolume',songRange:'musicVolume'}))$(id).oninput=e=>change({[key]:+e.target.value})
  for(const [id,key] of Object.entries({show:'show',walk:'roam',banter:'banter',speak:'voice'}))$(id).onchange=e=>change({[key]:e.target.checked})
  for(const item of document.querySelectorAll('[data-at]'))item.onchange=()=>change({at:{...state.at,[item.dataset.at]:item.checked}})
  for(const b of $('sizes').children)b.onclick=()=>change({size:+b.dataset.size})
  for(const b of document.querySelectorAll('[data-often]'))b.onclick=()=>change({often:b.dataset.often})
  $('pair').onclick=()=>{settings(false);air.chat(true)}
  $('sample').onclick=()=>air.greet(live[0]||leader||'chief',1,'selector')
  $('undo').onclick=()=>{
    if(!back.length)return
    if(back.length===1)$('saveLook').focus({preventScroll:true})
    historyKey=''
    const undo=back.pop()
    if(undo.state.cast.join()!==state.cast.join())chosen=undo.last||''
    Object.assign(state,undo.state)
    sync()
    save()
  }
  $('find').onkeydown=e=>{
    if(e.key==='Escape'&&e.target.value){e.preventDefault();e.stopPropagation();e.target.value='';e.target.dispatchEvent(new Event('input'))}
  }
  $('find').oninput=e=>{
    const q=e.target.value.trim().replaceAll(' ','').toLowerCase()
    const matches=el=>el?.textContent.replaceAll(' ','').toLowerCase().includes(q)
    if(q&&matches($('tc-parts'))&&$('tc-parts').hidden)$('tailor').querySelector('[data-chibi-act=parts]')?.click()
    if(q&&matches($('where')))$('where').open=true
    const items=[...document.querySelectorAll('.options :is(label,summary,button,b,strong,legend,.row,.tc-row,.tc-art,.chibi-papers,.tc-slider,.tc-choice,.tc-ink)')]
    const item=q&&items.find(el=>el.getClientRects().length&&matches(el))
    if(item)item.scrollIntoView({block:'center'})
    else if(!q)side.querySelector('.options').scrollTop=0
    $('empty').hidden=!q||!!item
    if(q&&!item)$('empty').scrollIntoView({block:'nearest'})
  }
  $('saveLook').onclick=()=>{
    $('title').value='로비 '+(themes.length+1)
    $('album').returnValue='cancel'
    $('album').showModal()
    $('title').select()
  }
  function renderThemes(){
    const bar=$('themes')
    bar.replaceChildren()
    if(!themes.length)return
    const head=document.createElement('b')
    head.textContent='저장한 테마'
    bar.append(head)
    for(const theme of themes){
      if(!theme?.state||typeof theme.name!=='string')continue
      const row=document.createElement('div'),b=document.createElement('button'),more=document.createElement('button')
      row.className='saved-row'
      b.textContent=theme.name
      b.onclick=()=>{if(change(structuredClone(theme.state))!==false)report('테마를 입혔어.')}
      more.setAttribute('aria-label',theme.name+' 정리')
      more.textContent='···'
      more.onclick=()=>{
        if(row.nextElementSibling?.classList.contains('remove-theme')){row.nextElementSibling.remove();return}
        const ask=document.createElement('div'),name=document.createElement('span')
        ask.className='remove-theme'
        name.textContent='이 테마만 목록에서 지울까?'
        const cancel=document.createElement('button'),drop=document.createElement('button')
        cancel.textContent='취소'
        drop.textContent='지우기'
        cancel.onclick=()=>{ask.remove();more.focus()}
        drop.onclick=()=>{
          try{
            const now=previous(), stamp=JSON.stringify(theme),at=now.themes.findIndex(item=>JSON.stringify(item)===stamp)
            if(at<0){report('다른 창에서 바뀌었어. 다시 확인해 줘.');return}
            now.themes.splice(at,1)
            localStorage.setItem(model,JSON.stringify(now))
            themes=now.themes
            renderThemes()
            $('saveLook').focus()
          }catch{report('테마 목록을 바꾸지 못했어.')}
        }
        ask.append(name,drop,cancel)
        row.after(ask)
        cancel.focus()
      }
      row.append(b,more)
      bar.append(row)
    }
  }
  $('cancelTheme').onclick=()=>$('album').close('cancel')
  $('album').querySelector('form').onsubmit=e=>{
    e.preventDefault()
    if(!$('album').open||e.isComposing)return
    const name=$('title').value.trim()||'로비 '+(themes.length+1)
    const kept=save({name,state:structuredClone(state)})
    $('album').close(kept?'save':'cancel')
    if(kept)$('themes').scrollIntoView({block:'end'})
  }
  refreshThemes=renderThemes
  window.addEventListener('storage',e=>{
    if(e.key!==model)return
    try{
      const next=previous()
      if(JSON.stringify(next.themes)!==JSON.stringify(themes)){
        themes=next.themes
        renderThemes()
      }
    }catch{}
  })
  renderThemes()
  window.addEventListener('click',e=>{
    const b=e.target.closest('button')
    if(b&&!b.disabled&&!b.matches('#badge,.play-actor,#voice,#next,#listen'))air.fx('click')
  },true)
}
async function main(){
  mountLedger($('ledger'))
  receiver=mountReceiver(radio)
  clock()
  setInterval(clock,10000)
  const [s,index]=await Promise.all([createSprites(),fetch('./voice/index.json',{credentials:'omit',mode:'same-origin'}).then(r=>r.json())])
  sprites=s
  team=createTeam(sprites.actors)
  actors=new Map(sprites.actors.map((person,i)=>[person.id,{...person,role:roles[i]}]))
  load()
  play=createPlay({canvas:$('play'),sprites,onEvent:e=>air?.react(e)})
  air=openAir({index,state,actors,draw,crew:()=>live,play,receiver,report,modal,speechPose:(id,pic)=>sprites.speechPose?.(id,pic)||pic,choiceMouth:(id,level,speaking)=>faces?.speak(id,level,speaking)})
  faces=mountFaces({top:$('faces'),roster:$('roster'),sprites,change,greet:air.greet,stop:air.stop,caption:air.voiceText})
  tailor=mountTailor($('tailor'),{sprites,change,reset:()=>change(structuredClone(first))})
  stock=mountStock($('stock'),index)
  attachReel($('badge'),{onTurn:()=>{const turned=$('badge').classList.toggle('turned');$('badge').setAttribute('aria-label',turned?'보관함 예시 · 대화 1, 인물 카드 0, 월드인포 0 · 앞면 보기':'사원증 뒷면 보기')},onSound:air.fx,onReturn:()=>air.reply('reel')})
  controls()
  sync()
  const ob=new ResizeObserver(layout)
  ob.observe(stage)
  ob.observe(radio)
  const list=side.querySelector('.options')
  let checkFocus
  const position=new ResizeObserver(()=>{
    cancelAnimationFrame(checkFocus)
    const active=document.activeElement
    if(!list.contains(active)||side.hidden)return
    checkFocus=requestAnimationFrame(()=>{
      if(active!==document.activeElement||!active.getClientRects().length||side.hidden)return
      const b=rect(active),area=rect(list)
      if(b.top<area.top||b.bottom>area.bottom)active.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'})
    })
  })
  position.observe(list)
  window.addEventListener('resize',layout)
  window.addEventListener('pageshow',layout)
  document.documentElement.dataset.ready='yes'
}
main().catch(e=>{console.error(e);report('로비를 다 못 열었어. 다시 불러와 줘.')})
