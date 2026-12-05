module.exports=async function colonyReplay(sampleVisuals) {
  resetScene();FishWorld.stop();FishWorld.start=()=>{};
  cancelAnimationFrame(sceneryFrame);clearTimeout(clockTimer);
  const style=document.createElement('style');
  style.textContent='*,*::before,*::after{animation-play-state:paused!important}';document.head.append(style);
  let rng=3,calls=0,now=1000;
  performance.now=()=>now;
  Math.random=()=>{calls++;return (rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296;};
  const bed=decorationBed,view=seabed.view,placed=[];
  bed.plantKelp({x:0,z:0});bed.plantKelp({x:4,z:-2});
  for(let i=0;i<12;i++){
    const p=view.flatAt((.08+.15*(i%6))*view.w,(.32+.4*Math.floor(i/6))*view.h);
    if(!bed.placeRock(p))continue;
    const r=bed.rocks.at(-1),peak=bed.traceRock(r,{x:r.x,y:r.y+r.radius+1,z:r.z},{x:0,y:-1,z:0});
    if(peak){const screen=view.projectWorld(peak.x,peak.y,peak.z);bed.stamp(view,seabed.field,screen.x,screen.y,20,1,'coral');}
    seabed.due=0;seabed.draw(now,1);
    placed.push([calls,rng,bed.corals.map(c=>[c.type.id,c.x,c.y,c.z,c.volume,c.rock.coralCount])]);
  }
  const fish=Array.from({length:4},()=>makeBenchFish('clownfish'));
  const lamp=bed.kelps[0].stars[0];
  if(!lamp)throw Error('missing night fixture');
  const near=view.simulationAt(lamp.x,lamp.y,lamp.z);
  fish.forEach((f,i)=>{Object.assign(f,near,{x:near.x+i,goalZ:near.z});drawFishAt(f,f.x,f.y);FishWorld.index(f);});
  const trace=[JSON.stringify(placed)];
  const id=f=>f.smallFishId;
  let lit=0,occupied=0;
  for(let frame=0;frame<360;frame++){
    now=1000+frame*1000/60;
    KelpCanvas.night=frame<180?30:0;
    FishWorld.frame(now);
    if(frame%9===0)ReefKelp.lightFish(bed.kelps,fish,now*.001);
    if(sampleVisuals && frame%6===0){seabed.draw(now,frame<180?0:1);fishL2.draw(now,seabed);}
    for(const f of fish){
      if(f.kelpGlow>0)lit++;
      if(f.group.habitat)occupied++;
    }
    trace.push(JSON.stringify([calls,rng,fish.map(f=>[id(f),f.x,f.y,f.z,f.vx,f.vy,f.speed,f.resting,f.kelpGlow,
      [...f.group].map(id),bed.habitats.indexOf(f.group.habitat),bed.habitats.indexOf(f.group.destination)])]));
  }
  if(!occupied || !lit)throw Error('inactive fixture '+[occupied,lit]);
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(trace.join('\n')));
  return {hash:Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join(''),rng,calls,lit,occupied,
    types:[...new Set(bed.corals.map(c=>c.type.id))],habitats:bed.habitats.map(h=>h.groupCapacity)};
};
