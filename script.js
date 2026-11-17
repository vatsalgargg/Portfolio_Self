document.documentElement.classList.add('js');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const fine = matchMedia('(pointer: fine)');
const profile = document.querySelector('.floating-profile');
// Animate semantic text blocks without splitting words or duplicating accessible text.
document.querySelectorAll('.hero-copy > *, .section-heading > *, .project-copy > h3, .project-copy > p, .timeline article h3, .timeline article h4, .timeline article p, .certificate > h3, .certificate > p, .contact-intro > h3, .contact-intro > p, .contact-card > h3, .contact-card > p, footer > p, footer > h2').forEach((el) => {
  el.classList.add('text-reveal');
  const siblings = [...el.parentElement.children];
  el.style.setProperty('--reveal-delay', Math.min(siblings.indexOf(el) * 45, 180) + 'ms');
});
document.querySelectorAll('.bento, .projects, .cert-grid, .contact-grid').forEach(group => {
  [...group.children].forEach((el,i) => el.style.setProperty('--reveal-delay', (i % 2) * 90 + 'ms'));
});
const revealTargets = document.querySelectorAll('.reveal, .text-reveal');
const reveal = new IntersectionObserver(entries => entries.forEach(entry => {
  if (entry.isIntersecting || reduced.matches) entry.target.classList.add('in-view');
  else if (entry.boundingClientRect.top >= innerHeight - 40 || entry.boundingClientRect.bottom <= 0) entry.target.classList.remove('in-view');
}), {threshold:0, rootMargin:'0px 0px -40px 0px'});
revealTargets.forEach(el => reveal.observe(el));
document.addEventListener('focusin',e => {
  let el=e.target;
  while(el instanceof Element){
    if(el.matches('.reveal, .text-reveal')) el.classList.add('in-view');
    el=el.parentElement;
  }
});
reduced.addEventListener('change',()=>{if(reduced.matches)revealTargets.forEach(el=>el.classList.add('in-view'));});
const signature = document.querySelector('.signature');
new IntersectionObserver(entries => entries.forEach(e => signature.classList.toggle('drawn',e.isIntersecting)),{threshold:.6}).observe(signature);
const nav = [...document.querySelectorAll('.dock a')];
const sections = nav.map(a=>document.querySelector(a.getAttribute('href')));
let scrollFrame = 0;
function updateScroll() {
  scrollFrame = 0;
  profile.classList.toggle('visible',scrollY>350);
  let current = -1;
  sections.forEach((el,i)=>{if(el.getBoundingClientRect().top<innerHeight*.45) current=i;});
  nav.forEach((a,i)=>{a.classList.toggle('active',i===current);if(i===current)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');});
}
addEventListener('scroll',()=>{cursor.style.opacity='0';if(!scrollFrame)scrollFrame=requestAnimationFrame(updateScroll);},{passive:true});
updateScroll();
const theme = document.querySelector('#theme');
theme.addEventListener('click',()=>{
  const dark=document.body.classList.toggle('dark');
  theme.setAttribute('aria-label',dark?'Switch to light mode':'Switch to dark mode');
});
const note=document.querySelector('#note');
note.closest('.note-card').addEventListener('click',()=>{
  const open=note.getAttribute('aria-expanded')!=='true';
  note.setAttribute('aria-expanded',String(open));
  note.setAttribute('aria-label',open?'Close note':'Grab a little inspiration');
  document.querySelector('#note-message').hidden=!open;
  note.closest('.note-card').classList.toggle('open',open);
});
const hello=document.querySelector('#hello');
const greetings=['Hello','नमस्ते','Hola','你好','Bonjour'];
let greeting=0;
setInterval(()=>{
  if(reduced.matches||document.hidden||scrollY>650)return;
  hello.classList.add('changing');
  setTimeout(()=>{hello.textContent=greetings[++greeting%greetings.length];hello.classList.remove('changing');},200);
},3200);
const cursor=document.querySelector('#cursor');
let pointerX=-100,pointerY=-100,cursorFrame=0;
function paintCursor(){cursorFrame=0;cursor.style.transform='translate3d('+pointerX+'px,'+pointerY+'px,0) translate(-50%,-50%)';}
addEventListener('pointermove',e=>{
  if(!fine.matches||e.pointerType==='touch')return;
  pointerX=e.clientX;pointerY=e.clientY;
  const target=e.target.closest('[data-cursor]');
  cursor.textContent=target?.dataset.cursor||'';
  cursor.classList.toggle('labeled',Boolean(target));
  cursor.style.opacity='1';
  if(!cursorFrame)cursorFrame=requestAnimationFrame(paintCursor);
},{passive:true});
document.documentElement.addEventListener('pointerleave',()=>cursor.style.opacity='0');
// The ID card can be pulled anywhere on screen: its strap stretches from the anchor and a spring brings it home.
const stage=document.querySelector('.badge-stage');
const card=document.querySelector('.id-card');
const lanyard=document.querySelector('.lanyard');
const strap=document.querySelector('#strap');
const shadow=document.querySelector('.strap-shadow');
let geo,x=0,y=0,vx=0,vy=0,angle=0,dragging=false,moved=false,frame=0,last=0,moveTime=0,dragX=0,dragY=0,grabX=0,grabY=0,startX=0,startY=0;
function measure(){
  geo={k:stage.getBoundingClientRect().width/stage.offsetWidth||1,w:card.offsetWidth,h:card.offsetHeight,px:card.offsetLeft+card.offsetWidth/2,py:card.offsetTop,ay:parseFloat(getComputedStyle(stage).getPropertyValue('--anchor-y'))||0};
  lanyard.setAttribute('viewBox','0 0 '+stage.offsetWidth+' '+stage.offsetHeight);
}
// Lean toward the anchor, like a card hanging from a stretched strap.
function tilt(){return -Math.max(-.35,Math.min(.35,Math.atan2(x,Math.max(geo.py+y-geo.ay,110))*.5));}
function keepOnScreen(bounce){
  const box=stage.getBoundingClientRect(),k=geo.k,m=8,hw=geo.w/2;
  const ox=box.left+geo.px*k,oy=box.top+geo.py*k,vw=document.documentElement.clientWidth,vh=innerHeight;
  // Room for the upright card (and its clip). The bounds always include the resting spot, so it can get home even when the hero is half scrolled away.
  const loX=Math.min(0,(m-ox)/k+hw),hiX=Math.max(0,(vw-m-ox)/k-hw),loY=Math.min(0,(m-oy)/k+30),hiY=Math.max(0,(vh-m-oy)/k-geo.h);
  if(x<loX){x=loX;if(bounce)vx=Math.abs(vx)*.45;}else if(x>hiX){x=hiX;if(bounce)vx=-Math.abs(vx)*.45;}
  if(y<loY){y=loY;if(bounce)vy=Math.abs(vy)*.45;}else if(y>hiY){y=hiY;if(bounce)vy=-Math.abs(vy)*.45;}
  // Ease the lean off near the edges so the tilted corners never leave the screen.
  angle=tilt();
  const px=ox+x*k,py=oy+y*k;
  for(let i=0;i<10&&angle;i++){
    const c=Math.cos(angle),s=Math.sin(angle);let x0=Infinity,x1=-Infinity,y0=Infinity,y1=-Infinity;
    for(const [u,v] of [[-hw,0],[hw,0],[hw,geo.h],[-hw,geo.h],[0,-30]]){const X=u*c-v*s,Y=u*s+v*c;x0=Math.min(x0,X);x1=Math.max(x1,X);y0=Math.min(y0,Y);y1=Math.max(y1,Y);}
    if(px+x0*k>=m-1&&px+x1*k<=vw-m+1&&py+y0*k>=m-1&&py+y1*k<=vh-m+1)break;
    angle=Math.abs(angle)<.02?0:angle*.7;
  }
}
function renderCard(){
  const a=angle,ax=geo.px,ay=geo.ay,ex=ax+x,ey=geo.py+y,dx=ex-ax,dy=ey-ay,len=Math.hypot(dx,dy);
  const sag=Math.max(0,(geo.py-ay)*1.2-len)*.5+10,reach=Math.min(len/3,110);
  card.style.transform='translate('+x+'px,'+y+'px) rotate('+a+'rad)';
  const d='M'+ax+' '+ay+' C'+(ax+dx/3).toFixed(1)+' '+(ay+dy/3+sag).toFixed(1)+' '+(ex+Math.sin(a)*reach).toFixed(1)+' '+(ey-Math.cos(a)*reach).toFixed(1)+' '+ex.toFixed(1)+' '+ey.toFixed(1);
  strap.setAttribute('d',d);shadow.setAttribute('d',d);
}
function step(time){
  frame=0;
  if(dragging){
    const box=stage.getBoundingClientRect(),nx=(dragX-grabX-box.left)/geo.k-geo.px,ny=(dragY-grabY-box.top)/geo.k-geo.py,dt=Math.max(.5,(time-moveTime)/16.667);
    vx=vx*.35+(nx-x)/dt*.65;vy=vy*.35+(ny-y)/dt*.65;x=nx;y=ny;moveTime=time;
    keepOnScreen(false);renderCard();return;
  }
  const dt=Math.min((time-(last||time-16.667))/16.667,2);last=time;
  if(reduced.matches)x=y=vx=vy=angle=0;
  else{vx=(vx-x*.05*dt)*Math.pow(.84,dt);vy=(vy-y*.06*dt)*Math.pow(.83,dt);x+=vx*dt;y+=vy*dt;keepOnScreen(true);}
  renderCard();
  if(Math.abs(x)+Math.abs(y)+Math.abs(vx)+Math.abs(vy)>.08)frame=requestAnimationFrame(step);
  else{x=y=vx=vy=angle=0;renderCard();last=0;stage.classList.remove('lifted');}
}
// Lifted keeps the card above the dock and header until it has settled.
function kick(){stage.classList.add('lifted');if(!frame){last=0;frame=requestAnimationFrame(step);}}
card.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  measure();
  const box=stage.getBoundingClientRect();
  dragging=true;moved=false;startX=dragX=e.clientX;startY=dragY=e.clientY;
  grabX=e.clientX-(box.left+(geo.px+x)*geo.k);grabY=e.clientY-(box.top+(geo.py+y)*geo.k);
  vx=vy=0;moveTime=performance.now();cancelAnimationFrame(frame);frame=0;stage.classList.add('lifted');
  card.setPointerCapture(e.pointerId);
});
card.addEventListener('pointermove',e=>{
  if(!dragging)return;
  dragX=e.clientX;dragY=e.clientY;
  moved=moved||Math.abs(dragX-startX)+Math.abs(dragY-startY)>5;
  kick();
});
addEventListener('scroll',()=>{if(dragging)kick();},{passive:true});
function release(){
  if(!dragging)return;
  dragging=false;
  if(performance.now()-moveTime>90)vx=vy=0;
  vx=Math.max(-40,Math.min(40,vx));vy=Math.max(-40,Math.min(40,vy));
  kick();
}
card.addEventListener('pointerup',release);card.addEventListener('pointercancel',release);card.addEventListener('lostpointercapture',release);
card.addEventListener('click',e=>{if(e.detail===0||!moved)card.classList.toggle('flipped');});
card.addEventListener('keydown',e=>{
  if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
    e.preventDefault();measure();if(e.key==='ArrowLeft')vx-=12;if(e.key==='ArrowRight')vx+=12;if(e.key==='ArrowUp')vy-=8;if(e.key==='ArrowDown')vy+=8;kick();
  }
});
addEventListener('resize',()=>{measure();if(!dragging&&(x||y))kick();renderCard();});
reduced.addEventListener('change',()=>{if(reduced.matches){x=y=vx=vy=angle=0;renderCard();}});
measure();renderCard();

const activityCard=document.querySelector('.activity-card');
const stackPause=document.querySelector('.stack-pause');
new IntersectionObserver(entries=>entries.forEach(e=>activityCard.classList.toggle('is-active',e.isIntersecting))).observe(activityCard);
stackPause.addEventListener('click',()=>{
  const paused=activityCard.classList.toggle('paused');
  stackPause.setAttribute('aria-pressed',String(paused));
  stackPause.setAttribute('aria-label',paused?'Play technology animation':'Pause technology animation');
  stackPause.title=paused?'Play technology animation':'Pause technology animation';
});
document.querySelector('#year').textContent=new Date().getFullYear();
