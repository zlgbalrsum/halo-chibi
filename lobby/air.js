import {actLine} from './acting.js'
import {createProgram} from './program.js'
import {createSound} from './sound.js'
import {createTune} from './tune.js'
import {createFX} from './fx.js'

const $=id=>document.getElementById(id)
const pick=n=>Math.floor(Math.random()*n)+1
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n))
const greetKey=(id,n)=>'starter/hello.'+id+'/'+n
const delay=ms=>new Promise(ok=>setTimeout(ok,ms))

export function openAir({index,state,actors,draw,crew,play,receiver,report,modal,choiceMouth,speechPose}){
  const sound=createSound(index),fx=createFX(),tune=createTune()
  let program=createProgram(index)
  function connect(data){
    // 기존 스피커와 입력 처리는 그대로 두고, 처음 비어 있던 목록만 채워.
    if(index.radio||!data?.clips||!Array.isArray(data.radio)||!Array.isArray(data.talks))return false
    program=createProgram(data)
    index.clips=data.clips
    index.radio=data.radio
    const now=Date.now()
    if(radioDue&&radioDue<=now)radioDue=now+12000
    if(introKey&&introDue<=now)introDue=now+3000
    if(chatDue<=now)planChat()
    return true
  }
  let seq=0,kind='',speaker='',frame=0,radioDue=0,chatDue=0,wake=false,lips=false
  let musicAttempt=0,prev,cache='',touched=0,interacted=false
  let members=[], exclusive=false, advance, finishAct, gathering, lastTouch=Date.now(), quietDue=Date.now()+180000
  const reduce=matchMedia('(prefers-reduced-motion: reduce)')
  const greetings=new Set(), recent=new Map()
  let lastBack=0, goneAt=0, introDue=0, lastVisit=0, introKey='', introDays=0, introducing=''
  const stamps='halo-lobby-visits-v1'
  function visits(){
    try{return JSON.parse(localStorage.getItem(stamps)||'null')}catch{}
  }
  function remember(){
    const other=visits()?.hello
    if(other>lastVisit&&other<=Date.now())lastVisit=other
    try{localStorage.setItem(stamps,JSON.stringify({visit:Date.now(),hello:lastVisit}))}catch{}
  }
  function enter(){
    const now=Date.now()
    const saved=visits()
    lastVisit=saved?.hello<=now?Number(saved.hello):0
    introDays=saved?.visit?Math.max(0,(now-saved.visit)/86400000):0
    introKey=introDays>=3?'away':now-lastVisit>=14400000?'arrive':''
    remember()
  }
  enter()
  const audible=()=>state.voice&&state.speechVolume>0
  const moving=()=>!reduce.matches&&state.move!=='off'&&state.parts.talk
  function refresh(){
    receiver.update({...state,playing:kind==='radio'})
    if(!index.radio){
      $('next').textContent='다시 받기'
      $('next').title='목소리 목록 다시 받기'
    }
  }
  function awaken(automatic){
    sound.unlock(automatic).then(ok=>{
      if(ok&&!wake){
        wake=true
        if(!radioDue)radioDue=Date.now()+12000
        chatDue=Date.now()+26000
        if(introKey)introDue=Date.now()+3000
      }
    })
  }
  function arm(e){
    if(document.hidden)return
    interacted=true
    lastTouch=Date.now()
    fx.unlock()
    if(!radioDue)radioDue=Date.now()+12000
    awaken(false)
    if(state.song&&!tune.failed()&&state.musicVolume>0&&!tune.running()&&!e?.target?.closest?.('#song')&&navigator.userActivation?.isActive!==false)music(true,true)
  }
  for(const name of ['pointerdown','pointerup','click','keydown'])window.addEventListener(name,arm,true)
  function voiceText(id,n=1){return index.clips[greetKey(id,n)]?.text||''}
  function guest(first=false){
    const canvas=$('guest'),hidden=canvas.hidden
    canvas.hidden=!state.at.listen||!state.show
    if(!canvas.hidden&&(first||hidden))draw(canvas,speaker)
  }
  function closeMouth(){
    if(!lips)return
    lips=false
    if(kind==='selector')choiceMouth(speaker,0,false)
    else play.mouth(speaker,0,false)
    if(kind==='radio'&&!$('guest').hidden&&!$('broadcast').hidden)draw($('guest'),speaker,0,false)
  }
  function clean(){
    advance?.();advance=null
    finishAct?.();finishAct=null
    gathering?.();gathering=null
    play.rest?.()
    delete $('office').dataset.saying
    sound.stop()
    tune.duck(false)
    closeMouth()
    if(kind==='radio')for(const who of crew())play.react(who,null)
    speaker=''
    cancelAnimationFrame(frame)
    $('broadcast').hidden=$('bubble').hidden=true
    kind=''
    introducing=''
    members=[];exclusive=false
    refresh()
  }
  function stop(){++seq;clean()}
  // 작은 화면에서 소리 창이 말풍선을 가려. 중간에 가린 인사는 닫은 뒤 다시 시작해.
  function covered(){
    const room=$('office')
    return $('receiver').classList.contains('open')&&room.clientWidth<706&&room.clientHeight<600
  }
  function deferCovered(){
    if(!covered()||!['talk','greet','gesture'].includes(kind))return false
    if(introducing){introKey=introducing;recent.delete(introducing)}
    stop()
    return true
  }
  function pocketClosed(){
    const rc=$('receiver')
    if(!rc.classList.contains('open'))return
    rc.classList.remove('open')
    $('pocket').setAttribute('aria-expanded','false')
    if(rc.contains(document.activeElement))$('pocket').focus({preventScroll:true})
  }
  function track(id){
    const el=$('bubble'), pos=play.point(id)
    if(el.hidden||deferCovered())return
    if(!pos){stop();return}
    const room=$('office'),w=el.offsetWidth,h=el.offsetHeight
    if(!h||!w){frame=requestAnimationFrame(()=>track(id));return}
    const top=pos.top-h-14
    let below=top<6
    let y=clamp(below?pos.y+12:top,6,room.clientHeight-h-8)
    let x=clamp(pos.x-w/2,7,room.clientWidth-w-7)
    const cut=room.getBoundingClientRect(),obstacle=$('receiver').getBoundingClientRect()
    const edge=obstacle.left-cut.left, upper=obstacle.top-cut.top
    if(obstacle.width&&y+h>upper-5&&y<upper+obstacle.height&&x+w>edge-8){
      if(edge>w+15)x=edge-8-w
      else if(upper-h>=12){y=upper-h-10;below=false}
    }
    el.style.left=x+'px'
    const nav=document.querySelector('nav').getBoundingClientRect()
    if(nav.width>nav.height&&y+h>nav.top-cut.top-12)y=Math.max(8,nav.top-cut.top-h-14)
    el.style.top=y+'px'
    el.classList.toggle('below',below)
    el.style.setProperty('--tip',clamp(pos.x-x-5,11,w-22)+'px')
    frame=requestAnimationFrame(()=>track(id))
  }
  function show(line,from){
    const id=line.who, name=actors.get(id)?.name||''
    if(!line.text||from==='selector'||from==='release')return
    if(from==='radio'){
      if($('office').clientHeight<600)pocketClosed()
      guest(true)
      $('airName').textContent='사내방송  ·  '+name
      $('airLine').textContent=line.text
      $('broadcast').scrollTop=0
      $('broadcast').hidden=false
      return
    }
    if(!play.point(id)){stop();return}
    $('speaker').textContent=name
    const msg=line.in?'('+line.text+')':line.text
    $('line').textContent=msg
    $('line').scrollTop=0
    $('bubble').setAttribute('aria-label',name+' · '+msg+' · 다음')
    $('bubble').toggleAttribute('data-inner',!!line.in)
    $('bubble').hidden=false
    track(id)
  }
  async function start(row,from='talk'){
    const {lines}=row
    if(document.hidden||!lines?.length)return
    stop()
    const token=seq
    kind=from
    if(row.kind==='arrive'||row.kind==='away')introducing=row.kind
    refresh()
    // 첫 조작 전 소리가 막힌 브라우저에서는 인사부터 자막으로 보여 줘.
    const aloud=audible()&&(wake||interacted)
    const keys=lines.map(line=>line.key).filter(Boolean)
    if(aloud&&keys.length)sound.prepare(keys)
    const ids=[...new Set(lines.map(x=>x.who))]
    members=ids;exclusive=!!row.when?.only
    if(from==='talk'&&ids.length>1&&play.gather&&state.move!=='off'){
      await new Promise(resolve=>{
        const guard=setTimeout(stop,3200)
        gathering=()=>{clearTimeout(guard);resolve()}
        if(!play.gather(ids,lines[0]?.act==='near'?lines[0].who:undefined,gathering))gathering()
      })
      if(seq!==token)return
      gathering?.();gathering=null
    }
    let warned=false
    for(const line of lines){
      if(seq!==token||deferCovered())return
      if(document.hidden){stop();return}
      let skip=false
      const next=new Promise(done=>{advance=()=>{skip=true;done()}})
      speaker=line.who
      const id=speaker,clip=index.clips[line.key]
      const length=clip?clip.duration*1000:clamp((line.text?.length||0)*108,1400,5400)
      function pose(){
        if(from==='radio')for(const who of crew())play.react(who,who===id?'announce':'listen',length+700)
        if(from==='radio'||from==='selector'||!line.text||!crew().includes(id))return
        const pic=line.pic||(from==='greet'?'hello':null)
        if(pic)play.react(id,clip&&aloud&&moving()?speechPose(id,pic):pic,length+380)
        if(play.act&&(from==='talk'||from==='gesture'&&ids.length>1))finishAct=actLine(play,line,ids,lines)
      }
      let shown=false
      const display=()=>{if(!shown&&seq===token&&!skip){show(line,from);shown=true}}
      let result
      if(aloud&&line.key){
        let last=0, reveal
        // 느린 연결에서도 자막을 먼저 읽고 넘길 수 있게 해.
        const waiting=setTimeout(()=>{
          if(seq!==token||skip||shown)return
          if(from==='selector')report('인사 소리를 불러오고 있어.')
          else display()
        },1500)
        result=await sound.play(line.key,{
          onStart(seconds){
            if(token!==seq||skip)return
            const early=shown
            display()
            if(token!==seq)return
            pose()
            tune.duck(true)
            $('office').dataset.saying=id
            if(from!=='selector'&&moving()){lips=true;play.mouth(id,0,true)}
            if(!early&&!$('bubble').hidden&&!reduce.matches&&state.move!=='off'&&line.text&&!line.in){
              const read=document.createTextNode(''),wait=document.createElement('span')
              wait.className='unread'
              $('line').replaceChildren(read,wait)
              const letters=Array.from(line.text)
              reveal=(elapsed=0)=>{
                const cut=clamp(Math.ceil(letters.length*elapsed/seconds),1,letters.length)
                if(read.length===cut)return
                read.nodeValue=letters.slice(0,cut).join('')
                wait.textContent=letters.slice(cut).join('')
              }
              reveal()
            }
          },
          onMeter(v,speaking,elapsed){
            if(seq!==token||skip)return
            if(!speaking){closeMouth();return}
            if(reveal&&(reduce.matches||state.move==='off')){reveal=null;$('line').textContent=line.text}
            reveal?.(elapsed)
            if(!moving())return
            lips=true
            if(from==='selector')choiceMouth(id,v,speaking)
            else play.mouth(id,v,speaking)
            if(from==='radio'&&!$('guest').hidden&&performance.now()-last>30){draw($('guest'),id,v,speaking);last=performance.now()}
          }
        })
        clearTimeout(waiting)
        if(seq!==token)return
        tune.duck(false)
        if(reveal)$('line').textContent=line.text
        delete $('office').dataset.saying
        if(result==='blocked'||result==='missing'){
          if(result==='blocked')wake=interacted=false // 다시 누를 때까지는 자막만 보여 줘.
          if(!warned)report(result==='blocked'?'소리를 들으려면 한 번 더 눌러 줘.':'소리를 못 받았어. 잠깐 뒤에 다시 눌러 줘.')
          warned=true
        }
      }
      if(seq!==token)return
      if(result==='stopped'&&!skip){stop();return}
      if(!skip&&result!=='done'){display();if(seq!==token)return;pose()}
      if(!skip&&result!=='done'&&line.text)await Promise.race([next,delay(length)])
      if(seq!==token)return
      closeMouth()
      if(line.text&&!skip)await Promise.race([next,delay(from==='radio'?420:300)])
      if(seq!==token)return
      finishAct?.();finishAct=null
      if(skip&&line.pic&&from!=='radio'&&from!=='selector')play.react(id,null)
      skip=true
      advance=null
      cancelAnimationFrame(frame)
      $('broadcast').hidden=$('bubble').hidden=true
    }
    if(seq!==token||deferCovered())return
    if(row.id&&(from!=='release'||aloud&&!warned))program.remember?.(row)
    if(introducing){lastVisit=Date.now();remember()}
    if(from==='greet'&&!warned)greetings.add(speaker)
    clean()
    if(from==='talk'||from==='gesture')planChat()
  }
  function greet(id,n=1,mode='selector'){
    const key=greetKey(id,n)
    if(!index.clips[key])return
    return start({lines:[{key,who:id,text:voiceText(id,n),pic:'hello'}]},mode)
  }
  function radio(){
    if(!index.radio)return
    const next=program.bulletin()
    if(!next){radioDue=Date.now()+30000;return}
    radioDue=Date.now()+300000+pick(300000)
    return start(next,'radio')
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
    start(row)
  }
  function react({id,other,kind:event}){
    if(event==='land'||event==='hop')fx.play(event)
    if(!index.radio)return
    if(kind==='radio'||document.hidden||$('office').inert||document.querySelector('dialog[open]'))return
    const now=Date.now()
    if(event==='tap'&&kind==='greet'&&speaker===id)return
    if(event==='tap'&&!greetings.has(id)&&index.clips[greetKey(id,1)]){
      greet(id,1,'greet')
      return
    }
    if(event==='tap'&&!state.banter)return greet(id,1,'greet')
    if(event==='sleep')return
    if(event==='eject'){if(state.banter){const row=program.chat(crew(),'perch',id);if(row)start(row,'gesture')}return}
    if(event==='hop'&&now-touched<170)return
    if(event==='let'&&kind==='gesture')return
    if((event==='perch'||event==='land')&&kind==='gesture'&&now-touched<1400)return
    touched=now
    const action=event==='perch'?'carry':event
    const row=state.banter&&program.chat(crew(),action,event==='bump'?other:id,event==='bump'?id:other)
    if(row)return start(row,event==='tap'?'talk':event==='let'?'release':'gesture')
    const key=({tap:'press',lift:'lift',let:'fall',shake:'shake',land:'put',perch:'wow',hop:'hop',bump:'surprise',sleep:'sleepy'})[event]
    if(key&&!kind)return start({lines:[{who:id,key:key+'/'+id+'/'+pick(3)}]},'fx')
  }
  function reply(action){
    const now=Date.now()
    if(kind||!crew().length||!state.banter||document.hidden||modal()||covered())return false
    if((action==='louder'||action==='quieter')&&!audible())return false
    const category=action==='louder'?'quieter':action
    if(now-(recent.get(category)||0)<16000)return false
    const row=program.chat(crew(),action,undefined,undefined,introDays)
    if(!row)return false
    recent.set(category,now)
    start(row)
    return true
  }
  function effect(name){
    fx.play(name)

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
    fx.volume(.24)
    tune.volume(state.musicVolume/100)
    if(!prev&&state.song&&state.musicVolume>0)music(true,true)
    if(prev){
      if(!moving())closeMouth()
      if(kind==='radio'&&!$('broadcast').hidden)guest()
      if(state.often!==prev.often||state.banter!==prev.banter)chatDue=Date.now()+15000
      if((!state.voice&&prev.voice)||(!state.speechVolume&&prev.speechVolume))stop()
      if((!state.banter&&['talk','gesture','release'].includes(kind))||(gathering&&state.move==='off'))stop()
      if(state.listen!==prev.listen){
        if(state.listen&&!document.hidden)radio()
        else if(kind==='radio')stop()
      }
      if(state.song!==prev.song||(state.song&&state.musicVolume>0&&!prev.musicVolume&&!tune.running()))music(state.song&&state.musicVolume>0)
      if((state.show!==prev.show||state.roam!==prev.roam||state.cast!==prev.cast)&&kind!=='radio')stop()
    }
    prev={...state}
    refresh()
    const next=crew().join(',')
    if(index.radio&&next!==cache&&volume){cache=next;sound.prepare(crew().map(id=>greetKey(id,1)))}
  }
  function planChat(){
    const [lo,hi]={low:[120,240],mid:[45,90],high:[20,45]}[state.often]||[45,90]
    chatDue=Date.now()+lo*1000+pick((hi-lo)*1000)
  }
  function tick(){
    const now=Date.now()
    if(document.hidden||modal()||!index.radio)return
    if(radioDue&&(wake||!audible())&&state.listen&&now>=radioDue&&kind!=='radio'){
      if(kind||radio())return
    }
    if(covered()){deferCovered();return}
    if(!kind&&introKey&&introDue&&now>=introDue){
      const first=introKey
      introKey=''
      if(!(visits()?.hello>lastVisit)&&(reply(first)||(first==='away'&&reply('arrive'))))return
    }
    if(now-lastTouch>=180000&&now>=quietDue&&reply('still')){quietDue=now+600000;return}
    if(now>=chatDue&&!kind&&state.banter&&crew().length&&state.show&&state.roam){
      planChat()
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
  reduce.addEventListener('change',()=>{
    if(reduce.matches)closeMouth()
  })
  planChat()
  if(introKey)introDue=Date.now()+3000
  setInterval(tick,500)
  $('bubble').onclick=()=>{if(advance&&!$('bubble').hidden){advance();sound.stop()}}
  $('next').onclick=preview
  $('broadcast').onclick=stop
  function roster(ids){if(kind!=='radio'&&kind!=='selector'&&(members.some(id=>!ids.includes(id))||(exclusive&&ids.length!==members.length)))stop()}
  return {connect,greet,stop,react,roster,hush:()=>{if(kind&&kind!=='radio')stop()},previewing:()=>kind==='selector',update,voiceText,chat,fx:effect,arm,reply,running:tune.running,musicFailed:tune.failed,playMusic:()=>music(true)}
}
