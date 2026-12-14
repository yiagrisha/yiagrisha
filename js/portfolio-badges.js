const box = document.querySelector('[data-badge-box]');
if (box) initBadges(box);

function initBadges(box) {
  const items = [...box.querySelectorAll('[data-badge]')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const edges = [[1,0],[-1,0],[0,1],[0,-1]];
  const random = (a,b) => a + Math.random()*(b-a);
  const tick = 1/120;
  const inset = .35;
  const squircle = CSS.supports("corner-shape", "squircle");
  const masks = new WeakMap();
  let width = 0, height = 0, radius = 24, time = 0, last = 0, req = 0;
  let active = false, onScreen = false, ready = false, settled = false;
  let next = 0, launchAt = .32, accumulator = 0;
  let bodies = [];
  let pointerHeld = null, keyboardHeld = null;
  let gesture = null, ignoreHover = null, blockedClick = null;
  const getHeld = () => gesture?.body.el ?? pointerHeld ?? keyboardHeld;
  function markHeld() {
    const held = getHeld();
    for (const b of bodies) b.el.toggleAttribute('data-pinned', b.el === held);
  }
  const isHeld = b => b.el === getHeld();
  function finishGesture(event, cancelled = false) {
    const g = gesture;
    if (!g || (event && event.pointerId !== g.id)) return;
    gesture = null;
    if (g.dragging) {
      g.body.el.removeAttribute('data-dragging');
      if (g.target.hasPointerCapture(g.id)) g.target.releasePointerCapture(g.id);
      const age = performance.now() - g.sampleTime;
      const [vx,vy] = speedLimit(g.vx,g.vy,410);
      // Let a held badge stop if the pointer came to rest before release.
      const carry = cancelled ? 0 : Math.max(0,1-Math.max(0,age-55)/100);
      const flung = carry*Math.hypot(vx,vy) >= 10;
      g.body.vx = flung ? carry*vx : g.oldVx*.6;
      g.body.vy = flung ? carry*vy : g.oldVy*.6;
      if (!cancelled) {
        blockedClick = g.target;
        if (g.kind !== 'touch') ignoreHover = g.body.el;
      }
      if (pointerHeld === g.body.el) pointerHeld = null;
    }
    markHeld();
  }
  function speedLimit(x,y,max) {
    const length = Math.hypot(x,y);
    const scale = length > max ? max/length : 1;
    return [x*scale,y*scale];
  }
  for (const item of items) {
    const target = item.matches('[data-badge-hover]') ? item : item.querySelector('[data-badge-hover]');
    if (!target) continue;
    target.addEventListener('pointerenter', event => {
      if (event.pointerType === 'touch' || ignoreHover === item) return;
      pointerHeld = item;
      markHeld();
    });
    target.addEventListener('pointerleave', () => {
      if (ignoreHover === item) ignoreHover = null;
      if (pointerHeld !== item) return;
      pointerHeld = null;
      markHeld();
    });
    target.addEventListener('dragstart', event => event.preventDefault());
    target.addEventListener('pointerdown', event => {
      blockedClick = null;
      if (!event.isPrimary || event.button !== 0 || !active || gesture ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const body = bodies.find(b => b.el === item && b.launched);
      if (!body) return;
      const rect = box.getBoundingClientRect();
      gesture = {
        body,target, id:event.pointerId, kind:event.pointerType,
        x:event.clientX, y:event.clientY, ox:body.x+rect.left-event.clientX, oy:body.y+rect.top-event.clientY,
        pX:event.clientX, pY:event.clientY, sampleTime:performance.now(),
        oldVx:body.vx, oldVy:body.vy, vx:0, vy:0, dragVx:0, dragVy:0, dragging:false
      };
      markHeld();
    });
    target.addEventListener('lostpointercapture', event => {
      if (event.target === target) finishGesture(event,true);
    });
    target.addEventListener('focus', () => {
      if (!target.matches(':focus-visible')) return;
      keyboardHeld = item;
      markHeld();
    });
    target.addEventListener('blur', () => {
      if (keyboardHeld !== item) return;
      keyboardHeld = null;
      markHeld();
    });
  }
  box.addEventListener('click', event => {
    if (!blockedClick || event.detail === 0 || !blockedClick.contains(event.target)) return;
    blockedClick = null;
    event.preventDefault();
    event.stopPropagation();
  },true);
  window.addEventListener('pointermove', event => {
    const g = gesture;
    if (!g || event.pointerId !== g.id) return;
    if (!g.dragging) {
      const threshold = g.kind === 'touch' ? 8 : 5;
      if (Math.hypot(event.clientX-g.x,event.clientY-g.y) < threshold) return;
      g.dragging = true;
      g.body.inBox = true;
      g.body.el.setAttribute('data-dragging','');
      g.target.setPointerCapture(g.id);
    }
    const t = performance.now();
    let elapsed = t-g.sampleTime;
    if (elapsed >= 4) {
      // Keep a little velocity history so a single noisy event cannot dominate.
      const decay = Math.exp(-elapsed/32);
      elapsed = Math.max(8,elapsed);
      g.vx = g.vx*decay + (1-decay)*(event.clientX-g.pX)*1000/elapsed;
      g.vy = g.vy*decay + (1-decay)*(event.clientY-g.pY)*1000/elapsed;
      g.sampleTime = t;
      g.pX = event.clientX;
      g.pY = event.clientY;
    }
    g.x = event.clientX;
    g.y = event.clientY;
  },{passive:true});
  window.addEventListener('pointerup', event => finishGesture(event));
  window.addEventListener('pointercancel', event => finishGesture(event,true));
  window.addEventListener('blur', () => {
    finishGesture(null,true);
    pointerHeld = ignoreHover = null;
    markHeld();
  });
  function measure() {
    width = box.clientWidth;
    height = box.clientHeight;
    radius = Math.min(width, height/2, parseFloat(getComputedStyle(box).borderTopRightRadius) || 24);
    for (const b of bodies) {
      const {width:w,height:h} = b.el.getBoundingClientRect();
      if (b.w !== w/2 || b.h !== h/2 || (ready && !b.measured)) {
        b.w=w/2; b.h=h/2;
        shape(b);
        b.measured=ready;
      }
      if (b.inBox) wall(b, false);
    }
    queue();
  }
  function queue() {
    if (!req && active && ready && onScreen && !document.hidden && width > 60 && height) {
      req = requestAnimationFrame(step);
    }
  }
  function stop() {
    if (req) cancelAnimationFrame(req);
    req = 0;
    last = 0;
  }
  function setup() {
    finishGesture(null,true);
    stop();
    active = !reduced.matches;
    box.toggleAttribute('data-floating', active);
    box.toggleAttribute('data-static', !active);
    time = accumulator = next = 0;
    launchAt = .32;
    bodies = items.map((el, i) => {
      el.removeAttribute('data-arrived');
      el.style.removeProperty('transform');
      return { el, i, x: 0, y: 0, vx: 0, vy: 0, w: -1, h: -1, mass: 1, inBox: false, launched: false };
    });
    // Shuffle only the physics order, not the accessible reading order.
    for (let i=bodies.length-1;i>0;i--) {
      const j = Math.floor(Math.random()*(i+1));
      [bodies[i],bodies[j]] = [bodies[j],bodies[i]];
    }
    measure();
  }
  function paint(b) {
    b.el.style.transform = `translate3d(${(b.x-b.w).toFixed(2)}px, ${(b.y-b.h).toFixed(2)}px, 0)`;
  }
  function hull(points) {
    const cross = (o,a,b) => (a[0]-o[0])*(b[1]-o[1])-(a[1]-o[1])*(b[0]-o[0]);
    points.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    const half = list => {
      const out=[];
      for (const p of list) {
        while (out.length>1 && cross(out.at(-2),out.at(-1),p)<=0) out.pop();
        out.push(p);
      }
      return out.slice(0,-1);
    };
    return [...half(points),...half(points.reverse())];
  }
  function logoOutline(img) {
    if (masks.has(img)) return masks.get(img);
    if (!img.naturalWidth || !img.naturalHeight) return null;
    const canvas = document.createElement('canvas');
    const n=canvas.width=canvas.height=72, pixels=[], rows=[];
    try {
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(img,0,0,n,n);
      const data=ctx.getImageData(0,0,n,n).data;
      for(let y=0;y<n;y++) {
        const spans=[];
        let start=-1;
        for(let x=0;x<=n;x++) {
          const i=(y*n+x)*4;
          const contrast=255-Math.min(data[i],data[i+1],data[i+2]);
          // Color-bearing pixels count; shadows and translucent resampling halos do not.
          if(x<n && data[i+3]>=145 && contrast*data[i+3]/255>=56) {
            if(start<0) start=x;
            continue;
          }
          if(start<0) continue;
          const l=start/n-.5, r=x/n-.5, t=y/n-.5, b=(y+1)/n-.5;
          spans.push([l,r]);
          pixels.push([l,t],[r,t],[r,b],[l,b]);
          start=-1;
        }
        if(spans.length) rows.push([y/n-.5,(y+1)/n-.5,spans]);
      }
    } catch {
      return null;
    }
    const mask=pixels.length>2 ? {outline:hull(pixels),rows} : null;
    masks.set(img,mask);
    return mask;
  }
  function polygonRows(points, h) {
    const count=Math.max(1,Math.ceil(h*4));
    const rows=[];
    for(let i=0;i<count;i++) {
      const t=(2*i/count-1)*h, b=(2*(i+1)/count-1)*h, y=(t+b)/2;
      let lo=Infinity, hi=-Infinity;
      for(let j=0;j<points.length;j++) {
        const [x1,y1]=points[j], [x2,y2]=points[(j+1)%points.length];
        if((y1>y)===(y2>y)) continue;
        const x=x1+(x2-x1)*(y-y1)/(y2-y1);
        lo=Math.min(lo,x); hi=Math.max(hi,x);
      }
      if(hi>lo) rows.push([t,b,[[lo,hi]]]);
    }
    return rows;
  }
  function inkTouches(a,b,dx,dy) {
    let i=0,j=0;
    const epsilon=.06;
    while(i<a.rows.length && j<b.rows.length) {
      const [top,bottom,spans]=a.rows[i], [otherTop,otherBottom,otherSpans]=b.rows[j];
      const t=otherTop+dy, edge=otherBottom+dy;
      if(Math.min(bottom,edge)-Math.max(top,t)>epsilon) {
        for(const [l,r] of spans) for(const [u,v] of otherSpans) {
          if(Math.min(r,v+dx)-Math.max(l,u+dx)>epsilon) return true;
        }
      }
      if(bottom<=edge) i++;
      if(edge<=bottom) j++;
    }
    return false;
  }
  function shape(b) {
    const img=b.el.classList.contains('is-logo') ? b.el.querySelector('img') : null;
    const traced=img && ready && logoOutline(img);
    let points;
    if (traced?.outline?.length>=3) {
      points=traced.outline.map(([x,y])=>[2*x*b.w,2*y*b.h]);
    } else {
      points=[];
      const r=Math.min(b.w,b.h,img ? 7 : (parseFloat(getComputedStyle(b.el).borderTopLeftRadius)||0));
      const exponent=squircle ? .5 : 1;
      for(let c=0;c<4;c++) for(let j=0;j<=6;j++) {
        const a=(c+j/6)*Math.PI/2, k=Math.cos(a), l=Math.sin(a);
        points.push([
          (c===0||c===3 ? b.w-r : r-b.w)+r*Math.sign(k)*Math.abs(k)**exponent,
          (c<2 ? b.h-r : r-b.h)+r*Math.sign(l)*Math.abs(l)**exponent,
        ]);
      }
    }
    b.points=points;
    b.logoMask=Boolean(traced?.outline?.length>=3);
    b.rows=b.logoMask
      ? traced.rows.map(([t,d,spans])=>[2*t*b.h,2*d*b.h,spans.map(([l,r])=>[2*l*b.w,2*r*b.w])])
      : polygonRows(points,b.h);
    b.axes=[];
    b.left=b.right=b.top=b.bottom=0;
    for(let i=0;i<points.length;i++) {
      const [x,y]=points[i], [p,q]=points[(i+1)%points.length];
      b.left=Math.max(b.left,-x); b.right=Math.max(b.right,x);
      b.top=Math.max(b.top,-y); b.bottom=Math.max(b.bottom,y);
      const d=Math.hypot(p-x,q-y);
      if(d>.001) b.axes.push([(q-y)/d,(x-p)/d]);
    }
    b.mass=Math.sqrt(Math.max(1,(b.left+b.right)*(b.top+b.bottom)));
  }
  function extent(b) {
    return [Math.max(b.left,b.right),Math.max(b.top,b.bottom)];
  }
  function launch(b) {
    const [hx, hy] = extent(b);
    let best = null;
    // Prefer a free entry lane; collisions stay active even while crossing the rim.
    for (let i=0;i<18;i++) {
      const [nx,ny] = edges[Math.floor(Math.random()*edges.length)];
      const x = nx ? (nx > 0 ? -hx-1 : width+hx+1) : random(hx+10,width-hx-radius-2);
      const y = ny ? (ny > 0 ? -hy-1 : height+hy+1) : random(hy+18,height-hy-18);
      const d = nx ? hx : hy;
      const px = x + nx*(d+8), py = y + ny*(d+8);
      let room = Infinity;
      for (const other of bodies) {
        if (!other.launched) continue;
        const [ox,oy] = extent(other);
        room = Math.min(room,Math.max(Math.abs(other.x-px)-hx-ox,Math.abs(other.y-py)-hy-oy));
      }
      if (!best || room > best.room) best = {nx,ny,x,y,room};
      if (room >= 5) break;
    }
    if (best.room < -4) return false;
    Object.assign(b,best);
    const speed = random(39,51), sideways = random(-13,13);
    b.vx = speed*b.nx + sideways*b.ny;
    b.vy = speed*b.ny + sideways*b.nx;
    b.launched = true;
    paint(b);
    b.el.setAttribute('data-arrived','');
    return true;
  }
  function wall(b, bounce = true) {
    function reflect(nx, ny) {
      const inward = b.vx*nx + b.vy*ny;
      if (!bounce || inward >= 0) return;
      b.vx -= 1.94*inward*nx;
      b.vy -= 1.94*inward*ny;
    }
    if ((b.inBox || b.nx !== 1) && b.x < b.left+inset) { b.x = b.left+inset; reflect(1,0); }
    if ((b.inBox || b.nx !== -1) && b.x > width-b.right-inset) { b.x = width-b.right-inset; reflect(-1,0); }
    if ((b.inBox || b.ny !== 1) && b.y < b.top+inset) { b.y = b.top+inset; reflect(0,1); }
    if ((b.inBox || b.ny !== -1) && b.y > height-b.bottom-inset) { b.y = height-b.bottom-inset; reflect(0,-1); }
    if (!b.inBox) return;
    // Match the frame curvature using points on the actual outline.
    const cx = width-radius, r = radius-inset, power = squircle ? 4 : 2;
    for (const [u,v] of b.points) {
      const dx=b.x+u-cx, y=b.y+v;
      const dy=y<radius ? y-radius : y>height-radius ? y-(height-radius) : 0;
      if(dx<=0 || !dy) continue;
      const d=(dx**power+Math.abs(dy)**power)**(1/power);
      if(d<=r) continue;
      b.x -= dx*(1-r/d);
      b.y -= dy*(1-r/d);
      const gx=dx**(power-1), gy=Math.sign(dy)*Math.abs(dy)**(power-1);
      const n=Math.hypot(gx,gy);
      reflect(-gx/n,-gy/n);
    }
  }
  function collide(a,b) {
    const dx=b.x-a.x, dy=b.y-a.y;
    if(dx>=a.right+b.left || -dx>=a.left+b.right ||
       dy>=a.bottom+b.top || -dy>=a.top+b.bottom) return;
    // The convex outlines supply a stable normal, not permission to bounce.
    if ((a.logoMask||b.logoMask) && !inkTouches(a,b,dx,dy)) return;
    let depth=Infinity, nx=0, ny=0;
    for (const axes of [a.axes,b.axes]) for(const [x,y] of axes) {
      let left=Infinity, right=-Infinity, near=Infinity, far=-Infinity;
      for(const [u,v] of a.points) {
        const p=u*x+v*y; left=Math.min(left,p); right=Math.max(right,p);
      }
      const offset=dx*x+dy*y;
      for(const [u,v] of b.points) {
        const p=u*x+v*y+offset; near=Math.min(near,p); far=Math.max(far,p);
      }
      const positive=right-near, negative=far-left;
      if(positive<=0||negative<=0) return;
      if(Math.min(positive,negative)<depth) {
        const sign=positive<=negative ? 1 : -1;
        depth=Math.min(positive,negative); nx=x*sign; ny=y*sign;
      }
    }
    // A grabbed logo pushes other bodies, but collisions cannot dislodge the pointer.
    const pa = isHeld(a), pb = isHeld(b);
    const ia = pa ? 0 : 1/a.mass, ib = pb ? 0 : 1/b.mass;
    if (ia+ib === 0) return;
    const share = ia/(ia+ib);
    depth = Math.min(.7,Math.max(0,depth-.15)*.64);
    a.x -= nx*depth*share; a.y -= ny*depth*share;
    b.x += nx*depth*(1-share); b.y += ny*depth*(1-share);
    const drag = gesture?.dragging ? gesture : null;
    const aVx = pa ? (drag?.body === a ? drag.dragVx : 0) : a.vx;
    const aVy = pa ? (drag?.body === a ? drag.dragVy : 0) : a.vy;
    const bVx = pb ? (drag?.body === b ? drag.dragVx : 0) : b.vx;
    const bVy = pb ? (drag?.body === b ? drag.dragVy : 0) : b.vy;
    const closing = (bVx-aVx)*nx+(bVy-aVy)*ny;
    if (closing >= 0) return;
    const j = -1.88*closing/(ia+ib);
    a.vx -= j*ia*nx; a.vy -= j*ia*ny;
    b.vx += j*ib*nx; b.vy += j*ib*ny;
  }
  function advance(dt, dragRect) {
    // Move the held logo in the same time steps as other bodies so it can
    // push them without skipping over them between pointer events.
    const g = gesture;
    if (dragRect && g?.dragging) {
      const b = g.body, x = b.x, y = b.y;
      const [dx,dy] = speedLimit(g.x-dragRect.left+g.ox-x,g.y-dragRect.top+g.oy-y,780*dt);
      b.x += dx;
      b.y += dy;
      wall(b,false);
      g.dragVx = (b.x-x)/dt;
      g.dragVy = (b.y-y)/dt;
    }
    time += dt;
    if (next < bodies.length && time >= launchAt) {
      if (launch(bodies[next])) { next++; launchAt = time + random(.48,.73); }
      else launchAt = time + .095;
    }
    for (let i=0;i<next;i++) {
      const b=bodies[i];
      if (isHeld(b)) continue;
      if (b.inBox) {
        const speed = Math.hypot(b.vx,b.vy);
        // Keep a slow drift alive without steering: only contact changes direction.
        if (speed > .01 && (speed < 11 || speed > 32)) {
          const target = Math.max(11,Math.min(32,speed));
          const scale = 1+(target/speed-1)*(1-Math.exp(-8*dt));
          b.vx *= scale;
          b.vy *= scale;
        }
      } else {
        const along = b.vx*b.nx + b.vy*b.ny;
        const nudge = Math.max(0,38-along)*(1-Math.exp(-5*dt));
        b.vx += b.nx*nudge;
        b.vy += b.ny*nudge;
      }
      b.x += b.vx*dt;
      b.y += b.vy*dt;
      if (!b.inBox && b.x >= b.left+inset && b.x <= width-b.right-inset &&
          b.y >= b.top+inset && b.y <= height-b.bottom-inset) b.inBox = true;
      wall(b);
    }
    if (!settled && next === bodies.length && bodies.every(b => b.inBox)) landed();
    for(let pass=0;pass<2;pass++) {
      for(let i=0;i<next;i++) for(let j=i+1;j<next;j++) collide(bodies[i],bodies[j]);
      for(let i=0;i<next;i++) if (!isHeld(bodies[i])) wall(bodies[i]);
    }
  }
  function landed() {
    if (settled) return;
    settled = true;
    window.portfolioBadgesLanded = true;
    window.dispatchEvent(new Event('portfolio:badges-landed'));
  }
  function step(now) {
    req = 0;
    accumulator += last ? Math.min((now-last)/1000, .05) : 0;
    last = now;
    const dragRect = gesture?.dragging ? box.getBoundingClientRect() : null;
    while (accumulator >= tick) { advance(tick,dragRect); accumulator -= tick; }
    for(let i=0;i<next;i++) paint(bodies[i]);
    queue();
  }
  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    if (onScreen) queue();
    else stop();
  }).observe(box);
  const resize = new ResizeObserver(measure);
  resize.observe(box);
  items.forEach(item => resize.observe(item));
  document.addEventListener('visibilitychange', () => document.hidden ? stop() : queue());
  reduced.addEventListener('change', setup);
  setup();
  const images = [...box.querySelectorAll('img')];
  const tag = box.querySelector('.is-tag');
  const font = getComputedStyle(tag);
  const fontLoad = document.fonts.load(`${font.fontWeight} ${font.fontSize} ${font.fontFamily}`, 'Fintech B2B B2C');
  // Wait for the videos and portrait as well (see index.html): their loading
  // work would otherwise stall the logos mid-flight.
  Promise.allSettled([fontLoad, ...images.map(img => img.decode()), window.portfolioPrimaryContent]).then(() => {
    if (!box.isConnected) return;
    ready = true;
    measure();
    if (!active) landed();
  });
}
