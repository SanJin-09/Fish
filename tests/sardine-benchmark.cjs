const { spawn } = require('node:child_process');
// Run with Node 22+, Python and Chrome. The optional argument is the checkout to measure.
const fs = require('node:fs'),
  path = require('node:path');
const root = path.resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) || '.');
const verify = process.argv.includes('--verify');
const species = process.argv.find(a => a.startsWith('--species='))?.slice(10)
  || (process.argv.includes('--clownfish') ? 'clownfish' : 'sardine');
const speciesKey = JSON.stringify(species);
const w = Number(process.env.FISH_WIDTH || 1280),
  h = Math.round((w * 9) / 16);
const prof = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'fish-bench-'));
const wait = (n) => new Promise((r) => setTimeout(r, n));
let py,
  chrome,
  ws,
  id = 0;
const pending = new Map();
function send(method, params = {}, sessionId) {
  const req = ++id;
  ws.send(JSON.stringify({ id: req, method, params, sessionId }));
  return new Promise((resolve, reject) => pending.set(req, { resolve, reject }));
}
(async () => {
  py = spawn(
    'python',
    [
      '-B',
      '-c',
      "from black_window import Handler, ThreadingHTTPServer; s=ThreadingHTTPServer(('127.0.0.1',0),Handler); print(s.server_port,flush=True); s.serve_forever()"
    ],
    { cwd: root, windowsHide: true }
  );
  const port = await new Promise((r) => py.stdout.once('data', (b) => r(Number(b.toString().trim()))));
  chrome = spawn(
    process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    [
      '--disable-backgrounding-occluded-windows',
      '--disable-features=CalculateNativeWinOcclusion',
      '--headless=new',
      '--window-position=0,0',
      '--force-device-scale-factor=1',
      '--window-size=1920,1080',
      '--no-first-run',
      '--disable-extensions',
      '--disable-background-timer-throttling',
      '--disable-renderer-backgrounding',
      '--remote-debugging-port=0',
      '--user-data-dir=' + prof,
      'about:blank'
    ],
    { stdio: 'ignore', windowsHide: true }
  );
  let lines;
  for (let i = 0; i < 150; i++) {
    try {
      lines = fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').trim().split(/\r?\n/);
      if (lines.length > 1) break;
    } catch {}
    await wait(100);
  }
  ws = new WebSocket('ws://127.0.0.1:' + lines[0] + lines[1]);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = ({ data }) => {
    const v = JSON.parse(data);
    const p = pending.get(v.id);
    if (p) {
      pending.delete(v.id);
      if (v.error) p.reject(v.error);
      else p.resolve(v.result);
    } else if (v.method === 'Runtime.consoleAPICalled' && ['error', 'warning', 'warn'].includes(v.params.type))
      console.error(v.params.args.map((a) => a.value || a.description));
    else if (v.method === 'Runtime.exceptionThrown') console.error(v.params.exceptionDetails);
  };
  const { gpu } = await send('SystemInfo.getInfo');
  console.log('GPU', gpu.auxAttributes.glRenderer, gpu.featureStatus.gpu_compositing);
  const { targetInfos } = await send('Target.getTargets');
  const { sessionId } = await send('Target.attachToTarget', {
    targetId: targetInfos.find((j) => j.type === 'page').targetId,
    flatten: true
  });
  const c = (m, p) => send(m, p, sessionId);
  const ev = async (expression) => {
    let res = await c('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (res.exceptionDetails)
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    return res.result.value;
  };
  await c('Runtime.enable');
  await c('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: Number(process.env.FISH_DPR || 1), mobile: false });
  await c('Page.navigate', {
    url: 'http://127.0.0.1:' + port + '/' + (verify ? ('?fishLab=' + encodeURIComponent(species)) : '')
  });
  for (let i = 0; i < 120; i++) {
    if (await ev("typeof inventory === 'object' && inventory.length>0")) break;
    await wait(100);
  }
  for (let i = 0; i < 100; i++) {
    if (await ev("typeof seabed==='object' && !!seabed.view")) break;
    await wait(100);
  }
  console.log('Renderer', await ev('[seabed.constructor.name,navigator.userAgent,innerWidth,innerHeight,devicePixelRatio]'));
  await ev("timeSlider.value=720;timeSlider.dispatchEvent(new Event('input',{bubbles:true}))");
  await wait(350);
  await ev(`window.makeBenchFish = (key) => {
    const parent = fishLayer, sites = decorationBed.habitats;
    if (key === 'blacktip') return new Blacktip(parent,sites);
    if (key === 'porcupinefish') return new Porcupinefish(parent,sites);
    if (key === 'grouper') return new Grouper(parent,sites);
    if (key === 'mahi-mahi') return new MahiMahi(parent,sites);
    if (key === 'sunfish') return new Sunfish(parent,sites);
    if (key === 'trevally') return new Trevally(parent,sites);
    if (key === 'cornetfish') return new Cornetfish(parent,sites);
    if (key === 'sardine') return new Sardine(parent);
    const entry=Clownfish.species.find(s=>s.key===key);
    if (!entry) throw Error('unknown benchmark species '+key);
    return Clownfish.add(parent,sites,entry);
  }`);
  if (process.argv.includes('--legacy') && !process.argv.includes('--replay') && !process.argv.includes('--ocean-replay') && !process.argv.includes('--predator-replay')) {
    await ev('fishL2.profiles.delete('+speciesKey+')');
  }
  if (process.argv.includes('--coral-growth')) {
    await require('./coral-growth-browser.cjs')(ev,c,wait);return;
  }
  if (process.argv.includes('--coral-library')) {
    await require('./coral-library-gallery.cjs')(ev,c,wait,port);
    return;
  }
  if (process.argv.includes('--reef-pixels')) {
    await require('./reef-pixel-check.cjs')(ev,c,wait,port);
    return;
  }
  if (process.argv.includes('--reef-l2')) {
    await require('./reef-l2-benchmark.cjs')(ev,c);
    return;
  }
  if (process.argv.includes('--ground-check')) {
    console.log(await ev('('+require('./fish-ground-check.cjs').toString()+')()'));
    return;
  }
  if (process.argv.includes('--shadow-check')) {
    console.log(await ev('('+require('./fish-shadow-check.cjs').toString()+')()'));
    return;
  }
  if (process.argv.includes('--inflation-check')) {
    const result=await ev('('+require('./porcupine-inflation-check.cjs').toString()+')()');
    console.log(result);
    if (process.env.FISH_GALLERY) {
      const {data}=await c('Page.captureScreenshot',{format:'png',clip:{x:0,y:0,width:1152,height:360,scale:1}});
      fs.writeFileSync(process.env.FISH_GALLERY,Buffer.from(data,'base64'));
    }
    return;
  }
  if (process.argv.includes('--predator-replay')) {
    const replay=require('./blacktip-porcupine-replay.cjs');
    const result=await ev('('+replay.toString()+')('+process.argv.includes('--legacy')+')');
    console.log(JSON.stringify(result));
    require('node:assert/strict').deepEqual(result,{
      hash:'2009ead62d5dcbd2b0472abc43fdbbe0b3bf79bb0685d4e27f554969831a55ba',
      rng:3674379564,calls:281,inflatedFrames:301,deflated:true,scattered:10,perched:468,wraps:12
    });
    return;
  }
  if (process.argv.includes('--drag-check')) {
    await require('./fish-drag-browser.cjs')({c,ev,wait});
    return;
  }
  if (process.argv.includes('--ocean-replay')) {
    const result=await ev('('+require('./ocean-browser-replay.cjs').toString()+')('+process.argv.includes('--legacy')+')');
    console.log(JSON.stringify(result));
    require('node:assert/strict').deepEqual(result,{
      sha256:'0c53659876e6d205ab493883862ff3be2bf8e1811652acaf5cae558e462873ee',rng:981374874,calls:597,
      events:{wraps:9,chases:1,returns:1,frightened:1,bursts:2,pauses:6,reefChanges:2,pushedPrey:54}
    });
    return;
  }
  if (process.argv.includes('--replay')) {
    const trio=process.argv.includes('--trio');
    const result=await ev('('+require('./tang-browser-replay.cjs').toString()+')('+
      process.argv.includes('--legacy')+','+trio+')');
    console.log(result);
    require('node:assert/strict').deepEqual(result,trio ? {
      sha256:'ce8f6e42fa17fdcda58265e3cdf393bae43604492799ba5e036fb21091bbc549',
      seed:3254970188,calls:439,wraps:2,sites:2
    } : {
      sha256:'944c2f187673282be0b16ccbe646e54b981f6225d2a6c9323c060aef6906189a',
      seed:988235472,calls:523,wraps:2,sites:2
    });
    return;
  }
  if (process.env.FISH_SCENE_SHOTS || process.argv.includes('--scene')) {
    // Pin the same normal camera subject and daylight for before/after comparisons.
    await ev(`const subject = makeBenchFish(${speciesKey});
      FishWorld.stop(); cancelAnimationFrame(sceneryFrame); clearTimeout(clockTimer);
      const testHeight=({blacktip:.5,porcupinefish:.65,grouper:.55,'mahi-mahi':.15,sunfish:.20})[subject.speciesKey];
      Object.assign(subject,{x:innerWidth/2,y:testHeight ? innerHeight*testHeight : innerHeight-65,z:90,pitch:0});
      if(subject.facing!==undefined) subject.facing=1; else subject.heading=0;
      drawFishPose(subject); drawFishAt(subject,subject.x,subject.y);
      Object.assign(fishL2.controls,{manual:{yaw:-Math.PI/6,pitch:0,roll:0},paused:true});
      seabed.due=0;seabed.draw(1000,1);fishL2.last=0;fishL2.draw(1000,seabed);`);
    for (const view of ['overview','focus']) {
      if (view === 'focus') await ev(`FishWorld.camera.focus(subject);
        FishWorld.camera.update(performance.now()+400); fishL2.last=0;fishL2.draw(1010,seabed)`);
      const {data} = await c('Page.captureScreenshot',{format:'png'});
      if (process.env.FISH_SCENE_SHOTS)
        fs.writeFileSync(process.env.FISH_SCENE_SHOTS+'-'+view+'.png',Buffer.from(data,'base64'));
      if (await ev('fishL2.supports(subject)')) {
        if (view==='focus') await ev(`if(fishL2.instances.get(subject).profile.shape.focusSpan) {
          const keys=[...fishL2.instances.get(subject).cells.keys()];
          if(keys.some(k=>k%fishL2.cols<2 || k%fishL2.cols>fishL2.cols-3)) throw Error('long fish cropped');
        }`);
        console.log(view,await ev('('+verifyScreenshot.toString()+')('+JSON.stringify(data)+')'));
      }
    }
    if (process.argv.includes('--scene') && await ev('fishL2.supports(subject)')) {
      await c('Emulation.setDeviceMetricsOverride',{width:w-1,height:h-1,deviceScaleFactor:2,mobile:false});
      await ev(`drawFishAt(subject,subject.x,subject.y); FishWorld.camera.update(performance.now()+400);
        seabed.due=0; seabed.draw(1100,1); fishL2.last=0; fishL2.draw(1100,seabed);
        const state=fishL2.instances.get(subject);
        const k=state.cells.keys().next().value;
        if(FishWorld.camera.fishAt(2*(k%fishL2.cols)+1,2*Math.floor(k/fishL2.cols)+1)!==subject)
          throw Error('missed subject after resize');`);
      const {data}=await c('Page.captureScreenshot',{format:'png'});
      console.log('resize + DPR change',await ev('('+verifyScreenshot.toString()+')('+JSON.stringify(data)+')'));
      if(!['trevally','cornetfish','emperor-angelfish','grouper','mahi-mahi','sunfish','blacktip','porcupinefish'].includes(species)) return;
      await ev(`FishWorld.stop(); FishWorld.start=()=>{}; FishWorld.camera.restore();
        for(let i=0;i<64;i++) {
          const peer=makeBenchFish(${speciesKey});
          peer.x=(i%8+.5)*innerWidth/8; peer.y=.8*innerHeight; peer.z=(Math.floor(i/8)+.5)*Depth.range/8;
          drawFishAt(peer,peer.x,peer.y);
        }
        fishL2.last=0; fishL2.draw(1200,seabed);
        if(!fishL2.schoolCanvas || (!fishL2.schoolCanvas.dense && subject.speciesKey!=='porcupinefish'))
          throw Error('missing overview batch surface');`);
      const batch=await c('Page.captureScreenshot',{format:'png'});
      // Compare the batch screenshot against independently rasterized individual fish.
      await ev(`for (const s of fishL2.instances.values()) s.pose.update=()=>{};
        fishL2.canBatch=()=>false; fishL2.last=0; fishL2.draw(1200,seabed);`);
      console.log('dense school',await ev('('+verifyScreenshot.toString()+')('+JSON.stringify(batch.data)+')'));
    }
    return;
  }
  if (verify) {
    console.log(await ev('(' + require('./sardine-browser-checks.cjs').toString() + ')('+process.argv.includes('--colonies')+')'));
    if (process.env.FISH_GALLERY) {
      const { data } = await c('Page.captureScreenshot', {
        format: 'png',
        clip: { x: 0, y: 0, width: 1260, height: 480, scale: 1 }
      });
      fs.writeFileSync(process.env.FISH_GALLERY, Buffer.from(data, 'base64'));
    }
    return;
  }
  await ev(
    'window.benchSeed=321;Math.random=()=>((window.benchSeed=(Math.imul(window.benchSeed,1664525)+1013904223)>>>0)/4294967296)'
  );
  await ev(`window.paintCosts={};
    for(const [obj,key,label] of [[SceneBatch,'draw','legacyBatch'],[seabed.renderer,'readRenderTargetPixels','depthRead']]){
      if(!obj?.[key])continue;
      const fn=obj[key],sum=paintCosts[label]={ms:0,calls:0};
      obj[key]=function(...args){const start=performance.now();const result=fn.apply(this,args);sum.ms+=performance.now()-start;sum.calls++;return result;};
    }`);
  const measurements=[];
  const focusBench=process.argv.includes('--focus-bench');
  for (const count of focusBench ? [1] : [1, 10, 30, 100]) {
    await ev(`resetScene(); SmallFish.nextId=0; benchSeed=321;
      while(FishWorld.fish.size<${count}) makeBenchFish(${speciesKey});
      if([...FishWorld.fish].some(f=>f.speciesKey!==${speciesKey} || (f.traits.tags.includes('schooling') ? f.group.size>f.traits.groupLimit : !!f.group)))
        throw Error('population or school size mismatch');`);
    if (focusBench) await ev('FishWorld.camera.focus([...FishWorld.fish][0])');
    await wait(900);
    const result = await ev('(' + sample.toString() + ')()');
    measurements.push({count,...result});
    console.log(count,result);
  }
  if (process.env.FISH_RESULTS) fs.writeFileSync(process.env.FISH_RESULTS, JSON.stringify(measurements,null,2));
})()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(async () => {
    ws?.close();
    chrome?.kill();
    py?.kill();
    await wait(500);
    await fs.promises
      .rm(prof, { recursive: true, force: true, maxRetries: 4, retryDelay: 300 })
      .catch(() => {});
  });

async function sample() {
  const elapsed = [],
    heap = performance.memory?.usedJSHeapSize;
  let previous,
    previousStats,
    updates = 0;
  const phases = { deform: 0, raster: 0, compose: 0 },
    lods = [0, 0, 0, 0, 0];
  for (const sum of Object.values(window.paintCosts)) {
    sum.ms = 0;
    sum.calls = 0;
  }
  for (let frame = 0; frame < 601; frame++) {
    await new Promise(requestAnimationFrame);
    const now = performance.now(),
      stats = window.fishL2?.stats;
    if (previous !== undefined) elapsed.push(now - previous);
    previous = now;
    if (stats?.lods && stats !== previousStats) {
      for (const key in phases) phases[key] += stats[key];
      stats.lods.forEach((n, i) => (lods[i] += n));
      previousStats = stats;
      updates++;
    }
  }
  if (updates) {
    for (const key in phases) phases[key] /= updates;
    for (let i = 0; i < lods.length; i++) lods[i] /= updates;
  }
  return {
    additionalCPU: Object.fromEntries(
      Object.entries(window.paintCosts).map(([name, s]) => [name, s.calls ? s.ms / s.calls : null])
    ),
    fps: (elapsed.length * 1000) / elapsed.reduce((a, b) => a + b),
    durationMs: elapsed.reduce((a, b) => a + b),
    p95: elapsed.sort((a, b) => a - b)[Math.ceil(0.95 * elapsed.length) - 1],
    heapMiB: (performance.memory?.usedJSHeapSize - heap) / 1048576,
    phases: updates ? phases : null,
    meanLods: updates ? lods : null,
    updates
  };
}

async function verifyScreenshot(data) {
  const shot = new Image();
  shot.src='data:image/png;base64,'+data;
  await shot.decode();
  const copy=document.createElement('canvas');
  copy.width=shot.width; copy.height=shot.height;
  const ctx=copy.getContext('2d');
  ctx.drawImage(shot,0,0);
  const pixels=ctx.getImageData(0,0,copy.width,copy.height).data;
  const pitch=2*devicePixelRatio;
  const state=fishL2.instances.get(subject);
  const colors=new Map();
  let checked=0;
  for(const [k,[,ink]] of state.cells) {
    if(fishL2.owner[k]!==subject.smallFishId) continue;
    const x=(k%fishL2.cols)*pitch, y=Math.floor(k/fishL2.cols)*pitch;
    if(x+pitch>copy.width || y<60*devicePixelRatio || y>copy.height-60*devicePixelRatio) continue;
    if(!colors.has(ink)) colors.set(ink,ink.match(/\d+/g).map(Number));
    const rgb=colors.get(ink);
    // Device pixels whose centres lie inside this CSS cell. At fractional DPR
    // the exact shared boundary can land on a device-pixel centre (a sampling tie).
    for(let j=Math.floor(y-.5)+1; j<y+pitch-.5; j++)
      for(let i=Math.floor(x-.5)+1; i<x+pitch-.5; i++) {
      const idx=(j*copy.width+i)*4;
      if(!rgb.every((n,ch)=>pixels[idx+ch]===n))
        throw Error('composited pixel mismatch at '+[i,j]+' expected '+rgb+' got '+pixels.slice(idx,idx+3));
    }
    checked++;
  }
  if(!checked) throw Error('no visible screenshot samples');
  return {checked,stats:fishL2.stats,bodyLength:state.bodyLength,lod:state.lod,deviceBlock:pitch};
}
