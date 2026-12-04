// Runs inside the real page. Freeze CSS time as well as the simulation clock:
// the legacy glyph bounding boxes participate in horizontal wrap decisions.
module.exports = async function replay(legacy) {
  resetScene();
  FishWorld.stop();
  FishWorld.start = () => {};
  cancelAnimationFrame(sceneryFrame);
  clearTimeout(clockTimer);
  const style = document.createElement('style');
  style.textContent = '*,*::before,*::after{animation-play-state:paused!important}';
  document.head.append(style);
  fishL2.enabled = !legacy;
  let now = 1000, rng = 90217, calls = 0;
  performance.now = () => now;
  Math.random = () => { calls++; return (rng = (Math.imul(rng,1664525)+1013904223)>>>0)/4294967296; };
  const sites = decorationBed.habitats;
  for (const x of [720,820]) sites.push({groupCapacity:4,z:86,
    box:()=>({left:x-16,right:x+16,top:580,bottom:640,width:32,height:60})});
  const shark = makeBenchFish('blacktip'), puffer = makeBenchFish('porcupinefish');
  const prey = Array.from({length:10},()=>makeBenchFish('sardine'));
  const group = new Set(prey);
  function place(f,x,y,z) {
    Object.assign(f,{x,y,z,goalZ:z});
    drawFishAt(f,x,y,z);
    FishWorld.index(f);
  }
  place(shark,200,340,80);
  place(puffer,715,566,86);
  prey.forEach((f,i)=>{place(f,315+8*i,340+i,80); f.group=group;});
  // Exercise the registered predator's probability branch with a qualifying school.
  for (let attempt=0; attempt<128 && !shark.target; attempt++) shark.chooseCourse();
  if (!shark.target) throw Error('shark never selected the qualifying school');
  shark.pause=0;
  const fish=[shark,puffer,...prey], samples=[];
  const ids = set => set && [...set].map(f=>f.smallFishId);
  let inflatedFrames=0, deflated=false, scattered=0, perched=0, wraps=0;
  for (let frame=1; frame<=900; frame++) {
    now = 1000+frame*1000/60;
    if (frame===100) place(prey[0],puffer.x+4,puffer.y,puffer.z);
    if (frame===580) place(shark,innerWidth+shark.bodyLength,320,80);
    FishWorld.frame(now);
    if (frame%2===0) {
      fishL2.controls.lod=frame<300?-1:frame<600?4:0;
      fishL2.controls.fixed=frame>=430 && frame<540?{x:10000,y:1,z:0}:null;
      fishL2.draw(now,seabed);
    }
    if (puffer.inflatedUntil) inflatedFrames++; else if(inflatedFrames) deflated=true;
    scattered=Math.max(scattered,shark.target?.startled?.size??0);
    if (puffer.target) perched++;
    if (shark.crossing) wraps++;
    const run=shark.target, perch=puffer.target;
    samples.push(JSON.stringify([rng,calls,ids(puffer.inRange),puffer.inflatedUntil,puffer.inflatedMargin,
      puffer.fast,perch && [sites.indexOf(perch.cluster),perch.x,perch.y],run &&
      [ids(run.members),ids(run.startled),run.remaining,run.heading,run.planar,run.vertical,run.centerSide],
      fish.map(f=>[f.x,f.y,f.z,f.drawX,f.drawY,f.drawZ,f.goalZ,f.speed,f.heading,f.direction,f.course,
        f.cruiseHeading,f.pitch,f.tailPhase,f.pause,f.charge,f.decision,f.depthHeading,f.pushX,f.pushY,
        f.pushZ,f.avoidZ,f.fleeTime,f.regroupTime,ids(f.group),f.crossing,f.nextTick,f.bodyLength,
        f.bodyHeight,f.el.style.visibility])]));
  }
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(samples.join('\n')));
  return {hash:Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join(''),
    rng,calls,inflatedFrames,deflated,scattered,perched,wraps};
};
