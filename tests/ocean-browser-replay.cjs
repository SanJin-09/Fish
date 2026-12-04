// Executed via CDP against either the frozen aquarium or the working tree.
module.exports = async function replayOcean(legacy) {
  resetScene(); FishWorld.stop(); FishWorld.start=()=>{};
  cancelAnimationFrame(sceneryFrame); clearTimeout(clockTimer);
  fishL2.enabled=!legacy;
  let now=1000, rng=7219, calls=0;
  Math.random=()=>{calls++;return (rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296;};
  performance.now=()=>now;
  seabed.due=0;
  decorationBed.plantKelp({x:8,z:2});
  const sites=decorationBed.habitats;
  // The current 3D coral brush does not register hover sites. Supply two
  // controlled instances of the existing reef-proxy contract for this trial.
  for (const x of [275,380]) sites.push({z:92,supportsReefHovering:true,
    box:()=>({left:x-20,right:x+20,top:565,bottom:620,width:40,height:55})});
  const keys=['grouper','grouper','grouper','mahi-mahi','mahi-mahi','mahi-mahi','sunfish','sunfish','sardine'];
  const fish=keys.map(key=>makeBenchFish(key));
  const starts=[[275,515,92],[285,515,94],[360,516,90],[1080,118,80],[300,515,93],[900,122,80],
    [580,260,50],[820,260,77],[960,120,80]];
  function place(f,x,y,z) {
    Object.assign(f,{x,y,z}); drawFishAt(f,x,y,z); FishWorld.index(f);
  }
  fish.forEach((f,i)=>place(f,...starts[i]));
  fish[0].decision=0; fish[1].decision=0;
  fish[2].x=innerWidth+fish[2].bodyLength;
  const events={wraps:0,chases:0,returns:0,frightened:0,bursts:0,pauses:0,reefChanges:0,pushedPrey:0};
  const samples=[];
  let previous=[];
  for(let frame=1;frame<=1200;frame++) {
    now=1000+frame*1000/60;
    if(frame===240) SmallFish.repel(fish[0].screenX,fish[0].screenY,96);
    if(frame===420) {
      const attacker=fish[5], prey=fish[8];
      place(attacker,600,115,80); place(prey,635,115,82);
      attacker.course=attacker.heading=0;
      // Exercise the real burst selector and repulsion cylinder in addition
      // to naturally occurring decisions during the rest of the replay.
      do {attacker.chooseCourse();} while(attacker.charge<=0);
    }
    FishWorld.frame(now);
    if(frame%2===0) {
      fishL2.controls.lod=frame<400?-1:frame<800?4:0;
      fishL2.controls.fixed=frame>=400 && frame<620?{x:1e4,y:0,z:0}:null;
      seabed.draw(now,1); fishL2.draw(now,seabed);
    }
    const flags=fish.map(f=>[!!f.excursion?.chasing,!!f.excursion && !f.excursion.chasing,
      now<f.frightUntil,f.charge>0,f.pause>0,sites.indexOf(f.reef),!!f.crossing]);
    flags.forEach((p,i)=>{
      const old=previous[i]??[false,false,false,false,false,-1,false];
      ['chases','returns','frightened','bursts','pauses'].forEach((key,j)=>{if(p[j]&&!old[j])events[key]++;});
      if(p[5]>=0 && p[5]!==old[5])events.reefChanges++;
      if(p[6]&&!old[6])events.wraps++;
    });
    if(frame>=420 && Math.abs(fish[8].pushZ??0)>1e-6) events.pushedPrey++;
    previous=flags;
    samples.push(JSON.stringify([calls,rng,fish.map(f=>[
      f.speciesKey,f.x,f.y,f.z,f.drawX,f.drawY,f.drawZ,f.speed,f.heading,f.course,f.goalZ,f.pitch,f.pause,
      f.decision,f.charge,f.burstStartSpeed,f.cruiseHeight,f.hoverHeight,sites.indexOf(f.reef),f.migrating,
      f.challengeUntil,f.excursion && [f.excursion.x,f.excursion.y,f.excursion.z,f.excursion.until,
        f.excursion.chasing,f.excursion.rival.smallFishId],f.frightUntil,f.frightZ,f.frightHeading,
      f.pushX,f.pushY,f.pushZ,f.avoidZ,f.tailPhase,f.bodyLength,f.bodyHeight,f.group&&[...f.group].map(p=>p.smallFishId),
      f.nextTick,f.crossing,f.el.style.visibility])]));
  }
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(samples.join('\n')));
  return {sha256:[...new Uint8Array(bytes)].map(n=>n.toString(16).padStart(2,'0')).join(''),rng,calls,events};
};
