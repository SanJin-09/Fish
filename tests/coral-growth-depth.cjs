module.exports=function compare(){
  const reef=seabed,bed=decorationBed,sys=bed.colonySystem,r=reef.renderer;
  function depth(){
    reef.due=0;reef.draw(1000,1);r.setRenderTarget(reef.target);
    reef.light.encodeDepth.value=true;r.clear();r.render(reef.scene,reef.camera);
    const bytes=new Uint8Array(4*reef.target.width*reef.target.height);
    r.readRenderTargetPixels(reef.target,0,0,reef.target.width,reef.target.height,bytes);
    reef.light.encodeDepth.value=false;r.setRenderTarget(null);return bytes;
  }
  reef.floor.visible=false;reef.outcrops.visible=false;
  const instanced=depth();
  for(const layers of reef.colonyBatches.entries.values())for(const e of layers)if(e.mesh)e.mesh.visible=false;
  bed.colonySystem=null;bed.coralVersion++;const world=depth();
  bed.colonySystem=sys;bed.coralVersion++;for(const k of sys.byAsset.keys())sys.dirty.add(k);
  reef.floor.visible=true;reef.outcrops.visible=true;reef.due=0;reef.draw(1000,1);
  let cells=0,coverageMismatch=0,depthMismatch=0;
  for(let i=0;i<world.length;i+=4){
    if(world[i+3]||instanced[i+3])cells++;
    if(world[i+3]!==instanced[i+3])coverageMismatch++;
    else if(Math.abs((world[i]-instanced[i])*256+world[i+1]-instanced[i+1])>1)depthMismatch++;
  }
  return {cells,coverageMismatch,depthMismatch};
};
