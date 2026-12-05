// Executed in the real scene. Compare the combined Z buffer with the nearest
// sample from isolated colonies, without the rock/sand hiding any discrepancies.
module.exports=function audit(species){
  const reef=seabed,bed=decorationBed;
  coralLab.set({species,size:'XL',mode:'scene',yaw:0,sun:1,zoom:1,guides:false});
  const original=bed.corals.slice(),rock=bed.rocks[0];
  let roots=0,maxRootOverlap=0,maxGroundGap=-Infinity;
  for(let i=0;i<original.length;i++)for(const f of original[i].footprints){
    roots++;
    for(let k=0;k<=8;k++){
      const u=k===8?0:f.rx*Math.cos(k*Math.PI/4),v=k===8?0:f.rz*Math.sin(k*Math.PI/4);
      const a=f.yaw*Math.PI/180,x=f.x+Math.cos(a)*u-Math.sin(a)*v,z=f.z+Math.sin(a)*u+Math.cos(a)*v;
      const hit=bed.traceRock(rock,{x,y:rock.y+8,z},{x:0,y:-1,z:0});
      if(!hit || hit.up<.35)throw Error('Unsupported footprint '+original[i].moduleId);
      maxGroundGap=Math.max(maxGroundGap,f.y-hit.y);
    }
    for(let j=0;j<i;j++)for(const g of original[j].footprints){
      const distance=Math.hypot(f.x-g.x,f.z-g.z);
      const radii=Math.max(f.rx,f.rz)+Math.max(g.rx,g.rz);
      maxRootOverlap=Math.max(maxRootOverlap,1-distance/radii);
    }
  }
  const render=items=>{
    bed.corals.splice(0,bed.corals.length,...items);bed.coralVersion++;
    reef.lab.lod=0;reef.due=0;reef.draw(1000,1);
    const r=reef.renderer,target=reef.target;
    const bytes=new Uint8Array(target.width*target.height*4);
    r.setRenderTarget(target);
    reef.light.encodeDepth.value=true;
    r.clear();r.render(reef.scene,reef.camera);r.readRenderTargetPixels(target,0,0,target.width,target.height,bytes);
    reef.light.encodeDepth.value=false;
    r.setRenderTarget(null);
    const depth=new Uint32Array(bytes.length/4);
    for(let i=0;i<depth.length;i++)depth[i]=bytes[4*i+3]?bytes[4*i]*256+bytes[4*i+1]:65536;
    return depth;
  };
  reef.floor.visible=false;reef.outcrops.visible=false;
  const combined=render(original),min=new Uint32Array(combined.length).fill(65536),hits=new Uint16Array(min.length);
  for(const instance of original){
    const single=render([instance]);
    for(let i=0;i<min.length;i++)if(single[i]<65536){min[i]=Math.min(single[i],min[i]);hits[i]++;}
  }
  let mismatches=0,overlapCells=0,emptyCells=0;
  for(let i=0;i<min.length;i++){
    if((min[i]===65536)!==(combined[i]===65536) || Math.abs(min[i]-combined[i])>1)mismatches++;
    if(hits[i]>1)overlapCells++;
    if(!hits[i])emptyCells++;
  }
  return {species,instances:original.length,roots,maxRootOverlap,maxGroundGap,overlapCells,emptyCells,mismatches};
};
