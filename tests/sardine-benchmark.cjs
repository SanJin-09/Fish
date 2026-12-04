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
  if (process.argv.includes('--legacy') && !process.argv.includes('--replay')) {
    await ev('fishL2.profiles.delete('+speciesKey+')');
  }
  if (process.argv.includes('--replay')) {
    const result=await ev('('+require('./tang-browser-replay.cjs').toString()+')('+
      process.argv.includes('--legacy')+')');
    console.log(result);
    require('node:assert/strict').deepEqual(result,{
      sha256:'846e1bb1cd369d459a02ae5011113bc2ab1c7affd2aeb1342aa1a64a561fdbed',
      seed:1001922407,calls:516,wraps:2,sites:2
    });
    return;
  }
  if (process.env.FISH_SCENE_SHOTS || process.argv.includes('--scene')) {
    // Pin the same normal camera subject and daylight for before/after comparisons.
    await ev(`const subject = Clownfish.add(fishLayer, decorationBed.habitats,
      Clownfish.species.find(s => s.key === ${speciesKey}));
      FishWorld.stop(); cancelAnimationFrame(sceneryFrame); clearTimeout(clockTimer);
      Object.assign(subject,{x:innerWidth/2,y:innerHeight-65,z:90,facing:1,pitch:0});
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
    }
    return;
  }
  if (verify) {
    console.log(await ev('(' + require('./sardine-browser-checks.cjs').toString() + ')()'));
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
    if (species.endsWith('-tang')) await ev(`resetScene(); SmallFish.nextId=0; benchSeed=321;`);

    await ev(
      species !== 'sardine'
        ? `while(Clownfish.school.length<${count})Clownfish.add(fishLayer,decorationBed.habitats,Clownfish.species.find(s=>s.key===${speciesKey}))`
        : 'while(Sardine.school.length<' + count + ')new Sardine(fishLayer)'
    );
    if (species.endsWith('-tang')) await ev(`if (FishWorld.fish.size !== ${count} ||
      Clownfish.school.some(f=>f.speciesKey!==${speciesKey} || f.group.size>f.traits.groupLimit))
      throw Error('population or school size mismatch');`);
    if (focusBench) await ev('FishWorld.camera.focus(Clownfish.school[0])');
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
