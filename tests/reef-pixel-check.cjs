const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');

async function checkShot(png) {
  const image=new Image();image.src='data:image/png;base64,'+png;await image.decode();
  const c=document.createElement('canvas');c.width=image.width;c.height=image.height;
  const ctx=c.getContext('2d');ctx.drawImage(image,0,0);
  const data=ctx.getImageData(0,0,c.width,c.height).data;
  const reef=seabed,t=reef.target??reef.solids.canvas;
  const field=reef.target ? new Uint8Array(t.width*t.height*4) : reef.solids.image.data;
  if(reef.target)reef.renderer.readRenderTargetPixels(t,0,0,t.width,t.height,field);
  let cells=0,checked=0;
  for(let j=0;j<t.height;j++)for(let i=0;i<t.width;i++){
    const row=reef.target ? t.height-1-j : j,offset=4*(row*t.width+i);
    if(field[offset+3] !== (reef.target ? 250 : 255))continue;
    cells++;
    const pitch=2*devicePixelRatio;
    for(let y=Math.floor(j*pitch-.5)+1;y<c.height && y<(j+1)*pitch-.5;y++)
      for(let x=Math.floor(i*pitch-.5)+1;x<c.width && x<(i+1)*pitch-.5;x++) {
        const k=4*(y*c.width+x);
        for(let ch=0;ch<3;ch++)if(data[k+ch]!==field[offset+ch])
          throw Error('Final screen pixel mismatch '+[x,y,ch,data[k+ch],field[offset+ch],i,j,reef.zoom,innerWidth,c.width,document.querySelector("#seabed").width,devicePixelRatio]);
        checked++;
      }
  }
  if(!checked)throw Error('empty projection');
  return {cells,checked};
}

module.exports=async function check(ev,c,wait,port) {
  const colonies=process.argv.includes('--colonies');
  const out=path.resolve(colonies?'docs/kelp-coral-l2':'docs/reef-l2');fs.mkdirSync(out,{recursive:true});
  const measures=[];
  for(const model of (colonies?['kelp','staghorn','brain','tube','table']:['rock','grass'])){
    await c('Page.navigate',{url:'http://127.0.0.1:'+port+'/?reefLab='+model});
    for(let i=0;i<150;i++){if(await ev('!!window.reefLab'))break;await wait(60);}
    await ev("reefLab.panel.hidden=true;reefLab.panel.style.display='none'; document.querySelector('#hint').hidden=true; for(const id of ['toolbar','aquarium-clock'])document.getElementById(id).style.display='none'");
    for(const [width,height,dpr] of [[800,448,1.25],[803,451,1.25],[803,451,2],[800,448,3]]) {
      await c('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dpr,mobile:false});
      await wait(100);
      for(const zoom of [1,model==='kelp'?2:4]) {
        await ev('reefLab.set({zoom:'+zoom+',black:true})');
        const {data}=await c('Page.captureScreenshot',{format:'png'});
        measures.push({model,width,height,dpr,zoom,...await ev('('+checkShot+')('+JSON.stringify(data)+')')});
      }
    }
    await c('Emulation.setDeviceMetricsOverride',{width:800,height:450,deviceScaleFactor:1,mobile:false});
    await wait(100);
    const poses=new Set();
    for(const [name,yaw,pitch] of [['front',0,0],['side',90,0],['rear',180,0],['top',0,70],['oblique',45,30]]) {
      await ev('reefLab.set('+JSON.stringify({yaw,pitch,zoom:model==='kelp'?1.6:4,black:true})+')');
      const {data}=await c('Page.captureScreenshot',{format:'png',clip:{x:264,y:89,width:272,height:272,scale:1}});
      poses.add(data);
      fs.writeFileSync(path.join(out,[model,name].join('-')+'.png'),Buffer.from(data,'base64'));
    }
    assert.equal(poses.size,5);
    assert(await ev(`(()=>{
      const pixels=sun=>{
        reefLab.set({sun,black:true,mode:'surface'});
        const t=seabed.target,d=new Uint8Array(t.width*t.height*4);
        seabed.renderer.readRenderTargetPixels(t,0,0,t.width,t.height,d);return d;
      };
      const day=pixels(1),night=pixels(0);let differences=0;
      for(let i=3;i<day.length;i+=4){
        if(day[i]!==night[i])return false;
        if(day[i]===250 && day[i-2]!==night[i-2])differences++;
      }
      return differences>0;
    })()`));
    if(model==='kelp'){
      const glow=await ev(`(()=>{
        const pixels=(night,time)=>{
          reefLab.set({night,time,sun:0,mode:'surface',yaw:0,pitch:0,zoom:2});
          const t=seabed.target,buf=new Uint8Array(t.width*t.height*4);
          seabed.renderer.readRenderTargetPixels(t,0,0,t.width,t.height,buf);return buf;
        };
        const dark=pixels(0,1),lit=pixels(30,1),later=pixels(30,1.4);
        let emitted=0,moved=0;
        for(let i=3;i<lit.length;i+=4){if(dark[i]!==lit[i])throw Error('glow changed depth mask');
          if(lit[i]===250 && lit[i-1]>dark[i-1])emitted++;
          if(lit[i]!==later[i])moved++;
        }
        return {stars:decorationBed.kelps[0].stars.length,emitted,moved};
      })()`);
      assert(glow.stars && glow.emitted && glow.moved,JSON.stringify(glow));
      measures.push({model,...glow});
      assert(await ev(`(()=>{
        const frames=hz=>{
          reefLab.set({time:0,lod:'0'});
          for(let i=1;i<=hz;i++){
            reefLab.state.time=i/hz;
            if(i===Math.floor(hz/2))reefLab.state.lod='1';
            if(i===hz)reefLab.state.lod='0';
            reefLab.draw();
          }
          const t=seabed.target,data=new Uint8Array(t.width*t.height*4);
          seabed.renderer.readRenderTargetPixels(t,0,0,t.width,t.height,data);return data;
        };
        const slow=frames(30),fast=frames(120);return slow.every((n,i)=>n===fast[i]);
      })()`));
      const {data}=await c('Page.captureScreenshot',{format:'png',clip:{x:240,y:35,width:320,height:380,scale:1}});
      fs.writeFileSync(path.join(out,'kelp-night.png'),Buffer.from(data,'base64'));
    }
    const modes=await ev("['surface','wire','normals','depth'].map(mode=>reefLab.set({mode}));");
    assert(modes.every(n=>n>0));
    if(colonies){
      const key=model==='kelp'?'kelp':'coral';
      for(const lod of [0,1])assert(await ev('reefLab.set({lod:"'+lod+'"});seabed.'+key+'.lod==='+lod));
    }
    if(model==='grass')assert(await ev('reefLab.set({lod:"1"});seabed.grass.lod===1'));
    await ev('reefLab.set({mode:"legacy"})');
    assert.equal(await ev('seabed.gridMode'),false);
  }
  await c('Emulation.setDeviceMetricsOverride',{width:480,height:280,deviceScaleFactor:1.25,mobile:false});
  await c('Page.enable');
  const install=await c('Page.addScriptToEvaluateOnNewDocument',{source:`
    const context=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(type,...args){
      return type.includes('webgl')?null:context.call(this,type,...args);
    };`});
  await c('Page.navigate',{url:'http://127.0.0.1:'+port+'/'});
  for(let i=0;i<150;i++){if(await ev('typeof seabed!=="undefined" && seabed?.constructor.name==="Seabed" && !!seabed.view'))break;await wait(60);}
  assert.equal(await ev("seabed.constructor.name"),"Seabed");
  await ev("cancelAnimationFrame(sceneryFrame);clearTimeout(clockTimer);document.querySelector('#hint').hidden=true;for(const id of ['toolbar','aquarium-clock'])document.getElementById(id).style.display='none'");
  await ev(`(()=>{
    const stamp=decorationBed.stamp;
    let seed=123456;
    decorationBed.stamp=function(...args){
      const original=Math.random;
      try{Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);return stamp.apply(this,args);}
      finally{Math.random=original;}
    };
  })()`);
  for(const [model,x] of (colonies?[['rock',195],['kelp',270]]:[['rock',195],['grass',290]])) {
    await ev("document.querySelector('[data-brush="+model+"]').click();brushSize.value=24;");
    await c('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,x,y:150});
    await c('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x,y:150});
    await ev("document.querySelector('#finish-brush').click()");
  }
  if(colonies){
    const point=await ev(`(()=>{
      seabed.due=0;seabed.draw(500,1);
      const r=decorationBed.rocks[0],hit=decorationBed.traceRock(r,{x:r.x,y:r.y+r.radius+1,z:r.z},{x:0,y:-1,z:0});
      return seabed.view.projectWorld(hit.x,hit.y,hit.z);
    })()`);
    await ev("document.querySelector('[data-brush=coral]').click();brushSize.value=24");
    const target=await ev('document.elementFromPoint('+point.x+','+point.y+').id');
    assert.equal(target,'paint-surface','Coral editing controls cover the sampled rock');
    await c('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',buttons:1,clickCount:1,x:point.x,y:point.y});
    await c('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',buttons:0,clickCount:1,x:point.x,y:point.y});
    await ev("document.querySelector('#finish-brush').click()");
    assert.deepEqual(await ev('[decorationBed.corals.length,decorationBed.kelps.length,decorationBed.habitats.length]'),[1,1,1],await ev('brushStatus.textContent'));
  }else assert.deepEqual(await ev('[decorationBed.rocks.length,decorationBed.tufts.length]'),[1,1]);
  for(const zoom of [1,3]) {
    await ev(`(()=>{
      const cam=FishWorld.camera,z=${zoom};cam.scale=z;cam.x=240*(1-z);cam.y=145*(1-z);
      cam.world.style.transform='matrix('+[z,0,0,z,cam.x,cam.y]+')';
      seabed.due=0;seabed.draw(1000,1);
    })()`);
    const {data}=await c('Page.captureScreenshot',{format:'png'});
    measures.push({model:'canvas-mixed',dpr:1.25,zoom,...await ev('('+checkShot+')('+JSON.stringify(data)+')')});
  }
  if(colonies){
    const emission=await ev(`(()=>{
      FishWorld.camera.restore();decorationBed.clear();let seed=3;const original=Math.random;
      try{Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
        decorationBed.plantKelp({x:0,z:0});}finally{Math.random=original;}
      const lamp=decorationBed.kelps[0].stars[0],cam=FishWorld.camera;
      const p=seabed.view.projectWorld(lamp.x,lamp.y,lamp.z);
      cam.scale=6;cam.x=innerWidth/2-6*p.x;cam.y=innerHeight/2-6*p.y;
      const render=night=>{KelpCanvas.night=night;seabed.due=0;seabed.draw(1000,0);return seabed.solids.image.data.slice()};
      const dark=render(0),depth=seabed.solids.depth.slice(),lit=render(30);
      if(!depth.every((n,i)=>n===seabed.solids.depth[i]))throw Error('emission changed depth');
      let emitted=0;for(let i=3;i<lit.length;i+=4)if(lit[i] && lit[i-1]>dark[i-1])emitted++;
      return emitted;
    })()`);
    assert(emission>0);measures.push({model:'canvas-kelp-night',emitted:emission});
    await ev('seabed.due=0;seabed.draw(1000,1)');
  }
  assert(await ev(`(()=>{
    const image=seabed.solids.image.data,day=image.slice();
    seabed.due=0;seabed.draw(1000,0);
    const changed=day.some((n,i)=>day[i-i%4+3] && image[i]!==n);
    resetScene();seabed.due=0;seabed.draw(1100,1);
    return changed && !seabed.solids && !decorationBed.rocks.length && !decorationBed.tufts.length && !decorationBed.corals.length && !decorationBed.kelps.length && !decorationBed.habitats.length;
  })()`));
  await c('Page.removeScriptToEvaluateOnNewDocument',{identifier:install.identifier});
  fs.writeFileSync(path.join(out,'pixel-check.json'),JSON.stringify(measures,null,2)+'\n');
  console.log(measures);
};
