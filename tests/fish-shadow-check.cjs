// Read the sand and rock material passes at a fixed time, with and without
// the caster. This checks the real shader, including camera projection.
module.exports = function checkFishShadows() {
  resetScene();
  cancelAnimationFrame(sceneryFrame);
  clearTimeout(clockTimer);
  let fish=makeBenchFish('blacktip');
  const v=seabed.view, field=seabed.field;
  FishWorld.stop();
  const x=0, z=0, ground=field.sample(x,z,field.ground);
  function place(height) {
    Object.assign(fish,v.simulationAt(x,ground+height,z));
    drawFishAt(fish,fish.x,fish.y);
  }
  function pixels(target, visible, minute) {
    fish.el.style.visibility=visible ? '' : 'hidden';
    FishWorld.minuteOfDay=minute;
    seabed.due=0;
    seabed.draw(5000,1);
    const data=new Uint8Array(target.width*target.height*4);
    seabed.renderer.readRenderTargetPixels(target,0,0,target.width,target.height,data);
    return data;
  }
  function measure(target,minute) {
    const before=pixels(target,false,minute), after=pixels(target,true,minute);
    let total=0, peak=0, sumX=0, sumY=0;
    for (let i=0;i<before.length;i+=4) {
      if (target===seabed.target && before[i+3]===255) continue; // sand sentinel
      const delta=before[i+1]-after[i+1];
      if (delta<=0) continue;
      const index=i/4;
      total+=delta;
      peak=Math.max(peak,delta);
      sumX+=delta*((index%target.width+.5)*v.w/target.width);
      sumY+=delta*(v.h-(Math.floor(index/target.width)+.5)*v.h/target.height);
    }
    if (!total) throw Error('No shaded receiver pixels');
    return {x:sumX/total,y:sumY/total,peak};
  }
  place(2);
  const noon=measure(seabed.sandTarget,720), morning=measure(seabed.sandTarget,480),
    evening=measure(seabed.sandTarget,960), expected=v.projectWorld(x,ground,z);
  if (Math.hypot(noon.x-expected.x,noon.y-expected.y)>8 ||
      morning.x<=noon.x || evening.x>=noon.x) throw Error('Incorrect solar or camera projection');
  place(.5);
  const low=measure(seabed.sandTarget,720);
  if (low.peak<=noon.peak) throw Error('Shadow did not darken near sand');
  decorationBed.rocks.push({x,y:ground,z,sx:2,sy:1.2,sz:2,angle:0,tiltX:0,tiltZ:0,warmth:.5});
  decorationBed.version++;
  place(2);
  const rock=measure(seabed.target,720);
  if (rock.y>=noon.y) throw Error('Shadow did not rise onto the rock');
  fish.el.style.visibility='hidden';
  fish=makeBenchFish('sardine');
  place(2);
  const smallRock=measure(seabed.target,720);
  return {morning,noon,evening,low,rock,smallRock};
};
