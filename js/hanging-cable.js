// Two fixed ends, free point masses and inextensible links. Coordinates are CSS
// pixels relative to the left column, with gravity in the positive y direction.
export function createHangingCable(count = 30) {
  const nodes = Array.from({length:count+1},()=>({x:0,y:0,px:0,py:0,ix:0,iy:0}));
  let length=0,endX=0,endY=0,height=0,lastTime=0;
  // Fixed solver step, with a slightly quicker response in wall-clock time.
  const h=1/120, response=1.6, maxSteps=8;
  function setup(ax,ay,bx,by) {
    endX=bx;endY=by;height=by-ay;
    // Slack is fixed at layout time, not added as the portrait moves.
    length=Math.hypot(Math.max(84,Math.abs(bx-ax)),height)+2;
    const bowX=bx+(ax-bx)*.27;
    const bowY=by+Math.max(8,(length-Math.hypot(bx-ax,height))*.46);
    const a=Math.hypot(bowX-ax,bowY-ay),b=Math.hypot(bx-bowX,by-bowY);
    for(let i=0;i<=count;i++){
      const d=(a+b)*i/count;
      const [x,y]=d<a?[ax+(bowX-ax)*d/a,ay+(bowY-ay)*d/a]
        :[bowX+(bx-bowX)*(d-a)/b,bowY+(by-bowY)*(d-a)/b];
      Object.assign(nodes[i],{x,y,px:x,py:y,ix:0,iy:0});
    }
    for(let j=0;j<300;j++) step(ax,ay,bx,by,h,22);
    for(const n of nodes){n.px=n.x;n.py=n.y;}
  }
  function step(ax,ay,bx,by,dt,passes) {
    Object.assign(nodes[0],{x:ax,y:ay});
    Object.assign(nodes[count],{x:bx,y:by});
    const damp=Math.exp(-4.8*dt),g=560*dt*dt;
    for(let i=1;i<count;i++){
      const n=nodes[i],x=n.x,y=n.y;
      n.x+=((x-n.px)+n.ix*dt)*damp;
      n.y+=((y-n.py)+n.iy*dt)*damp+g;
      Object.assign(n,{px:x,py:y,ix:0,iy:0});
    }
    const link=length/count;
    for(let j=0;j<passes;j++){
      for(let k=0;k<count;k++){
        const i=j%2?count-1-k:k;
        const a=nodes[i],b=nodes[i+1];
        const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1;
        const corr=(d-link)/d*(i===0||i===count-1?1:.5);
        if(i){a.x+=dx*corr;a.y+=dy*corr;}
        if(i<count-1){b.x-=dx*corr;b.y-=dy*corr;}
      }
    }
  }
  function update(ax,ay,bx,by,time,still=false) {
    if(!length||Math.abs(by-ay-height)>1||Math.abs(bx-endX)>1||Math.abs(by-endY)>1||still){
      setup(ax,ay,bx,by);
      lastTime=time;
    }
    const stepMs=h*1000/response;
    const steps=Math.min(maxSteps,Math.floor((time-lastTime)/stepMs));
    for(let i=0;i<steps;i++) step(ax,ay,bx,by,h,26);
    if(steps>0) lastTime=steps===maxSteps?time:lastTime+steps*stepMs;
    return length;
  }
  function sample(t) {
    const s=Math.max(0,Math.min(1,t))*count;
    const i=Math.min(count-1,Math.floor(s)),u=s-i;
    const p=nodes[Math.max(0,i-1)],a=nodes[i],b=nodes[i+1],q=nodes[Math.min(count,i+2)];
    const interpolate=k=>a[k]+.5*u*((b[k]-p[k])+u*(2*p[k]-5*a[k]+4*b[k]-q[k]+u*(3*(a[k]-b[k])+q[k]-p[k])));
    return [interpolate('x'),interpolate('y')];
  }
  function brush(t,vx,vy) {
    const c=t*count;
    for(let i=1;i<count;i++){
      const n=nodes[i],w=Math.exp(-(((i-c)/2.7)**2));
      n.ix=Math.max(-105,Math.min(105,n.ix+vx*w));
      n.iy=Math.max(-90,Math.min(90,n.iy+vy*w));
    }
  }
  return {update,sample,brush};
}
