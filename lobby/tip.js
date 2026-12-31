// 브라우저의 회색 설명 쪽지 대신 말풍선을 띄우고, 소리 막대가 찬 만큼 색을 칠해. 세 게임과 로비가 같이 써.
(() => {
 'use strict';
 const note=document.createElement('div');note.id='tipNote';note.setAttribute('aria-hidden','true');
 const top='popover' in note;if(top)note.popover='manual';
 let host=null,kept=new Map(),timer,shownAt=-1e4;
 const watch=new MutationObserver(list=>{
  for(const {target} of list)if(kept.has(target)&&target.hasAttribute('title')){
   kept.set(target,target.title);target.removeAttribute('title');
   if(target===host&&note.isConnected)show();
  }
 });
 function hide(){
  clearTimeout(timer);
  if(note.isConnected){shownAt=performance.now();note.remove()}
 }
 function leave(){
  hide();watch.disconnect();host=null;
  // 치워 둔 설명을 제자리에 돌려놔. 읽어 주는 기능과 게임 코드가 그대로 쓰게.
  for(const [el,text] of kept)if(!el.hasAttribute('title'))el.setAttribute('title',text);
  kept.clear();
 }
 function show(){
  const text=kept.get(host);
  if(!text||!host.isConnected||!host.getClientRects().length){hide();return}
  note.textContent=text;
  if(!note.isConnected){
   (top?document.body:host.closest('dialog')||document.body).append(note);
   if(top)note.showPopover();
  }
  const a=host.getBoundingClientRect(),b=note.getBoundingClientRect(),w=document.documentElement.clientWidth;
  const up=a.bottom+b.height+14>innerHeight&&a.top>b.height+14;
  const left=Math.max(8,Math.min(w-b.width-8,a.left+a.width/2-b.width/2));
  note.toggleAttribute('data-up',up);
  note.style.left=left+'px';note.style.top=(up?a.top-b.height-10:Math.min(innerHeight-b.height-6,a.bottom+9))+'px';
  note.style.setProperty('--tail',Math.max(14,Math.min(b.width-14,a.left+a.width/2-left))+'px');
 }
 function enter(el,wait){
  leave();host=el;
  // 바깥 칸의 설명도 같이 치워야 회색 쪽지가 안 나와.
  for(let p=el;p;p=p.parentElement?.closest('[title]')){kept.set(p,p.title);p.removeAttribute('title');watch.observe(p,{attributes:true,attributeFilter:['title']})}
  timer=setTimeout(show,performance.now()-shownAt<400?60:wait);
 }
 addEventListener('pointerover',e=>{
  if(e.pointerType==='touch'||!e.target.closest)return;
  const el=e.target.closest('[title]:not(iframe)');
  if(el&&el!==host)enter(el,380);
  else if(!el&&host&&!host.contains(e.target))leave();
 },true);
 addEventListener('pointerout',e=>{if(!e.relatedTarget&&e.pointerType!=='touch')leave()},true);
 addEventListener('focusin',e=>{const el=e.target.closest?.('[title]:not(iframe)');if(el&&el!==host&&e.target.matches(':focus-visible'))enter(el,380)});
 addEventListener('focusout',e=>{if(host?.contains(e.target)&&!host.matches(':hover'))leave()});
 for(const name of ['pointerdown','wheel','scroll','keydown'])addEventListener(name,e=>{if(name!=='keydown'||!['Tab','Shift'].includes(e.key))hide()},{capture:true,passive:true});
 addEventListener('blur',leave);addEventListener('pagehide',leave);

 function paint(){for(const r of document.querySelectorAll('input[type=range]')){const a=+r.min||0,b=+r.max||100;r.style.setProperty('--level',(r.value-a)/(b-a))}}
 const soon=()=>setTimeout(paint);
 addEventListener('input',paint);
 for(const name of ['click','storage','focus','keyup'])addEventListener(name,soon);
 new MutationObserver(list=>{if(list.some(m=>[...m.addedNodes].some(n=>n!==note&&n.nodeType===1)))paint()}).observe(document,{childList:true,subtree:true});
 addEventListener('DOMContentLoaded',paint);
 // 그림을 끌면 나오는 흐린 사본과 게임 판의 오른쪽 클릭 메뉴는 놀이를 끊어.
 addEventListener('dragstart',e=>{if(e.target.tagName==='IMG')e.preventDefault()});
 addEventListener('contextmenu',e=>{if(e.target.id==='field')e.preventDefault()});
})();
