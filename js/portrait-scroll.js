import {turnCloseCable,musicCloseCable} from "./portrait-cable-closeup.js?v=right-lead-end";

const portrait = document.querySelector("[data-portrait-scroll]");
if (portrait) mount(portrait);

function mount(portrait) {
  const image=portrait.querySelector("img");
  const deck=document.querySelector("[data-tape-deck]");
  const motion=matchMedia("(prefers-reduced-motion: reduce)");
  const original=image.src,base=new URL(".",original);
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  const smooth=p=>p*p*(3-2*p);

  const anchor=38;
  const turn=clip(0,111,"");
  const music=clip(112,96,"listening/");
  const musicFps=20, musicLoopIn=48;
  const endpointEase=4;
  function musicFrame(time) {
    const pos=time*musicFps/1000;
    if(pos<music.last-endpointEase) return pos;
    // Slow slightly at the turnarounds, never jump back to the intro.
    const span=music.last-musicLoopIn;
    const phase=(pos-musicLoopIn)%(2*span);
    const t=phase<=span?phase:2*span-phase;
    const roundEnd=d=>endpointEase*Math.pow(d/endpointEase,2)*(2-d/endpointEase);
    if(t>span-endpointEase) return music.last-roundEnd(span-t);
    if(pos>music.last&&t<endpointEase) return musicLoopIn+roundEnd(t);
    return musicLoopIn+t;
  }
  let current=0,target=0,painted=0,raf,prior=0,playing=false,transition,loopTime=0;

  function clip(start,last,prefix) {
    const order=[0,last];
    for(let i=6;i<last;i+=6) order.push(i);
    for(let i=1;i<last;i++) if(i%6) order.push(i);
    return {start,last,prefix,order,frames:new Array(last+1),next:0,workers:0};
  }

  function paint(frame) {
    const set=frame>=music.start?music:turn;
    const index=frame-set.start;
    // Hold the displayed frame (and its cable) rather than jumping to a neighboring keyframe.
    const available=index;
    if(!set.frames[available]||set.start+available===painted) return;
    painted=set.start+available;
    image.src=set.frames[available].src;
    const listening=set===music;
    applyTrackedCable((listening?musicCloseCable:turnCloseCable)[available],listening);
  }

  function applyTrackedCable([x,slope,slider,spacing,left,right,joint,projection,rightRun],listening) {
    setCable(x/240,slope,{slider,spacing,left,right,joint,projection,rightRun,listening,closeup:true});
  }

  function setCable(exit,slope,parts) {
    portrait.cableFrame={exit,slope,...parts};
    portrait.dispatchEvent(new CustomEvent("portfolio:portrait-frame",{detail:portrait.cableFrame}));
  }

  function resetCable() {
    applyTrackedCable(turnCloseCable[0],false);
  }

  function tick(time) {
    raf=undefined;
    const dt=prior?Math.min(50,time-prior):16.7;
    prior=time;
    if(transition) {
      transition.time+=dt;
      const end=transition.end??(playing?music.start:target);
      const p=clamp(transition.time/transition.duration,0,1);
      current=transition.from+(end-transition.from)*smooth(p);
      if(p===1) {
        const {join}=transition;
        transition=undefined;
        loopTime=0;
        if(join==="listen") current=music.start;
        if(join==="turn") {
          current=anchor;
          transition={from:anchor,time:0,duration:travelTime(anchor,target)};
        }
      }
    } else if(playing) {
      loopTime+=dt;
      current=music.start+musicFrame(loopTime);
    } else {
      current+=(target-current)*(1-Math.exp(-dt/90));
      if(Math.abs(target-current)<.2) current=target;
    }
    paint(Math.round(current));
    if(transition||playing||current!==target) wake();
    else prior=0;
  }

  function wake() {
    if(raf===undefined&&!motion.matches) raf=requestAnimationFrame(tick);
  }

  function measure() {
    const page=document.scrollingElement;
    target=turn.last*clamp(page.scrollTop/Math.max(1,page.scrollHeight-page.clientHeight),0,1);
    if(!playing) wake();
  }

  async function load(set) {
    set.workers++;
    try {
      while(set.next<set.order.length&&!motion.matches) {
        const i=set.order[set.next++];
        const frame=new Image();
        frame.src=new URL(set.prefix+String(i).padStart(3,"0")+".jpg",base).href;
        try {
          await frame.decode();
          set.frames[i]=frame;
          if(Math.abs(current-(set.start+i))<=12) wake();
        } catch { /* hold the most recent drawable frame */ }
      }
    } finally {set.workers--;}
  }

  function preload(set,n) {
    while(!motion.matches&&set.workers<n&&set.next<set.order.length) void load(set);
  }

  const travelTime=(from,to)=>clamp(Math.abs(to-from)*10,140,720);

  function syncMusic() {
    // Prepare the listening frames during the cassette insertion, not on page open.
    if (deck?.hasAttribute("data-loaded")) preload(music,2);
    const next=!motion.matches&&Boolean(deck?.hasAttribute("data-playing"));
    if(next===playing) return;
    playing=next;
    current=painted;
    const inListening=current>=music.start;
    if (playing && inListening) {
      transition=undefined;
      loopTime=(current-music.start)*1000/musicFps;
    } else if (playing) {
      transition={from:current,end:anchor,join:"listen",time:0,duration:travelTime(current,anchor)};
    } else if (inListening) {
      transition={from:current,end:music.start,join:"turn",time:0,duration:travelTime(current,music.start)};
    } else {
      transition={from:current,time:0,duration:travelTime(current,target)};
    }
    wake();
  }

  function preferences() {
    if(motion.matches) {
      if(raf!==undefined) cancelAnimationFrame(raf);
      raf=undefined; prior=0; current=0; painted=0; playing=false; transition=undefined; loopTime=0;
      image.src=original;
      resetCable();
    } else {
      resetCable();
      preload(turn,4);
      measure();syncMusic();
    }
  }

  window.addEventListener("scroll",measure,{passive:true});
  window.addEventListener("resize",measure,{passive:true});
  motion.addEventListener("change",preferences);
  if(deck) new MutationObserver(syncMusic).observe(deck,{attributes:true,attributeFilter:["data-loaded","data-playing"]});
  preferences();
}
