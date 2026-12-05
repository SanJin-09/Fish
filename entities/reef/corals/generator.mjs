import {load,query} from './registry.mjs';
import {surface,validate,distance,clamp} from './placement.mjs';
export const species={
  staghorn:{scale:.43,spread:1.02,coreGap:2.1,capacity:7,rate:1,bias:[1,1,1.35,1.25,.94]},
  brain:{scale:.35,spread:.85,coreGap:1.75,capacity:6,rate:.35,bias:[.85,1.3,1.05,1.16,.85]},
  tube:{scale:.48,spread:.95,coreGap:1.85,capacity:8,rate:.65,bias:[1.2,1,1.23,.94,1.12]},
  table:{scale:.34,spread:1.28,coreGap:2.7,capacity:5,rate:.85,bias:[1,1.1,.92,1.35,1.12]}
};
const roles=['juvenile','standard','core','transition','edge'];
const weights={core:[5,25,55,15,1],body:[10,55,20,10,5],bridge:[10,25,10,45,10],edge:[25,20,0,20,35],gap:[65,10,0,10,15]};
export const scoreWeights={continuity:.25,density:.18,diversity:.23,brush:.23,compatibility:.11};
export const width=id=>load(id).worldWidth*species[id].scale;
export function random(stream,key){stream[key]=(Math.imul(1664525,stream[key])+1013904223)>>>0;return stream[key]/4294967296;}
export function field(f,p){
  const x=p.x-f.rock.x,z=p.z-f.rock.z,k=f.seed%1031,unit=width(f.speciesId);
  const noise=.5+.24*Math.sin(1.1*x/unit+k)*Math.cos(.87*z/unit-k)+.23*Math.sin(.73*x/unit+.57*z/unit+k*.4);
  const border=clamp(1-Math.hypot(x/f.rock.sx,z/f.rock.sz));
  const hub=Math.max(0,...f.centers.map(c=>1-distance(c,p)/(unit*species[f.speciesId].coreGap)));
  return clamp(.42*noise+.26*border+.32*hub);
}
export function connected(system,a,b){
  if(a.rock!==b.rock||a.asset.speciesId!==b.asset.speciesId)return false;
  if(distance(a,b)>(a.radius+b.radius)*1.32+.16)return false;
  const mid=surface(a.rock,(a.x+b.x)/2,(a.z+b.z)/2);
  return mid&&mid.up>.42&&mid.y>system.ground(mid.x,mid.z)+.03&&Math.abs(mid.y-(a.y+b.y)/2)<.3+distance(a,b)*.42;
}
function weighted(list,rng){
  let w=rng()*list.reduce((s,p)=>s+p.weight,0);
  for(const p of list)if((w-=p.weight)<=0)return p;
  return list.at(-1);
}
const assets=new Map();
export function propose(system,f,aim,reach,source,group){
  const id=f.speciesId,conf=species[id],unit=width(id),natural=source==='natural';
  const rng=()=>random(f,natural?'growthRng':'brushRng');
  if(!assets.has(id))assets.set(id,query({speciesId:id}));
  const options=assets.get(id),first=!group,good=[];
  const adjacent=first?[]:system.grid.near(aim.x,aim.z,reach+unit).filter(o=>o.groupId===group.id).sort((a,b)=>a.id-b.id);
  if(!first&&!adjacent.length)return null;
  const boundary=adjacent.filter(o=>o.frontier.length);
  for(let i=0;i<32;i++){
    system.stats.attempts++;
    const choices=boundary.length&&rng()<.82?boundary:adjacent;
    const parent=choices.length?choices[Math.floor(rng()*choices.length)]:null;
    const angle=parent?.frontier.length&&rng()<.83?
      (parent.frontier[Math.floor(rng()*parent.frontier.length)]+rng()-.5)*Math.PI/4:rng()*2*Math.PI;
    const span=parent?(parent.radius+unit*.34)*conf.spread*(.58+.70*rng()):Math.min(reach,(i<8?.46:1.5)*unit)*Math.sqrt(rng());
    const pivot=parent||aim;
    const x=first&&i===0?aim.x:pivot.x+span*Math.cos(angle),z=first&&i===0?aim.z:pivot.z+span*Math.sin(angle);
    const p=surface(f.rock,x,z);
    if(!p||p.up<.46||distance(p,aim)>reach)continue;
    if(natural&&(distance(f.origin,p)>unit*5||system.cooled(f.rock,p)))continue;
    const neighbors=system.grid.near(x,z,unit*1.25);
    const pressure=system.densityAt(p,id,neighbors);
    if(pressure>.70){system.reason='局部密度上限';continue;}
    const density=field(f,p);
    const region=pressure>.52?'gap':density>.67?'core':neighbors.length>=3?'bridge':density<.42?'edge':'body';
    const bucket=options.map(asset=>{
      const r=roles.indexOf(asset.role),repeats=neighbors.filter(o=>o.moduleId===asset.id).length;
      let w=weights[region][r]*asset.placementWeight*conf.bias[r]/(1+2.6*repeats);
      if(first)w=i<8?Number(asset.role==='standard'):i>=24?Number(asset.role==='juvenile'):w;
      if(natural)w=asset.role==='juvenile'?6/(1+repeats):asset.role==='edge'?1/(1+repeats):0;
      if(parent&&!asset.compatibility.neighborRoles.includes(parent.asset.role))w*=.55;
      if(asset.role==='core'&&!first){
        const nearCore=neighbors.some(n=>n.asset.role==='core'&&distance(n,p)<unit*conf.coreGap);
        w*=nearCore ? .18 : group.members.size>=3 ? 2.4 : 1;
      }
      return {asset,weight:w};
    }).filter(v=>v.weight>0);
    if(!bucket.length)continue;
    const asset=weighted(bucket,rng).asset;
    const yaw=asset.allowedOrientations[(Math.round(angle/(Math.PI/4))+(rng()<.62?0:Math.floor(rng()*8))+
      (asset.variantId===1&&['edge','transition'].includes(asset.role)?4:0))%8];
    const scale=conf.scale*(.91+.15*rng()),mat=natural ? .12 : 1;
    const o=validate(system,f.rock,asset,p,yaw,scale,mat);
    if(!o){system.traceCandidate(p,system.reason);continue;}
    if(natural&&system.rootsInCooldown(f.rock,o))continue;
    o.rock=f.rock;
    if(parent&&!connected(system,o,parent))continue;
    const repeats=neighbors.filter(n=>n.moduleId===asset.id).length;
    const s=scoreWeights.brush*(1-distance(p,aim)/reach)+scoreWeights.density*(1-Math.abs(density-asset.densityPreference))+
      scoreWeights.diversity/(1+repeats)+scoreWeights.continuity*(parent?1:.6)+scoreWeights.compatibility*(parent&&asset.compatibility.neighborRoles.includes(parent.asset.role)?1:.5);
    system.traceCandidate(p,'合法候选');system.stats.valid++;good.push({o,parent,weight:s*s*s});
    if(first&&asset.role==='standard'||good.length>=4)break;
  }
  if(!good.length){system.stats.failed++;return null;}
  const winner=weighted(good,rng);
  return {o:winner.o,parentId:winner.parent?.id||null,seed:Math.floor(rng()*4294967296)};
}
