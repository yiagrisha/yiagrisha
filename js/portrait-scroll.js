import {turnCable,musicCable} from "./portrait-cable-reframed.js";
import {createPortraitPixels} from "./portrait-color-pixels.js?v=matched-wire";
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

  // The newer take has two recordings, joined at the nearest frontal pose.
  const separate=portrait.dataset.portraitTake==="dec07";
  const closeup=separate&&portrait.dataset.portraitFraming==="closeup";
  const turnTrack=closeup?turnCloseCable:turnCable;
  const musicTrack=closeup?musicCloseCable:musicCable;
  const pixelPaint=separate&&portrait.dataset.portraitStyle==="pixels"?createPortraitPixels(portrait):null;
  const anchor=38;
  const turn=separate
    ? clip(0,111,"")
    : clip(0,120,"",[148,146,149,144,151,158,166,161,161,160,154,154,149,143,141,143,141,142,146],[.22,.22,.16,.05,.08,.11,.02,-.09,-.17,-.30,-.45]);
  const bridge=separate?null:clip(121,67,"bridge/",[146,152,151,153,153,151,155,154,151,141,135,132,137,137,141,147,147,144,143,143],[-.45,-.49,-.45,-.41,-.37,-.30,-.23,-.19,-.22,-.27,-.28]);
  const music=separate
    ? clip(112,96,"listening/")
    : clip(189,84,"listening/",[143,140,137,140,143,139,138,137,140,134,135,133,137,135,130,131,134,134,138,134],[-.28,-.31,-.27,-.26,-.30,-.29,-.24,-.24,-.27,-.20,-.28]);
  const loopDuration=4132.5;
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
  const cableExit=x=>separate?x/240:(45+x)/360;
  let current=0,target=0,painted=0,raf,prior=0,playing=false,transition,loopTime=0;

  function clip(start,last,prefix,exits,slopes) {
    const order=[0,last];
    for(let i=6;i<last;i+=6) order.push(i);
    for(let i=1;i<last;i++) if(i%6) order.push(i);
    return {start,last,prefix,exits,slopes,order,frames:new Array(last+1),next:0,workers:0};
  }

  function paint(frame) {
    const set=frame>=music.start?music:bridge&&frame>=bridge.start?bridge:turn;
    const index=frame-set.start;
    // Hold the displayed frame (and its cable) rather than jumping to a neighboring keyframe.
    const available=index;
    if(!set.frames[available]||set.start+available===painted) return;
    painted=set.start+available;
    image.src=set.frames[available].src;
    const sample=values=>{
      const point=available*(values.length-1)/set.last;
      const a=Math.floor(point),b=Math.min(a+1,values.length-1);
      return values[a]+(values[b]-values[a])*(point-a);
    };
    if(separate) {
      applyTrackedCable((set===music?musicTrack:turnTrack)[available],set===music);
    } else setCable(cableExit(sample(set.exits)),sample(set.slopes));
    pixelPaint?.(set.frames[available],portrait.cableFrame);
  }

  function applyTrackedCable([x,slope,slider,spacing,left,right,joint,projection,rightRun],listening) {
    // The turn contains a real junction throughout. Below it, draw only the single lead.
    setCable(x/240,slope,{slider,spacing,left,right,joint,projection,rightRun,listening,closeup});
  }

  function setCable(exit,slope,parts) {
    portrait.cableFrame={exit,slope,...parts};
    portrait.dispatchEvent(new CustomEvent("portfolio:portrait-frame",{detail:portrait.cableFrame}));
  }

  function resetCable() {
    if(separate) {
      applyTrackedCable(turnTrack[0],false);
    } else setCable(cableExit(turn.exits[0]),turn.slopes[0]);
    if(pixelPaint&&painted===0) {
      if(image.complete) pixelPaint(image,portrait.cableFrame);
      else image.decode().then(()=>{
        if(painted===0&&image.src===original) pixelPaint(image,portrait.cableFrame);
      }).catch(()=>{});
    }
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
      const cycle=loopTime/loopDuration%2;
      current=music.start+(separate?musicFrame(loopTime):music.last*(cycle<1?cycle:2-cycle));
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
    const next=!motion.matches&&Boolean(deck?.hasAttribute("data-playing"));
    if(next===playing) return;
    playing=next;
    current=painted;
    if (separate) {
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
    } else {
      const end=playing?music.start:target;
      transition={from:current,time:0,duration:clamp(Math.abs(end-current)*(playing?9.4:6.2),300,1850)};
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
      preload(turn,4);if(bridge) preload(bridge,2);preload(music,2);
      measure();syncMusic();
    }
  }

  window.addEventListener("scroll",measure,{passive:true});
  window.addEventListener("resize",measure,{passive:true});
  motion.addEventListener("change",preferences);
  if(deck) new MutationObserver(syncMusic).observe(deck,{attributes:true,attributeFilter:["data-playing"]});
  preferences();
}
