export const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const surfaces=new WeakMap(), profiles=new WeakMap();
// Cache the true triangular upper surface, including slope on each facet.
export function surface(rock,x,z){
  let planes=surfaces.get(rock);
  if(!planes){
    const points=ReefModels.rockVertices(rock),indices=ReefModels.stone.indices;
    planes=[];
    for(let i=0;i<indices.length;i+=3){
      const [a,b,c]=[0,1,2].map(j=>points[indices[i+j]]);
      const bx=b.x-a.x,bz=b.z-a.z,cx=c.x-a.x,cz=c.z-a.z,det=bx*cz-bz*cx;
      if(det>=-1e-9)continue;
      const dx=((b.y-a.y)*cz-(c.y-a.y)*bz)/det,dz=(bx*(c.y-a.y)-cx*(b.y-a.y))/det;
      planes.push({a,bx,bz,cx,cz,inv:1/det,dx,dz,up:1/Math.hypot(1,dx,dz),
        left:Math.min(a.x,b.x,c.x),right:Math.max(a.x,b.x,c.x),far:Math.min(a.z,b.z,c.z),near:Math.max(a.z,b.z,c.z)});
    }
    surfaces.set(rock,planes);
  }
  let best=null;
  for(const p of planes){
    if(x<p.left||x>p.right||z<p.far||z>p.near)continue;
    const u=x-p.a.x,v=z-p.a.z;
    const s=(u*p.cz-v*p.cx)*p.inv,t=(p.bx*v-p.bz*u)*p.inv;
    if(s< -1e-8||t< -1e-8||s+t>1.00000001)continue;
    const y=p.a.y+p.dx*u+p.dz*v;
    if(!best||y>best.y)best={x,y,z,dx:p.dx,dz:p.dz,up:p.up};
  }
  return best;
}

export class SpatialGrid{
  constructor(){this.cells=new Map();}
  keys(x,z,r){
    const keys=[];
    for(let i=Math.floor((x-r)/2);i<=Math.floor((x+r)/2);i++)
      for(let j=Math.floor((z-r)/2);j<=Math.floor((z+r)/2);j++)keys.push(i+','+j);
    return keys;
  }
  add(o){for(const k of this.keys(o.x,o.z,o.radius)){if(!this.cells.has(k))this.cells.set(k,new Set());this.cells.get(k).add(o);}}
  remove(o){for(const k of this.keys(o.x,o.z,o.radius)){const cell=this.cells.get(k);cell?.delete(o);if(!cell?.size)this.cells.delete(k);}}
  near(x,z,r){
    const found=new Set();
    for(const k of this.keys(x,z,r))for(const o of this.cells.get(k)||[])if(Math.hypot(o.x-x,o.z-z)<=o.radius+r)found.add(o);
    return [...found];
  }
}

// Vertical intervals of actual solid components. A ray may pass through gaps
// between shelves or down into a cup. Overlapping components use winding counts.
function modelProfile(a){
  if(profiles.has(a))return profiles.get(a);
  const n=16,{min,max}=a.canopyBounds,cols=Array.from({length:n*n},()=>[]),samples=[];
  const ux=a.worldWidth/n,uz=a.worldDepth/n;
  for(const [A,B,C] of a.faces){
    const bx=B.x-A.x,bz=B.z-A.z,cx=C.x-A.x,cz=C.z-A.z,d=bx*cz-bz*cx;
    if(Math.abs(d)<1e-10)continue;
    const x0=clamp(Math.floor((Math.min(A.x,B.x,C.x)-min.x)/ux),0,n-1),x1=clamp(Math.floor((Math.max(A.x,B.x,C.x)-min.x)/ux),0,n-1);
    const z0=clamp(Math.floor((Math.min(A.z,B.z,C.z)-min.z)/uz),0,n-1),z1=clamp(Math.floor((Math.max(A.z,B.z,C.z)-min.z)/uz),0,n-1);
    for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
      const x=min.x+(i+.501)*ux-A.x,z=min.z+(j+.503)*uz-A.z;
      const u=(x*cz-z*cx)/d,v=(bx*z-bz*x)/d;
      if(u>=0&&v>=0&&u+v<=1)cols[j*n+i].push([A.y+u*(B.y-A.y)+v*(C.y-A.y),Math.sign(d)]);
    }
  }
  cols.forEach((events,k)=>{
    const spans=[];let winding=0,lo=0;
    for(const [y,sign] of events.sort((a,b)=>a[0]-b[0])){
      if(!winding)lo=y;
      winding+=sign;
      if(!winding&&y>lo+1e-5){spans.push([lo,y]);samples.push({x:min.x+(k%n+.501)*ux,y:(lo+y)/2,z:min.z+(Math.floor(k/n)+.503)*uz});}
    }
    cols[k]=spans;
  });
  const profile={samples:samples.filter((_,i)=>i%Math.max(1,Math.floor(samples.length/40))===0),
    inside(x,y,z){const i=Math.floor((x-min.x)/ux),j=Math.floor((z-min.z)/uz);
      return i>=0&&j>=0&&i<n&&j<n&&cols[j*n+i].some(([lo,hi])=>y>lo&&y<hi);}};
  profiles.set(a,profile);return profile;
}
export function pose(asset,x,y,z,yaw,scale,maturity,dx=0,dz=0){
  const a=yaw*Math.PI/180,c=Math.cos(a)*scale,s=Math.sin(a)*scale;
  const sy=scale*(.72+.28*maturity*maturity*(3-2*maturity));
  const transform=p=>{const u=c*p.x-s*p.z,v=s*p.x+c*p.z;return {x:x+u,y:y+(p.y<0?scale:sy)*p.y+u*dx+v*dz,z:z+v};};
  const profile=modelProfile(asset),{min,max}=asset.canopyBounds;
  const radius=scale*Math.hypot(Math.max(-min.x,max.x),Math.max(-min.z,max.z));
  const footprints=asset.footprints.map(f=>({...transform({x:f.x,y:0,z:f.z}),rx:f.rx*scale,rz:f.rz*scale,yaw}));
  const corners=[];
  for(const X of [min.x,max.x])for(const Y of [min.y,max.y])for(const Z of [min.z,max.z])corners.push(transform({x:X,y:Y,z:Z}));
  const object={x,y,z,yaw,scale,sy,dx,dz,c,s,maturity,radius,footprints,corners,asset,moduleId:asset.id,type:CoralColony.types.find(t=>t.id===asset.speciesId),
    transform,contains(p){const u=p.x-x,v=p.z-z,h=p.y-y-u*dx-v*dz;
      return profile.inside((c*u+s*v)/(scale*scale),h/(h<0?scale:sy),(c*v-s*u)/(scale*scale));}};
  Object.defineProperty(object,'samples',{get(){return profile.samples.map(transform);}});
  // Only Canvas and precise picking need CPU world triangles. GPU instances
  // share the source geometry and use this same affine transform.
  for(const key of ['faces','coarseFaces'])Object.defineProperty(object,key,{configurable:true,get(){
    const cache=new Map(),vertex=p=>{if(!cache.has(p))cache.set(p,transform(p));return cache.get(p);};
    const value=asset[key].map(([a,b,c,color])=>[vertex(a),vertex(b),vertex(c),color]);
    Object.defineProperty(object,key,{value});return value;
  }});
  return object;
}
const circle=Array.from({length:12},(_,i)=>[Math.cos(i*Math.PI/6),Math.sin(i*Math.PI/6)]);
function perimeter(f,pad=0){
  const a=f.yaw*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
  return circle.map(([u,v])=>{const x=u*(f.rx+pad),z=v*(f.rz+pad);return {x:f.x+c*x-s*z,z:f.z+s*x+c*z};});
}
function crosses(f,g){
  if(distance(f,g)>Math.max(f.rx,f.rz)+Math.max(g.rx,g.rz)+.04)return false;
  const a=perimeter(f,.02),b=perimeter(g,.02);
  for(const polygon of [a,b])for(let i=0;i<polygon.length;i++){
    const j=(i+1)%polygon.length,nx=polygon[i].z-polygon[j].z,nz=polygon[j].x-polygon[i].x;
    const A=a.map(p=>nx*p.x+nz*p.z),B=b.map(p=>nx*p.x+nz*p.z);
    if(Math.max(...A)<=Math.min(...B)||Math.max(...B)<=Math.min(...A))return false;
  }
  return true;
}
export function validate(system,rock,asset,p,yaw,scale,maturity,ignore=null){
  const fail=why=>{system.reason=why;return null;};
  if(!p||p.up<.46||p.y<system.ground(p.x,p.z)+.04)return fail('岩面坡度或净空');
  const dx=clamp(p.dx,-.70,.70),dz=clamp(p.dz,-.70,.70);
  let o=pose(asset,p.x,p.y,p.z,yaw,scale,maturity,dx,dz),lo=Infinity,hi=-Infinity;
  for(const f of o.footprints)for(const q of [f,...perimeter(f)]){
    const hit=surface(rock,q.x,q.z);
    if(!hit||hit.up<.44||hit.y<system.ground(q.x,q.z)+.025)return fail('根区缺少支撑');
    const offset=hit.y-((q.x-p.x)*dx+(q.z-p.z)*dz);
    lo=Math.min(lo,offset);hi=Math.max(hi,offset);
  }
  if(hi-lo>.055+scale*.17)return fail('根区高差');
  const y=ignore && ignore.moduleId===asset.id?ignore.y:lo;
  if(y>lo+.008||hi-y>.065+scale*.17)return fail('发育附着');
  o=pose(asset,p.x,y,p.z,yaw,scale,maturity,dx,dz);
  for(const other of system.bed.rocks)if(other!==rock&&distance(o,other)<other.radius+o.radius &&
    [o,...o.samples].some(v=>{const h=surface(other,v.x,v.z);return h&&h.y>=v.y;}))return fail('相邻岩体');
  for(const list of [system.bed.tufts,system.bed.kelps])for(const plant of list)
    if(distance(plant,o)<plant.radius+o.radius*.7)return fail('植被占用');
  for(const old of system.legacy())if(distance(o,old)<old.radius+o.radius*.5)return fail('已有珊瑚');
  const nearby=system.grid.near(o.x,o.z,o.radius);
  const samples=o.samples;
  for(const other of nearby){
    if(other===ignore)continue;
    if(o.footprints.some(f=>other.footprints.some(g=>crosses(f,g))))return fail('根区重叠');
    const excess=(list,target)=>list.filter(q=>target.contains(q)).length/Math.max(1,list.length);
    if(Math.max(excess(samples,other),excess(other.samples,o))>Math.min(asset.compatibility.canopyOverlap,other.asset.compatibility.canopyOverlap))return fail('主体重叠');
  }
  // Embedded holdfasts are intentional; only above-root tissue counts as canopy intrusion.
  const crown=samples.filter(q=>q.y-o.y-(q.x-o.x)*dx-(q.z-o.z)*dz>asset.worldHeight*o.sy*.035);
  if(crown.filter(q=>q.y<(surface(rock,q.x,q.z)?.y??-Infinity)-.015).length>crown.length*.15)return fail('主体埋入岩面');
  return o;
}
