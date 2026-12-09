import {playPortfolioSound} from "./portfolio-sfx.js";

const root = document.querySelector("[data-mixtape]");
const manifest = new URL("../images/portfolio/mixtape/mixtape.json", import.meta.url);
const assets = new URL(".", manifest);
const SHUTTLE_RATE = 3.5;
if (root) fetch(manifest, {cache:"no-cache"}).then((res) => {
  if (!res.ok) throw Error("Mixtape configuration not found");
  return res.json();
}).then(mount).catch(console.warn);

function mount({tracks,demo=false}) {
  const shelf = root.querySelector("[data-tape-shelf]");
  const deck = root.querySelector("[data-tape-deck]");
  const well = root.querySelector("[data-tape-well]");
  const eject = root.querySelector("[data-tape-eject]");
  const reinsert = root.querySelector("[data-tape-reinsert]");
  let returnFocusToEject = false;
  const grip = root.querySelector("[data-tape-grip]");
  const transport = root.querySelector("[data-tape-transport]");
  const keys = transport.querySelector("[data-tape-keys]");
  const isSeated = () => transport.hasAttribute("data-seated");
  const toggle = root.querySelector("[data-tape-toggle]");
  const seek = root.querySelector("[data-tape-seek]");
  const skip = [...root.querySelectorAll("[data-tape-skip]")];
  let seekPointer, shuttle, shuttleContext, shuttleMedia;
  const audio = root.querySelector("[data-tape-audio]");
  const title = root.querySelector("[data-tape-title]");
  const artist = root.querySelector("[data-tape-artist]");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let open = -1, hovered = -1, focused = -1, loaded = -1, loadId = 0;
  const touchControl=matchMedia("(hover: none) and (pointer: coarse)");
  const activateWithoutDrag=event=>event.detail === 0 || event.pointerType === "touch" || touchControl.matches;
  let drag, transfer, suppressClickUntil = 0, error = false, ejected = false;
  const returning = new Map();
  root.hidden = false;
  const scale = parseFloat(getComputedStyle(root).getPropertyValue("--mixtape-scale")) || 1;
  const ejectDistance=28*scale,entryGap=39*scale,pullDistance=50*scale;
  audio.volume = .52;

  const slots = tracks.slice(0,5).map((track,i) => {
    const slot = document.createElement("button");
    slot.type = "button";
    slot.className = "mixtape-tape";
    slot.setAttribute("aria-label", "Load " + track.title + (track.artist ? " by " + track.artist : ""));
    const front = document.createElement("span");
    front.className = "mixtape-tape__fallback";
    front.setAttribute("aria-hidden","true");
    front.textContent = String(i + 1).padStart(2,"0");
    slot.append(front);
    slot.addEventListener("pointerenter",(event) => {
      if (event.pointerType !== "touch" && !drag) hover(i);
    });
    slot.addEventListener("pointerleave",() => {
      if (hovered === i) hover(-1);
    });
    slot.addEventListener("focus",() => {
      if (slot.matches(":focus-visible")) { focused=i; captions(); }
    });
    slot.addEventListener("blur",() => {
      slot.removeAttribute("data-pointer-focus");
      if (focused === i) { focused=-1; captions(); }
    });
    slot.addEventListener("keydown",() => {
      slot.removeAttribute("data-pointer-focus");
    });
    slot.addEventListener("click",(event) => {
      if (performance.now() < suppressClickUntil || loaded === i) return;
      if (open === i) {
        if ((loaded < 0 || ejected) && activateWithoutDrag(event)) {
          if (ejected) returnEjected();
          playPortfolioSound("lift");
          startTransfer(i,"deck",center(slot));
          insert(i);
        }
        preview(-1);
      } else preview(i);
    });
    slot.addEventListener("pointerdown",(event) => {
      slot.setAttribute("data-pointer-focus","");
      if(loaded!==i)beginDrag(event,"shelf",i,slot);
    });
    shelf.append(slot);
    return slot;
  });

  const captions = () => {
    const selection = isSeated() ? loaded : drag?.active ? drag.i : hovered >= 0 ? hovered : focused >= 0 ? focused : loaded >= 0 ? loaded : open;
    const unavailable = error && (selection < 0 || selection === loaded);
    const track = tracks[selection];
    const label = unavailable ? "Audio unavailable" : track?.title ?? "";
    const credit = track ? (demo ? "Demo · " : "") + track.artist : "";
    if (title.textContent !== label) title.textContent = title.title = label;
    if (artist.textContent !== credit) artist.textContent = artist.title = credit;
    title.parentElement.toggleAttribute("data-error", unavailable);
  };

  function preview(i) {
    let next = i >= 0 && i !== loaded ? i : open;
    if (next < 0 || next === loaded) next = slots.findIndex((_, j) => j !== loaded);
    if (open === next) return;
    open = next;
    slots.forEach((slot,j) => slot.toggleAttribute("data-open",j === open));
    captions();
  }

  function hover(i) {
    if (hovered === i) return;
    hovered = i;
    slots.forEach((slot,j) => slot.toggleAttribute("data-tilt",i === j));
    captions();
  }

  function playback() {
    if (loaded < 0) return;
    error = false;
    const id = loadId;
    audio.play().catch(() => {
      if (id !== loadId) return;
      error = true;
      captions();
      sync();
    });
  }

  const inserting = () => (transfer?.kind==="deck"||transfer?.kind==="seat") && performance.now()-transfer.at<transfer.duration;

  function sync() {
    const seated = loaded >= 0 && !ejected && !inserting();
    const playing = seated && (shuttle ? shuttle.wasPlaying : !audio.paused && !audio.ended);
    deck.toggleAttribute("data-playing",playing);
    transport.toggleAttribute("data-playing",playing);
    deck.toggleAttribute("data-ejected",ejected);
    transport.toggleAttribute("data-seated",seated);
    keys.hidden = seek.hidden = !seated;
    captions();
    eject.hidden = !seated;
    reinsert.hidden = loaded < 0 || !ejected || Boolean(drag?.active);
    if (seated && returnFocusToEject) {
      returnFocusToEject = false;
      if (document.activeElement === document.body || document.activeElement === reinsert) {
        eject.focus({preventScroll:true});
      }
    }
    const action = playing ? "Pause cassette" : "Play cassette";
    toggle.setAttribute("aria-label",action);
    toggle.title = action;
    if (!seated) {
      seekPointer = undefined;
      stopShuttle(false);
    }
    syncSeek();
    grip.hidden = loaded < 0 || !ejected;
    if (loaded >= 0) grip.setAttribute("aria-label","Return " + tracks[loaded].title + " to the shelf");
  }

  function insert(i) {
    if (i < 0 || i >= slots.length) return;
    if (loaded === i) {
      ejected=false;
      if (audio.ended) audio.currentTime = 0;
      playbackWhenSeated(false);
      sync();
      return;
    }
    loaded = i;
    ejected = false;
    loadId++;
    error = false;
    audio.pause();
    audio.src = new URL(tracks[i].audio,assets);
    prepareShuttleAudio();
    audio.loop = tracks[i].loop === true;
    deck.setAttribute("data-loaded","");
    slots.forEach((slot,j) => slot.toggleAttribute("data-loaded",j === i));
    captions();
    playbackWhenSeated(true);
    sync();
  }

  function playbackWhenSeated(restart) {
    const seatedLater=inserting();
    if (!seatedLater) {
      audio.muted=false;
      playback();
      return;
    }
    // Keep the release gesture for audio permission without playing out loud mid-slide.
    const id=loadId, positioned=audio.currentTime;
    audio.muted=true;
    playback();
    setTimeout(()=>{
      if (id!==loadId||ejected) return;
      if (audio.readyState>=1) audio.currentTime=restart?0:positioned;
      audio.muted=false;
    },transfer.duration);
  }

  function clearDeck() {
    const previous = loaded;
    returnFocusToEject = false;
    const hadFocus=document.activeElement===grip && grip.matches(":focus-visible");
    loaded = -1;
    ejected = false;
    loadId++;
    error = false;
    audio.pause();
    audio.removeAttribute("src");
    shuttleMedia?.controller.abort();
    shuttleMedia = undefined;
    audio.load();
    deck.removeAttribute("data-loaded");
    slots.forEach((s) => s.removeAttribute("data-loaded"));
    if (hadFocus && previous >= 0) slots[previous].focus({preventScroll:true});
    captions();
    sync();
  }

  function center(el){
    const r=el.getBoundingClientRect();
    return [r.left+r.width/2,r.top+r.height/2];
  }

  function startTransfer(i,kind,[x,y],threaded=false){
    let time = 0;
    if(root.hasAttribute("data-model")&&!motion.matches) {
      const rail=slotRail();
      const approach=kind==="deck"?230:0;
      const travel=kind==="deck"?rail.entry-rail.seat:x-rail.seat;
      const slide=(kind==="seat"||kind==="deck")?railSlideDuration(travel,ejectDistance):240;
      const duration = kind==="seat"||kind==="deck"?approach+slide:
        kind==="withdraw"?440:kind==="eject"?slide:280;
      time = duration;
      transfer={i,kind,x,y,at:performance.now(),duration,approach,threaded};
      if(kind==="deck"||kind==="seat") setTimeout(sync,duration+24);
    }
    if (kind==="deck"||kind==="seat") playPortfolioSound("insert",Math.max(0,time-135));
    if (kind==="eject") playPortfolioSound("eject");
    if (kind==="shelf"||kind==="withdraw") playPortfolioSound("shelf",Math.max(0,time-26));
  }

  function ejectedPosition() {
    const rail=slotRail();
    const elapsed=transfer?.kind==="eject"?
      Math.max(0,Math.min(1,(performance.now()-transfer.at)/transfer.duration)):1;
    return [rail.seat+ejectDistance*elapsed*elapsed*(3-2*elapsed),rail.y];
  }

  function returnEjected() {
    if (loaded<0||!ejected) return;
    const i=loaded;
    const [x,y]=ejectedPosition();
    if (root.hasAttribute("data-model")&&!motion.matches) {
      returning.set(i,{i,kind:"withdraw",x,y,at:performance.now(),duration:440,threaded:true});
      playPortfolioSound("shelf",414);
    } else playPortfolioSound("shelf");
    transfer=undefined;
    clearDeck();
  }

  function beginDrag(event,from,i,slot){
    if(event.button!==0||(event.pointerType==="touch"&&from!=="deck")||drag||inserting())return;
    const [cx,cy]=from==="deck"?ejectedPosition():[event.clientX,event.clientY];
    if (transfer?.kind!=="eject"||from==="deck") transfer=undefined;
    drag={from,pid:event.pointerId,startX:event.clientX,startY:event.clientY,
      offsetX:cx-event.clientX,
      offsetY:cy-event.clientY,
      x:event.clientX,y:event.clientY,i,slot,active:false,ghost:null,free:from!=="deck",pull:0};
  }

  function ejectTape({ focusReinsert = false } = {}) {
    if (loaded<0||ejected||inserting()||drag?.active) return;
    startTransfer(loaded,"eject",center(well));
    ejected = true;
    audio.pause();
    sync();
    if (focusReinsert) reinsert.focus({preventScroll:true});
  }

  eject.addEventListener("click",(event)=>ejectTape({focusReinsert:event.detail===0}));
  reinsert.addEventListener("click",(event)=>{
    if (loaded < 0 || !ejected || drag?.active) return;
    returnFocusToEject = event.detail === 0;
    startTransfer(loaded,"seat",ejectedPosition(),true);
    insert(loaded);
  });
  grip.addEventListener("pointerdown",(event)=>{if(ejected)beginDrag(event,"deck",loaded,grip);});
  grip.addEventListener("click",(event)=>{
    if (!ejected||performance.now()<suppressClickUntil||!activateWithoutDrag(event))return;
    startTransfer(loaded,"withdraw",ejectedPosition(),true);
    clearDeck();
  });

  const canSeek = () => isSeated() && Number.isFinite(audio.duration) && audio.duration > 0;
  const printTime = (seconds) => {
    const whole = Math.floor(seconds);
    return Math.floor(whole/60) + ":" + String(whole%60).padStart(2,"0");
  };
  function syncSeek() {
    const enabled = canSeek();
    seek.disabled = !enabled;
    skip.forEach((button) => { button.disabled = !enabled; });
    if (!enabled) {
      seek.value = "0";
      transport.style.setProperty("--seek-progress","0%");
      seek.removeAttribute("aria-valuetext");
      return;
    }
    seek.max = String(audio.duration);
    if (seekPointer === undefined) seek.value = String(audio.currentTime);
    const position=Number(seek.value);
    transport.style.setProperty("--seek-progress", (100*position/audio.duration).toFixed(2)+"%");
    seek.setAttribute("aria-valuetext", printTime(position) + " / " + printTime(audio.duration));
  }

  function seekTo(seconds) {
    if (!canSeek() || !Number.isFinite(seconds)) return;
    audio.currentTime = Math.max(0, Math.min(audio.duration, seconds));
    syncSeek();
  }

  toggle.addEventListener("click", () => {
    if (!isSeated()) return;
    if (audio.paused || audio.ended) playback();
    else audio.pause();
    sync();
  });
  function prepareShuttleAudio() {
    const AudioContextType = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextType || !audio.src) return;
    try {
      shuttleContext ??= new AudioContextType();
      const resume = shuttleContext.state === "running" ? Promise.resolve(true) :
        shuttleContext.resume().then(() => true, () => false);
      if (shuttleMedia?.url !== audio.src) {
        shuttleMedia?.controller.abort();
        const controller = new AbortController();
        const media = { url: audio.src, controller };
        media.ready = fetch(media.url, { signal: controller.signal })
          .then((response) => {
            if (!response.ok) throw Error("Cassette audio is unavailable");
            return response.arrayBuffer();
          })
          .then((bytes) => shuttleContext.decodeAudioData(bytes))
          .catch(() => null);
        shuttleMedia = media;
      }
      return { media: shuttleMedia, resume };
    } catch {
      return undefined;
    }
  }

  function shuttlePosition(state) {
    const elapsed = (performance.now() - state.started) / 1000;
    return Math.max(0, Math.min(audio.duration, state.position + state.direction * elapsed * SHUTTLE_RATE));
  }

  function moveShuttle(state) {
    if (!state || !canSeek()) return;
    const position = shuttlePosition(state);
    if (Math.abs(audio.currentTime - position) > .015) seekTo(position);
  }

  async function soundShuttle(state) {
    const prepared = prepareShuttleAudio();
    if (!prepared) return;
    const {media,resume} = prepared;
    const [forward, running] = await Promise.all([media.ready, resume]);
    if (!forward || !running || shuttle !== state || shuttleMedia !== media || !canSeek()) return;

    if (state.direction < 0 && !media.reversed) {
      const reversed = shuttleContext.createBuffer(forward.numberOfChannels, forward.length, forward.sampleRate);
      for (let channel = 0; channel < forward.numberOfChannels; channel++) {
        const data = reversed.getChannelData(channel);
        data.set(forward.getChannelData(channel));
        data.reverse();
      }
      media.reversed = reversed;
    }
    const buffer = state.direction > 0 ? forward : media.reversed;
    const position = shuttlePosition(state);
    const offset = state.direction > 0 ? position : buffer.duration - position;
    if (offset >= buffer.duration - .01) return;

    const context = shuttleContext;
    const source = context.createBufferSource();
    const gain = context.createGain();
    const now = context.currentTime;
    source.buffer = buffer;
    source.playbackRate.value = SHUTTLE_RATE;
    gain.gain.setValueAtTime(0,now);
    gain.gain.linearRampToValueAtTime(audio.volume*.85,now+.012);
    source.connect(gain).connect(context.destination);
    source.onended = () => {
      source.disconnect();
      gain.disconnect();
      if (shuttle === state) {
        state.voice = undefined;
        deck.removeAttribute("data-tape-shuttle-audio");
      }
    };
    source.start(now,Math.max(0,offset));
    state.voice = { source, gain };
    deck.setAttribute("data-tape-shuttle-audio", state.direction > 0 ? "forward" : "reverse");
  }

  function startShuttle(button, input) {
    if (shuttle || !canSeek()) return;
    shuttle = {
      button, ...input, direction: Number(button.dataset.tapeSkip),
      position: audio.currentTime, started: performance.now(),
      wasPlaying: !audio.paused && !audio.ended,
    };
    if (shuttle.wasPlaying) audio.pause();
    button.setAttribute("data-tape-shuttling","");
    shuttle.timer = setInterval(() => moveShuttle(shuttle), 55);
    soundShuttle(shuttle).catch(() => {});
  }

  function stopShuttle(resume = true) {
    if (!shuttle) return;
    const state = shuttle;
    shuttle = undefined;
    clearInterval(state.timer);
    state.button.removeAttribute("data-tape-shuttling");
    deck.removeAttribute("data-tape-shuttle-audio");
    if (state.voice) {
      const {source,gain} = state.voice;
      const now = shuttleContext.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(0,now,.004);
      source.stop(now+.015);
    }
    if (!resume) return;
    moveShuttle(state);
    if (state.wasPlaying && canSeek() && audio.currentTime < audio.duration) playback();
  }

  for (const button of skip) {
    button.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || shuttle || !canSeek()) return;
      button.setPointerCapture(event.pointerId);
      startShuttle(button, { pointerId: event.pointerId });
    });
    for (const type of ["pointerup","pointercancel","lostpointercapture"]) {
      button.addEventListener(type, (event) => {
        if (shuttle?.pointerId === event.pointerId) stopShuttle();
      });
    }
    button.addEventListener("keydown", (event) => {
      if (event.key !== " " && event.key !== "Enter") return;
      event.preventDefault();
      if (!event.repeat) startShuttle(button, { key: event.key });
    });
    button.addEventListener("keyup", (event) => {
      if (shuttle?.button !== button || shuttle.key !== event.key) return;
      event.preventDefault();
      stopShuttle();
    });
    button.addEventListener("blur", () => {
      if (shuttle?.button === button && shuttle.key) stopShuttle();
    });
    // An accessibility action without a key or pointer still nudges the tape.
    button.addEventListener("click", (event) => {
      if (event.detail === 0 && !shuttle) seekTo(audio.currentTime + Number(button.dataset.tapeSkip) * .5);
    });
  }
  window.addEventListener("blur", () => stopShuttle());
  seek.addEventListener("pointerdown", (event) => {
    if (!seek.disabled) seekPointer = event.pointerId;
  });
  seek.addEventListener("input", () => seekTo(Number(seek.value)));
  function releaseSeek(event) {
    if (event.pointerId !== seekPointer) return;
    seekPointer = undefined;
    syncSeek();
  }
  ["pointerup","pointercancel"].forEach((event) => window.addEventListener(event,releaseSeek));
  seek.addEventListener("lostpointercapture",releaseSeek);
  ["play","playing","pause","emptied"].forEach((event) => audio.addEventListener(event,sync));
  audio.addEventListener("ended", () => {
    if (audio.ended && !audio.loop && !shuttle) {
      ejectTape({focusReinsert:transport.contains(document.activeElement) || document.activeElement === eject});
    }
    sync();
  });
  ["loadedmetadata","durationchange","timeupdate","seeked"].forEach((event) => audio.addEventListener(event,syncSeek));
  shelf.addEventListener("pointerleave",() => { if (!drag) hover(-1); });
  let reelX=0,reelY=0,tapeHalfWidth=38*scale,tapeHalfHeight=24*scale;
  const slotRail = () => {
    const [x,y]=center(well);
    const wall=deck.getBoundingClientRect().right;
    return {wall,entry:wall+entryGap,seat:x+reelX,y:y+reelY,
      tapeHalfWidth,tapeHalfHeight,originHalfWidth:52*scale,originHalfHeight:40*scale};
  };
  window.addEventListener("pointermove",(event) => {
    if (!drag || event.pointerId !== drag.pid) return;
    if (drag.from==="deck"&&!drag.free) {
      drag.pull=Math.min(1,Math.max(0,(event.clientX-drag.startX)/pullDistance));
      const r=deck.getBoundingClientRect();
      drag.x=r.right+entryGap;
      drag.y=drag.socketY??slotRail().y;
      if (drag.pull===1) {
        drag.free=true;
        if (!motion.matches) drag.fly={x:drag.x,y:drag.y,at:performance.now()};
        drag.offsetX=drag.offsetY=0;
        drag.x=event.clientX;
        drag.y=event.clientY;
      }
    } else {
      drag.x=event.clientX+drag.offsetX;
      drag.y=event.clientY+drag.offsetY;
    }
    if (!drag.active && Math.hypot(event.clientX-drag.startX,event.clientY-drag.startY) >= 6) {
      drag.active=true;
      if (drag.from==="shelf") {
        playPortfolioSound("lift");
        returning.delete(drag.i);
        if (ejected&&loaded!==drag.i) returnEjected();
      }
      drag.slot.setAttribute("data-dragging","");
      if(drag.from==="deck"){
        deck.setAttribute("data-from-deck","");
        audio.pause();
        sync();
      }
      hover(-1);
      captions();
      drag.slot.setPointerCapture(event.pointerId);
    }
    if (!drag.active) return;
    if (loaded<0&&drag.from==="shelf" || drag.from==="deck"&&drag.free&&loaded===drag.i) {
      const rail=slotRail();
      const previousGuide=drag.guide;
      drag.guide=guideInsertion(rail,previousGuide,drag.previousPointer,event.clientX,event.clientY);
      drag.previousPointer={x:event.clientX,y:event.clientY};
      const letGo=Boolean(previousGuide?.held&&!drag.guide.held);
      if (letGo&&!motion.matches) {
        drag.fly={x:drag.visualX??previousGuide.x,y:drag.visualY??previousGuide.y,at:performance.now(),spring:true};
        drag.magnetX=drag.magnetY=0;
      }
    }
    // Only the non-WebGL fallback needs an HTML stand-in.
    if (!root.hasAttribute("data-model")) {
      if (!drag.ghost) {
        drag.ghost=document.createElement("span");
        drag.ghost.className="mixtape-ghost";
        drag.ghost.style.setProperty("--mixtape-scale",scale);
        drag.ghost.setAttribute("aria-hidden","true");
        drag.ghost.textContent=tracks[drag.i].title;
        document.body.append(drag.ghost);
      }
      const guided=drag.guide?.locked&&drag.guide.strength>.5;
      const x=drag.guide?.x??drag.x,y=drag.guide?.y??drag.y;
      drag.ghost.style.transform="translate("+(x-38*scale)+"px,"+(y-24*scale)+"px) rotate("+(8*(1-(drag.guide?.strength??0)))+"deg)";
      drag.ghost.style.clipPath=guided?"inset(0 "+Math.max(0,Math.min(76*scale,slotRail().wall-x+38*scale))+"px 0 0)":"none";
    }
    deck.toggleAttribute("data-drop",Boolean(drag.guide?.near));
  });
  function endDrag(event) {
    if (!drag || event.pointerId !== drag.pid) return;
    const {ghost,i,active,slot,from,free,railX,railY}=drag;
    const guide=drag.guide,rail=slotRail();
    const pointerUp=event.type==="pointerup";
    const canSeat=(loaded<0&&from==="shelf")||(loaded===i&&from==="deck"&&free);
    // Dropping at the captured mouth always seats the tape. A drop on the
    // case face is not an insertion, regardless of where the drag started.
    const release=pointerUp&&canSeat?
      guideInsertion(rail,guide,drag.previousPointer,event.clientX,event.clientY):null;
    const seated=Boolean(release?.locked||release?.held&&release.raw>=.50);
    const x=drag.visualX??guide?.x??drag.x;
    const y=drag.visualY??guide?.y??drag.y;
    const stillInSlot=drag.visualMasked||from==="deck"&&!free;
    drag=null;
    if (!active) return;
    ghost?.remove();
    slot.removeAttribute("data-dragging");
    suppressClickUntil=performance.now()+320;
    deck.removeAttribute("data-drop");
    deck.removeAttribute("data-from-deck");
    if (seated) {
      startTransfer(i,"seat",[x,y],true);
      insert(i);
    } else {
      // First clear the right-hand edge if the tape is still under the case.
      const fromRail=!free&&railX!==undefined?[railX,railY]:[x,y];
      startTransfer(i,stillInSlot?"withdraw":"shelf",fromRail,stillInSlot);
      if (from==="deck") clearDeck();
    }
    preview(-1);
    hover(-1);
    captions();
  }
  window.addEventListener("pointerup",endDrag);
  window.addEventListener("pointercancel",endDrag);
  window.addEventListener("lostpointercapture",endDrag);

  preview(0);
  // Keep the shelf empty until every cassette can appear with its artwork.
  root.setAttribute("data-tapes-pending","");
  mount3D({slots,tracks,well,deck,motion,scale,ejectDistance,entryGap,setReelOffset:(x,y,halfWidth,halfHeight,centerOffset)=>{
    reelX=x;reelY=y;tapeHalfWidth=halfWidth;tapeHalfHeight=halfHeight;
    deck.style.setProperty("--cassette-center-offset",centerOffset+"px");
  },getEjected:()=>ejected,isPlaying:()=>deck.hasAttribute("data-playing"),getOpen:()=>open,
    getHovered:()=>hovered,getLoaded:()=>loaded,getReturns:()=>{
      const now=performance.now();
      for (const [i,move] of returning) if (now-move.at>=move.duration) returning.delete(i);
      return returning;
    },getCarry:()=>{
      if(drag?.active)return drag;
      if(transfer && performance.now()-transfer.at<transfer.duration)return transfer;
      transfer=undefined;
    }}).catch((error) => console.warn("Using the cassette shelf fallback.",error))
    .finally(() => root.removeAttribute("data-tapes-pending"));
}

function guideInsertion(rail,previousGuide,previous,x,y) {
  const dx=x-rail.entry,dy=y-rail.y;
  const wasLocked=previousGuide?.locked;
  const smooth=(t)=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
  // An inserted cassette can only clear the mechanism on the right.
  if(wasLocked&&dx<=10)
    return {locked:true,held:true,strength:1,raw:1,near:true,x:Math.max(rail.seat,x),y:rail.y};
  const swept=!wasLocked&&previous?.x>=rail.entry&&dx<0&&
    Math.abs(previous.y+(y-previous.y)*(previous.x-rail.entry)/(previous.x-x)-rail.y)<=11;
  if (!wasLocked&&((dx>=-8&&dx<=3&&Math.abs(dy)<=11)||swept))
    return {locked:true,held:true,strength:1,raw:1,near:true,x:Math.max(rail.seat,x),y:rail.y};
  // A soft field pulls the tape toward the mouth from the right, before capture.
  const raw=dx<0?0:(1-smooth((dx-3)/66))*(1-smooth((Math.abs(dy)-4)/32));
  // Capture is local. Release is based on the free-drag footprint of the
  // whole cassette to avoid both cursor-only dropouts and a permanent latch.
  const edgeX=rail.originHalfWidth+rail.tapeHalfWidth;
  const edgeY=rail.originHalfHeight+rail.tapeHalfHeight;
  const overlaps=Math.abs(dx)<edgeX&&Math.abs(dy)<edgeY;
  const held=previousGuide?.held?overlaps:raw>=.67;
  const strain=held?smooth((Math.max(Math.abs(dx)/edgeX,Math.abs(dy)/edgeY)-.38)/.62):0;
  const strength=held?.98+.02*raw:raw;
  return {locked:false,held,strength,raw,strain,near:raw>.12||held,
    x:x-Math.max(0,dx)*strength*(held?1:.82),y:y-dy*strength};
}

// Insertion is the reverse of ejection: use the same easing and travel per ms.
function railSlideDuration(distance,ejectDistance) {
  return Math.max(90,240*Math.abs(distance)/ejectDistance);
}

function springTravel(t,distance,maxOvershoot=3.5) {
  if(t<=0)return 0;
  if(t>=1)return 1;
  const response=1-Math.exp(-6.6*t)*(Math.cos(12*t)+.55*Math.sin(12*t));
  // Bound the rebound even when the release started far from the shelf.
  return Math.min(response,1+maxOvershoot/Math.max(distance,1));
}

async function mount3D({slots,tracks,well,deck,motion,scale,ejectDistance,entryGap,isPlaying,getOpen,getHovered,getLoaded,getEjected,getCarry,getReturns,setReelOffset}) {
  const [T,{GLTFLoader}] = await Promise.all([
    import("./lib/three/three.module.js"),
    import("./lib/three/loaders/GLTFLoader.js")
  ]);
  const {scene:source} = await new GLTFLoader().loadAsync(new URL("koloss-cassette.glb",assets).href);
  const renderer = new T.WebGLRenderer({alpha:true,antialias:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
  renderer.setClearColor(0x000000,0);
  renderer.domElement.className="mixtape-3d";
  renderer.domElement.setAttribute("aria-hidden","true");
  root.append(renderer.domElement);

  const scene=new T.Scene();
  const camera=new T.OrthographicCamera(0,1,1,0,.1,1200);
  camera.position.z=480;
  scene.add(new T.HemisphereLight(0xfffaf0,0x8b8991,2.3));
  const lamp=new T.DirectionalLight(0xffefd7,2.0);
  lamp.position.set(-60,180,260);
  scene.add(lamp);
  const lift=new T.DirectionalLight(0xe6efff,.8);
  lift.position.set(110,50,30);
  scene.add(lift);

  const ink=new T.Color(getComputedStyle(root).getPropertyValue("--portfolio-ink").trim());
  const artwork=[];
  // Settles after the image is painted into its texture, or if it fails to load.
  const loadArt=(art,src,paint)=>artwork.push(new Promise((done)=>{
    art.onload=()=>{paint();done();};
    art.onerror=done;
    art.src=src;
  }));

  function labelTexture(artwork,spine){
    const cv=document.createElement("canvas");
    cv.width=512;cv.height=spine?61:128;
    const g=cv.getContext("2d");
    const paint=(art)=>{
      g.fillStyle=ink.getStyle();
      g.fillRect(0,0,cv.width,cv.height);
      if (art) {
        const ratio=cv.width/cv.height;
        const w=Math.min(art.width,art.height*ratio),h=w/ratio;
        g.drawImage(art,(art.width-w)/2,(art.height-h)/2,w,h,0,0,cv.width,cv.height);
      }
    };
    paint();
    const texture=new T.CanvasTexture(cv);
    texture.colorSpace=T.SRGBColorSpace;
    texture.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    if (artwork) {
      const art=new Image();
      loadArt(art,new URL(artwork,assets),()=>{paint(art);texture.needsUpdate=true;});
    }
    return texture;
  }

  function transparentSticker(path, spine=false){
    const canvas=document.createElement("canvas");
    canvas.width=spine?648:864;
    canvas.height=spine?80:399;
    const g=canvas.getContext("2d");
    const map=new T.CanvasTexture(canvas);
    map.colorSpace=T.SRGBColorSpace;
    map.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    const art=new Image();
    const paint=()=>{
      if(spine && art.width*canvas.height!==art.height*canvas.width){
        // Trim invisible padding on legacy artwork; exact-size templates keep their margins.
        const source=document.createElement("canvas");
        source.width=art.width;source.height=art.height;
        const ctx=source.getContext("2d");
        ctx.drawImage(art,0,0);
        const pixels=ctx.getImageData(0,0,art.width,art.height).data;
        let left=art.width,top=art.height,right=-1,bottom=-1;
        for(let y=0;y<art.height;y++)for(let x=0;x<art.width;x++){
          if(pixels[(y*art.width+x)*4+3]<12)continue;
          left=Math.min(left,x);right=Math.max(right,x);
          top=Math.min(top,y);bottom=Math.max(bottom,y);
        }
        if(right<left)return;
        const w=right-left+1,h=bottom-top+1,k=Math.min(canvas.width/w,(canvas.height-4)/h);
        g.drawImage(art,left,top,w,h,(canvas.width-w*k)/2,(canvas.height-h*k)/2,w*k,h*k);
      }else{
        g.drawImage(art,0,0,canvas.width,canvas.height);
      }
      map.needsUpdate=true;
    };
    loadArt(art,new URL(path,assets),paint);
    return map;
  }

  const spineYaw = Math.PI/2;
  const shelfScale = 730*scale;
  const tapeCSS=getComputedStyle(root);
  const closedWidth=(parseFloat(tapeCSS.getPropertyValue("--tape-spine-width"))||12)*scale;
  const openWidth=(parseFloat(tapeCSS.getPropertyValue("--tape-front-width"))||52)*scale;
  const initialOpen=getOpen();

  const shelfRow=root.querySelector("[data-tape-shelf]");
  const shellDepth = 1.30;
  // One continuous bevel around the housing: the short ends and spine
  // share vertices with the rim instead of projecting as separate plates.
  function housingRim(){
    const rings=[
      [.0462,.0278,.0016,.00023],
      [.04885,.0314,.00185,.00019],
      [.05043,.03278,.00156,.00135],
      [.05043,.03278,.00156,.00898],
      [.04885,.0314,.00185,.01016],
      [.0462,.0278,.0016,.01016],
    ];
    const vertices=[], indices=[], steps=5, count=4*steps;
    for(const [w,h,r,y] of rings){
      for(let c=0;c<4;c++){
        const a0=c*Math.PI/2;
        const cx=(c===0||c===3?1:-1)*(w-r);
        const cz=(c<2?1:-1)*(h-r);
        for(let j=0;j<steps;j++){
          const angle=a0+(Math.PI/2)*j/(steps-1);
          vertices.push(cx+r*Math.cos(angle),y,cz+r*Math.sin(angle));
        }
      }
    }
    for(let i=0;i<rings.length-1;i++)for(let j=0;j<count;j++){
      const k=(j+1)%count,a=i*count+j,b=i*count+k,c=(i+1)*count+k,d=(i+1)*count+j;
      indices.push(a,d,b,b,d,c);
    }
    const mesh=new T.BufferGeometry();
    mesh.setAttribute("position",new T.Float32BufferAttribute(vertices,3));
    mesh.setIndex(indices);
    mesh.computeVertexNormals();
    return mesh;
  }
  const rimGeo=housingRim();
  const spineSticker=new T.PlaneGeometry(.078,.0074);
  const shellNames=new Set(["Cassette","Cassette._rough","cassette_innards","cassette_sides","cassette_top","Cassette_bottom"]);
  const base=source.getObjectByName("Cassette");
  base.traverse((node)=>{
    if(!node.isMesh||!shellNames.has(node.material.name))return;
    // Make the sheet itself reach the bevel; the thinner source front is no
    // longer sitting behind extensions on the side. Preserve the head relief.
    node.geometry=node.geometry.clone();
    const vertex=node.geometry.getAttribute("position");
    for(let i=0;i<vertex.count;i++){
      const y=.00825+vertex.getY(i)*.03245;
      const fitted=y<.0016 ? T.MathUtils.mapLinear(y,.00005,.0016,.00003,.00027) :
        y>.00844 ? T.MathUtils.mapLinear(y,.00844,.01008,.01013,.01041) :
        T.MathUtils.mapLinear(y,.0016,.00844,.00027,.01013);
      vertex.setY(i,(fitted-.00825)/.03245);
    }
    node.geometry.computeVertexNormals();
    node.geometry.computeBoundingBox();
    node.geometry.computeBoundingSphere();
  });
  let shelfSupports, faceDecal, windowedDecal;
  function conformLabel(body,windowed=false){
    const stencil=windowed?new T.PlaneGeometry(.094,.0434,48,24):new T.PlaneGeometry(.078,.013,26,5);
    stencil.rotateX(-Math.PI/2);
    // The artwork’s transparent opening is below its centre; line it up with both reels.
    stencil.translate(windowed ? .00075 : 0,0,windowed?-.00855:-.0205);
    const points=stencil.getAttribute("position");
    const ray=new T.Raycaster(), origin=new T.Vector3(), down=new T.Vector3(0,-1,0);
    const skin=[];
    body.traverse(node=>{if(node.isMesh&&shellNames.has(node.material.name))skin.push(node);});
    body.updateMatrixWorld(true);
    for(let i=0;i<points.count;i++){
      ray.set(origin.set(points.getX(i),.022,points.getZ(i)),down);
      const hit=ray.intersectObjects(skin,false)[0];
      points.setY(i,(hit?.point.y??.01013)+.000065);
    }
    stencil.computeVertexNormals();
    return stencil;
  }

  function cassette(track,i){
    const pivot=new T.Group(), orientation=new T.Group(), front=new T.Group();
    const body=base.clone();
    body.rotation.set(0,0,0);
    body.position.set(0,.00825,0);
    body.scale.multiplyScalar(.03245);
    body.traverse((node)=>{
      if(!node.isMesh)return;
      node.material=node.material.clone();
      const name=node.material.name;
      if(name==="cassette_wheels"){node.material.color.set(0xd8d1bd);node.material.roughness=.5;}
      else if(name==="cassette_innards"){node.material.color.set(0x22211f);}
      else if(name==="Pressure_pad"){node.material.color.set(0x6e675b);node.material.roughness=.75;}
      else if(!/tape/i.test(name)){
        node.material.color.copy(ink);
        node.material.roughness=name==="Cassette_bottom"?.48:.64;
      }
    });
    const hubs=["Cassette_wheel_1","Cassette_wheel_2"].map((name)=>{
      const wheel=body.getObjectByName(name), axle=new T.Group();
      axle.position.copy(wheel.position);
      wheel.position.set(0,0,0);
      axle.add(wheel);
      body.add(axle);
      return axle;
    });
    front.rotation.x=Math.PI/2;
    front.scale.y=shellDepth;
    front.position.z=-.005*shellDepth;
    front.add(body);
    const skin=new T.MeshStandardMaterial({color:ink,roughness:.65,side:T.DoubleSide});
    const rim=new T.Mesh(rimGeo,skin);
    front.add(rim);
    if(track.cover){
      const windowed=track.coverLayout==="windowed";
      if(windowed)windowedDecal??=conformLabel(body,true);
      else faceDecal??=conformLabel(body);
      const face=new T.Mesh(windowed?windowedDecal:faceDecal,new T.MeshStandardMaterial({
        map:windowed?transparentSticker(track.cover):labelTexture(track.cover,false),
        alphaTest:windowed ? .45 : 0,roughness:.84,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
      }));
      front.add(face);
    }
    if(track.spine){
      const cutout=track.coverLayout==="windowed";
      const spine=new T.Mesh(spineSticker,new T.MeshStandardMaterial({
        map:cutout?transparentSticker(track.spine,true):labelTexture(track.spine,true),
        alphaTest:cutout ? .42 : 0,roughness:.92,polygonOffset:cutout,polygonOffsetFactor:-1,polygonOffsetUnits:-1
      }));
      spine.rotation.y=Math.PI;
      spine.position.set(-.0008,.00516,-.03283);
      front.add(spine);
    }
    const contactMeshes=[rim];
    if(!shelfSupports) {
      // Outline support points in the cassette's own coordinates, before shelf rotation.
      // The continuous contour sets the contact edge throughout the turn.
      front.updateMatrix();
      const point=new T.Vector3(), transform=new T.Matrix4();
      const packed=[];
      for (const mesh of contactMeshes) {
        mesh.updateMatrix();
        transform.multiplyMatrices(front.matrix,mesh.matrix);
        const attr=mesh.geometry.getAttribute("position");
        for(let j=0;j<attr.count;j++){
          point.fromBufferAttribute(attr,j).applyMatrix4(transform);
          packed.push(point.x,point.y,point.z);
        }
      }
      shelfSupports=new Float32Array(packed);
    }
    orientation.add(front);
    pivot.add(orientation);
    scene.add(pivot);
    // Measure the midpoint of the real reels in the horizontal orientation.
    // The cassette's geometric center is not the center of the reel holes.
    pivot.updateMatrixWorld(true);
    const hubCenter=hubs[0].getWorldPosition(new T.Vector3()).add(hubs[1].getWorldPosition(new T.Vector3())).multiplyScalar(.5);
    orientation.rotation.z=Math.PI/2;
    return {pivot,orientation,hubs,hubCenter,pose:[
      {value:i===initialOpen?.10:spineYaw, velocity:0},
      {value:0, velocity:0},
      {value:Math.PI/2, velocity:0},
      {value:0, velocity:0},
      {value:0, velocity:0},
      {value:0, velocity:0}
    ]};
  }

  const shelfTapes=tracks.slice(0,slots.length).map(cassette);
  const firstReels=shelfTapes[0]?.hubCenter;
  let shelfHeight=65;
  if (firstReels) {
    // In insertion pose the cassette is face-on with its long edge horizontal.
    let left=Infinity,right=-Infinity,bottom=Infinity,top=-Infinity;
    for(let i=0;i<shelfSupports.length;i+=3){
      left=Math.min(left,shelfSupports[i]);right=Math.max(right,shelfSupports[i]);
      bottom=Math.min(bottom,shelfSupports[i+1]);top=Math.max(top,shelfSupports[i+1]);
    }
    shelfHeight=(right-left)*shelfScale;
    setReelOffset(-firstReels.x*shelfScale,firstReels.y*shelfScale,
      (right-left)*shelfScale/2,(top-bottom)*shelfScale/2,
      (firstReels.y-(bottom+top)/2)*shelfScale);
  }
  root.setAttribute("data-model","");
  let seen=true, old=0, lastW=0,lastH=0,raf;
  const groundRotation=new T.Matrix4(), groundRoll=new T.Matrix4();
  const shelfNormal=new T.Vector3(0,0,1), pitchAxis=new T.Vector3(1,0,0);
  const shelfRotation=new T.Quaternion();
  // Only the rightmost tape leans, against its original neighbor.
  const shelfPairs=new Map([[4,{support:3,direction:1,uprightUntil:0}]]);
  const leanReturnDelay=180;
  function projectedWidth(angle) {
    const m=groundRotation.makeRotationFromEuler(new T.Euler(0,angle,0,"XYZ"))
      .multiply(groundRoll.makeRotationZ(Math.PI/2)).elements;
    let left=Infinity,right=-Infinity;
    for(let j=0;j<shelfSupports.length;j+=3){
      const x=m[0]*shelfSupports[j]+m[4]*shelfSupports[j+1]+m[8]*shelfSupports[j+2];
      left=Math.min(left,x);right=Math.max(right,x);
    }
    return (right-left)*shelfScale;
  }
  const compactWidth=projectedWidth(spineYaw)||closedWidth;
  const faceWidth=projectedWidth(.10)||openWidth;
  const tapeGap=parseFloat(getComputedStyle(shelfRow).getPropertyValue("--shelf-tape-gap"))||0;
  shelfRow.style.setProperty("--shelf-tape-span",(faceWidth+Math.max(0,slots.length-1)*(compactWidth+tapeGap))+"px");
  const widths=slots.map((_,i)=>({value:i===initialOpen?faceWidth:compactWidth,velocity:0,last:-1,
    gap:{value:i===slots.length-1?0:tapeGap,velocity:0,last:-1}}));
  // A damped spring retains its velocity when the next tape is selected.
  // This avoids a new sharp start every time the pointer crosses a case.
  function settle(state,target,rate,dt) {
    if(motion.matches){state.value=target;state.velocity=0;return target;}
    const offset=state.value-target;
    const slope=state.velocity+rate*offset;
    const decay=Math.exp(-rate*dt);
    state.value=target+(offset+slope*dt)*decay;
    state.velocity=(state.velocity-rate*slope*dt)*decay;
    if(Math.abs(state.value-target)<.0002&&Math.abs(state.velocity)<.001){
      state.value=target;state.velocity=0;
    }
    return state.value;
  }
  function render(time){
    raf=undefined;
    const primaryCarry=getCarry();
    const returns=getReturns();
    if ((!seen&&!primaryCarry&&!returns.size&&!renderer.domElement.classList.contains("mixtape-3d--carry")) || document.hidden) return;
    const dt=old?Math.min(.05,(time-old)/1000):1/60;
    old=time;
    const canvas=renderer.domElement;
    const overlay=Boolean(primaryCarry||returns.size);
    if (overlay !== canvas.classList.contains("mixtape-3d--carry")) {
      canvas.classList.toggle("mixtape-3d--carry",overlay);
      (overlay?document.body:root).append(canvas);
    }
    const bounds=root.getBoundingClientRect();
    const w=overlay?innerWidth:root.clientWidth+32,h=overlay?innerHeight:root.clientHeight;
    const left=overlay?0:bounds.left,top=overlay?0:bounds.top;
    if(w!==lastW||h!==lastH){
      lastW=w;lastH=h;
      renderer.setSize(w,h,false);
      camera.right=w;camera.top=h;camera.updateProjectionMatrix();
    }
    const open=getOpen(), hovered=getHovered(), loaded=getLoaded();
    const dockedTapes=new Set();
    const device=deck.getBoundingClientRect();
    // Collapse the removed position toward the right-anchored end of the row.
    const missing=primaryCarry?.at===undefined&&primaryCarry?.from==="shelf"?primaryCarry.i:-1;
    const onShelf=i=>i!==loaded&&i!==missing&&primaryCarry?.i!==i&&!returns.has(i);
    const atRest=i=>onShelf(i)&&i!==open;
    const hasSupport=i=>{
      const pair=shelfPairs.get(i);
      return Boolean(pair&&atRest(i)&&atRest(pair.support)&&hovered!==pair.support);
    };
    const tipsOnHover=i=>i===hovered&&onShelf(i)&&!hasSupport(i);
    let lastPresent=slots.length-1;
    while(lastPresent>=0&&(lastPresent===loaded||lastPresent===missing))lastPresent--;
    for(let i=0;i<slots.length;i++){
      const state=widths[i];
      const pickedUp=i===missing;
      const absent=loaded===i||pickedUp;
      const rate=missing>=0?22:15;
      const width=Math.max(0,settle(state,absent?0:i===open?faceWidth:compactWidth,rate,dt));
      const gap=Math.max(0,settle(state.gap,absent||i===lastPresent?0:tapeGap,rate,dt));
      if(Math.abs(width-state.last)>.008){
        state.last=width;
        slots[i].style.setProperty("--tape-live-width",width+"px");
      }
      if(Math.abs(gap-state.gap.last)>.008){
        state.gap.last=gap;
        slots[i].style.setProperty("--tape-live-gap",gap+"px");
      }
    }
    const floorY=shelfRow.getBoundingClientRect().bottom;
    const pocket=well.getBoundingClientRect();
    const deckX=pocket.left+pocket.width/2,deckY=pocket.top+pocket.height/2;
    const insertionRoll=0;
    const ease=(x)=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x);};
    shelfTapes.forEach(({pivot,orientation,hubs,hubCenter,pose},i)=>{
      const box=slots[i].getBoundingClientRect();
      const carry=primaryCarry?.i===i?primaryCarry:returns.get(i);
      const moving=Boolean(carry);
      const landing=moving&&carry.at!==undefined;
      const pulling=moving&&!landing&&carry.from==="deck"&&!carry.free;
      const attraction=moving&&!landing?(carry.guide?.strength??0):0;
      const pushing=moving&&!landing&&carry.guide?.locked&&attraction>.5;
      const docked=loaded===i&&(!moving||landing||pulling);
      const xSeat=deckX-hubCenter.x*shelfScale;
      const ySeat=deckY+hubCenter.y*shelfScale;
      const xEntry=device.right+entryGap;
      const elapsed=landing?(time-carry.at)/carry.duration:0;
      const progress=landing?1-(1-Math.max(0,Math.min(1,elapsed)))**3:0;
      const shelfAngle=open===i?.10:spineYaw;
      const withdrawing=landing&&carry.kind==="withdraw";
      const onRail=withdrawing&&elapsed<.36;
      const target=docked||onRail?0:moving?(.10+(shelfAngle-.10)*progress)*(1-attraction):shelfAngle;
      const [turnState,tiltState,rollState,leanState,shelfLeanState,hoverPitchState]=pose;
      const approach=landing&&carry.kind==="deck"?carry.approach/carry.duration:0;
      const thread=landing&&carry.kind==="deck"&&elapsed>=approach;
      const neutral=pulling||onRail||docked&&(!landing||thread||carry.kind==="eject");
      const fixed=(state,value=0)=>{state.value=value;state.velocity=0;return value;};
      const angle=neutral?fixed(turnState):settle(turnState,target,moving?24:12,dt);
      const pitch=neutral?fixed(tiltState):settle(tiltState,moving&&!docked?.035*(1-progress)*(1-attraction):0,17,dt);
      const hoverPitch=neutral?fixed(hoverPitchState):settle(hoverPitchState,tipsOnHover(i)?.24:0,18,dt);
      if (moving) {
        if (landing&&(carry.kind==="shelf"||withdrawing&&!onRail)) {
          carry.initialRoll ??= rollState.value;
          const rotationProgress=withdrawing?(elapsed-.36)/.64:elapsed;
          orientation.rotation.z=fixed(rollState,carry.initialRoll+(Math.PI/2-carry.initialRoll)*ease(rotationProgress));
        } else {
          orientation.rotation.z=neutral?fixed(rollState,insertionRoll):settle(rollState,insertionRoll,23,dt);
        }
      } else {
        orientation.rotation.z=docked?fixed(rollState,insertionRoll):settle(rollState,Math.PI/2,16,dt);
      }
      const lean=neutral?fixed(leanState):settle(leanState,moving&&!docked?-.10*(1-progress)*(1-attraction):0,18,dt);
      const pair=shelfPairs.get(i);
      const gap=pair?widths[Math.min(i,pair.support)].gap.value:0;
      // Keep the rightmost tape upright across the small gap between it and its support.
      const hoverKeepsUpright=pair&&(hovered===i||hovered===pair.support);
      if (hoverKeepsUpright) pair.uprightUntil=time+leanReturnDelay;
      // At full lean the top reaches its neighbor across the existing shelf gap.
      const shelfTarget=pair&&hasSupport(i)&&!hoverKeepsUpright&&(motion.matches||time>=pair.uprightUntil)
        ? pair.direction*Math.asin(Math.min(.14,gap/Math.max(1,shelfHeight-1))) : 0;
      const shelfLean=neutral?fixed(shelfLeanState):settle(shelfLeanState,shelfTarget,19,dt);
      pivot.rotation.set(pitch,angle,lean,"XYZ");
      // Find the untilted footprint before applying a roll around its planted corner.
      pivot.scale.setScalar(shelfScale);
      groundRoll.makeRotationZ(orientation.rotation.z);
      const m=groundRotation.makeRotationFromQuaternion(pivot.quaternion).multiply(groundRoll).elements;
      let lowest=Infinity,leftEdge=Infinity,rightEdge=-Infinity,frontEdge=-Infinity;
      for(let j=0;j<shelfSupports.length;j+=3){
        const x=shelfSupports[j],y=shelfSupports[j+1],z=shelfSupports[j+2];
        const localX=m[0]*x+m[4]*y+m[8]*z;
        leftEdge=Math.min(leftEdge,localX);rightEdge=Math.max(rightEdge,localX);
        lowest=Math.min(lowest,m[1]*x+m[5]*y+m[9]*z);
        frontEdge=Math.max(frontEdge,m[2]*x+m[6]*y+m[10]*z);
      }
      let xShelf=box.left+(box.width-(leftEdge+rightEdge)*shelfScale)/2;
      let yShelf=floorY+lowest*shelfScale;
      if (pair&&shelfLean!==0) {
        const foot=pair.direction<0?rightEdge:leftEdge;
        const sin=Math.sin(shelfLean),cos=Math.cos(shelfLean);
        const rotatedX=cos*foot-sin*lowest, rotatedY=sin*foot+cos*lowest;
        // Translate by foot - R(foot): the foot does not move during lean or recovery.
        xShelf+=(foot-rotatedX)*shelfScale;
        yShelf+=(rotatedY-lowest)*shelfScale;
        pivot.quaternion.premultiply(shelfRotation.setFromAxisAngle(shelfNormal,shelfLean));
      }
      let shelfZ=0;
      if(hoverPitch!==0) {
        // The near lower edge of the case is the horizontal hinge. Its y and z
        // stay fixed while the top moves forward, and the slot width stays put.
        const sin=Math.sin(hoverPitch),cos=Math.cos(hoverPitch);
        yShelf+=(cos*lowest-sin*frontEdge-lowest)*shelfScale;
        shelfZ=(frontEdge-sin*lowest-cos*frontEdge)*shelfScale;
        pivot.quaternion.premultiply(shelfRotation.setFromAxisAngle(pitchAxis,hoverPitch));
      }
      let px=xShelf,py=yShelf,masked=false;
      if (docked) {
        px=xSeat+(getEjected()?ejectDistance:0);
        py=ySeat;
        masked=true;
        if (pulling) {
          px=px+(xEntry-px)*carry.pull;
          carry.railX=px;
          carry.railY=carry.socketY=ySeat;
        } else if (landing&&carry.kind==="deck") {
          if (thread) {
            px=xEntry+(xSeat-xEntry)*ease((elapsed-approach)/(1-approach));
          } else {
            const step=ease(elapsed/approach);
            px=carry.x+(xEntry-carry.x)*step;
            py=carry.y+(ySeat-carry.y)*step;
            masked=false;
          }
        } else if (landing&&carry.kind==="seat") {
          const step=ease(elapsed);
          px=carry.x+(xSeat-carry.x)*step;
          py=carry.y+(ySeat-carry.y)*ease(Math.min(1,elapsed*3));
          masked=px<=xEntry+2&&Math.abs(py-ySeat)<4;
        } else if (landing&&carry.kind==="eject") {
          px=xSeat+ejectDistance*ease(elapsed);
        }
      } else if (withdrawing) {
        if (onRail) {
          px=carry.x+(xEntry-carry.x)*ease(elapsed/.36);
          py=ySeat;
          masked=true;
        } else {
          const outward=springTravel((elapsed-.36)/.64,Math.hypot(xShelf-xEntry,yShelf-ySeat));
          px=xEntry+(xShelf-xEntry)*outward;
          py=ySeat+(yShelf-ySeat)*outward;
        }
      } else if (moving) {
        if (!landing) {
          const targetOffsetX=(carry.guide?.x??carry.x)-carry.x;
          const targetOffsetY=(carry.guide?.y??carry.y)-carry.y;
          const follow=motion.matches?1:1-Math.exp(-24*dt);
          carry.magnetX=(carry.magnetX??0)+(targetOffsetX-(carry.magnetX??0))*follow;
          carry.magnetY=(carry.magnetY??0)+(targetOffsetY-(carry.magnetY??0))*follow;
          px=carry.x+carry.magnetX;
          py=carry.y+carry.magnetY;
          if (!carry.pickupStarted&&carry.from==="shelf") {
            carry.pickupStarted=true;
            if(!motion.matches) carry.fly={x:pose.screenX??xShelf,y:pose.screenY??yShelf,at:time};
          }
          if (carry.fly) {
            const flyTime=(time-carry.fly.at)/(carry.fly.spring?135:145);
            const fly=carry.fly.spring?springTravel(flyTime,Math.hypot(px-carry.fly.x,py-carry.fly.y),3):ease(flyTime);
            px=carry.fly.x+(px-carry.fly.x)*fly;
            py=carry.fly.y+(py-carry.fly.y)*fly;
            if(flyTime>=1) carry.fly=undefined;
          }
          if (pushing) {
            carry.fly=undefined;
            px=carry.guide.x;
            py=ySeat;
            masked=px<=xEntry+4;
          } else if (!motion.matches&&carry.guide?.held) {
            const strain=carry.guide.strain??0;
            px+=strain*.8*Math.sin(time*.052);
            py+=strain*1.05*Math.sin(time*.066);
          }
        } else {
          const settleToShelf=springTravel(elapsed,Math.hypot(xShelf-carry.x,yShelf-carry.y),4);
          px=carry.x+(xShelf-carry.x)*settleToShelf;
          py=carry.y+(yShelf-carry.y)*settleToShelf;
        }
      }
      pose.screenX=px;pose.screenY=py;
      if (moving&&!landing) {
        carry.visualX=px;carry.visualY=py;carry.visualMasked=masked;
        const prior=carry.wireContact;
        carry.wireContact={x:px,y:py};
        if (prior&&!masked&&!motion.matches&&Math.hypot(px-prior.x,py-prior.y)>.3) {
          window.dispatchEvent(new CustomEvent("portfolio:cassette-brush",{
            detail:{from:prior,to:carry.wireContact}
          }));
        }
      }
      pivot.position.set(px-left,h-(py-top),moving?90:docked?20:(open===i?32:0)+shelfZ);
      if (masked) dockedTapes.add(pivot);
      const shuttleAudio=deck.getAttribute("data-tape-shuttle-audio");
      if(loaded===i&&!getEjected()&&!moving&&(isPlaying()||shuttleAudio)&&!motion.matches){
        const speed=shuttleAudio==="reverse"?-SHUTTLE_RATE:shuttleAudio==="forward"?SHUTTLE_RATE:1;
        hubs[0].rotation.y+=dt*4.5*speed;
        hubs[1].rotation.y+=dt*5.65*speed;
      }
    });
    for (const pivot of dockedTapes) pivot.visible=false;
    renderer.render(scene,camera);
    if (dockedTapes.size) {
      for (const pivot of dockedTapes) pivot.visible=true;
      const others=shelfTapes.filter(({pivot})=>!dockedTapes.has(pivot));
      for (const {pivot} of others) pivot.visible=false;
      // The body occludes the tape except through the window and past its right edge.
      const drawCutout=(l,t,r,b)=>{
        const x0=Math.max(0,Math.ceil(l-left)),x1=Math.min(w,Math.floor(r-left));
        const y0=Math.max(0,Math.ceil(h-(b-top))),y1=Math.min(h,Math.floor(h-(t-top)));
        if (x1<=x0||y1<=y0) return;
        renderer.setScissor(x0,y0,x1-x0,y1-y0);
        renderer.render(scene,camera);
      };
      renderer.autoClear=false;
      renderer.setScissorTest(true);
      drawCutout(pocket.left,pocket.top,pocket.right,pocket.bottom);
      drawCutout(device.right,device.top, left+w,device.bottom+2);
      renderer.setScissorTest(false);
      renderer.autoClear=true;
      for (const {pivot} of others) pivot.visible=true;
    }
    raf=requestAnimationFrame(render);
  }
  const wake=()=>{if(raf===undefined&&(seen||getCarry()||getReturns().size)&&!document.hidden){old=0;raf=requestAnimationFrame(render);}};
  new IntersectionObserver(([entry])=>{seen=entry.isIntersecting;if(seen)wake();}).observe(root);
  document.addEventListener("visibilitychange",wake);
  window.addEventListener("pointermove",wake);
  renderer.domElement.addEventListener("webglcontextlost",()=>{seen=false;root.removeAttribute("data-model");renderer.domElement.hidden=true;});
  wake();
  await Promise.all(artwork);
  // Let the render loop upload the finished textures before the shelf appears.
  await new Promise((done)=>requestAnimationFrame(()=>requestAnimationFrame(done)));

}
