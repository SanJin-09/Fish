const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
module.exports=async function verify(ev,c,wait){
 const out=path.resolve('docs/coral-growth');fs.mkdirSync(out,{recursive:true});
 for(let i=0;i<80&&!await ev('!!window.coralEditor');i++)await wait(100);
 await ev(`(async()=>{
   const {surface}=await import('/entities/reef/corals/placement.mjs');
   const {width}=await import('/entities/reef/corals/generator.mjs');
   const sys=coralEditor.system;
   window.coralTest={
     sys,surface,width,rock(x=0,z=0,r=6){
       const rock={x,z,y:TankView.bedHeight(x,z),sx:r,sz:r*.9,sy:1.2,radius:r*1.3,angle:.17,tiltX:.025,tiltZ:-.014,warmth:.4};
       decorationBed.rocks.push(rock);decorationBed.version++;return rock;
     },
     setup(seed=719){finishBrush();decorationBed.clear();sys.seed=seed;sys.speed=0;sys.enabled=true;this.base=this.rock();this.aim=surface(this.base,0,0);
       this.zoom(3.8);seabed.due=0;seabed.draw(1000,1);},
     zoom(k){const cam=FishWorld.camera,v=seabed.view,p=v.projectWorld(0,this.aim.y+.7,0);
       cam.scale=k;cam.x=v.w/2-k*p.x;cam.y=v.h*.46-k*p.y;cam.world.style.transform='matrix('+[k,0,0,k,cam.x,cam.y]+')';},
     point(x,z){const p=surface(this.base,x,z),v=seabed.view.projectWorld(x,p.y,z),cam=FishWorld.camera;return {x:v.x*cam.scale+cam.x,y:v.y*cam.scale+cam.y};},
     fill(id,n,rock=this.base){const aim=surface(rock,rock.x,rock.z);
       let first=sys.nearest(rock,aim,id,7);
       for(let i=0;i<n*24&&(!first||sys.groups.get(first.groupId).members.size<n);i++){
         const next=sys.plant(rock,aim,id,8,'brush',first);if(!first)first=next;
       }
       return first?sys.groups.get(first.groupId).members.size:0;
     }
   };
 })()`);
 const shot=async name=>{
   await ev('seabed.due=0;seabed.draw(1000,1); new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
   const {data}=await c('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(data,'base64'));
 };
 if(process.argv.includes('--stress')){
   const rows=[];
   await ev('coralTest.setup();decorationBed.clear();FishWorld.camera.restore();window.reefHeapStart=performance.memory.usedJSHeapSize;window.reefRocks=[]');
   await c('HeapProfiler.collectGarbage');await ev('reefHeapStart=performance.memory.usedJSHeapSize');
   const baseHeap=(await c('Runtime.getHeapUsage')).usedSize;
   for(const target of [50,100,300,500,1000]){
     const row=await ev(`(async()=>{
       const t=coralTest,s=t.sys,types=['staghorn','brain','tube','table'];
       const start=performance.now(),old=s.items.size,op=s.stats.opportunities;
       while(s.items.size<${target}){
         const i=reefRocks.length,r=t.rock((i%8-3)*12,(Math.floor(i/8)-2)*11,4.4);reefRocks.push(r);
         const count=t.fill(types[i%4],Math.min(25,${target}-s.items.size),r);
         if(!count||reefRocks.length>90)throw Error('benchmark capacity '+s.items.size);
       }
       const gen=performance.now()-start,generated=s.items.size-old,genAttempts=s.stats.attempts,genRejected=genAttempts-s.stats.valid,activeGroups=s.groups.size;
       const samples=[];let prev=await new Promise(requestAnimationFrame);
       for(let i=0;i<210;i++){const now=await new Promise(requestAnimationFrame);if(i>=30)samples.push(now-prev);prev=now;}
       const redraw=[];let submit=0;
       cancelAnimationFrame(sceneryFrame);
       try{
         prev=await new Promise(requestAnimationFrame);
         for(let i=0;i<120;i++){
           const now=await new Promise(requestAnimationFrame),begin=performance.now();
           seabed.due=0;seabed.draw(now,1);
           if(i>=20){redraw.push(now-prev);submit+=performance.now()-begin;}prev=now;
         }
       }finally{sceneryFrame=requestAnimationFrame(drawScenery);}
       const queryStart=performance.now();
       for(let i=0;i<2000;i++){const r=reefRocks[i%reefRocks.length];s.grid.near(r.x+.2,r.z+.1,1.2);}
       const query=(performance.now()-queryStart)/2000;
       const countBeforeGrowth=s.items.size,oldEvents=s.stats.growthEvents;
       const beforeGrowthOps=s.stats.opportunities;
       const growthStart=performance.now();s.speed=1;s.advance(30,4);s.speed=0;
       const growthMs=performance.now()-growthStart,countAfter=s.items.size;
       // Time six complete click requests (including true rock/crown picking) after the fixed-count frame sample.
       const clickTimes=[];
       for(let j=0;j<6;j++){
         const r=reefRocks[j%reefRocks.length],p=t.surface(r,r.x+.2*j,r.z),sp=seabed.view.projectWorld(p.x,p.y,p.z);
         const brush=coralEditor.brush;brush.species=types[j%4];
         const clk=performance.now();brush.start(sp.x,sp.y,clk);brush.end();clickTimes.push(performance.now()-clk);
       }
       const {CoralBrush}=await import('/entities/reef/corals/brush.mjs');
       const tiny=t.rock(-180,0,.07),pin=t.surface(tiny,tiny.x,tiny.z),testBrush=new CoralBrush(s,()=>({rock:tiny,p:pin}),()=>{});
       testBrush.start(0,0,0);
       for(let n=200;n<=12000;n+=200)testBrush.tick(n);
       const calls=s.stats.attempts,idleStart=performance.now();
       for(let n=0;n<10000;n++)testBrush.tick(12500+n*201);
       const saturatedMs=(performance.now()-idleStart)/10000,idleAttempts=s.stats.attempts-calls;
       testBrush.end();decorationBed.rocks.pop();decorationBed.version++;
       return {target:${target},saturatedMs,idleAttempts,countBeforeGrowth,drawFps:100000/redraw.reduce((a,b)=>a+b,0),drawP95:redraw.sort((a,b)=>a-b)[94],submitMs:submit/100,assets:[...s.byAsset.values()].filter(b=>b.size).length,countAfter,generated,clickMs:clickTimes.reduce((a,b)=>a+b)/clickTimes.length,fps:samples.length*1000/samples.reduce((a,b)=>a+b,0),
         p95:samples.sort((a,b)=>a-b)[Math.ceil(samples.length*.95)-1],samples:samples.length,heapMB:performance.memory.usedJSHeapSize/1e6,
         heapDeltaMB:(performance.memory.usedJSHeapSize-reefHeapStart)/1e6,generationMs:gen,msPerRequest:gen/(beforeGrowthOps-op||1),queryMs:query,
         growthMs,events:s.stats.growthEvents-oldEvents,groups:activeGroups,attempts:genAttempts,rejected:genRejected,failedRequests:s.stats.failed};
     })()`);
     await c('HeapProfiler.collectGarbage');row.liveHeapMB=(await c('Runtime.getHeapUsage')).usedSize/1e6;row.retainedDeltaMB=row.liveHeapMB-baseHeap/1e6;
     assert.equal(row.countBeforeGrowth,target);assert.equal(row.idleAttempts,0);rows.push(row);console.log(row);fs.writeFileSync(path.join(out,'stress.json'),JSON.stringify(rows,null,2));
   }
   return;
 }
 const sizes={S:2,M:7,L:16,XL:29},counts={},depth={};
 for(const id of ['staghorn','brain','tube','table']){
   await ev('coralTest.setup()');
   for(const [name,n] of Object.entries(sizes)){
     const count=await ev('coralTest.fill('+JSON.stringify(id)+','+n+')');assert.equal(count,n);
     await shot(id+'-'+name);
   }
   depth[id]=await ev('('+require('./coral-growth-depth.cjs').toString()+')()');
   console.log(id,depth[id]);assert(depth[id].cells>100&&(depth[id].depthMismatch+depth[id].coverageMismatch)/depth[id].cells<.015);
   counts[id]=await ev('Array.from(coralTest.sys.items.values(),o=>o.moduleId)');
 }
 await ev("coralTest.setup(739);coralTest.fill('staghorn',1)");
 await shot('growth-initial');
 const ages=[];
 for(const minute of [120,500]){
   ages.push(await ev(`(()=>{const s=coralTest.sys;s.speed=1;while(s.now<${minute})s.advance(1);s.speed=0;return {time:s.now,count:s.items.size,upgraded:[...s.items.values()].filter(o=>o.upgraded).length};})()`));
   await shot('growth-'+minute);
   const check=await ev('('+require('./coral-growth-depth.cjs').toString()+')()');assert(check.cells>0&&check.coverageMismatch+check.depthMismatch<4);
 }
 const input=(type,p,extras={})=>c('Input.dispatchMouseEvent',{type,...p,...extras});
 const down=p=>input('mousePressed',p,{button:'left',buttons:1,clickCount:1});
 const up=p=>input('mouseReleased',p,{button:'left',buttons:0,clickCount:1});
 const brush=async()=>{await ev("document.querySelector('[data-brush=coral]').click()");return ev('coralTest.point(0,0)');};
 const holds=[];
 for(const ms of [1000,3000,10000]){
   await ev('coralTest.setup()');const p=await brush();
   await down(p);await wait(ms);await up(p);
   const count=await ev('coralTest.sys.items.size');assert(count>1);holds.push({ms,count});
   if(ms===3000)await shot('hold');
   await wait(350);assert.equal(await ev('coralTest.sys.items.size'),count);
   await ev("document.querySelector('#coral-undo').click()");assert.equal(await ev('coralTest.sys.items.size'),0);
   await ev("document.querySelector('#coral-redo').click()");assert.equal(await ev('coralTest.sys.items.size'),count);
 }
 await ev('coralTest.setup()');const p=await brush();await down(p);
 // Reproduce losing pointer capture while the primary button stays down.
 await input('mouseMoved',await ev('coralTest.point(.03,0)'),{buttons:1});
 await ev('paintSurface.releasePointerCapture(stroke.id)');
 for(let j=1;j<=10;j++){await input('mouseMoved',await ev('coralTest.point('+(.28*j)+',0)'),{buttons:1});await wait(170);}
 await up(await ev('coralTest.point(2.8,0)'));await shot('drag');
 const drag=await ev('Array.from(coralTest.sys.items.values(),o=>[o.x,o.z])');
 assert(drag.length>2,JSON.stringify(await ev('({dragCount:coralTest.sys.items.size,stats:coralTest.sys.stats,status:brushStatus.textContent})')));
 assert.equal(await ev('coralTest.sys.undoStack.length'),1);
 const dragRates=[];
 for(const delay of [12,300]){
   await ev('coralTest.setup()');const start=await brush();await down(start);
   const t=Date.now();let end=start;
   for(let j=1;j<=10;j++){
     end=await ev('coralTest.point('+(.25*j)+',0)');await input('mouseMoved',end,{buttons:1});await wait(delay);
   }
   await up(end);
   const elapsedMs=Date.now()-t,count=await ev('coralTest.sys.items.size');
   assert(count>=1&&count<=2+Math.ceil(elapsedMs/200));if(delay===300)assert(count>2);
   dragRates.push({eventDelayMs:delay,elapsedMs,count});
 }
 const controls={};
 await ev('coralTest.setup()');const q=await brush();await down(q);
 await ev("document.querySelector('#coral-species').value='brain';document.querySelector('#coral-species').dispatchEvent(new Event('change'))");
 controls.switchStops=await ev('!coralEditor.brush.stroke');await up(q);assert(controls.switchStops);
 await down(q);await ev("window.dispatchEvent(new Event('blur'))");await up(q);
 controls.blurStops=await ev('!coralEditor.brush.stroke&&paintSurface.hidden');assert(controls.blurStops);
 await brush();await down(q);await ev("window.dispatchEvent(new PointerEvent('pointercancel',{pointerId:stroke.id}))");await up(q);
 assert(await ev('!coralEditor.brush.stroke'));
 await ev("document.querySelector('#coral-species').value='staghorn';document.querySelector('#coral-species').dispatchEvent(new Event('change'))");
 await ev('coralTest.setup();window.secondRock=coralTest.rock(11,0,2);coralTest.zoom(1.4);seabed.due=0;seabed.draw(1000,1)');
 const start=await brush();await down(start);
 const across=await ev(`(()=>{const r=secondRock,p=coralTest.surface(r,r.x,r.z),s=seabed.view.projectWorld(p.x,p.y,p.z),cam=FishWorld.camera;
   return {x:s.x*cam.scale+cam.x,y:s.y*cam.scale+cam.y};})()`);
 await input('mouseMoved',across,{buttons:1});await wait(520);
 controls.lock=await ev('coralEditor.brush.stroke?.paused && coralTest.sys.items.size===1');
 assert(controls.lock);await input('mouseMoved',start,{buttons:1});await wait(250);
 await ev('decorationBed.rocks.splice(decorationBed.rocks.indexOf(coralTest.base),1);decorationBed.version++');
 await wait(200);controls.removed=await ev('!coralEditor.brush.stroke&&!coralTest.sys.items.size');assert(controls.removed);await up(start);
 await ev('coralTest.setup();coralTest.fill("tube",7)');
 controls.fileRoundtrip=await ev(`(async()=>{
   const saved=coralEditor.save(),input=document.querySelector('#coral-load'),dt=new DataTransfer();
   dt.items.add(new File([JSON.stringify(saved)],'reef.json',{type:'application/json'}));
   decorationBed.clear();input.files=dt.files;await input.onchange();
   return JSON.stringify(coralEditor.save().modules)===JSON.stringify(saved.modules);
 })()`);assert(controls.fileRoundtrip);
 await ev('coralTest.setup(739)');
 const rng=await ev(`(()=>{const s=coralTest.sys,old=Math.random;let calls=0;try{
   Math.random=()=>{calls++;return old();};
   const o=s.plant(coralTest.base,coralTest.aim,'tube',3);seabed.due=0;seabed.draw(1000,1);
   return {placed:!!o,calls};}finally{Math.random=old;}})()`);
 console.log('RNG',rng);assert.equal(rng.calls,0);
 const result={counts,holds,drag,dragRates,ages,depth,controls,rng};fs.writeFileSync(path.join(out,'browser.json'),JSON.stringify(result,null,2));
 console.log({holds,ages,drag:drag.length});
};
