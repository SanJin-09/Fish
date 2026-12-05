const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../entities/reef');
Object.assign(global,vm.runInNewContext(['landscape','decoration-models'].map(n=>fs.readFileSync(path.join(dir,n+'.js'),'utf8')).join('\n')+
  '\n({CoralColony,CoralGeometry,ReefModels,DecorationBed})',{TankView:{yaw:30,bedHeight:()=>0}}));
global.TankView={yaw:30,bedHeight:()=>0};
function stone(size=6){return {x:0,y:0,z:0,sx:size,sy:.85,sz:size*.85,angle:.17,tiltX:.04,tiltZ:-.03,radius:size*1.3,warmth:.5};}
const modules=n=>import('../entities/reef/corals/'+n+'.mjs');
test('two supported modules share a rock; coincident roots and unsupported ledges are rejected',async()=>{
 const {validate,surface,SpatialGrid}=await modules('placement'),{load}=await modules('registry');
 const bed=new DecorationBed(),rock=stone();bed.rocks.push(rock);
 const s={bed,ground:()=>0,grid:new SpatialGrid(),legacy:()=>[]},a=load('brain');
 const grow=x=>validate(s,rock,a,surface(rock,x,0),0,.4,1);
 const first=grow(0);assert(first&&first.samples.length);s.grid.add(first);
 assert.equal(grow(0),null);assert(grow(1.8));assert.equal(grow(7),null);
 for(const asset of (await modules('registry')).query())assert((await modules('placement')).pose(asset,0,0,0,0,.4,1).samples.length,asset.id);
});

test('seeded frontiers produce connected colonies at S/M/L/XL for all four species without changing old instances',async()=>{
 const {CoralSystem}=await modules('system'),{surface}=await modules('placement'),{species,width}=await modules('generator');
 for(const seed of [14,719])for(const id in species){
   const bed=new DecorationBed(),rock=stone(10);bed.rocks.push(rock);
   const s=new CoralSystem(bed,()=>0,seed),p=surface(rock,0,0),first=s.plant(rock,p,id,1.5);
   assert(first);const initial=s.record(first);
   for(let i=0;i<170 && s.items.size<27;i++)s.plant(rock,p,id,9,'brush',first);
   assert(s.items.size>=26,id+' '+s.items.size);assert.deepEqual(s.record(first),initial);
   assert.equal(s.groups.size,1);assert([...s.items.values()].every(o=>o.rock===rock&&o.asset.speciesId===id));
   assert(new Set([...s.items.values()].map(o=>o.moduleId)).size>=6);
 }
});

async function tank(seed=124,size=7){
 const {CoralSystem}=await modules('system'),{surface}=await modules('placement');
 const bed=new DecorationBed(),rock=stone(size);bed.rocks.push(rock);
 const sys=new CoralSystem(bed,()=>0,seed),point=(x=0,z=0)=>surface(rock,x,z);
 return {sys,bed,rock,point};
}
test('brush times, saturated holds, path interpolation, locked rock and cancellation',async()=>{
 const {CoralBrush}=await modules('brush');
 for(const seconds of [1,3,10]){
  const {sys,bed,rock,point}=await tank();
  const brush=new CoralBrush(sys,(x,z)=>x<6?{p:point(x,z),rock}:null,()=>{});
  brush.start(0,0,0);assert.equal(sys.items.size,1);
  for(let t=16;t<=seconds*1000;t+=16)brush.tick(t);
  assert(sys.items.size>1);assert(sys.stats.opportunities<=1+seconds*5);
  brush.move(7,0);const before=sys.items.size;brush.tick(20000);assert.equal(sys.items.size,before);
  brush.move(2,0);brush.tick(20200);brush.move(3,0);brush.tick(20400);
  const ids=[...sys.items.keys()];brush.end();brush.tick(40000);assert.deepEqual([...sys.items.keys()],ids);
  assert(sys.history());assert.equal(sys.items.size,0);assert(sys.history(true));assert.deepEqual([...sys.items.keys()],ids);
  brush.start(0,0,41000);bed.rocks.pop();brush.tick(41300);assert.equal(brush.stroke,null);
 }
 const {sys,rock,point}=await tank(3,.45);
 const brush=new CoralBrush(sys,()=>({p:point(),rock}),()=>{});brush.start(0,0,0);
 for(let t=200;t<30000;t+=200)brush.tick(t);
 const attempts=sys.stats.attempts;brush.tick(31000);assert.equal(sys.stats.attempts,attempts);
});
test('growth uses scheduled simulation time, explicit budgets, independent streams and exact save/restore',async()=>{
 const {saveReef,restoreReef}=await modules('storage');
 const {sys,rock,point}=await tank(739);
 sys.begin();const main=sys.plant(rock,point(),'staghorn',2);sys.end();
 const f=sys.families.get(main.familyId),brushState=f.brushRng;
 sys.enabled=false;sys.advance(700);assert.equal(sys.now,0);sys.enabled=true;
 const empty=saveReef(sys),other=(await tank()).sys;restoreReef(other,empty);
 for(let n=0;n<900;n++)sys.advance(.5);
 for(let n=0;n<450;n++)other.advance(1);
 assert.equal(f.brushRng,brushState);assert(sys.items.size>1);
 assert([...sys.items.values()].some(o=>o.source==='natural'&&o.maturity>.12));
 assert.deepEqual(saveReef(other).modules,saveReef(sys).modules);
 const saved=JSON.parse(JSON.stringify(saveReef(sys)));const b=(await tank()).sys;restoreReef(b,saved);
 assert.deepEqual(saveReef(b),saved);
 for(let i=0;i<900;i++){b.advance(1);sys.advance(1);}
 assert.deepEqual(saveReef(b).modules,saveReef(sys).modules);
 assert([...sys.items.values()].some(n=>n.upgraded));
 assert(sys.items.size<=49);assert(f.naturalCount<=48);
 sys.setGroup(main,false);const count=sys.items.size;sys.advance(300);assert.equal(sys.items.size,count);
 sys.setGroup(main,true);assert(f.next>sys.now);
 const n=[...sys.items.values()].at(-1);sys.begin();sys.erase(n);sys.end();
 assert(sys.cooled(rock,n));assert(sys.history());assert(sys.items.has(n.id));assert(sys.history(true));assert(!sys.items.has(n.id));
 const bad=structuredClone(saved);bad.modules[0].local[0]=200;
 const before=saveReef(b);assert.throws(()=>restoreReef(b,bad));assert.deepEqual(saveReef(b),before);
});

test('bridges merge compatible lineages, pruning splits the graph without disturbing neighboring species',async()=>{
 const {sys,rock,point}=await tank();
 const {load}=await modules('registry'),{validate}=await modules('placement');
 const add=(x,id,f=null)=>{
   const p=point(x),asset=load(id+'_juvenile_01'),o=validate(sys,rock,asset,p,0,.52,1);assert(o);
   if(!f){f=sys.family(rock,id,p);sys.families.set(f.id,f);}
   Object.assign(o,{rock,id:sys.next(),familyId:f.id,parentId:null,source:'brush',generationSeed:3,created:0,developed:0,upgraded:false,failures:0});
   sys.attach(o);return o;
 };
 const a=add(-.53,'tube'),b=add(.53,'tube');assert.equal(sys.groups.size,2);
 const bridge=add(0,'tube',sys.families.get(a.familyId));assert.equal(sys.groups.size,1);
 const c=add(1.3,'brain');assert.equal(sys.groups.size,2);
 const keep=[a,b,c].map(o=>sys.record(o));
 sys.begin();sys.erase(bridge);sys.end();assert.equal(sys.groups.size,3);
 assert.deepEqual([a,b,c].map(o=>sys.record(o)),keep);
 assert(sys.history());assert.equal(sys.groups.size,2);
 assert(sys.history(true));assert.equal(sys.groups.size,3);
});
test('editing one plant tracks naturally developed and spawned descendants by ID',async()=>{
 const {sys,rock,point}=await tank(789);sys.begin();const a=sys.plant(rock,point(),'tube',2);sys.end();
 const f=sys.families.get(a.familyId);for(let t=0;t<12;t++)sys.event(f,true);
 const natural=[...sys.items.keys()];assert(natural.length>2);
 assert(sys.history());assert.equal(sys.items.size,0);
 assert(sys.history(true));assert.deepEqual([...sys.items.keys()].sort((a,b)=>a-b),natural.sort((a,b)=>a-b));
});
test('failure at a prospective mature footprint preserves the existing plant',async()=>{
 const {sys,rock,point}=await tank(96),{load}=await modules('registry'),{validate}=await modules('placement');
 const p=point(),f=sys.family(rock,'brain',p);sys.families.set(f.id,f);
 const a=validate(sys,rock,load('brain_juvenile_01'),p,0,.5,.98);
 Object.assign(a,{rock,id:sys.next(),familyId:f.id,source:'natural',parentId:null,generationSeed:4,created:0,developed:0,failures:0,upgraded:false});sys.attach(a);
 const block=validate(sys,rock,load('brain_juvenile_01'),point(.68),0,.5,1);
 assert(block);Object.assign(block,{rock,id:sys.next(),familyId:f.id,source:'brush',failures:0});sys.attach(block);
 f.bio=100;sys.develop(a,f);
 assert.equal(sys.items.get(a.id).moduleId,'brain_juvenile_01');assert(sys.items.has(block.id));
});

test('a shape change across adjacent stone facets saves the new attachment slope',async()=>{
 const {sys,rock,point}=await tank(719);
 const {validate}=await modules('placement'),{load}=await modules('registry');
 const {saveReef,restoreReef}=await modules('storage');
 const plant=sys.plant(rock,point(),'brain',1),target=load('brain_edge_02');
 const location=[point(-1,0),point(0,1),point(1,0)].find(p=>Math.abs(p.dx-plant.dx)+Math.abs(p.dz-plant.dz)>.0001);
 assert(location);
 const next=validate(sys,rock,target,location,plant.yaw,plant.scale,1,plant);assert(next);
 const slope=[next.dx,next.dz];assert.equal(sys.replace(plant,next),next);assert.deepEqual([next.dx,next.dz],slope);
 const saved=saveReef(sys),copy=(await tank()).sys;restoreReef(copy,saved);
 assert.deepEqual(saveReef(copy),saved);
});

test('slope, scrub, foreign stone and overhanging crown use independent support and volume checks',async()=>{
 const {sys,bed,rock,point}=await tank();
 const {load}=await modules('registry'),{validate,surface}=await modules('placement'),asset=load('table');
 const p=point();assert(validate(sys,rock,asset,p,45,.42,1));
 bed.tufts.push({x:p.x,z:p.z,radius:1});assert.equal(validate(sys,rock,asset,p,45,.42,1),null);bed.tufts.pop();
 bed.rocks.push({...rock,y:rock.y+.8});assert.equal(validate(sys,rock,asset,p,45,.42,1),null);bed.rocks.pop();
 const tilted={...stone(2),tiltZ:1.12,sy:2};let checked=0;
 for(let x=-2.3;x<2.3;x+=.07){const q=surface(tilted,x,.1);if(q&&q.up<.44){assert.equal(validate(sys,tilted,asset,q,0,.35,1),null);checked++;}}
 assert(checked);
 const small=stone(.12);assert.equal(validate(sys,small,asset,surface(small,0,0),0,.42,1),null);
});
test('per-colony pause, simulation speed, caps and post-pruning cooldown constrain new growth',async()=>{
 const {sys,rock,point}=await tank(1);
 const a=sys.plant(rock,point(),'tube',1);const f=sys.families.get(a.familyId);
 sys.speed=0;sys.advance(1000);assert.equal(sys.now,0);
 sys.speed=4;sys.advance(2);assert.equal(sys.now,8);sys.setGroup(a,false);
 sys.advance(200);assert.equal(sys.items.size,1);sys.setGroup(a,true);sys.advance(.01);assert.equal(sys.items.size,1);
 sys.limit=3;for(let i=0;i<50;i++)sys.event(f,true);
 assert.equal(sys.items.size,3);const target=[...sys.items.values()].at(-1);
 sys.erase(target);
 for(let i=0;i<14;i++)sys.event(f,true);
 for(const n of sys.items.values())if(n.id>target.id)assert(!sys.rootsInCooldown(n.rock,n));
});

test('every asset and supported yaw fits a broad outcrop; individual maturation leaves embedded vertices fixed',async()=>{
 const {sys,rock,point}=await tank(5,10),{query}=await modules('registry'),{validate}=await modules('placement'),{species}=await modules('generator');
 for(const a of query())for(const yaw of a.allowedOrientations){
   const p=point(),scale=species[a.speciesId].scale,young=validate(sys,rock,a,p,yaw,scale,.12);
   assert(young,a.id+" yaw "+yaw+" "+sys.reason);const grown=validate(sys,rock,a,p,yaw,scale,1,young);assert(grown);
   const sample={x:.02,y:-.08,z:-.06};assert.deepEqual(grown.transform(sample),young.transform(sample));
   assert.deepEqual(grown.footprints,young.footprints);
 }
});
test('a saturated stroke wakes after accumulated sub-threshold pointer moves',async()=>{
 const {sys,rock,point}=await tank(),{CoralBrush}=await modules('brush');
 sys.limit=0;const b=new CoralBrush(sys,(x,z)=>({rock,p:point(x,z)}),()=>{});
 b.start(0,0,0);for(let t=200;t<=12000;t+=200)b.tick(t);
 assert(b.stroke.fail>=3);
 for(let i=1;i<=20;i++)b.move(.018*i,0);
 assert.equal(b.stroke.fail,0);
});

test('free space and equal simulated age produce species-specific maturation',async()=>{
 const {species}=await modules('generator'),{load}=await modules('registry'),{validate}=await modules('placement');
 const maturity={};
 for(const id of Object.keys(species)){
   const {sys,rock,point}=await tank(739),p=point(),f=sys.family(rock,id,p);
   const o=validate(sys,rock,load(id+'_juvenile_01'),p,0,species[id].scale,.12);assert(o);
   sys.families.set(f.id,f);
   Object.assign(o,{rock,id:sys.next(),familyId:f.id,source:'natural',generationSeed:9,created:0,developed:0,failures:0});
   sys.attach(o);f.bio=55;sys.develop(o,f);maturity[id]=sys.items.get(o.id).maturity;
   assert(Math.abs(maturity[id]-(.12+.5*species[id].rate))<1e-10);
 }
 assert(maturity.staghorn>maturity.table&&maturity.table>maturity.tube&&maturity.tube>maturity.brain);
});
