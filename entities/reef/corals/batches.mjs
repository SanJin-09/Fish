import * as THREE from '../../../vendor/three-r180/three.module.min.js';

// Three allocates UUIDs via its RNG. Keep those synchronous allocations off
// the simulation RNG stream. Geometry and material are shared across instances.
let uuidSeed=0x933af704;
function allocate(fn){
  const saved=Math.random;
  try{Math.random=()=>((uuidSeed=(Math.imul(uuidSeed,1664525)+1013904223)>>>0)/4294967296);return fn();}
  finally{Math.random=saved;}
}
function geometry(asset,key){
  const positions=[],colors=[],kinds=[],kind=4+CoralColony.types.findIndex(t=>t.id===asset.speciesId);
  for(const [a,b,c,color] of asset[key])for(const p of [a,b,c]){
    positions.push(p.x,p.y,p.z);colors.push(...color);kinds.push(kind);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute('coralKind',new THREE.Float32BufferAttribute(kinds,1));g.computeVertexNormals();return g;
}
export class CoralBatches{
  constructor(scene,material){this.scene=scene;this.material=material;this.entries=new Map();this.matrix=new THREE.Matrix4();}
  update(system,pixels){
    if(this.zoom!==pixels){this.zoom=pixels;for(const id of system.byAsset.keys())system.dirty.add(id);}
    for(const id of this.entries.keys())if(!system.byAsset.has(id))system.dirty.add(id);
    for(const id of system.dirty){
      const objects=system.byAsset.get(id),existing=this.entries.get(id);
      if(!objects?.size){
        if(existing){for(const k of existing){if(k.mesh){this.scene.remove(k.mesh);k.mesh.dispose();}k.geometry.dispose();}this.entries.delete(id);}
        continue;
      }
      const asset=objects.values().next().value.asset;
      const layers=existing||allocate(()=>['faces','coarseFaces'].map(k=>({geometry:geometry(asset,k)})));
      this.entries.set(id,layers);
      const lists=[[],[]];
      for(const o of objects){o.lod=ReefModels.colonyLod(ReefModels.coralArea(o),pixels,o.lod);lists[o.lod].push(o);}
      layers.forEach((entry,level)=>{
        const list=lists[level];
        if(list.length>(entry.capacity||0)){
          if(entry.mesh){this.scene.remove(entry.mesh);entry.mesh.dispose();}
          entry.capacity=2**Math.ceil(Math.log2(Math.max(4,list.length)));
          entry.mesh=allocate(()=>new THREE.InstancedMesh(entry.geometry,this.material,entry.capacity));
          entry.mesh.renderOrder=-1;this.scene.add(entry.mesh);
        }
        const mesh=entry.mesh;if(!mesh)return;
        mesh.count=list.length;mesh.visible=!!list.length;
        list.forEach((o,i)=>{
          const {c,s,dx,dz}=o;
          this.matrix.set(c,0,-s,o.x,dx*c+dz*s,o.sy,-dx*s+dz*c,o.y,s,0,c,o.z,0,0,0,1);
          mesh.setMatrixAt(i,this.matrix);
        });
        mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();
      });
    }
    system.dirty.clear();
  }
}
