// Run through sardine-benchmark.cjs --reef-l2 [checkout]. Both revisions use this driver.
const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
module.exports=async function reefBenchmark(ev,c) {
  const prefix=process.env.REEF_SAMPLE || 'after';
  const colonies=process.argv.includes('--colonies');
  const repeat=colonies && process.argv.includes('--repeat-100');
  const kinds=colonies ? ['kelp','staghorn','brain','tube','table'] : ['rock','grass'];
  const output=path.resolve(colonies?'docs/kelp-coral-l2':'docs/reef-l2');
  fs.mkdirSync(output,{recursive:true});
  const results={environment:await ev('[navigator.userAgent,innerWidth,innerHeight,devicePixelRatio,seabed.constructor.name]'),samples:[]};
  if(colonies && process.argv.includes('--ecology')){
    const result=await ev('('+require('./colony-replay.cjs').toString()+')('+!process.argv.includes('--no-sampling')+')');
    const baseline=path.join(output,'before-ecology.json');
    if(prefix==='after')require('node:assert/strict').deepEqual(result,JSON.parse(fs.readFileSync(baseline,'utf8')));
    const suffix=process.argv.includes('--no-sampling')?'-no-sampling':'';
    fs.writeFileSync(path.join(output,prefix+'-ecology'+suffix+'.json'),JSON.stringify(result,null,2)+'\n');
    console.log(result);return;
  }
  await ev(`cancelAnimationFrame(sceneryFrame); FishWorld.stop(); clearTimeout(clockTimer);
    if (!seabed.renderer) throw Error('WebGL required for benchmark');
    window.prepareReef = (kind,count)=>{
      const bed=decorationBed; bed.clear(); FishWorld.camera.restore();
      for(const fish of [...FishWorld.fish]) fish.remove();
      let seed=0x541e9c2,calls=0; const random=Math.random;
      try{
        Math.random=()=>{calls++;return (seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296};
        const v=seabed.view;
        for(let n=0;n<10000 && bed.rocks.length+bed.tufts.length<count;n++){
          const p=n===0 ? {x:0,z:0} : v.flatAt((.02+.96*Math.random())*v.w,(.02+.96*Math.random())*v.h);
          if(kind==='rock') bed.placeRock(p); else bed.plantTuft(p);
        }
      }finally{Math.random=random}
      if(bed.rocks.length+bed.tufts.length!==count) throw Error('placement failed');
      seabed.due=0;seabed.draw(1000,1);
      return {calls,seed,data:JSON.stringify([bed.rocks,bed.tufts])};
    };
    window.zoomReef=(z)=>{const v=seabed.view,cam=FishWorld.camera;
      const p=window.reefFocusPoint??v.projectWorld(0,1,0);cam.scale=z;cam.x=v.w/2-z*p.x;cam.y=v.h/2-z*p.y;
      cam.world.style.transform='matrix('+[z,0,0,z,cam.x,cam.y]+')';seabed.due=0;seabed.draw(1000,1)};
  `);
  if(colonies)await ev('window.prepareReef='+require('./colony-fixture.cjs').toString());
  if(colonies && process.argv.includes('--pacing-check')){
    await ev("prepareReef('brain',100)");
    const samples=await ev(`(async()=>{
      const tick=()=>new Promise(requestAnimationFrame),result={};
      for(const mode of ['active','frozen']){
        const all=[],afterDraw=[],afterIdle=[];let drew=false;
        let last=await tick();
        for(let i=0;i<840;i++){
          const now=await tick(),dt=now-last;last=now;
          if(i>=120){all.push(dt);(drew?afterDraw:afterIdle).push(dt);}
          drew=mode==='active' && now>=seabed.due;
          if(mode==='active')seabed.draw(now,1);
        }
        const stats=v=>({n:v.length,p95:v.length?v.sort((a,b)=>a-b)[Math.ceil(.95*v.length)-1]:null,
          over9:v.filter(n=>n>9).length});
        result[mode]={all:stats(all),afterDraw:stats(afterDraw),afterIdle:stats(afterIdle)};
      }
      return result;
    })()`);
    fs.writeFileSync(path.join(output,prefix+'-pacing.json'),JSON.stringify(samples,null,2)+'\n');
    console.log(samples);return;
  }
  if(colonies && process.argv.includes('--canvas-load')){
    await ev(`const canvasFallback=document.querySelector('#seabed').cloneNode(false);
      document.querySelector('#seabed').replaceWith(canvasFallback);
      decorationBed.traceRock=CoralColony.traceEllipsoid;
      seabed=new Seabed(canvasFallback,decorationBed);seabed.draw(0,1);`);
    const cases=[];
    for(const kind of kinds){
      await ev('prepareReef('+JSON.stringify(kind)+',100)');
      const ms=await ev(`(async()=>{
        const samples=[];
        for(let i=0;i<12;i++){
          await new Promise(requestAnimationFrame);
          const t=performance.now();seabed.due=0;seabed.draw(2000+i*250,1);
          if(i>=2)samples.push(performance.now()-t);
        }
        return samples;
      })()`);
      cases.push({kind,count:100,ms});
    }
    fs.writeFileSync(path.join(output,prefix+'-canvas.json'),JSON.stringify(cases,null,2)+'\n');
    console.log(cases);return;
  }
  if(process.argv.includes('--with-fish')){
    const mixed=[];
    for(const kind of kinds){
      await ev('prepareReef('+JSON.stringify(kind)+',100)');
      mixed.push({kind,...await ev(`(async()=>{
        const fish=makeBenchFish('blacktip');FishWorld.stop();
        Object.assign(fish,{x:innerWidth*.5,y:innerHeight*.75,z:90});
        drawFishAt(fish,fish.x,fish.y);fishL2.create(fish);
        const tick=()=>new Promise(requestAnimationFrame),fps=[],times=[];
        let start=await tick(),last=start;
        seabed.due=0;seabed.draw(start,1);fishL2.draw(start,seabed);
        for(let i=0;i<360;i++){
          const now=await tick();fps.push(now-last);last=now;
          fish.x=innerWidth*(.5+.1*Math.sin(i/100));drawFishAt(fish,fish.x,fish.y);
          const t=performance.now(),refresh=now>=seabed.due;
          seabed.draw(now,1);if(refresh)times.push(performance.now()-t);
          fishL2.draw(now,seabed);
        }
        fish.destroy?.();resetScene();FishWorld.stop();cancelAnimationFrame(sceneryFrame);
        return {fps:360000/(last-start),p95:fps.sort((a,b)=>a-b)[341],
          sceneryMs:times.reduce((s,n)=>s+n,0)/times.length,draws:times.length,ms:last-start};
      })()`)});
    }
    fs.writeFileSync(path.join(output,prefix+'-with-fish.json'),JSON.stringify(mixed,null,2)+'\n');
    console.log(mixed);return;
  }
  // Interleave visual updates with both brushes. Three.js resource creation
  // itself consumes Math.random for UUIDs, even when placements are identical.
  if(!colonies)results.replay=await ev(`(()=>{
    const old=Math.random,bed=decorationBed,v=seabed.view;let seed=123456,calls=0;
    bed.clear();seabed.draw(300,1);
    const log=[];
    try {
      Math.random=()=>{calls++;return (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296};
      for(let i=0;i<18;i++) {
        const kind=i%3===0?'rock':'grass';
        bed.stamp(v,seabed.field,v.w*(.1+.8*(i%6)/5),v.h*(.25+.25*Math.floor(i/6)),12,1,kind);
        seabed.due=0;seabed.draw(400+i*100,1);
        log.push([calls,seed,bed.rocks.length,bed.tufts.length]);
      }
    }finally{Math.random=old}
    return log;
  })()`);
  for(const kind of kinds) for(const count of (repeat?[100]:[1,10,30,100])) {
    const state=await ev('prepareReef('+JSON.stringify(kind)+','+count+')');
    if(count===1) for(const [view,z] of [['overview',1],['focus',kind==='kelp'?2:4]]) {
      if(z!==1) await ev('zoomReef('+z+')');
      const shot=await c('Page.captureScreenshot',{format:'png'});
      fs.writeFileSync(path.join(output,[prefix,kind,view].join('-')+'.png'),Buffer.from(shot.data,'base64'));
    }
    await ev('FishWorld.camera.restore(); seabed.due=0; seabed.draw(2000,1)');
    const timing=await ev(`(async()=>{
      const tick=()=>new Promise(requestAnimationFrame), frame=[],cpu=[];
      const mem=performance.memory?.usedJSHeapSize;
      const renderer=seabed.renderer,gl=renderer.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');
      const gpu=[],queries=[],stage={},original=renderer.render;
      renderer.render=function(scene,camera) {
        const target=renderer.getRenderTarget(),key=target===seabed.target?'decoration':target===seabed.sandTarget?'sand':'composition';
        const s=performance.now(),result=original.call(renderer,scene,camera);
        (stage[key]??=[]).push(performance.now()-s); return result;
      };
      let last=await tick(),begin=last;seabed.due=0;
      try {
        for(let i=0;i<${repeat?720:colonies?240:480};i++){
          const now=await tick();frame.push(now-last);last=now;
          if(now<seabed.due){seabed.draw(now,1);continue;}
          const query=ext ? gl.createQuery() : null;
          if(query)gl.beginQuery(ext.TIME_ELAPSED_EXT,query);
          const start=performance.now();seabed.draw(now,1);cpu.push(performance.now()-start);
          if(query){gl.endQuery(ext.TIME_ELAPSED_EXT);queries.push(query);}
        }
      }finally{renderer.render=original}
      const heapDelta=performance.memory?.usedJSHeapSize-mem;
      // Read queries outside the frame sample. Results are GPU elapsed time.
      if(queries.length){gl.finish();await tick();await tick();}
      const valid=ext && !gl.getParameter(ext.GPU_DISJOINT_EXT);
      for(const q of queries){
        if(valid && gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE))
          gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);
        gl.deleteQuery(q);
      }
      const avg=a=>a.reduce((s,n)=>s+n,0)/Math.max(1,a.length);
      const t=seabed.target,buf=new Uint8Array(t.width*t.height*4);
      renderer.readRenderTargetPixels(t,0,0,t.width,t.height,buf);
      let coverage=0;for(let i=3;i<buf.length;i+=4)if(buf[i]!==255)coverage++;
      const objects=${colonies?'decorationBed.kelps.length+decorationBed.corals.length':'decorationBed.rocks.length+decorationBed.tufts.length'};
      return {ms:last-begin,fps:1000/avg(frame),p95:frame.sort((a,b)=>a-b)[Math.ceil(.95*frame.length)-1],
        draws:cpu.length,cpu:avg(cpu),gpuSamples:gpu.length,gpu:gpu.length?avg(gpu):null,
        stages:Object.fromEntries(Object.entries(stage).map(([k,v])=>[k,avg(v)])),heapDelta,
        lod:${colonies ? '(seabed.kelp??seabed.coral)?.ranges ? {0:objects-(seabed.kelp??seabed.coral).reduced,1:(seabed.kelp??seabed.coral).reduced} : null' : 'seabed.gridMode ? {[seabed.grass?.lod??0]:objects} : null'},coverage};
    })()`);
    results.samples.push({kind,count,seed:state.seed,rngCalls:state.calls,placementHash:crypto.createHash('sha256').update(state.data).digest('hex'),...timing});
    console.log(kind,count,timing);
  }
  if(!repeat && prefix==='after' && fs.existsSync(path.join(output,'before.json'))) {
    const before=JSON.parse(fs.readFileSync(path.join(output,'before.json'),'utf8'));
    if(before.environment.slice(1,4).join()===results.environment.slice(1,4).join()) {
      const assert=require('node:assert/strict');
      assert.deepEqual(results.replay,before.replay);
      const replayFields=samples=>samples.map(({kind,count,placementHash,seed,rngCalls})=>[kind,count,placementHash,seed,rngCalls]);
      assert.deepEqual(replayFields(results.samples),replayFields(before.samples));
    }
  }
  fs.writeFileSync(path.join(output,prefix+(repeat?'-repeat-100':'')+'.json'),JSON.stringify(results,null,2)+'\n');
};
