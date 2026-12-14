import * as T from "./lib/three/three.module.js";
import {createHangingCable} from "./hanging-cable.js?v=7133a3c6";

const desktop=matchMedia("(min-width: 720px)");
const column=document.querySelector(".left-column");
const portrait=column?.querySelector(".portfolio-avatar-frame");
const jack=column?.querySelector("[data-cable-jack]");
const deck=column?.querySelector("[data-tape-deck]");

if (column&&portrait&&jack&&deck) mountCable();

function mountCable() {
  const motion=matchMedia("(prefers-reduced-motion: reduce)");
  const segments=120,sides=12;
  const points=Array.from({length:segments+1},()=>new T.Vector3());
  const restYs=new Float64Array(segments+1);
  const tubeJoin=new T.Vector3();
  const tangent=new T.Vector3(),normal=new T.Vector3(),around=new T.Vector3();
  let renderer,camera,scene,geometry,positions,colors,svgPaths,frame,w=0,h=0;
  let visible=true,active=false,x0,y0,x1,y1,portraitLeft,portraitWidth;
  let cableExit=portrait.cableFrame?.exit??(Number(portrait.dataset.cableExit)||.72);
  let cableSlope=portrait.cableFrame?.slope??(portrait.matches("[data-portrait-scroll]")?.22:undefined);
  let profile=portrait.cableFrame;
  const tracked=portrait.dataset.portraitTake==="dec07";
  let restX=0;
  const photoOverlap=2;
  let lastPaint=0,bands=[],pointer;
  let swayX=0,swayY=0,swayVX=0,swayVY=0;
  const rope=createHangingCable(), ropeSpan=.875;
  // Reserve more render samples for the tighter last bend; the simulated
  // particles and the material distance along the rope stay unchanged.
  const elbow=.675, lastArc=.925;
  const ropeProgress=t=>t<=elbow?t/elbow*lastArc
    :Math.min(1,lastArc+(t-elbow)/(ropeSpan-elbow)*(1-lastArc));
  const horizontal=new Float32Array(segments+1),vertical=new Float32Array(segments+1);
  const speedX=new Float32Array(segments+1),speedY=new Float32Array(segments+1);
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
  const bezier=(a,b,c,d,t)=>{const u=1-t;return u*u*u*a+3*u*u*t*b+3*u*t*t*c+t*t*t*d;};
  const textRows=[...column.querySelectorAll(".portfolio-profile h1, .portfolio-profile .portfolio-description, .portfolio-contact-links")];
  const smooth=(n)=>{n=Math.max(0,Math.min(1,n));return n*n*(3-2*n);};
  try {
    renderer=new T.WebGLRenderer({alpha:true,antialias:true});
    renderer.setClearColor(0,0);
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
    camera=new T.OrthographicCamera(0,1,1,0,.1,100);
    camera.position.z=40;
    scene=new T.Scene();
    geometry=new T.BufferGeometry();
    positions=new Float32Array((segments+1)*sides*3);
    colors=new Float32Array(positions.length);
    const indices=[];
    for(let i=0;i<=segments;i++) for(let j=0;j<sides;j++){
      const k=i*sides+j,next=i*sides+(j+1)%sides;
      if(i<segments) indices.push(k,next,k+sides,next,next+sides,k+sides);
    }
    geometry.setAttribute("position",new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage));
    geometry.setAttribute("color",new T.BufferAttribute(colors,3).setUsage(T.DynamicDrawUsage));
    geometry.setIndex(indices);
    const cable=new T.Mesh(geometry,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));
    cable.frustumCulled=false;
    scene.add(cable);
  } catch {
    renderer=undefined;
  }

  const ns="http://www.w3.org/2000/svg";
  const surface=renderer?.domElement??document.createElementNS(ns,"svg");
  if (!renderer) {
    surface.setAttribute("preserveAspectRatio","none");
    svgPaths=[["#b7babf","2.05",".2"],["#f8f8f9","1.28","-.16"]].map(([ink,width,offset])=>{
      const path=document.createElementNS(ns,"path");
      path.setAttribute("fill","none");
      path.setAttribute("stroke",ink);
      path.setAttribute("stroke-width",width);
      path.setAttribute("stroke-linecap","round");
      path.setAttribute("transform","translate(0 "+offset+")");
      surface.append(path);
      return path;
    });
  }
  surface.setAttribute("class","portfolio-headphone-cable");
  surface.setAttribute("aria-hidden","true");
  column.prepend(surface);
  const fittings=document.createElementNS(ns,"svg");
  fittings.setAttribute("class","portfolio-headphone-cable");
  fittings.setAttribute("aria-hidden","true");
  fittings.style.overflow="hidden";
  fittings.setAttribute("preserveAspectRatio","none");
  const component=name=>document.createElementNS(ns,name);
  const defs=component("defs"), light=component("linearGradient"), clip=component("clipPath"), crop=component("rect");
  light.id="earbuds-plastic-light";
  for(const [offset,color] of [["0%","#aeb3bc"],["26%","#dce0e5"],["58%","#fafbfc"],["100%","#c6cbd3"]]){
    const stop=component("stop");
    stop.setAttribute("offset",offset);stop.setAttribute("stop-color",color);light.append(stop);
  }
  clip.id="earbuds-portrait-edge";
  clip.append(crop);defs.append(light,clip);fittings.append(defs);
  const group=component("g");
  group.setAttribute("clip-path","url(#earbuds-portrait-edge)");
  const branches=[0,1].map(()=>{
    const branch=component("path");
    branch.setAttribute("fill","none");
    branch.setAttribute("stroke","url(#earbuds-plastic-light)");
    branch.setAttribute("stroke-width",".82");
    group.append(branch);return branch;
  });
  const sliderShape=component("rect"),jointShape=component("path");
  const sliderFace=component("path"),jointFace=component("path");
  sliderShape.setAttribute("x","-1.65");
  sliderShape.setAttribute("y","-1.9");
  sliderShape.setAttribute("width","3.3");
  sliderShape.setAttribute("height","3.8");
  sliderShape.setAttribute("rx",".45");
  jointShape.setAttribute("d","M-2.12 -2.7 Q0 -3.15 2.12 -2.7 C2.12 -.8 1.32 1.08 .91 2.25 Q0 2.7 -.91 2.25 C-1.32 1.08 -2.12 -.8 -2.12 -2.7Z");
  sliderFace.setAttribute("d","M-.68 -1.35 v2.7 M.68 -1.35 v2.7");
  jointFace.setAttribute("d","M-1 -2.35 Q-1 -.95 0 .6 V1.92 M1 -2.35 Q1 -.95 0 .6");
  for(const face of [sliderFace,jointFace]){
    face.setAttribute("fill","none");
    face.setAttribute("stroke","#acb2bb");
    face.setAttribute("stroke-width",".27");
    face.setAttribute("stroke-opacity",".77");
    face.setAttribute("stroke-linecap","round");
  }
  for(const part of [sliderShape,jointShape]){
    part.setAttribute("fill","url(#earbuds-plastic-light)");
    part.setAttribute("stroke","#aeb2b9");
    part.setAttribute("stroke-opacity",".62");
    part.setAttribute("stroke-width",".28");
    group.append(part);
  }
  group.append(sliderFace,jointFace);
  fittings.append(group);
  if(tracked) surface.after(fittings);
  const leftBleed=parseFloat(getComputedStyle(surface).getPropertyValue("--cable-left-bleed"))||0;

  function measure() {
    const box=column.getBoundingClientRect(),photo=portrait.getBoundingClientRect(),plug=jack.getBoundingClientRect();
    active=desktop.matches&&box.width>0&&plug.height>0&&plug.top>photo.bottom+24
      &&!deck.closest("[data-tapes-pending]");
    surface.toggleAttribute("hidden",!active);
    fittings.toggleAttribute("hidden",!active);
    if (!active) {
      if(frame!==undefined) cancelAnimationFrame(frame);
      frame=undefined;
      pointer=undefined;
      return;
    }
    portraitLeft=photo.left-box.left+leftBleed;
    portraitWidth=photo.width;
    restX=portraitLeft+portraitWidth*.48;
    x0=portraitLeft+portraitWidth*cableExit-photoOverlap*(cableSlope??0);
    y0=photo.bottom-box.top-photoOverlap;
    x1=plug.left-box.left+leftBleed+.55;
    y1=plug.top+plug.height/2-box.top;
    bands=textRows.map(el=>{
      const r=el.getBoundingClientRect();
      return [r.top-box.top,r.bottom-box.top];
    });
    const wNext=box.width+leftBleed,hNext=box.height;
    fittings.setAttribute("viewBox","0 0 "+wNext+" "+hNext);
    crop.setAttribute("width",wNext);
    crop.setAttribute("y",y0+photoOverlap-0.15);
    crop.setAttribute("height",hNext);
    if (wNext!==w||hNext!==h) {
      w=wNext;h=hNext;
      if (renderer) {
        renderer.setSize(w,h,false);
        camera.right=w;camera.top=h;camera.updateProjectionMatrix();
      } else surface.setAttribute("viewBox","0 0 "+w+" "+h);
    }
    wake();
  }

  function draw(time) {
    frame=undefined;
    if (!active||!visible||document.hidden) return;
    // While the player drops in, keep the plug end attached to the moving jack.
    if (time<entranceUntil) {
      const box=column.getBoundingClientRect(),plug=jack.getBoundingClientRect();
      x1=plug.left-box.left+leftBleed+.55;
      y1=plug.top+plug.height/2-box.top;
    }
    if (!motion.matches&&time-lastPaint<31) { frame=requestAnimationFrame(draw); return; }
    const dt=lastPaint?Math.min(.038,(time-lastPaint)*.001):1/30;
    lastPaint=time;
    if (!motion.matches&&!profile?.closeup) advanceCable(dt);
    render(time);
    if (!motion.matches) frame=requestAnimationFrame(draw);
  }

  function render(time){
    const phase=motion.matches?0:time*.001,dy=y1-y0;
    const slackX=x1-14,slackY=y1-3;
    const initialRise=dy*.43;
    const stitchLength=Math.min(85,dy*.48);
    const lockedSeam=profile?.closeup;
    // Blend the moving cable into one rising curve from the jack.
    // The last control point holds the direction at the socket, not a straight section.
    const ropeEndX=x1-10,ropeEndY=y1-7;
    const ropeLength=lockedSeam?rope.update(x0,y0,ropeEndX,ropeEndY,time,motion.matches):0;
    const beforeEnd=lockedSeam?rope.sample(.995):null;
    const seamY=y0+photoOverlap;
    const seamX=portraitLeft+portraitWidth*cableExit;
    const bodyStart=tracked?restX:x0;
    const offset=x0-bodyStart;
    const slopeDelta=cableSlope===undefined?0:cableSlope-5/initialRise;
    const scale=portraitWidth/240;
    const clipY=profile?.slider===undefined?-Infinity:y0+photoOverlap+profile.slider*scale;
    const jointY=profile&&(profile.listening||profile.closeup)?y0+photoOverlap+profile.joint*scale:-Infinity;
    const branchEnd=jointY-2.2;
    for(let i=0;i<=segments;i++){
      const t=i/segments;
      if(lockedSeam){
        let x,y,station;
        if(t<=ropeSpan){
          const u=ropeProgress(t);
          [x,y]=rope.sample(u);
          station=y0+u*ropeLength;
        } else {
          const blend=(t-ropeSpan)/(1-ropeSpan);
          const dx=ropeEndX-beforeEnd[0],dy=ropeEndY-beforeEnd[1],d=Math.hypot(dx,dy)||1;
          x=bezier(ropeEndX,ropeEndX+7*dx/d,x1-10,x1,blend);
          y=bezier(ropeEndY,clamp(ropeEndY+7*dy/d,ropeEndY,y1-2),y1,y1,blend);
          station=y0+ropeLength+12*blend;
        }
        restYs[i]=station;
        points[i].set(x,h-y,0);
        continue;
      }
      const flex=1-smooth((t-.83)/.11);
      const envelope=Math.sin(Math.PI*t)**2*flex;
      let baseX,baseY;
      if(t<=.78){
        const f=t/.78;
        baseX=bezier(bodyStart,bodyStart+5,slackX-17,slackX,f);
        baseY=bezier(y0,y0+initialRise,slackY,slackY,f);
        // Match the tangent at the portrait; fade the correction out before the long curve.
        const distance=baseY-y0;
        const weight=Math.max(0,1-distance/stitchLength);
        baseX+=offset*smooth(weight)+slopeDelta*distance*weight**3;
      } else {
        const f=(t-.78)/.22;
        baseX=bezier(slackX,slackX+3,x1-9,x1,f);
        baseY=bezier(slackY,slackY,y1,y1,f);
      }
      restYs[i]=baseY;
      const anchored=cableSlope===undefined?1:smooth((baseY-y0)/20);
      // One low-frequency bend reaches both sides of the split; only the ends are fixed.
      const bend=Math.sin(Math.PI*t)*flex;
      const x=baseX+anchored*(envelope*1.65*Math.sin(phase*.40-5*t)+(motion.matches?0:horizontal[i]*flex+swayX*bend));
      const y=baseY+anchored*(envelope*1.02*Math.sin(phase*.34-5*t)+(motion.matches?0:vertical[i]*flex+swayY*bend));
      const z=envelope*1.25*Math.sin(phase*.37-4*t);
      points[i].set(x,h-y,z);
    }
    // Each fitting follows a material point on the wire in both axes.
    // For the close-up, y is a rest coordinate, not the moving screen height.
    const pointAt=y=>{
      if(y<=y0) return [x0+(y-y0)*(cableSlope??0),y,0];
      for(let i=1;i<=segments;i++){
        const a=points[i-1],b=points[i];
        const start=lockedSeam?restYs[i-1]:h-a.y,end=lockedSeam?restYs[i]:h-b.y;
        if(y<=end){
          const t=clamp((y-start)/Math.max(.001,end-start),0,1);
          return [a.x+(b.x-a.x)*t,h-(a.y+(b.y-a.y)*t),a.z+(b.z-a.z)*t];
        }
      }
      return [x1,y1,0];
    };
    const split=tracked&&branchEnd>seamY-.3;
    const splitPoint=split?pointAt(branchEnd):null;
    const station=(p,i)=>lockedSeam?restYs[i]:h-p.y;
    if(tracked){
      const locate=(part,y,span,projection=1)=>{
        part.setAttribute("display",y+span<y0+photoOverlap?"none":"inline");
        if(!Number.isFinite(y)||y+span<y0+photoOverlap) return;
        const [x,screenY]=pointAt(y);
        const [xA,yA]=pointAt(y-1.5),[xB,yB]=pointAt(y+1.5);
        const angle=-Math.atan2(xB-xA,yB-yA)*180/Math.PI;
        part.setAttribute("transform","translate("+x+" "+screenY+") rotate("+angle+") scale("+projection+" 1)");
      };
      locate(sliderShape,clipY,2.2);
      locate(sliderFace,clipY,2.2);
      locate(jointShape,jointY,3,lockedSeam?1:profile?.projection);
      locate(jointFace,jointY,3,lockedSeam?1:profile?.projection);
      for(let i=0;i<branches.length;i++){
        const path=branches[i];
        path.setAttribute("display",split?"inline":"none");
        if(!split) continue;
        let d="";
        const stations=Array.from({length:37},(_,j)=>y0+(branchEnd-y0)*j/36);
        if(lockedSeam) stations.push(seamY,seamY+.3,seamY+1);
        stations.sort((a,b)=>a-b);
        for(let j=0;j<stations.length;j++){
          const y=stations[j];
          const distance=y-(y0+photoOverlap);
          const side=i?1:-1;
          const seam=side*Math.max(0,(profile?.spacing??0)-(profile?.closeup?0:.55))*scale*.5;
          const tangent=(i?profile?.right:profile?.left)??cableSlope??0;
          const tail=side*.56*(lockedSeam?1:profile?.projection??1);
          const blend=smooth(clamp(distance/Math.min(11,Math.max(2,branchEnd-y0-photoOverlap)),0,1));
          // Short interpolation on each lead preserves its incoming tangent.
          // A nearly overlapped pair stays overlapped at the edge.
          const relativeSlope=tangent-(cableSlope??0);
          let offset;
          const [bodyX,bodyY]=pointAt(y);
          if(lockedSeam){
            const toSlider=Math.max(3,clipY-seamY);
            const pinch=side*.67;
            const straight=Math.min(6,toSlider*.25);
            const t=Math.max(0,(distance-straight)/Math.max(1,toSlider-straight));
            // An exact initial tangent on each strand, then taper into the moving slider.
            const reach=distance<=straight?distance:straight+7*(1-Math.exp(-(distance-straight)/7));
            const measured=seamX+seam+tangent*reach;
            const pull=smooth(t);
            const attach=smooth((distance-1-(i?(profile.rightRun??0)*scale:0))/10);
            const x=distance<toSlider
              ? (measured+(bodyX-seamX)*attach)*(1-pull)+(bodyX+pinch)*pull
              : bodyX+pinch+(tail-pinch)*smooth((distance-toSlider)/Math.max(1,branchEnd-clipY));
            const screenY=y+(bodyY-y)*attach;
            d+=(j?"L":"M")+x.toFixed(3)+" "+screenY.toFixed(3);
            continue;
          } else {
            const incoming=clamp(seam+relativeSlope*distance,-1.1,1.1);
            offset=incoming*(1-blend)+tail*blend;
          }
          const x=bodyX+offset;
          d+=(j?"L":"M")+x.toFixed(2)+" "+bodyY.toFixed(2);
        }
        path.setAttribute("d",d);
      }
    }
    if (!renderer) {
      const tail=split?points.filter((p,i)=>station(p,i)>=branchEnd):points;
      const d=(split?"M"+splitPoint[0].toFixed(2)+" "+splitPoint[1].toFixed(2):"")+tail.map((p,i)=>(i||split?"L":"M")+p.x.toFixed(2)+" "+(h-p.y).toFixed(2)).join("");
      svgPaths.forEach(path=>path.setAttribute("d",d));
    } else {
      let joinIndex=-1;
      if(split&&lockedSeam){
        joinIndex=Math.max(0,restYs.findIndex(y=>y>=branchEnd)-1);
        tubeJoin.set(splitPoint[0],h-splitPoint[1],splitPoint[2]);
      }
      for(let i=0;i<=segments;i++){
        const c=joinIndex>=0&&i<=joinIndex?tubeJoin:points[i],sy=h-c.y;
        const radius=split&&(joinIndex>=0?i<joinIndex:station(c,i)<branchEnd)?0:1.02;
        const light=bands.reduce((strongest,[top,bottom])=>{
          const edge=Math.max(top-sy,sy-bottom,0);
          return Math.max(strongest,1-smooth(edge/8));
        },0);
        tangent.subVectors(points[Math.min(i+1,segments)],points[Math.max(0,i-1)]).normalize();
        normal.set(tangent.y,-tangent.x,0).normalize();
        around.crossVectors(tangent,normal).normalize();
        const sideLight=-.36*normal.x+.56*normal.y;
        for(let j=0;j<sides;j++){
          const a=j/sides*Math.PI*2,ox=radius*Math.cos(a),oz=radius*Math.sin(a),k=(i*sides+j)*3;
          positions[k]=c.x+normal.x*ox+around.x*oz;
          positions[k+1]=c.y+normal.y*ox+around.y*oz;
          positions[k+2]=c.z+normal.z*ox+around.z*oz;
          // White plastic with a broad highlight and a cool edge on the white page.
          const diffuse=clamp(sideLight*Math.cos(a)+.74*around.z*Math.sin(a),0,1);
          const value=.44+.51*diffuse**.85;
          const shade=value+(1-value)*.38*light;
          colors.set([shade,shade+.008*(1-diffuse),shade+.019*(1-diffuse)],k);
        }
      }
      geometry.attributes.position.needsUpdate=true;
      geometry.attributes.color.needsUpdate=true;
      renderer.render(scene,camera);
    }
  }

  function advanceCable(dt) {
    const damping=Math.exp(-5.6*dt),tension=87,restore=31;
    const slowDamp=Math.exp(-4.3*dt);
    swayVX=(swayVX-19*swayX*dt)*slowDamp;
    swayVY=(swayVY-23*swayY*dt)*slowDamp;
    swayX=clamp(swayX+swayVX*dt,-14,14);
    swayY=clamp(swayY+swayVY*dt,-8,8);
    for(let i=1;i<segments;i++){
      speedX[i]=(speedX[i]+dt*(tension*(horizontal[i-1]+horizontal[i+1]-2*horizontal[i])-restore*horizontal[i]))*damping;
      speedY[i]=(speedY[i]+dt*(tension*(vertical[i-1]+vertical[i+1]-2*vertical[i])-restore*vertical[i]))*damping;
    }
    // Index 0 and the last point are fixtures and never integrate.
    for(let i=1;i<segments;i++){
      horizontal[i]=clamp(horizontal[i]+dt*speedX[i],-8,8);
      vertical[i]=clamp(vertical[i]+dt*speedY[i],-6,6);
    }
  }

  function brush(from,to,radius,strength) {
    if(!active||!visible||motion.matches||!lastPaint) return;
    const dx=to.x-from.x,dy=to.y-from.y,d2=dx*dx+dy*dy;
    if(d2<.25||d2>28000) return;
    const b=column.getBoundingClientRect();
    if(Math.max(from.x,to.x)<b.left-leftBleed-radius||Math.min(from.x,to.x)>b.right+radius||
      Math.max(from.y,to.y)<b.top+y0-radius||Math.min(from.y,to.y)>b.top+y1+radius+12) return;
    let nearest=-1, best=radius;
    for(let i=2;i<segments-1;i++){
      const p=points[i],x=p.x+b.left-leftBleed,y=h-p.y+b.top;
      const k=clamp(((x-from.x)*dx+(y-from.y)*dy)/d2,0,1);
      const d=Math.hypot(x-(from.x+dx*k),y-(from.y+dy*k));
      if(d<best){best=d;nearest=i;}
    }
    if(nearest<0) return;
    const weight=1-smooth(best/radius);
    const impulseX=clamp(dx*strength,-39,39)*weight;
    const impulseY=clamp(dy*strength*.72,-30,30)*weight;
    if(profile?.closeup){
      rope.brush(ropeProgress(nearest/segments),impulseX*2.9,impulseY*2.6);
      return;
    }
    swayVX=clamp(swayVX+impulseX*1.65,-86,86);
    swayVY=clamp(swayVY+impulseY*1.35,-61,61);
    for(let i=Math.max(1,nearest-11);i<=Math.min(segments-1,nearest+11);i++){
      const falloff=Math.exp(-(((i-nearest)/5)**2))*Math.min(1,i/7,(segments-i)/7);
      speedX[i]=clamp(speedX[i]+impulseX*falloff,-74,74);
      speedY[i]=clamp(speedY[i]+impulseY*falloff,-64,64);
    }
  }

  window.addEventListener("pointermove",(event)=>{
    if(event.pointerType==="touch") return;
    const next={x:event.clientX,y:event.clientY};
    if(pointer&&!column.querySelector("[data-dragging]")) brush(pointer,next,13,4.3);
    pointer=next;
  },{passive:true});
  window.addEventListener("pointerout",(event)=>{if(!event.relatedTarget)pointer=undefined;},{passive:true});
  window.addEventListener("portfolio:cassette-brush",({detail})=>brush(detail.from,detail.to,28,5.3));
  portrait.addEventListener("portfolio:portrait-frame",({detail})=>{
    cableExit=detail.exit;
    cableSlope=detail.slope;
    profile=detail;
    x0=portraitLeft+portraitWidth*cableExit-photoOverlap*(cableSlope??0);
    // Update the join in the very same animation frame as the photo.
    if(active&&visible&&!document.hidden) render(performance.now());
    wake();
  });

  function wake() {
    if(frame===undefined&&active&&visible&&!document.hidden) frame=requestAnimationFrame(draw);
  }
  let entranceUntil=0;
  window.addEventListener("portfolio:shelf-ready",measure);
  window.addEventListener("portfolio:shelf-entrance",({detail})=>{
    entranceUntil=performance.now()+detail.duration;
    if(!motion.matches) surface.animate([{opacity:0},{opacity:1}],{duration:260,easing:"ease-out"});
    measure();
  });
  new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting;
    if(visible) measure();
  }).observe(column);
  const resize=new ResizeObserver(measure);
  [column,portrait,deck,...textRows].forEach(el=>resize.observe(el));
  desktop.addEventListener("change",measure);
  motion.addEventListener("change",measure);
  document.addEventListener("visibilitychange",measure);
  window.addEventListener("resize",measure,{passive:true});
  measure();
}
