// Run in the live page with the normal FishWorld scheduler, real font metrics,
// habitat proxies and reef depth. The harness owns the clock for this replay.
module.exports = async function replaySchool(legacy, trio = false) {
  resetScene();
  FishWorld.stop();
  cancelAnimationFrame(sceneryFrame);
  clearTimeout(clockTimer);
  FishWorld.start = () => {};
  fishL2.enabled = !legacy;
  const css=document.createElement('style');
  css.textContent='.trevally-body-section,.small-fish > span {animation-play-state:paused !important}';
  document.head.append(css);
  let seed=7043, calls=0, now=1000;
  Math.random=()=>{
    calls++;
    return (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  };
  performance.now=()=>now;
  // The next reef update was scheduled on the browser's clock before this replay.
  seabed.due=0;
  decorationBed.plantKelp({x:-4,z:0});
  decorationBed.plantKelp({x:6,z:3});
  const sites=decorationBed.habitats;
  const fish=Array.from({length:12},(_,i)=>{
    const f=trio ? makeBenchFish(['emperor-angelfish','trevally','cornetfish'][i%3])
      : Clownfish.add(fishLayer,sites,Clownfish.species[1+i%2]);
    f.x=innerWidth*.45+i*7; f.y=innerHeight-48; f.z=85+i;
    FishWorld.index(f);
    return f;
  });
  // Exercise the true sprite extent and preserve the distance travelled past it.
  fish[0].x=innerWidth+80;
  const frames=[];
  let wraps=0;
  for(let i=1;i<=600;i++) {
    now=1000+i*1000/60;
    if(i===160) SmallFish.repel(fish[3].screenX,fish[3].screenY,96);
    FishWorld.frame(now);
    if(i%2===0) {
      fishL2.controls.lod=i<200 ? -1 : i<400 ? 4 : 0;
      fishL2.controls.fixed=i>=200 && i<300 ? {x:1e4,y:0,z:0} : null;
      seabed.draw(now,1);
      fishL2.draw(now,seabed);
    }
    const rows=fish.map(f=>[
      f.speciesKey,f.x,f.y,f.z,f.vx,f.vy,f.speed,f.pitch,f.facing,f.goalZ,
      f.resting,f.remaining,f.soloUntil,f.targetX,f.targetY,f.avoidZ,f.crowded,
      f.escapeUntil,f.pushX,f.pushY,f.schoolZ,f.nextTick,f.crossing,
      [...f.group].map(g=>g.smallFishId),sites.indexOf(f.group.habitat),sites.indexOf(f.group.destination)
    ]);
    if(trio) fish.forEach((f,j)=>rows[j].push(f.course,f.heading,f.pause,f.decision,f.cruiseHeight,
      f.finPhase,f.tailPhase,f.bodyLength,f.bodyHeight,f.drawZ,f.el.style.visibility));
    if(fish[0].crossing && fish[0].last===now) wraps++;
    frames.push(JSON.stringify([calls,seed,rows]));
  }
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(frames.join('\n')));
  return {sha256:Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join(''),
    seed,calls,wraps,sites:sites.length};
};
