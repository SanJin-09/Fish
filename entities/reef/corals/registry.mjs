import staghorn from './staghorn.mjs';
import brain from './brain.mjs';
import tube from './tube.mjs';
import table from './table.mjs';
import {CoralSculpt} from './sculpt.mjs';

const catalog=new Map();
const sculpt={staghorn:'antler',brain:'dome',tube:'cup',table:'terrace'};
const roles={
  juvenile:['standard transition edge',.42,.65],standard:['juvenile standard core transition edge',.63,1],
  core:['standard transition core',.84,.45],transition:['standard core edge',.58,.82],edge:['juvenile standard transition',.32,.7]
};
const overlap={staghorn:.27,brain:.12,tube:.20,table:.24};
const cache=new Map();
// Register source recipes only. Tessellation is deferred until the first load.
export function register({speciesId,role,variantId,recipe,assetRef}) {
  if(!Object.hasOwn(sculpt,speciesId) || !Object.hasOwn(roles,role) ||
    !Number.isSafeInteger(variantId) || variantId<1 || !assetRef)throw Error('Invalid coral module definition');
  const id=speciesId+'_'+role+'_'+String(variantId).padStart(2,'0');
  if(catalog.has(id))throw Error('Duplicate coral module '+id);
  if(recipe==='original'){
    if(role!=='standard'||variantId!==1)throw Error('Original geometry reserved for Standard 01');
  }else{
    const arity={staghorn:4,brain:6,tube:4,table:6}[speciesId];
    if(!Array.isArray(recipe)||!recipe.length||recipe.some(row=>!Array.isArray(row)||
      row.length!==arity||!row.every(Number.isFinite)))throw Error('Invalid shape recipe '+id);
    for(const row of recipe){
      const valid=speciesId==='staghorn'?row[2]>0&&Number.isInteger(row[3])&&row[3]>=0&&row[3]<=4:
        speciesId==='brain'?row[2]>0&&row[3]>0&&row[4]>0:
        speciesId==='tube'?row[2]>0&&row[3]>0:
        row[2]>0&&row[3]>0&&row[4]>0&&Number.isInteger(row[5])&&row[5]>=1;
      if(!valid)throw Error('Invalid coral dimensions '+id);
    }
  }
  catalog.set(id,{id,speciesId,role,variantId,recipe,assetRef});
  return id;
}
for(const [speciesId,entries] of Object.entries({staghorn,brain,tube,table})){
  for(const key of Object.keys(entries).sort()){
    const [role,num]=key.split('_');
    register({speciesId,role,variantId:Number(num),recipe:entries[key],assetRef:speciesId+'.mjs#'+key});
  }
}

function bounds(faces) {
  const min={x:Infinity,y:Infinity,z:Infinity},max={x:-Infinity,y:-Infinity,z:-Infinity};
  for(const face of faces)for(let i=0;i<3;i++)for(const k of ['x','y','z']){
    min[k]=Math.min(min[k],face[i][k]);max[k]=Math.max(max[k],face[i][k]);
  }
  return {min,max};
}
export function load(id) {
  if(Object.hasOwn(sculpt,id))id+='_standard_01';
  if(cache.has(id))return cache.get(id);
  const source=catalog.get(id);
  if(!source)throw Error('Unknown coral module '+id);
  const {speciesId,role,variantId,recipe,assetRef}=source;
  const type=CoralColony.types.find(t=>t.id===speciesId);
  let seed=319;
  // Use the midpoint of the production volume interval for the catalog specimen.
  const radius=Math.cbrt((type.volume[0]+type.volume[1])/(2*Math.PI*type.aspect));
  const mesh=new CoralSculpt(type,radius,()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296));
  if(recipe==='original'){
    mesh[speciesId]();
    mesh.foot(0,0,type.foot);
  }else for(const part of recipe)mesh[sculpt[speciesId]](part);
  const canopyBounds=bounds(mesh.faces),{min,max}=canopyBounds;
  const worldWidth=max.x-min.x,worldHeight=max.y-min.y,worldDepth=max.z-min.z;
  const [neighbors,densityPreference,placementWeight]=roles[role];
  const directed=role==='transition'||role==='edge';
  const asset={id,speciesId,role,variantId,assetRef,materialRef:type.id,
    worldWidth,worldHeight,worldDepth,canopyBounds,footprints:mesh.roots,
    anchors:mesh.roots.map(f=>({localPosition:{x:f.x,y:0,z:f.z},required:true,supportRadius:Math.max(f.rx,f.rz)})),
    allowedOrientations:[0,45,90,135,180,225,270,315],placementWeight,densityPreference,
    compatibility:{neighborRoles:neighbors.split(' '),directions:directed && variantId<3?[variantId===1?0:180]:[0,90,180,270],
      spacing:[worldWidth*(.5-overlap[speciesId]/2),worldWidth*.62],canopyOverlap:overlap[speciesId],
      standalone:role==='standard'||role==='core',initialCore:role==='core',perimeter:role==='edge'||role==='juvenile'},
    faces:mesh.faces,coarseFaces:mesh.coarseFaces};
  cache.set(id,asset);return asset;
}
export function query({speciesId,role,width,height,depth,rootRadius,density,orientation,neighborRole}={}) {
  const within=(v,range)=>!range || (v>=range[0] && v<=range[1]);
  return Array.from(catalog.values()).filter(a=>(!speciesId||a.speciesId===speciesId)&&(!role||a.role===role))
    .map(a=>load(a.id))
    .filter(a=>within(a.worldWidth,width)&&within(a.worldHeight,height)&&within(a.worldDepth,depth)
      &&within(Math.max(...a.footprints.map(f=>Math.hypot(f.x,f.z)+Math.max(f.rx,f.rz))),rootRadius)
      &&within(a.densityPreference,density)&&(orientation==null||a.allowedOrientations.includes(orientation))
      &&(!neighborRole||a.compatibility.neighborRoles.includes(neighborRole)));
}
export function instantiate(asset,origin,yaw=0) {
  if(!asset.allowedOrientations.includes(yaw))throw RangeError('Unsupported orientation');
  const c=Math.cos(yaw*Math.PI/180),s=Math.sin(yaw*Math.PI/180),points=new Map();
  const transform=p=>({x:origin.x+c*p.x-s*p.z,y:origin.y+p.y,z:origin.z+s*p.x+c*p.z});
  function vertex(p){if(!points.has(p))points.set(p,transform(p));return points.get(p);}
  const faces=list=>list.map(([a,b,c,color])=>[vertex(a),vertex(b),vertex(c),color]);
  const full=faces(asset.faces),box=bounds(full);
  return {...origin,moduleId:asset.id,type:CoralColony.types.find(t=>t.id===asset.speciesId),
    radius:Math.max(asset.worldWidth,asset.worldDepth)/2,faces:full,coarseFaces:faces(asset.coarseFaces),
    canopyBounds:box,anchors:asset.anchors.map(a=>({...a,position:transform(a.localPosition)})),
    footprints:asset.footprints.map(f=>({...f,...transform({...f,y:0}),yaw}))};
}
