// Opt-in single-model workbench for the registered reef brushes.
(async () => {
  while(!seabed?.view)await new Promise(requestAnimationFrame);
  const panel=document.createElement('section');
  panel.style.cssText='position:fixed;z-index:200;left:12px;top:56px;width:240px;padding:12px;background:#101b23ed;color:white;font:13px system-ui;display:grid;gap:5px';
  document.body.append(panel);
  if(!seabed.renderer){panel.textContent='模型检查器需要 WebGL。';return;}
  cancelAnimationFrame(sceneryFrame);
  FishWorld.stop();
  const bed=decorationBed,reef=seabed,cam=FishWorld.camera;
  const name=new URLSearchParams(location.search).get('reefLab');
  const coral=CoralColony.types.find(type=>type.id===name);
  const model=coral?'coral':name==='kelp'||name==='grass'?name:'rock';
  const moving=model==='kelp'||model==='grass';
  let reference=false,pivotY=1;
  function populate(legacy=false) {
    bed.clear();
    const random=Math.random;let seed=model==='kelp' ? 3 : 0x541e9c2;
    try {
      Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
      const root={x:0,y:TankView.bedHeight(0,0),z:0};
      if(model==='grass')bed.plantTuft(root);
      else if(model==='kelp'){
        const plant=new ReefKelp(root,legacy);
        bed.kelps.push(plant);bed.habitats.push(plant.habitat());bed.kelpVersion++;
        pivotY=plant.y+plant.count*plant.step*.5;
      }else if(coral){
        const radius=Math.cbrt((coral.volume[0]+coral.volume[1])*.5/(Math.PI*coral.aspect));
        bed.corals.push(CoralColony.grow(null,root,coral,radius,Math.PI*radius**3*coral.aspect,legacy));
        bed.coralVersion++;pivotY=root.y+radius*coral.aspect*.45;
      }else bed.placeRock(root);
    }finally{Math.random=random;}
    reference=legacy;
  }
  populate();
  reef.draw(1000,1);
  // Keep the old open, folded ribbon available only for developer comparison.
  const currentLeaf=reef.grass?.geometry;
  let referenceLeaf;
  if(currentLeaf){
    const THREE=await import('/vendor/three-r180/three.module.min.js');
    const xyz=[],uv=[],indices=[];
    for(let row=0;row<=8;row++){
      const t=row/8,w=GrassBlade.halfWidth(t);
      for(let side=0;side<3;side++){
        xyz.push(GrassBlade.curve(t)+(side===1 ? .23*w : 0),t,(side-1)*w);
        uv.push(side/2,t);
        if(row<8 && side<2){
          const a=row*3+side;
          indices.push(a,a+3,a+1,a+1,a+3,a+4);
        }
      }
    }
    referenceLeaf=new THREE.BufferGeometry();
    referenceLeaf.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
    referenceLeaf.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    referenceLeaf.setIndex(indices);referenceLeaf.computeVertexNormals();
  }
  const state={yaw:0,pitch:0,roll:0,zoom:model==='kelp'?2:4,height:1,width:1,albedo:1,sway:1,frequency:1,sun:1,night:0,
    time:1,paused:true,mode:'surface',lod:'auto',black:false};
  reef.lab={};
  const output=document.createElement('output');
  function draw(measure=false) {
    const v=TankView.forSize();
    if(v!==reef.view || devicePixelRatio!==reef.ratio)reef.fit(v,devicePixelRatio);
    const legacy=state.mode==='legacy';
    if((coral || model==='kelp') && legacy!==reference){populate(legacy);reef.due=0;reef.draw(state.time*1000,state.sun);}
    const subject=model==='rock'?reef.outcrops:reef[model];
    if(!subject){state.paused=true;output.textContent='模型已清除，刷新可重新检查。';return 0;}
    const z=state.zoom,p=v.projectWorld(0,pivotY,0);
    cam.scale=z;cam.x=v.w/2-z*p.x;cam.y=v.h/2-z*p.y;
    cam.world.style.transform='matrix('+[z,0,0,z,cam.x,cam.y]+')';
    if(currentLeaf)subject.geometry=legacy ? referenceLeaf : currentLeaf;
    subject.rotation.set(state.pitch*Math.PI/180,state.yaw*Math.PI/180,state.roll*Math.PI/180);
    subject.scale.set(state.width,state.height,1);
    if(coral || model==='kelp'){
      subject.position.set(0,-pivotY*state.height,0).applyQuaternion(subject.quaternion);
      subject.position.y+=pivotY;
    }
    if(model==='kelp')KelpCanvas.night=state.night;
    subject.material.wireframe=state.mode==='wire';
    reef.lab.legacy=legacy;
    reef.lab.lod=state.lod==='auto'?null:Number(state.lod);
    reef.light.inspect.value=state.mode==='normals'?1:state.mode==='depth'?2:state.mode==='ridge'?3:0;
    reef.light.swayGain.value=state.sway;
    reef.light.albedoGain.value=state.albedo;
    reef.floor.visible=!state.black;
    reef.screenUniforms.black.value=state.black;
    reef.due=0;reef.draw(state.time*1000,state.sun);
    if(measure && !legacy){
      const target=reef.target;
      const data=new Uint8Array(target.width*target.height*4);
      reef.renderer.readRenderTargetPixels(target,0,0,target.width,target.height,data);
      let count=0;for(let i=3;i<data.length;i+=4)if(data[i]===250)count++;
      output.textContent='LOD '+(subject.lod??0)+' · '+count+' 个可见单元';
      return count;
    }
    if(legacy)output.textContent='字符网格对照';
  }
  const change=(key,value)=>{state[key]=value;draw(true);};
  function row(name,control){
    const label=document.createElement('label');
    label.style.cssText='display:flex;align-items:center;justify-content:space-between';
    label.append(name,control);panel.append(label);
  }
  for(const [key,name,min,max,step] of [['yaw','偏航',-180,180,1],['pitch','俯仰',-90,90,1],
    ['roll','横滚',-180,180,1],['zoom','镜头',1,9,.25],['height','高度',.5,2,.05],
    ['width','宽度',.5,2,.05],['albedo','材质亮度',.5,1.5,.05],['sun','日照',0,1,.05],...(model==='kelp'?[['night','夜光阈值',0,30,1]]:[]),...(moving?
      [['sway','摆幅',0,2,.05],['frequency','频率',0,3,.05]]:[])]) {
    const input=document.createElement('input');
    Object.assign(input,{type:'range',min,max,step,value:state[key]});
    input.oninput=()=>change(key,input.valueAsNumber);row(name,input);
  }
  function select(key,name,options) {
    const el=document.createElement('select');
    for(const [text,value] of options)el.add(new Option(text,value));
    el.onchange=()=>change(key,el.value);row(name,el);
  }
  select('mode','显示',[['表面','surface'],['线框','wire'],['法线','normals'],['深度','depth'],...(model==='grass'?[['叶脉','ridge']]:[]),['字符对照','legacy']]);
  if(model!=='rock')select('lod','模型精度',[['自动','auto'],['完整','0'],['简化','1']]);
  const black=document.createElement('input');black.type='checkbox';black.onchange=()=>change('black',black.checked);row('黑底隔离',black);
  const play=document.createElement('button'),step=document.createElement('button');
  play.textContent='播放';play.onclick=()=>{state.paused=!state.paused;play.textContent=state.paused?'播放':'暂停';};
  step.textContent='单步 1/60 秒';step.onclick=()=>{state.time+=state.frequency/60;draw(true);};
  const close=document.createElement('button');
  close.textContent='返回水族馆';
  close.onclick=()=>{const url=new URL(location.href);url.searchParams.delete('reefLab');location.assign(url);};
  panel.append(play,step,output,close);
  let last=performance.now();
  const tick=now=>{if(!state.paused){state.time+=(now-last)*.001*state.frequency;draw();}last=now;requestAnimationFrame(tick);};
  window.reefLab={state,draw,panel,set:options=>{Object.assign(state,options);return draw(true);}};
  draw(true);requestAnimationFrame(tick);
})();
