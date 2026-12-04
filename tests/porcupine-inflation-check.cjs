// Capture the production cell renderer while a real range-entry triggers defence.
module.exports = function checkInflation() {
  resetScene();
  FishWorld.stop();
  FishWorld.start=()=>{};
  cancelAnimationFrame(sceneryFrame);
  const f=makeBenchFish('porcupinefish'), other=makeBenchFish('sardine');
  const renderer=fishL2, ctl=renderer.controls;
  const gallery=document.createElement('div');
  gallery.style.cssText='position:fixed;left:0;top:0;width:1152px;height:360px;display:flex;background:#102029;color:#d8e3e2;z-index:999999';
  Object.assign(ctl,{fixed:{x:0,y:3,z:0},manual:{yaw:-.2,pitch:0,roll:0},magnify:7,lod:0,paused:true});
  renderer.hideReef=true;
  let now=1000;
  function render(dt) {
    ctl.step=dt;
    now+=100;
    renderer.draw(now,seabed);
    return renderer.instances.get(f);
  }
  other.el.style.visibility='hidden';
  renderer.last=0;
  const s=render(0);
  s.pose.phase=1;
  s.heldSpeed=0;
  function record(label) {
    render(0);
    const card=document.createElement('figure'), name=document.createElement('figcaption');
    const canvas=document.createElement('canvas');
    canvas.width=s.canvas.width;
    canvas.height=s.canvas.height;
    canvas.getContext('2d').drawImage(s.canvas,0,0);
    card.style.cssText='width:384px;margin:0;display:grid;grid-template-rows:42px auto;justify-items:center;align-items:center';
    name.style.cssText='font:15px monospace';
    name.textContent=label;
    card.append(name,canvas); gallery.append(card);
    return s.cells.size;
  }
  const resting=record('巡游');
  Object.assign(other,{x:f.x+5,y:f.y,z:f.z});
  FishWorld.index(other);
  f.updateInflation(now);
  if (!f.inflatedUntil) throw Error('range entry did not inflate the fish');
  for(let i=0;i<20;i++) render(1/30);
  const inflated=record('异种入距后膨胀');
  if (s.morph<.99 || inflated<resting*3) throw Error('missing inflated volume');
  Object.assign(other,{x:f.x+150});
  FishWorld.index(other);
  f.updateInflation(f.inflatedUntil+1);
  if(f.inflatedUntil) throw Error('defence expiry failed');
  for(let i=0;i<20;i++) render(1/30);
  const recovered=record('到期复原');
  if(s.morph>.001 || Math.abs(recovered/resting-1)>.04) throw Error('failed to recover the rest shape');
  document.body.append(gallery);
  return {resting,inflated,recovered};
};
