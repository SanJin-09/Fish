const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=path.join(__dirname,'../entities/reef');
const native=vm.runInNewContext(fs.readFileSync(path.join(dir,'landscape.js'),'utf8')+
  '\n({CoralColony,CoralGeometry})',{TankView:{yaw:30}});
Object.assign(global,native);
const registry=import('../entities/reef/corals/registry.mjs');
function inspect(faces){
  const edges=new Map(),ids=new Map();
  function id(p){if(!ids.has(p))ids.set(p,ids.size);return ids.get(p);}
  for(const [a,b,c,color] of faces){
    assert(color.length===3 && color.every(n=>n>=0&&Number.isFinite(n)));
    const x=b.x-a.x,y=b.y-a.y,z=b.z-a.z,u=c.x-a.x,v=c.y-a.y,w=c.z-a.z;
    assert(Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u)>1e-9);
    for(const [p,q] of [[a,b],[b,c],[c,a]]){
      const i=id(p),j=id(q),k=Math.min(i,j)+','+Math.max(i,j);
      const pair=edges.get(k)||[0,0];pair[Number(i<j)]++;edges.set(k,pair);
    }
  }
  for(const pair of edges.values())assert(pair[0]===1&&pair[1]===1);
}
// Compare filled projected silhouettes independent of translation, scale, palette and X reflection.
function silhouette(asset,flip){
  const grid=new Uint8Array(32*32*3);
  for(const [view,[u,v]] of [['x','y'],['z','y'],['x','z']].entries()){
    const {min,max}=asset.canopyBounds;
    const coords=p=>[(flip&&u==='x'?max.x-p.x:p[u]-min[u])*32/(max[u]-min[u]),(p[v]-min[v])*32/(max[v]-min[v])];
    const cross=(a,b,x,y)=>(b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]);
    for(const face of asset.faces){
      const [a,b,c]=face.slice(0,3).map(coords);
      const lo=k=>Math.max(0,Math.floor(Math.min(a[k],b[k],c[k]))),hi=k=>Math.min(31,Math.ceil(Math.max(a[k],b[k],c[k])));
      for(let y=lo(1);y<=hi(1);y++)for(let x=lo(0);x<=hi(0);x++){
        const s=cross(a,b,x+.5,y+.5),t=cross(b,c,x+.5,y+.5),r=cross(c,a,x+.5,y+.5);
        if((s>=0&&t>=0&&r>=0)||(s<=0&&t<=0&&r<=0))grid[view*1024+y*32+x]=1;
      }
    }
  }
  return grid;
}
test('56 source assets load with rooted, closed geometry and distinct multi-view silhouettes',async()=>{
  const {query,load,instantiate,register}=await registry,assets=query();
  assert.equal(new Set(assets.map(a=>a.id)).size,56);
  for(const type of CoralColony.types){
    const masks=[];
    for(const [role,count] of Object.entries({juvenile:2,standard:3,core:3,transition:3,edge:3})){
      const options=query({speciesId:type.id,role});assert.equal(options.length,count);
      for(const a of options){
        assert(fs.existsSync(path.join(dir,'corals',a.assetRef.split('#')[0])));
        assert.equal(a.materialRef,type.id);assert.equal(load(a.id),a);
        inspect(a.faces);inspect(a.coarseFaces);
        for(const k of ['worldWidth','worldHeight','worldDepth'])assert(a[k]>0);
        assert(a.anchors.length && a.anchors.length===a.footprints.length);
        for(const f of a.footprints)assert(f.rx>0&&f.rz>0 && Number.isFinite(f.x+f.z));
        const o=instantiate(a,{x:3,y:1,z:2},90);
        assert(Math.abs(o.canopyBounds.max.z-o.canopyBounds.min.z-a.worldWidth)<1e-8);
        a.anchors.forEach(({localPosition:p},i)=>assert(Math.abs(o.anchors[i].position.x-(3-p.z))<1e-8));
        const m=silhouette(a,false),mirror=silhouette(a,true);
        for(const [id,mask] of masks){
          for(const candidate of [m,mirror]){
            let union=0,intersection=0;
            for(let i=0;i<m.length;i++){union+=mask[i]|candidate[i];intersection+=mask[i]&candidate[i];}
            assert(intersection/union<.97,'Review similar silhouettes '+id+' '+a.id);
          }
        }
        masks.push([a.id,m]);
      }
    }
    const old=load(type.id),expected=new CoralGeometry({x:0,y:0,z:0},Math.cbrt((type.volume[0]+type.volume[1])/(2*Math.PI*type.aspect)),type,(()=>{
      let seed=319;return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    })());expected[type.id]();
    assert.equal(old.id,type.id+'_standard_01');assert.deepEqual(old.faces,expected.faces);
    assert.deepEqual(old.coarseFaces,expected.coarseFaces);
  }
  assert.equal(query({width:[1000,2000]}).length,0);
  assert.equal(query({rootRadius:[0,100],height:[0,100],depth:[0,100],density:[.8,1],orientation:90,neighborRole:'transition'}).length,12);
  assert.throws(()=>load('tube_edge_12'));
  const spec={speciesId:'tube',role:'edge',variantId:1,recipe:[[0,.1,.4,.1]],assetRef:'test'};
  assert.throws(()=>register(spec),/Duplicate/);
  assert.throws(()=>register({...spec,variantId:99,recipe:[[0,0,-1,.2]]}),/dimensions/);
  assert.equal(register({...spec,variantId:99}),'tube_edge_99');
  assert.equal(load('tube_edge_99').anchors.length,1);
});
