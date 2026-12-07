// Square color samples inspired by the portrait reference. The source video
// frames stay intact and continue to own scroll, playback, and accessibility.
export function createPortraitPixels(portrait) {
  const layer=(width,height)=>{
    const canvas=document.createElement("canvas");
    canvas.width=width;canvas.height=height;
    return canvas;
  };
  const output=layer(240,320), pixels=layer(60,80), seam=layer(48,40);
  const ctx=output.getContext("2d",{alpha:false});
  const samples=pixels.getContext("2d",{alpha:false});
  const stitch=seam.getContext("2d");
  if(!ctx||!samples||!stitch) return;
  output.className="portfolio-portrait-color-pixels";
  output.setAttribute("aria-hidden","true");
  output.hidden=true;
  portrait.append(output);

  return (source,cable)=>{
    if(!source.naturalWidth) return;
    samples.imageSmoothingEnabled=true;
    samples.imageSmoothingQuality="high";
    samples.drawImage(source,0,0,pixels.width,pixels.height);
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(pixels,0,0,output.width,output.height);
    if(cable&&Number.isFinite(cable.exit)){
      // Keep a small, feathered view of the actual lead where it leaves the
      // crop. Otherwise a color block can erase the subpixel-sized wire.
      const halfSpread=cable.closeup?(cable.spacing??0)/2:0;
      const exits=cable.closeup
        ? [[cable.exit*output.width-halfSpread,cable.left],[cable.exit*output.width+halfSpread,cable.right]]
        : [[cable.exit*output.width,cable.slope]];
      for(const [exit,slope] of exits) {
      const startX=Math.round(exit-seam.width/2);
      const startY=output.height-seam.height;
      stitch.clearRect(0,0,seam.width,seam.height);
      stitch.imageSmoothingEnabled=true;
      stitch.drawImage(source,-startX,-startY,output.width,output.height);
      stitch.save();
      stitch.globalCompositeOperation="destination-in";
      stitch.translate(exit-startX,seam.height);
      stitch.transform(1,0,Math.max(-.85,Math.min(.85,slope||0)),1,0,0);
      stitch.scale(8,33);
      const mask=stitch.createRadialGradient(0,0,.14,0,0,1);
      mask.addColorStop(0,"#fff");
      mask.addColorStop(.46,"rgba(255,255,255,.96)");
      mask.addColorStop(.8,"rgba(255,255,255,.25)");
      mask.addColorStop(1,"transparent");
      stitch.fillStyle=mask;
      stitch.fillRect(-9,-3,18,6);
      stitch.restore();
      ctx.drawImage(seam,startX,startY);
      }
    }
    output.hidden=false;
  };
}
