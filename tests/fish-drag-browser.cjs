// Drive trusted mouse events through the same page and CDP harness as the visual checks.
const assert = require('node:assert/strict');

module.exports = async function checkDrag({c,ev,wait}) {
  async function mouse(type,x,y) {
    await c('Input.dispatchMouseEvent',{type,x,y,button:'left',
      buttons:type==='mouseReleased'?0:1, clickCount:type==='mouseMoved'?0:1});
  }
  await ev(`document.querySelector('#black-backdrop').click();
    window.setDragSubject=(key,focus)=>{
      resetScene();
      const f=window.subject=makeBenchFish(key);
      FishWorld.stop();
      Object.assign(f,{x:innerWidth/2,y:innerHeight*(f.facing===undefined ? .55 : .92),z:90,fromX:undefined});
      if (key==='sunfish') f.speed=Sunfish.cruise;
      drawFishPose(f); drawFishAt(f,f.x,f.y); FishWorld.index(f);
      if(focus){FishWorld.camera.focus(f,focus==='manual');FishWorld.camera.update(performance.now()+400);}
      fishL2.last=0; fishL2.draw(performance.now(),seabed);
      const cam=FishWorld.camera, x=f.screenX*cam.scale+cam.x, y=cam.displayY(f)*cam.scale+cam.y;
      if (cam.fishAt(x,y)===f) return [x,y];
      const i=fishL2.owner.indexOf(f.smallFishId);
      if(i<0) throw Error('no hit for '+key);
      return [2*(i%fishL2.cols)+1,2*Math.floor(i/fishL2.cols)+1];
    };`);
  const sizes=await ev(`(()=>{
    setDragSubject('sunfish');
    const s=fishL2.instances.get(subject), ctl=fishL2.controls, shape=s.profile.shape;
    const result=[];
    ctl.lod=0; ctl.paused=true;
    for (const yaw of [-Math.PI/6,Math.PI/3]){
      ctl.manual={yaw,pitch:yaw>0 ? Math.PI/9 : 0,roll:0};
      const spans=[];
      for(const scale of [1,2]){
        shape.displayScale=scale;
        fishL2.last=0; fishL2.draw(performance.now(),seabed);
        const cells=[...s.cells.keys()];
        const xs=cells.map(k=>k%fishL2.cols), ys=cells.map(k=>Math.floor(k/fishL2.cols));
        spans.push([Math.max(...xs)-Math.min(...xs)+1, Math.max(...ys)-Math.min(...ys)+1]);
      }
      result.push(spans);
    }
    ctl.lod=-1; ctl.paused=false; delete ctl.manual;
    return result;
  })()`);
  for (const [before,after] of sizes)
    assert(after.every((n,i)=>Math.abs(n-2*before[i])<=2),'projected size failed to double');
  console.log('sunfish side and front spans in 2px cells',sizes);
  const keys=await ev('[...fishL2.profiles.keys()]');
  for(const key of keys) {
    const [x,y]=await ev('setDragSubject('+JSON.stringify(key)+')');
    await mouse('mousePressed',x,y);
    await wait(420);
    assert(await ev('FishWorld.heldFish===subject'),key+' hold');
    if(key==='sunfish') assert(await ev('subject.bodyLength>0 && fishL2.displayLength(subject)===2*subject.bodyLength'));
    await ev('FishWorld.start()');
    const dest=[x+72,y-48];
    await mouse('mouseMoved',...dest);
    const center=await ev(`(()=>{
      const p=FishWorld.drag.pending, cam=FishWorld.camera;
      return [(subject.screenX-p.offsetX)*cam.scale+cam.x,(cam.displayY(subject)-p.offsetY)*cam.scale+cam.y];
    })()`);
    assert(Math.hypot(center[0]-dest[0],center[1]-dest[1])<1,key+' drifted from pointer');
    const position=await ev('[subject.x,subject.y,subject.z]');
    const phase=await ev('fishL2.instances.get(subject)?.pose.phase ?? null');
    await wait(210);
    assert.deepEqual(await ev('[subject.x,subject.y,subject.z]'),position,key+' swam out of grip');
    if(phase!==null) assert(await ev('fishL2.instances.get(subject).pose.phase')-phase>4,key+' weak struggle');
    else assert.equal(await ev('getComputedStyle(subject.body).animationName'),'held-wriggle');
    await mouse('mouseReleased',...dest);
    const remaining=await ev('subject.dragFleeUntil-performance.now()');
    assert(remaining>4800 && remaining<=5000,key+' release deadline');
    assert(await ev('!FishWorld.heldFish && !subject.el.classList.contains("held-fish")'),'grip retained');
    assert.equal(await ev('!!FishWorld.camera.observing'),false,'release triggered click focus');
    if(key==='sunfish') {
      await wait(4650);
      assert(await ev('performance.now()<subject.dragFleeUntil && subject.speed>1.7*Sunfish.cruise'),'early escape exit');
      await wait(800);
      assert(await ev('subject.speed<1.78*Sunfish.cruise'),'escape speed did not return toward cruise');
    } else await wait(190);
    const result=await ev('[subject.x,subject.y,subject.speed,performance.now()<subject.dragFleeUntil]');
    assert(result[2]>0 && Math.hypot(result[0]-position[0],result[1]-position[1])>.02,key+' did not flee');
    assert.equal(result[3],key!=='sunfish');
    console.log(key,'held at pointer, fled on release');
  }
  let p=await ev('setDragSubject("sunfish")');
  await mouse('mousePressed',...p);
  await mouse('mouseReleased',...p);
  assert(await ev('FishWorld.camera.target===subject && !subject.dragFleeUntil'),'short click lost focus');
  for (const mode of ['manual','intro']) {
    p=await ev('setDragSubject("sunfish",'+JSON.stringify(mode)+')');
    await mouse('mousePressed',...p);
    await wait(420);
    await mouse('mouseMoved',p[0]+40,p[1]);
    assert(await ev('!FishWorld.heldFish && !FishWorld.drag.pending && FishWorld.camera.target===subject'),
      mode+' focus permitted drag');
    await mouse('mouseReleased',p[0]+40,p[1]);
    assert(await ev('!subject.dragFleeUntil'),'focus release started escape');
  }
  p=await ev('setDragSubject("sunfish")');
  await mouse('mousePressed',...p);
  await wait(420);
  await ev('FishWorld.camera.focus(subject)');
  assert(await ev('!FishWorld.drag.pending && !FishWorld.heldFish'),'focus retained an active grip');
  await mouse('mouseReleased',...p);
  assert(await ev('!subject.dragFleeUntil'),'interrupted grip triggered escape');
  await c('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await c('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await ev('fishL2.last=0;fishL2.draw(performance.now(),seabed)');
  p=await ev('[subject.screenX,FishWorld.camera.displayY(subject)]');
  await mouse('mousePressed',...p);
  await wait(420);
  assert(await ev('!FishWorld.camera.target && FishWorld.heldFish===subject'),'drag did not resume on focus exit');
  await mouse('mouseReleased',...p);
  p=await ev('setDragSubject("sunfish")');
  await mouse('mousePressed',...p);
  await ev('FishWorld.camera.focus(subject,false)');
  await wait(420);
  assert(await ev('!FishWorld.drag.pending && !FishWorld.heldFish'),'pending press survived introduction');
  await mouse('mouseReleased',...p);
  p=await ev('setDragSubject("mahi-mahi")');
  await mouse('mousePressed',...p);
  await wait(410);
  await ev('resetScene()');
  await mouse('mouseReleased',...p);
  assert(await ev('!FishWorld.heldFish && !FishWorld.drag.pending && !subject.dragFleeUntil'),'reset left a stale hold');
  p=await ev('setDragSubject("sunfish")');
  await mouse('mousePressed',...p);
  await wait(410);
  await ev('window.dispatchEvent(new Event("blur"))');
  await mouse('mouseReleased',...p);
  assert(await ev('!FishWorld.heldFish && !subject.dragFleeUntil'),'blur left a stale hold');
  await ev('paintSurface.hidden=brushTools.hidden=false; brushKind="rock"');
  await mouse('mousePressed',...p);
  await wait(410);
  assert(await ev('!!stroke && !FishWorld.drag.pending && !FishWorld.heldFish'),'brush captured fish');
  await mouse('mouseReleased',...p);
  console.log('short click, manual/intro focus lock, focus interruption, reset, blur and brush passed');
};
