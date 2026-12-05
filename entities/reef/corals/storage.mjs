import {CoralSystem} from './system.mjs';
import {load} from './registry.mjs';
import {species} from './generator.mjs';
import {surface,validate} from './placement.mjs';

const rockFields=['x','y','z','sx','sy','sz','radius','angle','tiltX','tiltZ','warmth'];
// Immutable painted stone geometry identifies the same support across exports.
function rockId(r){
  let a=2166136261,b=5381;
  for(const c of rockFields.map(k=>r[k]??0).join('/')){a=Math.imul(a^c.charCodeAt(0),16777619);b=Math.imul(b,33)^c.charCodeAt(0);}
  return 'rock-'+(a>>>0).toString(36)+'-'+(b>>>0).toString(36);
}
const number=v=>Number.isFinite(v)&&Math.abs(v)<1e12;
const moduleKeys=['id','familyId','moduleId','parentId','local','yaw','scale','maturity','dx','dz','source','created','developed','upgraded','generationSeed','failures'];
const integer=v=>Number.isSafeInteger(v)&&v>0;
function must(ok){if(!ok)throw Error('珊瑚存档数据或岩面支撑无效');}
export function saveReef(sys){
  const families=[...sys.families.values()].filter(f=>f.members.size);
  const rocks=[...new Set([...families.map(f=>f.rock),...sys.cool.map(c=>c.rock)])];
  return {format:'aquarium-coral',version:1,seed:sys.seed,serial:sys.serial,time:sys.now,enabled:sys.enabled,speed:sys.speed,cooldown:sys.cooldown,
    rocks:rocks.map(r=>({...Object.fromEntries(rockFields.map(k=>[k,r[k]??0])),rockId:rockId(r)})),
    families:families.map(({rock,members,...f})=>({...f,rockId:rockId(rock),rock:rocks.indexOf(rock)})),
    modules:[...sys.items.values()].map(o=>({...sys.record(o),rockId:rockId(o.rock),groupId:o.groupId,links:[...o.links].sort((a,b)=>a-b)})).sort((a,b)=>a.id-b.id),
    zones:sys.cool.filter(c=>c.until>sys.now).map(c=>({...c,rock:rocks.indexOf(c.rock)}))};
}
export function restoreReef(sys,data){
  must(data?.format==='aquarium-coral'&&data.version===1&&Array.isArray(data.modules)&&data.modules.length<=sys.limit);
  must([data.time,data.speed,data.cooldown,data.seed,data.serial].every(number)&&data.time>=0&&data.speed>=0&&data.speed<=1200&&data.cooldown>=0);
  must(Array.isArray(data.rocks)&&data.rocks.length<=sys.limit&&Array.isArray(data.families)&&data.families.length<=sys.limit);
  const old=sys.bed,legacy=sys.legacy().slice();
  // Reuse matching support rocks. Retain unrelated aquarium decorations and fish.
  const rocks=data.rocks.map(r=>{
    must((!r.rockId||rockId(r)===r.rockId)&&rockFields.every(k=>number(r[k]))&&Math.min(r.sx,r.sy,r.sz,r.radius)>0);
    return old.rocks.find(other=>rockFields.every(k=>(other[k]??0)===r[k]))||{...r};
  });
  const combined=[...new Set([...old.rocks,...rocks])];
  const stagedBed={rocks:combined,corals:[...legacy],coralVersion:0,kelps:old.kelps,tufts:old.tufts};
  const s=new CoralSystem(stagedBed,sys.ground,data.seed);s.now=data.time;s.serial=data.serial;
  s.speed=data.speed;s.enabled=!!data.enabled;s.cooldown=data.cooldown;
  for(const f of data.families){
    must(integer(f.id)&&!s.families.has(f.id)&&Object.hasOwn(species,f.speciesId)&&rocks[f.rock]&&
      [f.seed,f.brushRng,f.growthRng,f.bio,f.last,f.next,f.naturalCount,f.cursor,f.origin.x,f.origin.z].every(number)&&
      Array.isArray(f.centers)&&f.centers.length<=s.limit&&f.centers.every(c=>number(c.x)&&number(c.z)));
    s.families.set(f.id,{...structuredClone(f),rock:rocks[f.rock],members:new Set()});
  }
  for(const r of data.modules){
    const f=s.families.get(r.familyId);
    must(integer(r.id)&&r.id<=s.serial&&!s.items.has(r.id)&&f&&load(r.moduleId).speciesId===f.speciesId&&
      r.local.length===3&&[...r.local,r.scale,r.maturity,r.dx,r.dz,r.developed,r.created,r.generationSeed,r.failures].every(number)&&
      load(r.moduleId).allowedOrientations.includes(r.yaw)&&r.scale>0&&r.scale<=2&&r.maturity>=0&&r.maturity<=1&&
      Math.abs(r.dx)<=.701&&Math.abs(r.dz)<=.701&&['brush','natural'].includes(r.source));
    const o=s.object(Object.fromEntries(moduleKeys.map(k=>[k,r[k]]))),p=surface(f.rock,o.x,o.z);
    must(p&&Math.abs(o.dx-Math.max(-.70,Math.min(.70,p.dx)))<1e-8&&Math.abs(o.dz-Math.max(-.70,Math.min(.70,p.dz)))<1e-8&&validate(s,f.rock,o.asset,p,o.yaw,o.scale,o.maturity,o));s.attach(o);
  }
  for(const r of data.modules){
    const o=s.items.get(r.id);must((!r.rockId||r.rockId===rockId(o.rock))&&(!r.groupId||r.groupId===o.groupId)&&Array.isArray(r.links)&&r.links.length===o.links.size&&r.links.every(id=>o.links.has(id)));
  }
  s.cool=data.zones.map(c=>{must(rocks[c.rock]&&[c.x,c.z,c.radius,c.until].every(number)&&c.radius>0);return {...c,rock:rocks[c.rock]};});
  // Commit only after the entire snapshot was checked.
  sys.end();const dirty=new Set([...sys.byAsset.keys(),...s.byAsset.keys()]);
  old.rocks.splice(0,old.rocks.length,...combined);old.corals.splice(0,old.corals.length,...stagedBed.corals);
  Object.assign(sys,s,{bed:old,dirty});old.version++;old.coralVersion++;
}
