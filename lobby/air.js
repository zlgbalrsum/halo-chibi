import {createProgram} from './program.js'
import {createSound} from './sound.js'
import {createTune} from './tune.js'
import {createFX} from './fx.js'

const $=id=>document.getElementById(id)
const pick=n=>Math.floor(Math.random()*n)+1
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n))
const greetKey=(id,n)=>'starter/hello.'+id+'/'+n
const delay=ms=>new Promise(ok=>setTimeout(ok,ms))

export function openAir({index,state,actors,draw,crew,play,receiver,report,modal}){
  const sound=createSound(index),program=createProgram(index),fx=createFX(),tune=createTune()
  let seq=0,kind='',speaker='',frame=0,radioDue=0,chatDue=0,wake=false
  let musicAttempt=0,prev,cache='',touched=0
  const greetings=new Set(), recent=new Map()
  let lastBack=0, goneAt=0, introDue=0, lastVisit=0, introKey='', introDays=0
  const stamps='halo-lobby-visits-v1'
  function remember(){
    try{localStorage.setItem(stamps,JSON.stringify({visit:Date.now(),hello:lastVisit}))}catch{}
  }
  function enter(){
    const now=Date.now()
    let saved
    try{saved=JSON.parse(localStorage.getItem(stamps)||'null')}catch{}
    lastVisit=Number(saved?.hello)||0
    introDays=saved?.visit?Math.max(0,(now-saved.visit)/86400000):0
    introKey=introDays>=3?'away':now-lastVisit>=14400000?'arrive':''
    remember()
  }
  enter()
  const audible=()=>state.voice&&state.speechVolume>0
  function refresh(){
    receiver.update({...state,playing:kind==='radio'})
  }
  function awaken(automatic){
    sound.unlock(automatic).then(ok=>{
      if(ok&&!wake){
        wake=true
        if(!radioDue)radioDue=Date.now()+12000
        chatDue=Date.now()+26000
        if(introKey)introDue=Date.now()+1500
      }
    })
  }
  function arm(e){
    if(document.hidden)return
    fx.unlock()
    awaken(false)
    if(state.song&&!tune.failed()&&state.musicVolume>0&&!tune.running()&&!e?.target?.closest?.('#song')&&navigator.userActivation?.isActive!==false)music(true,true)
  }
  for(const name of ['pointerdown','pointerup','click','keydown'])window.addEventListener(name,arm,true)
  function voiceText(id,n=1){return index.clips[greetKey(id,n)]?.text||''}
  function clean(){
    delete $('office').dataset.saying
    sound.stop()
    tune.duck(false)
    if(speaker)play.mouth(speaker,0)
    if(kind==='radio')for(const who of crew())play.react(who,null)
    speaker=''
    cancelAnimationFrame(frame)
    $('broadcast').hidden=$('bubble').hidden=true
    kind=''
    refresh()
  }
  function stop(){++seq;clean()}
  function track(id){
    const el=$('bubble'), pos=play.point(id)
    if(el.hidden||!pos)return
    const room=$('office'),w=el.offsetWidth,h=el.offsetHeight
    const x=clamp(pos.x-w/2,7,room.clientWidth-w-7)
    const top=pos.top-h-14
    const below=top<6
    el.style.left=x+'px'
    el.style.top=clamp(below?pos.y+12:top,6,room.clientHeight-h-8)+'px'
    el.classList.toggle('below',below)
    el.style.setProperty('--tip',clamp(pos.x-x-5,11,w-22)+'px')
    frame=requestAnimationFrame(()=>track(id))
  }
  function show(line,from){
    const id=line.who, name=actors.get(id)?.name||''
    if(!line.text||from==='selector')return
    if(from==='radio'){
      $('guest').hidden=!state.at.listen||!state.show
      if(!$('guest').hidden)draw($('guest'),id)
      $('airName').textContent='사내방송  ·  '+name
      $('airLine').textContent=line.text
      $('broadcast').hidden=false
      return
    }
    if(!play.point(id))return
    $('speaker').textContent=name
    $('line').textContent=line.in?'('+line.text+')':line.text
    $('bubble').hidden=false
    track(id)
  }
  async function start(lines,from='talk'){
    if(document.hidden||!lines?.length)return
    stop()
    const token=seq
    kind=from
    refresh()
    const keys=lines.map(line=>line.key).filter(Boolean)
    if(audible()&&keys.length)sound.prepare(keys)
    for(const line of lines){
      if(seq!==token||document.hidden)return
      speaker=line.who
      const id=speaker,clip=index.clips[line.key]
      let length=clip?clip.duration*1000:clamp((line.text?.length||0)*108,1400,5400)
      if(from==='radio')for(const who of crew())play.react(who,who===id?'announce':'listen',length+700)
      if(from!=='radio'&&from!=='selector'&&line.text&&crew().includes(id)){
        play.react(id,line.pic||'hello',length+380)
      }
      show(line,from)
      let result
      if(audible()&&line.key){
        tune.duck(true)
        let last=0
        result=await sound.play(line.key,{
          onStart(){if(token===seq){$('office').dataset.saying=id}},
          onMeter(v){
            if(seq!==token)return
            if(from!=='selector'&&state.parts.talk)play.mouth(id,v)
            if(from==='radio'&&!$('guest').hidden){
              if(performance.now()-last>40){draw($('guest'),id,v);last=performance.now()}
            }
          }
        })
        if(seq!==token)return
        delete $('office').dataset.saying
        if(result==='blocked'||result==='missing'){
          if(result==='blocked')wake=false
          report(result==='blocked'?'소리를 들으려면 한 번 더 눌러 줘.':'소리를 못 받았어. 잠깐 뒤에 다시 눌러 줘.')
        }
      }
      if(seq!==token)return
      if(result==='stopped'){stop();return}
      if(result!=='done'&&line.text)await delay(length)
      if(seq!==token)return
      play.mouth(id,0)
      if(line.text)await delay(from==='radio'?420:300)
      if(seq!==token)return
      cancelAnimationFrame(frame)
      $('bubble').hidden=true
    }
    if(seq===token)clean()
  }
  function greet(id,n=1,mode='selector'){
    const key=greetKey(id,n)
    if(!index.clips[key])return
    return start([{key,who:id,text:voiceText(id,n),pic:'hello'}],mode)
  }
  function radio(){
    const next=program.bulletin()
    if(!next)return
    radioDue=Date.now()+300000+pick(300000)
    return start(next.lines,'radio')
  }
  function preview(){
    if(kind==='radio')return stop()
    if(!audible())report('치비 말소리가 꺼져 있어. 지금은 자막으로 보여 줄게.')
    radio()
  }
  function chat(manual){
    const ids=crew()
    const row=program.chat(ids,manual?'pair':'auto')||(manual&&program.chat(ids,'tap',ids[0]))
    if(!row){
      if(manual&&ids.length)greet(ids[0],1,'greet')
      return
    }
    start(row.lines)
  }
  function react({id,other,kind:event}){
    if(event==='land'||event==='hop')fx.play(event)
    if(kind==='radio'||document.hidden||$('office').inert||document.querySelector('dialog[open]'))return
    const now=Date.now()
    if(event==='tap'&&!greetings.has(id)){
      greetings.add(id)
      greet(id,1,'greet')
      return
    }
    if(event==='tap'&&!state.banter)return greet(id,1,'greet')
    if(event==='sleep'&&(kind||!state.banter))return
    if(event==='hop'&&now-touched<170)return
    if(event==='let'&&kind==='gesture')return
    if((event==='perch'||event==='land')&&kind==='gesture'&&now-touched<1400)return
    touched=now
    const action=event==='perch'?'carry':event
    const row=state.banter&&program.chat(crew(),action,event==='bump'?other:id,event==='bump'?id:other)
    if(row)return start(row.lines,event==='tap'?'talk':'gesture')
    const key=({tap:'press',lift:'lift',let:'fall',shake:'shake',land:'put',perch:'wow',hop:'hop',bump:'surprise',sleep:'sleepy'})[event]
    if(key&&!kind)return start([{who:id,key:key+'/'+id+'/'+pick(3)}],'fx')
  }
  function reply(action){
    const now=Date.now()
    if(!wake||kind||!crew().length||!state.banter||document.hidden||modal()||!audible())return false
    const category=action==='louder'?'quieter':action
    if(now-(recent.get(category)||0)<16000)return false
    const row=program.chat(crew(),action,undefined,undefined,introDays)
    if(!row)return false
    recent.set(category,now)
    start(row.lines,'talk')
    return true
  }
  function effect(name){
    fx.play(name)
    if(name==='release')reply('reel')
  }
  async function music(on,automatic=false){
    const ticket=++musicAttempt
    const ok=await tune.enable(on,state.musicVolume/100)
    if(ticket!==musicAttempt)return
    if(on&&ok&&!wake&&audible())awaken(true)
    if(!ok&&state.song&&!automatic)report('음악 단추를 한 번 더 눌러 줘.')
  }
  function update(){
    const volume=audible()?state.speechVolume/100:0
    sound.volume(volume)
    fx.volume(state.voice?volume*.4:0)
    tune.volume(state.musicVolume/100)
    if(!prev&&state.song&&state.musicVolume>0)music(true,true)
    if(prev){
      if(state.often!==prev.often||state.banter!==prev.banter)chatDue=Date.now()+15000
      if((!state.voice&&prev.voice)||(!state.speechVolume&&prev.speechVolume))stop()
      if(!state.banter&&kind==='talk')stop()
      if(state.listen!==prev.listen){
        if(state.listen&&!document.hidden)radio()
        else if(kind==='radio')stop()
      }
      if(state.song!==prev.song||state.song&&(!state.musicVolume||!prev.musicVolume))music(state.song&&state.musicVolume>0)
      if((state.show!==prev.show||state.roam!==prev.roam||state.cast!==prev.cast)&&kind!=='radio')stop()
    }
    prev={...state}
    refresh()
    const next=crew().join(',')
    if(next!==cache&&volume){cache=next;sound.prepare(crew().map(id=>greetKey(id,1)))}
  }
  function tick(){
    const now=Date.now()
    if(!wake||document.hidden||modal()||!audible())return
    if(state.listen&&now>=radioDue&&kind!=='radio'){
      if(!kind||now-radioDue>12000)radio()
      return
    }
    if(introKey&&introDue&&now>=introDue){
      const first=introKey
      introKey=''
      if(!kind&&(reply(first)||(first==='away'&&reply('arrive')))){lastVisit=now;remember();return}
    }
    if(now>=chatDue&&!kind&&state.banter&&crew().length&&state.show&&state.roam){
      chatDue=now+({low:130,mid:65,high:23}[state.often]||65)*1000+pick(12000)
      chat(false)
    }
  }
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){goneAt=Date.now();remember();stop();return}
    const now=Date.now()
    if(goneAt&&now-goneAt>=300000&&now-lastBack>1800000&&reply('back'))lastBack=now
    goneAt=0
    tick()
  })
  window.addEventListener('pagehide',stop)
  setInterval(tick,1000)
  $('next').onclick=preview
  $('broadcast').onclick=stop
  return {greet,stop,react,update,voiceText,chat,fx:effect,arm,reply,running:tune.running,playMusic:()=>music(true)}
}
