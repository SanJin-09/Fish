import {load} from './registry.mjs';
import {SpatialGrid,pose,validate,surface,distance,clamp} from './placement.mjs';
import {width,species,propose,random,connected} from './generator.mjs';

export class CoralSystem{
  constructor(bed,ground,seed=1){
    this.bed=bed;this.ground=ground;this.seed=seed>>>0;
    this.enabled=true;this.speed=1;this.cooldown=60;this.limit=1200;
    this.reset();
  }
  reset(){
    this.items=new Map();this.byAsset=new Map();this.dirty=new Set();this.groups=new Map();this.families=new Map();
    this.grid=new SpatialGrid();this.cool=[];this.undoStack=[];this.redoStack=[];this.transaction=null;
    this.serial=0;this.now=0;this.nextCheck=0;this.knownLegacy=[];this.legacyRevision=-1;
    this.stats={attempts:0,valid:0,failed:0,opportunities:0,growthEvents:0};
    this.debug=null;this.reason='';
  }
  legacy(){
    if(this.legacyRevision!==this.bed.coralVersion){
      this.knownLegacy=this.bed.corals.length===this.items.size?[]:this.bed.corals.filter(o=>!this.items.has(o.id)||this.items.get(o.id)!==o);
      this.legacyRevision=this.bed.coralVersion;
    }
    return this.knownLegacy;
  }
  traceCandidate(p,why){if(this.debug){this.debug.push({...p,why});if(this.debug.length>40)this.debug.shift();}}
  changed(){
    if(this.legacyRevision===this.bed.coralVersion)this.legacyRevision++;
    this.bed.coralVersion++;
  }
  next(){return ++this.serial;}
  family(rock,speciesId,origin){
    const id=this.next(),seed=(this.seed^Math.imul(id,2654435761))>>>0;
    return {id,budgetId:id,seed,speciesId,rock,origin:{x:origin.x,z:origin.z},centers:[{x:origin.x,z:origin.z}],brushRng:seed,growthRng:(seed^0x97c8b2d1)>>>0,
      members:new Set(),enabled:true,bio:0,last:this.now,next:this.now+12+seed%13,naturalCount:0,cursor:0};
  }
  nearest(rock,p,id,range){
    return this.grid.near(p.x,p.z,range).filter(o=>o.rock===rock&&(!id||o.asset.speciesId===id))
      .sort((a,b)=>distance(a,p)-distance(b,p))[0];
  }
  densityAt(p,id,neighbors,ignore){
    const unit=width(id),list=neighbors||this.grid.near(p.x,p.z,unit*1.25);
    return clamp(list.reduce((n,o)=>n+(o===ignore?0:clamp(1-distance(o,p)/(unit*1.5))),0)/species[id].capacity);
  }
  cooled(rock,p){return this.cool.some(c=>c.rock===rock&&c.until>this.now&&distance(c,p)<c.radius);}
  rootsInCooldown(rock,o){
    return this.cool.some(c=>c.rock===rock&&c.until>this.now&&o.footprints.some(f=>distance(c,f)<c.radius+Math.max(f.rx,f.rz)));
  }
  plant(rock,aim,id,reach,source='brush',locked=null){
    if(!this.bed.rocks.includes(rock)||this.items.size>=this.limit||!species[id])return null;
    const near=locked||this.nearest(rock,aim,id,width(id)*.85);
    const group=near&&this.groups.get(near.groupId),family=near?this.lineageFor(near):this.family(rock,id,aim);
    this.stats.opportunities++;
    const winner=propose(this,family,aim,Math.max(.12,reach),source,group);
    if(!winner)return null;
    const {o,parentId,seed}=winner;
    if(!this.families.has(family.id))this.families.set(family.id,family);
    Object.assign(o,{id:this.next(),familyId:family.id,parentId,generationSeed:seed,source,created:this.now,
      developed:family.bio,upgraded:false,failures:0});
    this.attach(o);
    if(source==='brush'&&this.transaction)this.transaction.add.push(o.id);
    if(source==='natural')for(const lineage of this.families.values())if(lineage.budgetId===family.budgetId)lineage.naturalCount++;
    if(family.centers.every(c=>distance(c,o)>width(id)*species[id].coreGap))family.centers.push({x:o.x,z:o.z});
    return o;
  }
  groupFor(o){
    const links=this.grid.near(o.x,o.z,o.radius*2+.54).filter(n=>connected(this,o,n));
    const ids=[...new Set(links.map(n=>n.groupId))].sort((a,b)=>a-b);
    const id=ids.length?Math.min(ids[0],o.id):o.id;
    let g=this.groups.get(id);
    if(!g){g={id,members:new Set()};this.groups.set(id,g);}
    for(const other of ids)if(other!==id){
      for(const n of this.groups.get(other).members){n.groupId=id;g.members.add(n);}
      this.groups.delete(other);
    }
    o.groupId=id;g.members.add(o);o.links=new Set(links.map(n=>n.id));for(const n of links)n.links.add(o.id);
  }
  updateFrontiers(o){
    const neighbors=this.grid.near(o.x,o.z,o.radius+2.6);
    for(const n of neighbors){
      const unit=width(n.asset.speciesId),step=n.radius*.75+unit*.36;
      const close=this.grid.near(n.x,n.z,step+unit*.35);
      n.frontier=[];
      for(let i=0;i<8;i++){
        const angle=i*Math.PI/4,x=n.x+step*Math.cos(angle),z=n.z+step*Math.sin(angle);
        const hit=surface(n.rock,x,z);
        if(hit&&hit.up>.46&&hit.y>this.ground(x,z)+.04&&
          !close.some(m=>m!==n&&Math.hypot(m.x-x,m.z-z)<m.radius*.56+.05))n.frontier.push(i);
      }
    }
  }
  removeRock(rock){
    const affected=new Set([...this.families.values()].filter(f=>f.rock===rock).map(f=>f.id));
    const ids=new Set();
    for(const k of affected)for(const id of [...this.families.get(k).members]){ids.add(id);this.detach(this.items.get(id));}
    this.cool=this.cool.filter(c=>c.rock!==rock);
    const valid=t=>!t.add.some(id=>ids.has(id))&&![...t.removed,...(t.saved||[])].some(r=>affected.has(r.familyId));
    this.undoStack=this.undoStack.filter(valid);this.redoStack=this.redoStack.filter(valid);
    for(const k of affected)this.families.delete(k);
  }
  attach(o){
    this.groupFor(o);this.grid.add(o);this.items.set(o.id,o);
    const f=this.families.get(o.familyId);
    if(!f.members.size&&f.sleepAt!=null){const asleep=this.now-f.sleepAt;f.last+=asleep;f.next+=asleep;delete f.sleepAt;}
    f.members.add(o.id);
    if(!this.byAsset.has(o.moduleId))this.byAsset.set(o.moduleId,new Set());
    this.byAsset.get(o.moduleId).add(o);this.dirty.add(o.moduleId);
    this.updateFrontiers(o);
    o.slot=this.bed.corals.length;this.bed.corals.push(o);this.changed();
  }
  split(g){
    this.groups.delete(g.id);const left=new Set(g.members);let components=0;
    while(left.size){
      const start=left.values().next().value,component=new Set([start]),stack=[start];left.delete(start);
      let id=start.id;
      while(stack.length){const n=stack.pop();id=Math.min(id,n.id);
        for(const k of n.links){const v=this.items.get(k);if(left.delete(v)){stack.push(v);component.add(v);}}
      }
      for(const n of component)n.groupId=id;
      this.groups.set(id,{id,members:component});components++;
    }
    if(components>1)for(const o of g.members)this.families.get(o.familyId).separated=true;
  }
  detach(o){
    const g=this.groups.get(o.groupId);g.members.delete(o);
    for(const id of o.links)this.items.get(id)?.links.delete(o.id);
    this.grid.remove(o);this.items.delete(o.id);
    const f=this.families.get(o.familyId);f.members.delete(o.id);if(!f.members.size)f.sleepAt=this.now;
    this.byAsset.get(o.moduleId).delete(o);this.dirty.add(o.moduleId);
    const last=this.bed.corals.pop();
    if(last!==o){this.bed.corals[o.slot]=last;last.slot=o.slot;}
    this.changed();this.split(g);this.updateFrontiers(o);
  }
  begin(){this.end();this.transaction={add:[],removed:[],zones:[]};}
  end(){
    const t=this.transaction;this.transaction=null;
    if(t&&(t.add.length||t.removed.length)){this.undoStack.push(t);if(this.undoStack.length>40)this.undoStack.shift();this.redoStack=[];}
    this.prune();
  }
  prune(){
    const keep=new Set();
    for(const t of [...this.undoStack,...this.redoStack])for(const r of [...t.removed,...(t.saved||[])])keep.add(r.familyId);
    for(const f of this.families.values())if(!f.members.size&&!keep.has(f.id))this.families.delete(f.id);
  }
  record(o){
    const {id,moduleId,familyId,parentId,yaw,scale,maturity,dx,dz,source,created,developed,upgraded,generationSeed,failures}=o;
    return {id,moduleId,familyId,parentId,yaw,scale,maturity,dx,dz,source,created,developed,upgraded,generationSeed,failures,
      local:[o.x-o.rock.x,o.y-o.rock.y,o.z-o.rock.z]};
  }
  object(r){
    const f=this.families.get(r.familyId),k=f.rock,[x,y,z]=r.local;
    return Object.assign(pose(load(r.moduleId),x+k.x,y+k.y,z+k.z,r.yaw,r.scale,r.maturity,r.dx,r.dz),r,{rock:k});
  }
  erase(o){
    if(!o||!this.items.has(o.id))return;
    const zone={rock:o.rock,x:o.x,z:o.z,radius:o.radius+.2,until:this.now+this.cooldown};
    if(this.transaction){this.transaction.removed.push(this.record(o));this.transaction.zones.push(zone);}
    this.cool.push(zone);this.detach(o);
    for(const n of this.grid.near(o.x,o.z,o.radius+width(o.asset.speciesId)))n.failures=0;
  }
  history(redo=false){
    this.end();const from=redo?this.redoStack:this.undoStack,to=redo?this.undoStack:this.redoStack;
    const t=from.at(-1);if(!t)return false;
    const cut=new Set(redo?t.removed.map(r=>r.id):t.add);
    // Natural descendants follow their cause. Independent brush placements survive.
    for(const o of [...this.items.values()].sort((a,b)=>a.id-b.id))if(o.source==='natural'&&cut.has(o.parentId))cut.add(o.id);
    const saved=[...cut].map(id=>this.items.get(id)).filter(Boolean).map(o=>this.record(o));
    const restore=redo?t.saved:t.removed;
    // Check against subsequent edits/growth. Restore atomically or keep history pending.
    const skipped=[...cut].map(id=>this.items.get(id)).filter(Boolean);
    for(const o of skipped)this.grid.remove(o);
    const staged=[];
    try{
      for(const r of restore||[]){
        const o=this.object(r);
        if(!this.bed.rocks.includes(o.rock)||!validate(this,o.rock,o.asset,surface(o.rock,o.x,o.z),o.yaw,o.scale,o.maturity,o))return false;
        staged.push(o);this.grid.add(o);
      }
    }finally{for(const o of staged)this.grid.remove(o);for(const o of skipped)this.grid.add(o);}
    for(const o of skipped)this.detach(o);
    for(const o of staged)this.attach(o);
    if(redo){t.removed=saved;for(const c of t.zones){c.until=this.now+this.cooldown;this.cool.push(c);}}
    else{t.saved=saved;this.cool=this.cool.filter(c=>!t.zones.includes(c));}
    from.pop();to.push(t);return true;
  }
  replace(o,n){
    // The replacement already owns its validated anchor, slope and geometry.
    // Keep the instance identity and ecological history across the shape change.
    for(const key of ['id','familyId','parentId','source','created','developed','upgraded','generationSeed','failures'])n[key]=o[key];
    n.rock=o.rock;
    // All existing structural links must survive a change of silhouette.
    if([...o.links].some(id=>!connected(this,n,this.items.get(id))))return o;
    this.detach(o);this.attach(n);return n;
  }
  develop(o,f){
    const cfg=species[f.speciesId];
    const next=clamp(o.maturity+(f.bio-o.developed)*cfg.rate/110);
    o.developed=f.bio;
    if(next>o.maturity && this.densityAt(o,f.speciesId,null,o)<.70){
      const n=validate(this,o.rock,o.asset,surface(o.rock,o.x,o.z),o.yaw,o.scale,next,o);
      if(n)o=this.replace(o,n);
    }
    if(o.maturity===1&&!o.upgraded&&o.asset.role==='juvenile'){
      const target=load(f.speciesId+(o.asset.variantId===1?'_standard_01':'_edge_02'));
      const from=o.footprints[0],root=target.footprints[0],x=from.x-o.c*root.x+o.s*root.z,z=from.z-o.s*root.x-o.c*root.z;
      const n=validate(this,o.rock,target,surface(o.rock,x,z),o.yaw,o.scale,1,o);
      if(n&&!this.rootsInCooldown(o.rock,n)&&Math.abs(n.footprints[0].y-from.y)<.08){const result=this.replace(o,n);if(result!==o)result.upgraded=true;}
    }
  }
  event(f,force=false){
    if(!f.enabled||!f.members.size||!this.enabled)return;
    if(f.separated){
      const representatives=new Map();
      for(const id of f.members){const o=this.items.get(id);representatives.set(o.groupId,o);}
      // Keep the oldest component on the original stream.
      for(const key of [...representatives.keys()].sort((a,b)=>a-b).slice(1)){
        const branch=this.lineageFor(representatives.get(key));branch.next=this.now+8+random(branch,'growthRng')*5;
      }
      f.separated=false;
    }
    const dt=this.now-f.last;f.last=this.now;f.bio+=dt;this.stats.growthEvents++;
    const conf=species[f.speciesId],ids=[...f.members].sort((a,b)=>a-b);
    for(let i=0;i<Math.min(3,ids.length);i++)this.develop(this.items.get(ids[f.cursor++%ids.length]),f);
    if(f.naturalCount>=48||this.items.size>=this.limit)return;
    const options=ids.map(id=>this.items.get(id)).filter(o=>o.maturity>=.75&&o.failures<5);
    if(!options.length)return;
    const parent=options[Math.floor(random(f,'growthRng')*options.length)];
    if([...this.groups.get(parent.groupId).members].filter(n=>n.source==='natural').length>=48)return;
    if(force||random(f,'growthRng')<1-Math.exp(-.023*dt*conf.rate)){
      const child=this.plant(f.rock,parent,f.speciesId,width(f.speciesId)*1.9,'natural',parent);
      if(!child)parent.failures++;else parent.failures=0;
    }
  }
  advance(dt,budget=4){
    if(!this.enabled||this.speed<=0||dt<=0)return;
    this.now+=dt*this.speed;if(this.now<this.nextCheck)return;
    const due=[...this.families.values()].filter(f=>f.enabled&&f.members.size&&f.next<=this.now).sort((a,b)=>a.next-b.next||a.id-b.id);
    const end=this.now;
    // Process at scheduled times, even if display updates are late.
    let done=0;
    while(due.length&&done++<budget){
      const f=due.shift();this.now=f.next;this.event(f);f.next+=8+random(f,'growthRng')*5;
      if(f.next<=end){due.push(f);due.sort((a,b)=>a.next-b.next||a.id-b.id);}
    }
    this.now=end;this.nextCheck=due.length?end:end+.25;
    if(!due.length)this.cool=this.cool.filter(c=>c.until>end);
  }
  lineageFor(o){
    const f=this.families.get(o.familyId);
    // A graph cut is immediate. Fork its clock and streams on the next edit or
    // scheduled event, so an immediate undo can reconnect the original lineage.
    if(!f.separated)return f;
    const selected=[...f.members].filter(id=>this.items.get(id).groupId===o.groupId);
    if(selected.length===f.members.size){f.separated=false;return f;}
    const id=this.next(),salt=Math.imul(id,2246822519)>>>0;
    const dest={...f,id,seed:(f.seed^salt)>>>0,brushRng:(f.brushRng^salt)>>>0,growthRng:(f.growthRng^salt)>>>0,
      separated:false,members:new Set(selected),centers:f.centers.slice()};
    this.families.set(id,dest);
    for(const k of selected){f.members.delete(k);this.items.get(k).familyId=id;}
    return dest;
  }
  setGroup(o,enabled){
    if(!o)return;
    const families=new Set([...this.groups.get(o.groupId).members].map(n=>this.lineageFor(n)));
    for(const f of families){f.enabled=enabled;f.last=this.now;f.next=this.now+10;}
  }
}
