import {turnCloseCable,musicCloseCable} from "./portrait-cable-closeup.js?v=17abd7b6";

const portrait = document.querySelector("[data-portrait-scroll]");
if (portrait) mount(portrait);

function mount(portrait) {
  const image=portrait.querySelector("img");
  const deck=document.querySelector("[data-tape-deck]");
  const motion=matchMedia("(prefers-reduced-motion: reduce)");
  const original=image.src,base=new URL(".",original);
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  const smooth=p=>p*p*(3-2*p);

  const desktop=matchMedia("(min-width: 720px)");
  // The listening take waits for the cassette shelf, which itself loads
  // after the videos and the opening portrait frames.
  const shelf=document.querySelector("[data-mixtape]");
  let shelfReady=Boolean(shelf?.hasAttribute("data-shelf-ready"));
  window.addEventListener("portfolio:shelf-ready",()=>{ shelfReady=true; pump(); },{once:true});
  const chunkSize=16;
  const pad=i=>String(i).padStart(3,"0");
  const anchor=38;
  const turn=clip(0,111,"");
  const music=clip(112,96,"listening/");
  const musicFps=20, musicLoopIn=48, musicStartBuffer=80;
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
    const chunks=Array.from({length:Math.ceil((last+1)/chunkSize)},(_,i)=>({
      start:i*chunkSize,state:"queued",
    }));
    return {start,last,prefix,chunks,frames:new Array(last+1),workers:0,decoded:0};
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

  function reachable(from,to) {
    const first=Math.round(from), last=Math.round(to);
    const set=first>=music.start?music:turn;
    const step=Math.sign(last-first);
    if(!step) return to;
    for(let i=first+step;i!==last+step;i+=step) {
      if(!set.frames[i-set.start]) return i-step;
    }
    return to;
  }

  function tick(time) {
    raf=undefined;
    const dt=prior?Math.min(50,time-prior):16.7;
    prior=time;
    let waiting=false;
    if(transition) {
      const nextTime=transition.time+dt;
      const end=transition.end??(playing?music.start:target);
      const p=clamp(nextTime/transition.duration,0,1);
      const next=transition.from+(end-transition.from)*smooth(p);
      waiting=reachable(current,next)!==next;
      if(!waiting) {
        transition.time=nextTime;
        current=next;
      }
      if(p===1&&!waiting) {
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
      const nextTime=loopTime+dt;
      const next=music.start+musicFrame(nextTime);
      waiting=reachable(current,next)!==next;
      if(!waiting) {
        loopTime=nextTime;
        current=next;
      }
    } else {
      const next=current+(target-current)*(1-Math.exp(-dt/90));
      const desired=Math.abs(target-next)<.2?target:next;
      current=reachable(current,desired);
      waiting=current!==desired;
    }
    paint(Math.round(current));
    if(!waiting&&(transition||playing||current!==target)) wake();
    else prior=0;
  }

  function wake() {
    if(raf===undefined&&!motion.matches) raf=requestAnimationFrame(tick);
  }

  function measure() {
    const page=document.scrollingElement;
    target=turn.last*clamp(page.scrollTop/Math.max(1,page.scrollHeight-page.clientHeight),0,1);
    if(!playing) wake();
    pump();
  }

  // Fetch runs of adjacent frames together; keep their decoded images and cable
  // metadata indexed exactly as before. Individual JPEGs are a network fallback.
  async function load(set,chunk,priority) {
    chunk.state="loading";
    set.workers++;
    const start=chunk.start, count=Math.min(chunkSize,set.last+1-start);
    let pack;
    try {
      const response=await fetch(new URL(set.prefix+"frames-"+pad(start)+".bin",base),{priority});
      if(!response.ok) throw new Error("Frame pack unavailable");
      const data=await response.arrayBuffer();
      const header=new DataView(data);
      const ranges=[];
      let offset=4*count;
      for(let i=0;i<count;i++) {
        const size=header.getUint32(4*i,true);
        if(!size||offset+size>data.byteLength) throw new Error("Invalid frame pack");
        ranges.push([offset,offset+size]);
        offset+=size;
      }
      if(offset!==data.byteLength) throw new Error("Invalid frame pack size");
      pack=ranges.map(([a,b])=>new Blob([data.slice(a,b)],{type:"image/webp"}));
    } catch { /* Try the original individual JPEGs. */ }
    await Promise.all(Array.from({length:count},async(_,n)=>{
      const i=start+n;
      const jpeg=new URL(set.prefix+pad(i)+".jpg",base).href;
      let url=pack?URL.createObjectURL(pack[n]):null;
      const frame=new Image();
      try {
        frame.src=url??jpeg;
        try { await frame.decode(); }
        catch(error) {
          if(!url) throw error;
          URL.revokeObjectURL(url);url=null;
          frame.src=jpeg;
          await frame.decode();
        }
        set.frames[i]=frame;
        set.decoded++;
        if(set===turn&&set.decoded===chunkSize) announceReady();
      } catch {
        if(url) URL.revokeObjectURL(url);
      }
    }));
    chunk.state="done";
    set.workers--;
    if(!motion.matches) {
      syncMusic();
      wake();
      pump();
    }
  }

  function pump() {
    if(motion.matches) return;
    const head=Math.round(current);
    const destination=transition?.end??target;
    const pivot=head>=music.start?anchor:head;
    const direction=Math.sign(destination-pivot)||1;
    const priorities=[pivot,clamp(pivot+direction*chunkSize,0,turn.last),destination,0,anchor];
    const wanted=priorities
      .map(i=>turn.chunks[Math.floor(clamp(i,0,turn.last)/chunkSize)])
      .concat(turn.chunks);
    while(turn.workers<3) {
      const chunk=wanted.find(b=>b.state==="queued");
      if(!chunk) break;
      void load(turn,chunk,turn.decoded<chunkSize?"high":"auto");
    }

    // Load the desktop listening take as soon as a cassette goes into the
    // deck; otherwise only in the background once the shelf and the whole
    // turn are in.
    const inserted=Boolean(deck?.hasAttribute("data-loaded")||deck?.hasAttribute("data-playing"));
    const early=shelfReady&&turn.chunks.every(b=>b.state!=="queued")&&!navigator.connection?.saveData;
    if(!desktop.matches||(!inserted&&!early)) return;
    while(music.workers<(inserted?2:1)) {
      const chunk=music.chunks.find(b=>b.state==="queued");
      if(!chunk) break;
      void load(music,chunk,inserted?"high":"low");
    }
  }

  // Tells the page the portrait can animate, so secondary parts may load.
  function announceReady() {
    if(portrait.hasAttribute("data-frames-ready")) return;
    portrait.setAttribute("data-frames-ready","");
    window.dispatchEvent(new Event("portfolio:portrait-ready"));
  }

  const travelTime=(from,to)=>clamp(Math.abs(to-from)*10,140,720);

  function syncMusic() {
    pump();
    // Start once there is a contiguous buffer, not a handful of isolated
    // poses. If the connection falls behind, stop the animation clock.
    let buffered=0;
    while(music.frames[buffered]) buffered++;
    const next=desktop.matches&&!motion.matches&&buffered>=musicStartBuffer
      &&Boolean(deck?.hasAttribute("data-playing"));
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
      measure();syncMusic();
    }
  }

  window.addEventListener("scroll",measure,{passive:true});
  window.addEventListener("resize",measure,{passive:true});
  motion.addEventListener("change",preferences);
  desktop.addEventListener("change",syncMusic);
  if(deck) new MutationObserver(syncMusic).observe(deck,{attributes:true,attributeFilter:["data-loaded","data-playing"]});
  preferences();
}
