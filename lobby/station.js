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
const lineup=['elder','audit','chief','minister','secretary']
const first={...lookDefaults,guide:'turns',plain:false,press:'same',cast:lineup,
  show:true,roam:true,banter:true,often:'mid',size:2,at:{tip:true,listen:true,empty:true,answer:true},
  voice:true,song:true,listen:true,musicVolume:50,speechVolume:50,night:false}
const model='halo-lobby-v1'
const back=[]
let rotation=0, chosen=''
const guides=['chief','minister','elder','desk','guard','secretary','feed','review','audit','tech']
let themes=[],historyKey='',lastChange=0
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
function save(){
  try{localStorage.setItem(model,JSON.stringify({state,themes,chosen}))}
  catch{report('브라우저 저장 공간이 부족해. 이 창에서만 유지할게.')}
}
function load(){
  try{
    const data=JSON.parse(localStorage.getItem(model)||'null')
    if(!data?.state)return
    if(actors.has(data.chosen))chosen=data.chosen
    for(const [key,d] of Object.entries(first)){
      const v=data.state[key]
      if(key==='cast'){
        if(Array.isArray(v))state.cast=[...new Set(v.filter(x=>actors.has(x)))]
      }else if(key==='ink')state.ink=/^#[a-f0-9]{6}$/i.test(v)?v:null
      else if(typeof d==='object'&&v&&typeof v==='object'){
        for(const k of Object.keys(d))if(typeof v[k]===typeof d[k])state[key][k]=v[k]
      }else if(typeof d===typeof v)state[key]=v
    }
    if(Array.isArray(data.themes))themes=data.themes.filter(x=>x?.state&&typeof x.name==='string').slice(-12)
  }catch{report('저장한 모양을 못 읽어서 처음 값으로 열었어.')}
}
function draw(c,id,mouth=0){
  if(!actors.has(id))return
  const ctx=c.getContext('2d')
  ctx.clearRect(0,0,c.width,c.height)
  sprites.draw(ctx,{id,x:c.width/2,y:c.height*.96,size:c.height*.84,pose:'announce',frame:0,time:performance.now(),mouth,reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches})
}
function representative(){
  leader=actors.has(state.guide)?state.guide:state.guide==='turns'?guides[rotation%10]:'chief'
}
function layout(){
  if(!play)return
  const box=rect(stage),width=box.width,height=box.height,mobile=phone()
  office.inert=narrow()&&!side.hidden
  const foot=rect($('floor')).top-box.top
  const steps=mobile?[...document.querySelectorAll('nav button')].map(b=>{
    const s=rect(b)
    return {x:s.left-box.left,y:s.top-box.top,width:s.width,height:s.height}
  }):[]
  const a=rect(radio),b=rect($('badge'))
  const reserved=mobile?0:Math.max(0,box.right-a.left)
  const cap=Math.max(44,Math.min(.28*width,.125*height,97))
  const size=Math.max(44,([Math.min(57,Math.max(44,cap-20)),Math.min(77,Math.max(44,cap-10)),cap][state.size]||cap)*.86)
  const l=!mobile&&a.y-b.bottom>size+10
  const shelf=mobile?null:{x:a.x-box.x,y:a.y-box.y,width:a.width,height:a.height,blocked:!l}
  const max=Math.max(1,Math.min(mobile?4:6,Math.floor((width-reserved-12)/(size*1.36))))
  const pool=state.cast.length?state.cast:state.guide==='none'?[]:[leader]
  const next=state.show&&state.roam?pool.slice(0,max):[]
  if(next.length&&chosen&&pool.includes(chosen)&&!next.includes(chosen))next[next.length-1]=chosen
  const change=next.join()!==live.join()
  if(change){
    live=next
    if(play&&live.length===0)air?.stop()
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
  const who=live[0]||leader
  $('sample').textContent=actors.get(who).name+' · 들어 보기'
  $('sample').disabled=!state.voice||!state.speechVolume
  $('pair').disabled=!live.length
  faces.update({...state,talker:leader})
  stock?.update(state)
  tailor.update(state)
  air.update()
}
function change(patch){
  const key=Object.keys(patch).join()
  if(Object.entries(patch).every(([k,v])=>JSON.stringify(v)===JSON.stringify(state[k])))return
  if(historyKey!==key||Date.now()-lastChange>450||Object.keys(patch).length>1||typeof Object.values(patch)[0]==='boolean'){
    back.push(structuredClone(state))
    if(back.length>30)back.shift()
  }
  historyKey=key
  lastChange=Date.now()
  if(patch.cast)chosen=patch.cast.find(id=>!state.cast.includes(id))||''
  Object.assign(state,patch)
  sync()
  save()
}
function controls(){
  function settings(open){
    if(open){
      if(state.guide==='turns'){
        rotation=(rotation+1)%guides.length
        representative();faces.update({...state,talker:leader})
      }
      radio.classList.remove('open')
      $('pocket').setAttribute('aria-expanded','false')
    }
    side.hidden=!open
    $('settings').setAttribute('aria-expanded',open)
    layout()
    if(open)$('closeSide').focus({preventScroll:true})
    else $('settings').focus({preventScroll:true})
  }
  function pocket(open){
    radio.classList.toggle('open',open)
    $('pocket').setAttribute('aria-expanded',open)
  }
  $('settings').onclick=()=>{if(state.parts.boing&&state.move!=='off')play.bounce(3);settings(side.hidden)}
  $('closeSide').onclick=()=>settings(false)
  $('pocket').onclick=()=>pocket(!radio.classList.contains('open'))
  $('night').onclick=()=>change({night:!state.night})
  document.addEventListener('pointerdown',e=>{
    if(modal()&&document.querySelector('dialog[open]'))return
    if(office.inert&&!side.contains(e.target))settings(false)
    if(!radio.contains(e.target)&&!$('pocket').contains(e.target))pocket(false)
  },true)
  window.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||e.defaultPrevented||document.querySelector('dialog[open]'))return
    if(!side.hidden)settings(false)
    else if(radio.classList.contains('open')){pocket(false);$('pocket').focus()}
    else air.stop()
  })
  for(const key of ['listen','voice','song'])$(key).onclick=()=>{
    if(key==='listen')report(state.listen?'사내방송을 껐어.':!state.voice||state.speechVolume===0?'말소리가 꺼져 있어. 방송은 자막으로 보여 줄게.':'사내방송을 켰어. 첫 방송을 시작할게.')
    if(key==='song'&&state.song&&state.musicVolume>0&&!air.running()){air.playMusic();return}
    if(key==='song'&&!state.song&&state.musicVolume===0)report('배경 음악 막대를 오른쪽으로 밀어 줘.')
    change({[key]:!state[key]})
  }
  let lastVoice=state.speechVolume
  $('voiceRange').onchange=e=>{
    const n=+e.target.value
    if(n&&n!==lastVoice)air.reply(n>lastVoice?'louder':'quieter')
    lastVoice=n
  }
  $('voiceRange').onpointerdown=()=>lastVoice=state.speechVolume
  for(const [id,key] of Object.entries({dial:'size',voiceRange:'speechVolume',songRange:'musicVolume',voices:'speechVolume'}))$(id).oninput=e=>change({[key]:+e.target.value})
  for(const [id,key] of Object.entries({show:'show',walk:'roam',banter:'banter',speak:'voice'}))$(id).onchange=e=>change({[key]:e.target.checked})
  for(const item of document.querySelectorAll('[data-at]'))item.onchange=()=>change({at:{...state.at,[item.dataset.at]:item.checked}})
  for(const b of $('sizes').children)b.onclick=()=>change({size:+b.dataset.size})
  for(const b of document.querySelectorAll('[data-often]'))b.onclick=()=>change({often:b.dataset.often})
  $('pair').onclick=()=>{settings(false);air.chat(true)}
  $('sample').onclick=()=>air.greet(live[0]||leader,1,'selector')
  $('undo').onclick=()=>{
    if(!back.length)return
    historyKey=''
    Object.assign(state,back.pop())
    sync()
    save()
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
      const b=document.createElement('button')
      b.textContent=theme.name
      b.onclick=()=>{change(structuredClone(theme.state));report('테마를 입혔어.')}
      bar.append(b)
    }
  }
  $('album').onclose=()=>{
    if($('album').returnValue!=='save')return
    const name=$('title').value.trim()||'로비 '+(themes.length+1)
    if(themes.length>=12){report('이 브라우저에 테마를 12개까지 저장할 수 있어.');return}
    themes.push({name,state:structuredClone(state)})
    save()
    renderThemes()
    $('themes').scrollIntoView({block:'end'})
  }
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
  actors=new Map(sprites.actors.map((person,i)=>[person.id,{...person,role:roles[i]}]))
  load()
  play=createPlay({canvas:$('play'),sprites,onEvent:e=>air?.react(e)})
  air=openAir({index,state,actors,draw,crew:()=>live,play,receiver,report,modal})
  faces=mountFaces({top:$('faces'),roster:$('roster'),sprites,change,greet:air.greet,stop:air.stop,caption:air.voiceText})
  tailor=mountTailor($('tailor'),{sprites,change,reset:()=>change(structuredClone(first))})
  stock=mountStock($('stock'),index)
  attachReel($('badge'),{onTurn:()=>{const turned=$('badge').classList.toggle('turned');$('badge').setAttribute('aria-label',turned?'보관함 예시 · 대화 1, 인물 카드 0, 월드인포 0 · 앞면 보기':'사원증 뒷면 보기')},onSound:air.fx})
  controls()
  sync()
  const ob=new ResizeObserver(layout)
  ob.observe(stage)
  ob.observe(radio)
  window.addEventListener('resize',layout)
  window.addEventListener('pageshow',layout)
  document.documentElement.dataset.ready='yes'
}
main().catch(e=>{console.error(e);report('로비를 다 못 열었어. 다시 불러와 줘.')})
