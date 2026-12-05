// Executed in a real browser by sardine-benchmark.cjs --verify.
module.exports = function verifyAquarium(allColonies=false) {
  const check = (ok, message) => {
    if (!ok) throw Error(message);
  };
  let seed = 713;
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const key = new URLSearchParams(location.search).get('fishLab');
  const species = inventory.find(item => item.key === key && key !== 'sardine');
  const renderer = window.fishL2,
    ctl = renderer.controls,
    fish = [...FishWorld.fish][0],
    v = seabed.view;
  check(fish && document.querySelector('#fish-lab'), 'developer entry did not create a fish');
  const results = {},
    state = () => renderer.instances.get(fish);
  check(!document.querySelector('#sand-detail'), 'obsolete pixel size control');
  const pitch = BedField.pixelSize;
  check(pitch === 2 && seabed.sandTarget.width === Math.ceil(v.w / pitch), 'incorrect sand pixel grid');
  seabed.due = 0;
  seabed.draw(performance.now(), 1);
  const gl = seabed.renderer.getContext(), deviceBlock = pitch * seabed.ratio;
  const firstPixel = Math.floor(10*deviceBlock-.5)+1;
  const endPixel = Math.ceil(11*deviceBlock-.5);
  const size = endPixel-firstPixel, block = new Uint8Array(size*size*4);
  gl.readPixels(firstPixel,gl.drawingBufferHeight-endPixel,size,size,gl.RGBA,gl.UNSIGNED_BYTE,block);
  check(block[3]===255 && block[1]>0 && block.every((value,k)=>value===block[k%4]), 'sand pixel has a gap');
  const length = renderer.displayLength(fish);
  const profile=renderer.profiles.get(fish.speciesKey);
  const heights=profile.models[0].vertices.map(p=>p[1]);
  const fullHeight=(Math.max(...heights)-Math.min(...heights))*length/profile.shape.length;
  const galleryZoom = Math.min(11,300/length,192/fullHeight);
  Object.assign(ctl, { paused: true, magnify: galleryZoom, lod: 0, fixed: { x: 0, y: 2, z: 0 } });
  function render(reef = seabed) {
    renderer.last = 0;
    renderer.draw(performance.now(), reef);
    return state().cells.size;
  }
  render();
  state().heldSpeed=1; state().pose.phase=.8;
  const gallery = document.createElement('div');
  gallery.style.cssText =
    'position:fixed;inset:0 auto auto 0;width:1260px;height:480px;background:#0f1b21;color:#cbdadd;z-index:9999999;display:grid;grid-template-columns:repeat(3,1fr);grid-template-rows:repeat(2,240px);font:16px monospace';
  function card(name, canvas) {
    const panel = document.createElement('div'),
      label = document.createElement('div');
    panel.style.cssText =
      'display:grid;grid-template-rows:32px 1fr;justify-items:center;align-items:center;border:1px solid #30434a;overflow:hidden';
    label.textContent = name;
    panel.append(label, canvas);
    gallery.append(panel);
  }
  const original = fish.el.firstElementChild.cloneNode(true);
  original.style.cssText = 'position:static;transform:scale('+Math.min(5, galleryZoom)+')';
  if (fish.tailPhase !== undefined || fish.species?.facesLeft) original.style.transform += ' scaleX(-1)';
  card('2D reference', original);
  // Lab magnification also enlarges the geometry in depth. Isolate silhouettes
  // for the atlas; switch the real reef back on for obstruction tests below.
  const showIsolated=!!species;
  const previousHideReef=renderer.hideReef;
  if (showIsolated) renderer.hideReef=true;
  for (const [name, yaw, pitch, roll] of [
    ['Lateral', -Math.PI / 6, 0, 0],
    ['Anterior', Math.PI / 3, Math.PI / 9, 0],
    ['Posterior', (Math.PI * 4) / 3, -Math.PI / 9, 0],
    ['Dorsal', -Math.PI / 6, 0, Math.PI / 2],
    ['Oblique', 0.19, 0.1, 0]
  ]) {
    ctl.manual = { yaw, pitch, roll };
    results[name] = render();
    if (name === 'Lateral' && species && state().profile.shape.conformDetails) {
      // Isolate the sealed trunk so true gaps between paired fins aren't
      // mistaken for holes. Full-fish coverage must contain every hull sample.
      const probe=Object.create(renderer);
      probe.depth=new Float32Array(renderer.depth.length).fill(Infinity);
      probe.owner=new Int32Array(renderer.owner.length).fill(-1);
      const surface={...state(),cells:new Map(),samplePool:[]};
      const mesh=surface.profile.models[0], hull=Object.create(mesh);
      hull.faces=mesh.faces.slice(0,mesh.bodyFaceCount);
      const px=v.projectWorld(surface.pose.x,surface.pose.y,surface.pose.z);
      const scale=surface.bodyLength*ctl.magnify/mesh.shape.length;
      const xyz=renderer.transform(mesh,surface.pose,0,{});
      probe.raster(surface,xyz,hull,px.x,px.y,scale,scale/v.scale,surface.depth,seabed);
      const columns=new Map();
      for(const k of surface.cells.keys()) {
        check(state().cells.has(k),'solid hull missing from full fish');
        const x=k%renderer.cols, y=Math.floor(k/renderer.cols);
        if(!columns.has(x)) columns.set(x,[]);
        columns.get(x).push(y);
      }
      for(const ys of columns.values())
        check(ys.length===Math.max(...ys)-Math.min(...ys)+1,'hole in projected trunk');
      for (const side of [-1,1]) {
        probe.depth.fill(Infinity);
        const eye=Object.create(mesh);
        eye.bodyFaceCount=0;
        eye.faces=mesh.faces.filter(([a,,,mat])=>mat==='eye' && Math.sign(mesh.vertices[a][2])===side);
        probe.raster(surface,xyz,eye,px.x,px.y,scale,scale/v.scale,surface.depth,seabed);
        const eyePixels=[...surface.cells];
        const visible=eyePixels.filter(([k,pixel])=>Math.abs(state().cells.get(k)?.[2]-pixel[2])<1e-6).length;
        check(eyePixels.length>0 && (side>0 ? visible>0 : visible===0),'eye self-occlusion '+side);
      }
      const fixedPose=JSON.stringify([...state().cells]);
      render();
      check(JSON.stringify([...state().cells])===fixedPose,'stationary surface changed pixels');
    }
    const shot = document.createElement('canvas'),
      source = state().canvas;
    shot.width = source.width;
    shot.height = source.height;
    shot.getContext('2d').drawImage(source, 0, 0);
    card(name, shot);
  }
  check(
    results.Lateral > 2 * results.Anterior && results.Dorsal < results.Lateral,
    'orientation does not change the sampled volume'
  );
  if (species && state().profile.shape.conformDetails) {
    ctl.manual = {yaw:-Math.PI/6,pitch:0,roll:0};
    const base = {...ctl.fixed};
    const start = render(), first = new Set(state().cells.keys());
    let maxAreaChange=0;
    for (let step=1; step<=8; step++) {
      const dx=step*.25/v.scale;
      ctl.fixed={x:base.x+dx*v.cosY,y:base.y,z:base.z-dx*v.sinY};
      maxAreaChange=Math.max(maxAreaChange,Math.abs(render()-start)/start);
    }
    check(maxAreaChange<.025 && [...first].every(k=>state().cells.has(k+1)),
      'subcell translation '+[maxAreaChange,first.size,state().cells.size,[...first].filter(k=>!state().cells.has(k+1)).length]);
    results.slowPanAreaDelta=maxAreaChange;
    ctl.fixed=base;
    ctl.lod=-1;
    const switches=[];
    let prevLod, prevCount;
    for (let step=0;step<80 && prevLod!==0;step++) {
      ctl.magnify=(.035*1.08**step) * 32/length;
      const count=render(), lod=state().lod;
      if (prevLod!==undefined && lod!==prevLod) {
        check(lod===prevLod-1 && Math.abs(count-prevCount)<=Math.max(5,prevCount*.5),
          'unstable LOD switch '+[prevLod,lod,prevCount,count]);
        switches.push([lod,prevCount,count]);
      }
      prevLod=lod; prevCount=count;
    }
    check(switches.length>=3,'LOD sweep missed transitions');
    results.lodEntries=switches;
    ctl.magnify=galleryZoom;
    renderer.hideReef=previousHideReef;
  }
  renderer.hideReef=previousHideReef;
  function checkPixels(surface) {
    check(renderer.cw === pitch && renderer.ch === pitch, 'fish grid is not 2 px square');
    const {cells, ctx, canvas} = surface;
    const pixels = ctx.getImageData(0,0,canvas.width,canvas.height).data;
    let left = Infinity, top = Infinity;
    for (const k of cells.keys()) {
      left = Math.min(left, k % renderer.cols);
      top = Math.min(top, Math.floor(k / renderer.cols));
    }
    for (const [k, [, ink]] of cells) {
      const x = (k % renderer.cols - left) * pitch;
      const y = (Math.floor(k / renderer.cols) - top) * pitch;
      const [r,g,b] = ink.match(/\d+/g).map(Number);
      for (let j=0;j<pitch;j++) for (let i=0;i<pitch;i++) {
        const offset = 4*((y+j)*canvas.width+x+i);
        check(pixels[offset]===r && pixels[offset+1]===g && pixels[offset+2]===b && pixels[offset+3]===255,
          'fish pixel lost material lighting or has a gap');
      }
    }
  }
  for (const lod of [0, 1, 2, 3, 4]) {
    ctl.lod = lod;
    check(render() > 0, 'empty forced LOD ' + lod);
    checkPixels(state());
    if (lod === 4) check(state().cells.size <= 4, 'minimal LOD exceeded four cells');
  }
  ctl.lod = 1;
  ctl.magnify = 3;
  ctl.manual = { yaw: -Math.PI / 6, pitch: 0, roll: 0 };
  for (const mode of ['wire', 'normals', 'spine', 'depth']) {
    ctl.inspect = mode;
    check(render() > 0, 'empty diagnostic ' + mode);
  }
  ctl.inspect = '';
  ctl.step = 1 / 30;
  const phase = state().pose.phase;
  render();
  check(state().pose.phase > phase, 'single step failed');
  const held = state().pose.phase;
  render();
  check(state().pose.phase === held, 'paused phase advanced');
  function beatAt(speed) {
    state().heldSpeed=speed;
    const before=state().pose.phase;
    ctl.step=1/30;
    render();
    return state().pose.phase-before;
  }
  const restFrequency=profile.shape.idleFrequency ?? .2*profile.shape.frequency;
  check(Math.abs(beatAt(1)/beatAt(0)-profile.shape.frequency/restFrequency)<1e-5,
    'visual cadence did not match the species speed curve');
  state().heldSpeed=1;
  const compare=[...document.querySelectorAll('#fish-lab button')].find(b=>b.textContent==='2D / L2');
  compare.click(); alignLegacy();
  check(!legacy.hidden && legacy.firstElementChild && state().canvas.style.visibility==='hidden','missing 2D reference');
  compare.click(); alignLegacy();
  check(legacy.hidden && state().canvas.style.visibility==='','missing L2 after comparison');
  function setClock(minutes) {
    timeSlider.value=minutes;
    timeSlider.dispatchEvent(new Event('input',{bubbles:true}));
  }
  setClock(720);
  check(FishWorld.sunlight===1,'noon clock input did not illuminate the tank');
  render();
  const day = [...state().cells.values()].map((v) => v[1]).join();
  setClock(0);
  check(FishWorld.sunlight===0,'midnight clock input did not darken the tank');
  render();
  check(day !== [...state().cells.values()].map((v) => v[1]).join(), 'night palette unchanged');
  setClock(720);
  // Drive the normal simulation-to-screen path, without a fixed lab position.
  // Check actual surviving glyphs on the existing bed in all four corners.
  const fixedBeforeCorners=ctl.fixed;
  ctl.fixed=null;
  ctl.magnify=1;
  const originalPosition={x:fish.x,y:fish.y,z:fish.z};
  for(const u of [.06,.94])for(const depth of [.09,.95]){
    fish.x=u*v.w;fish.y=.78*v.h;fish.z=depth*Depth.range;
    drawFishAt(fish,fish.x,fish.y);
    render();
    const visible=[...state().cells.keys()].some(k=>{
      const x=(k%renderer.cols+.5)*renderer.cw/v.w, y=(Math.floor(k/renderer.cols)+.5)*renderer.ch/v.h;
      return (u<.5 ? x<.15 : x>.85) && (depth<.5 ? y<.2 : y>.8);
    });
    check(visible,'no fish glyphs in viewport corner '+u+','+depth);
  }
  Object.assign(fish,originalPosition);
  drawFishAt(fish,fish.x,fish.y);
  ctl.fixed=fixedBeforeCorners;
  ctl.magnify=3;
  function depths(reef) {
    reef.due = 0;
    reef.draw(1000, 1);
    const values = [];
    for (let y = 240; y < 470; y += 4)
      for (let x = 450; x < 830; x += 4) values.push([x, y, reef.depthAt(x, y)]);
    return values;
  }
  function testObstruction(reef, before, after, label) {
    const delta = after.map(([x, y, d], i) => [x, y, d, before[i][2] - d]).filter((v) => Number.isFinite(v[3]));
    delta.sort((a, b) => b[3] - a[3]);
    const [x, y, d, gap] = delta[0];
    check(gap > 0.1, label + ' did not affect depth');
    const base = v.flatAt(x, y),
      flatD = -(base.x * v.sinY + base.z * v.cosY) * v.cosP;
    function at(distance) {
      const offset = flatD - distance;
      ctl.fixed = {
        x: base.x + offset * v.sinY * v.cosP,
        y: offset * v.sinP,
        z: base.z + offset * v.cosY * v.cosP
      };
      render(reef);
      return [...state().cells.keys()].filter(
        (k) =>
          Math.abs(((k % renderer.cols) + 0.5) * renderer.cw - x) < 3.5 &&
          Math.abs((Math.floor(k / renderer.cols) + 0.5) * renderer.ch - y) < 5.5
      );
    }
    // Offset the near skin past the decoration. A thick fish can straddle
    // grass even when its centre is behind the blade.
    const sample = at(d-2);
    check(sample.length>0,'missing foreground surface in '+label);
    const near = Math.min(...sample.map(k=>state().cells.get(k)[2]));
    const thickness = (d-2)-near;
    const front = sample.length, back = at(d+thickness+Math.min(gap*.8,1.5)).length;
    check(front > back, label + ' expected partial or full occlusion; got ' + front + '/' + back);
    return [front, back];
  }
  // The original and fallback renderers see identical decoration geometry.
  const fallback = new Seabed(document.createElement('canvas'), decorationBed);
  const reefs = [seabed, fallback],
    names = ['GPU', 'Canvas'];
  let old = reefs.map(depths);
  decorationBed.plantTuft({ x: -4, z: 0 });
  let next = reefs.map(depths);
  reefs.forEach((reef, i) => (results[names[i] + ' grass'] = testObstruction(reef, old[i], next[i], 'grass')));
  decorationBed.placeRock({ x: 2, z: 0 });
  old = reefs.map(depths);
  reefs.forEach((reef,i)=>(results[names[i]+' rock']=testObstruction(reef,next[i],old[i],'rock')));
  const rock = decorationBed.rocks[0],
    center = v.projectWorld(rock.x, rock.y + rock.sy, rock.z);
  for (let i = 0; i < 12 && !decorationBed.corals.length; i++)
    decorationBed.stamp(v, seabed.field, center.x, center.y, 55, 1, 'coral');
  check(decorationBed.corals.length, 'coral placement failed');
  next = reefs.map(depths);
  reefs.forEach((reef, i) => (results[names[i] + ' coral'] = testObstruction(reef, old[i], next[i], 'coral')));
  if(allColonies){
    const placed=decorationBed.corals[0];
    for(const type of CoralColony.types){
      const sample=CoralColony.grow(rock,placed,type,placed.radius,Math.PI*placed.radius**3*type.aspect);
      decorationBed.corals.splice(0,decorationBed.corals.length,sample);decorationBed.coralVersion++;
      next=reefs.map(depths);
      reefs.forEach((reef,i)=>results[names[i]+' '+type.id]=testObstruction(reef,old[i],next[i],type.id));
    }
    const planted=decorationBed.plantKelp({x:0,z:7});
    check(planted,'no kelp anchor');
    old=reefs.map(depths);
    reefs.forEach((reef,i)=>results[names[i]+' kelp']=testObstruction(reef,next[i],old[i],'kelp'));
  }
  ctl.fixed = { x: 0, y: 10, z: 0 };
  render();
  ctl.magnify=1;
  const frontFish = new Sardine(fishLayer);
  render();
  const frontState = renderer.instances.get(frontFish);
  // Put the two centres on the same camera ray with different eye depths.
  const position = (f, distance) => {
    const x = distance * v.sinY * v.cosP,
      z = distance * v.cosY * v.cosP,
      y = 4 + distance * v.sinP;
    Object.assign(f,v.simulationAt(x,y,z));
    drawFishAt(f, f.x, f.y);
  };
  ctl.fixed = null;
  position(fish, 0);
  position(frontFish, 2);
  render();
  const overlap = [...state().cells.keys()].filter((k) => frontState.cells.has(k));
  check(
    overlap.length > 0 && overlap.every((k) => renderer.owner[k] === frontFish.smallFishId),
    'inter-fish depth failed'
  );
  const camera = FishWorld.camera;
  const clickFish = (x, y) =>
    fishLayer.dispatchEvent(
      new MouseEvent('click', { bubbles: true, detail: 1, button: 0, clientX: x, clientY: y })
    );
  const hit = overlap[0],
    savedZ = frontFish.z;
  clickFish(((hit % renderer.cols) + 0.5) * renderer.cw, (Math.floor(hit / renderer.cols) + 0.5) * renderer.ch);
  camera.update(performance.now() + 8000);
  check(
    camera.observing && camera.target === frontFish && camera.scale > 1 && frontFish.z === savedZ,
    'click did not persistently observe the visible fish at its original depth'
  );
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  check(!camera.target && camera.scale === 1, 'Escape did not restore the tank');
  if (species) {
    position(fish, 2);
    position(frontFish, 0);
    render();
    const k = hit;
    check(renderer.owner[k] === fish.smallFishId, 'subject did not win the reversed depth test');
    clickFish(((k % renderer.cols) + 0.5) * renderer.cw, (Math.floor(k / renderer.cols) + 0.5) * renderer.ch);
    check(camera.observing && camera.target === fish, 'subject was not picked by its rendered silhouette');
    document.body.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 }));
    check(!camera.target, 'subject observation did not exit');
  }
  if (species) {
    const peer=species.create();
    position(frontFish,-5);
    position(peer,3);
    render();
    const sample=[...state().cells.keys()].find(k => renderer.owner[k]===peer.smallFishId);
    check(sample!==undefined,'near conspecific did not occlude subject');
    position(peer,-2);
    render();
    check(renderer.owner[sample]===fish.smallFishId,'far conspecific hid subject');
    const nearFog=renderer.lighting(state()).fog;
    position(fish,-10); render();
    check(renderer.lighting(state()).fog>nearFog,'far subject did not gain water fog');
  }
  const backdrop = document.querySelector('#black-backdrop');
  backdrop.click();
  check(
    getComputedStyle(document.querySelector('#seabed')).visibility === 'hidden' &&
      backdrop.getAttribute('aria-pressed') === 'true' &&
      renderer.hideReef,
    'black backdrop failed'
  );
  check(render()>0,'subject vanished on black backdrop');
  backdrop.click();
  check(
    getComputedStyle(document.querySelector('#seabed')).visibility === 'visible' &&
      !renderer.hideReef &&
      decorationBed.corals.length,
    'backdrop did not restore the painted reef'
  );
  const hidden = fish.el.style.visibility;
  fish.el.style.visibility='hidden';
  check(render()===0 && !renderer.owner.includes(fish.smallFishId),'blocked fish still owns visible cells');
  fish.el.style.visibility=hidden;
  resetScene();
  renderEmpty();
  function renderEmpty() {
    renderer.last = 0;
    renderer.draw(performance.now(), seabed);
  }
  check(!renderer.instances.size, 'stale canvases after reset');
  const spriteFish = new Blacktip(fishLayer, decorationBed.habitats);
  // Explicitly exercise the original fallback now that every catalog fish has a profile.
  spriteFish.speciesKey='unregistered-test-fish';
  const rect = spriteFish.el.firstElementChild.getBoundingClientRect();
  clickFish((rect.left + rect.right) / 2, (rect.top + rect.bottom) / 2);
  check(camera.observing && camera.target === spriteFish, 'legacy fish could not be selected');
  const rightClick = new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 });
  document.body.dispatchEvent(rightClick);
  check(
    rightClick.defaultPrevented && !camera.target && camera.scale === 1,
    'right click did not exit observation'
  );
  resetScene();
  Object.assign(ctl, { magnify: 1, lod: -1, manual: { yaw: -Math.PI / 6, pitch: 0, roll: 0 } });
  const row=[...document.querySelectorAll('#items .catalog-item')].find(label=>label.textContent===(species?.name ?? '沙丁鱼'));
  row.querySelector('input').click();
  document.querySelector('#spawn').click();
  check([...FishWorld.fish][0].el.classList.contains('l2-visual'),'catalog briefly exposed legacy sprite');
  FishWorld.camera.update(performance.now() + 400);
  renderEmpty();
  check(
    renderer.stats.lods[0] === 1 && renderer.stats.cells > 0,
    'catalog introduction failed to show the high-detail mesh'
  );
  checkPixels([...renderer.instances.values()][0]);
  camera.update(camera.start+5501);
  check(!camera.target && camera.scale===1,'catalog intro did not restore the overview');
  if (species) {
    const one=renderer.instances.values().next().value;
    const two=species.create();
    FishWorld.remove(one.fish);
    one.fish.el.remove();
    renderEmpty();
    check(!one.canvas.isConnected && !renderer.instances.has(one.fish) && renderer.instances.has(two),
      'removing one fish disturbed the survivor or retained its canvas');
  }
  resetScene();
  for (let i = 0; i < 65; i++) {
    if (species && i % 2) species.create();
    else new Sardine(fishLayer);
  }
  renderEmpty();
  check(
    renderer.schoolCanvas?.canvas.isConnected &&
      !renderer.schoolCanvas.canvas.hidden &&
      renderer.stats.cells > 0,
    'dense school did not composite'
  );
  const school=renderer.schoolCanvas;
  if (school.dense) {
    const pixels=school.ctx.getImageData(0,0,renderer.cols,renderer.rows).data;
    const rect=school.canvas.getBoundingClientRect();
    check(rect.width===renderer.cols*2 && rect.height===renderer.rows*2,'incorrect dense school cell scale');
    // Re-render the identical posed scene through the individual-canvas path.
    // Compare every winner, including its exact floating-point depth and colour.
    const owners=renderer.owner.slice(), depths=renderer.depth.slice();
    const oldBatch=renderer.canBatch;
    renderer.canBatch=()=>false;
    for (const s of renderer.instances.values()) s.pose.update=()=>{};
    renderEmpty();
    renderer.canBatch=oldBatch;
    for (const s of renderer.instances.values()) delete s.pose.update;
    check(owners.every((id,k)=>id===renderer.owner[k] && depths[k]===renderer.depth[k]),'batch depth/owner mismatch');
    for (const s of renderer.instances.values()) for (const [k,[,ink]] of s.cells ?? []) {
      if (renderer.owner[k]!==s.fish.smallFishId) continue;
      const rgb=ink.match(/\d+/g).map(Number);
      check(pixels[k*4+3]===255 && rgb.every((v,c)=>pixels[k*4+c]===v),'incorrect dense cell');
    }
    for(let k=0;k<renderer.owner.length;k++)
      check((pixels[k*4+3]===255)===(renderer.owner[k]>=0),'incorrect school coverage');
  } else checkPixels(school);
  resetScene();
  renderEmpty();
  check(!renderer.schoolCanvas, 'shared school surface retained after reset');
  if (species) {
    const siblings=[new Blacktip(fishLayer,decorationBed.habitats),new Porcupinefish(fishLayer,decorationBed.habitats)];
    renderEmpty();
    check(siblings.every(f=>renderer.instances.get(f)?.profile.shape.key===f.speciesKey),
      'independent species registration');
  }
  document.body.append(gallery);
  return results;
};
