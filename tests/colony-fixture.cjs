// Browser fixture. Limit the eligible palette to measure one morphology at a time.
// Rock support, visibility, root clearance, per-rock capacity and all growth use the real brush.
module.exports=function prepareColony(kind,count) {
  const bed=decorationBed,v=seabed.view,field=seabed.field,types=CoralColony.types;
  bed.clear();FishWorld.camera.restore();
  let seed=0x541e9c2,calls=0;
  const old=Math.random,kelp=kind==='kelp',target=kelp?bed.kelps:bed.corals;
  try {
    Math.random=()=>{calls++;return (seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296};
    if(!kelp)CoralColony.types=types.filter(t=>t.id===kind);
    for(let n=0;n<10000 && target.length<count;n++) {
      const p=target.length===0 ? {x:0,z:0} : v.flatAt((.02+.96*Math.random())*v.w,(.02+.96*Math.random())*v.h);
      if(kelp){bed.plantKelp(p);continue;}
      if(!bed.placeRock(p))continue;
      const rock=bed.rocks.at(-1),hit=bed.traceRock(rock,{x:p.x,y:rock.y+rock.radius+1,z:p.z},{x:0,y:-1,z:0});
      const point=hit && v.projectWorld(hit.x,hit.y,hit.z);
      if(!point || !CoralColony.paint(bed,v,field,point.x,point.y,12,1)){
        bed.rocks.pop();bed.version++;
      }
    }
  }finally{CoralColony.types=types;Math.random=old}
  if(target.length!==count)throw Error(kind+' expected '+count+' placements, got '+target.length);
  seabed.due=0;seabed.draw(1000,1);
  const first=target[0];
  window.reefFocusPoint=v.projectWorld(first.x,first.y+(kelp ? first.count*first.step : first.radius*first.type.aspect)/2,first.z);
  return {calls,seed,data:JSON.stringify(kelp ? target.map((p,i)=>[p.x,p.y,p.z,p.count,p.step,p.phase,p.stars,
    bed.habitats[i].box(),bed.habitats[i].groupCapacity]) : target.map(p=>[p.type.id,p.x,p.y,p.z,p.volume,p.radius,p.rock]))};
};
