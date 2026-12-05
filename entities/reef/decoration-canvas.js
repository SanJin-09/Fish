// Software counterpart of the instanced decoration pass. One sample is the
// centre of one final screen cell. Eye depth uses the same sign as TankView.
class ReefDecorationCanvas {
  constructor() {
    this.canvas=document.createElement('canvas');
    this.ctx=this.canvas.getContext('2d');
    this.colonies=new WeakMap();
  }

  draw(reef,time,sun,zoom,panX,panY) {
    this.time=time;
    this.sky=[.48+.17*sun,.84+.08*sun,1.32-.26*sun];
    this.beam=[.30+1.85*sun,.48+1.44*sun,.66+.9*sun];
    this.water=[.028+.056*sun,.055+.08*sun,.077+.079*sun];
    this.reef=reef;this.zoom=zoom;this.panX=panX;this.panY=panY;this.sun=sun;
    const pitch=BedField.pixelSize,view=reef.view;
    const w=Math.ceil(view.w/pitch),h=Math.ceil(view.h/pitch);
    if(this.canvas.width!==w || this.canvas.height!==h || !this.image) {
      this.canvas.width=w;this.canvas.height=h;
      this.image=this.ctx.createImageData(w,h);
      this.depth=new Float32Array(w*h);
    }
    this.image.data.fill(0);this.depth.fill(Infinity);
    const visible=(p,r)=>{
      const s=view.projectWorld(p.x,p.y,p.z),margin=r*view.scale*zoom;
      const x=s.x*zoom+panX,y=s.y*zoom+panY;
      return x+margin>=0 && x-margin<view.w && y+margin>=0 && y-margin<view.h;
    };
    for(const r of reef.bed.rocks) {
      if(!visible(r,1.3*Math.max(r.sx,r.sy,r.sz)))continue;
      const points=ReefModels.rockVertices(r);
      const tint=r.warmth??.5;
      this.mesh(ReefModels.stone,points,[.78+.44*tint,.90+.20*tint,1.05-.10*tint].map((n,k)=>n*BedField.rockTint[k]),false);
    }
    if(this.grassVersion!==reef.bed.grassVersion){
      this.maxLeafArea=0;
      for(const tuft of reef.bed.tufts)for(const b of tuft.blades)
        this.maxLeafArea=Math.max(this.maxLeafArea,b.height*b.width);
      this.grassVersion=reef.bed.grassVersion;
    }
    this.lod=ReefModels.leafLod(this.maxLeafArea,view.scale*zoom,this.lod);
    const leaf=this.lod ? ReefModels.shortLeaf : ReefModels.leaf;
    for(const tuft of reef.bed.tufts) for(const b of tuft.blades) {
      if(!visible(b,b.height+b.bend+b.width+.3))continue;
      const points=this.points(leaf,(x,t,z)=>ReefModels.leafPoint(b,x,t,z,time));
      this.mesh(leaf,points,[.12+.24*b.tint,.54+.29*b.tint,.14+.13*b.tint],true);
    }
    for(const coral of reef.bed.corals){
      if(!visible(coral,coral.radius*(1+coral.type.aspect)))continue;
      const data=this.colonyData(coral,false);
      data.lod=ReefModels.colonyLod(ReefModels.coralArea(coral),view.scale*zoom,data.lod);
      this.mesh(data.levels[data.lod],data.points,null,false,data);
    }
    const phase=time*KelpCanvas.frequency*1000,sin=Math.sin(phase),cos=Math.cos(phase);
    for(const plant of reef.bed.kelps){
      if(!visible(plant,plant.count*plant.step+plant.radius))continue;
      const data=this.colonyData(plant,true);
      data.lod=ReefModels.colonyLod(ReefModels.kelpLeafArea(plant),view.scale*zoom,data.lod);
      for(let i=0;i<plant.vertices.length;i++){
        const v=plant.vertices[i],p=data.points[i];
        const sway=sin*p.waveCos+cos*p.waveSin;
        p.x=v.x+sway;p.z=v.z+.32*sway;
        p.glow=v.star && KelpCanvas.night>v.star.threshold ? .69-.31*Math.cos(time*v.star.speed+v.star.phase) : 0;
      }
      this.mesh(data.levels[data.lod],data.points,null,false,data);
    }
    this.ctx.putImageData(this.image,0,0);
    const ctx=reef.ctx;
    ctx.setTransform(reef.ratio,0,0,reef.ratio,0,0);
    ctx.globalAlpha=1;ctx.imageSmoothingEnabled=false;
    ctx.drawImage(this.canvas,0,0,w*pitch,h*pitch);
  }

  colonyData(object,kelp) {
    let data=this.colonies.get(object);
    if(data)return data;
    const points=[],levels=[];
    if(kelp){
      for(const v of object.vertices)points.push({x:v.x,y:v.y,z:v.z,color:v.color,glow:0,
        waveCos:v.amplitude*Math.cos(v.phase),waveSin:v.amplitude*Math.sin(v.phase)});
      levels.push({indices:object.indices},{indices:object.coarseIndices});
    }else{
      const ids=new Map();
      for(const faces of [object.faces,object.coarseFaces]){
        const indices=[],colors=[];
        for(const [a,b,c,color] of faces){
          colors.push(color);
          for(const p of [a,b,c]){
            if(!ids.has(p)){ids.set(p,points.length);points.push(p);}
            indices.push(ids.get(p));
          }
        }
        levels.push({indices,colors});
      }
    }
    data={points,levels,kelp,lod:0,projected:points.map(()=>({x:0,y:0,d:0}))};
    this.colonies.set(object,data);
    return data;
  }

  points(model,world) {
    const p=model.positions,points=[];
    for(let i=0;i<p.length;i+=3)points.push(world(p[i],p[i+1],p[i+2]));
    return points;
  }

  mesh(model,points,color,leaf,colony=null) {
    const {view}=this.reef,pitch=BedField.pixelSize;
    const projected=colony?.projected??new Array(points.length);
    for(let i=0;i<points.length;i++){
      const p=points[i],along=p.x*view.sinY+p.z*view.cosY;
      const s=projected[i]??(projected[i]={});
      s.x=((view.cx+view.scale*(p.x*view.cosY-p.z*view.sinY))*this.zoom+this.panX)/pitch;
      s.y=((view.cy+view.scale*(along*view.sinP-p.y*view.cosP))*this.zoom+this.panY)/pitch;
      s.d=-along*view.cosP-p.y*view.sinP;
    }
    const f=model.indices;
    for(let i=0;i<f.length;i+=3) {
      const a=f[i],b=f[i+1],c=f[i+2];
      const pa=projected[a],pb=projected[b],pc=projected[c];
      // Closed surfaces can reject their far side before normal evaluation.
      if(colony && (pb.x-pa.x)*(pc.y-pa.y)>=(pb.y-pa.y)*(pc.x-pa.x))continue;
      if(Math.ceil(Math.min(pa.x,pb.x,pc.x)-.5)>Math.floor(Math.max(pa.x,pb.x,pc.x)-.5) ||
         Math.ceil(Math.min(pa.y,pb.y,pc.y)-.5)>Math.floor(Math.max(pa.y,pb.y,pc.y)-.5))continue;
      const u=points[a],v=points[b],w=points[c];
      const ux=v.x-u.x,uy=v.y-u.y,uz=v.z-u.z,vx=w.x-u.x,vy=w.y-u.y,vz=w.z-u.z;
      const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx;
      const light=BedField.sun,nd=(nx*light[0]+ny*light[1]+nz*light[2])/Math.sqrt(nx*nx+ny*ny+nz*nz);
      const diffuse=leaf ? .24+.70*Math.abs(nd) : Math.max(0,nd);
      const tint=leaf ? .52+.66*(model.positions[3*a+1]+model.positions[3*b+1]+model.positions[3*c+1])/3 : 1;
      const pigment=model.colors?.[i/3]??u.color??color;
      const fill=colony ? (colony.kelp ? .19 : .10+.24*this.sun) : 0;
      this.triangle(pa,pb,pc,pigment,tint,diffuse,!leaf && !colony,fill,u.glow??0, v.color,w.color);
    }
  }

  triangle(a,b,c,color,tint,diffuse,receiveShadow,fill,glow,colorB,colorC) {
    const {reef,zoom,panX,panY,sun}=this,{view}=reef;
    const w=this.canvas.width,h=this.canvas.height,pitch=BedField.pixelSize;
    const abx=b.x-a.x,aby=b.y-a.y,acx=c.x-a.x,acy=c.y-a.y,area=abx*acy-aby*acx;
    if(Math.abs(area)<1e-8)return;
    const left=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x)-.5)),right=Math.min(w-1,Math.floor(Math.max(a.x,b.x,c.x)-.5));
    const top=Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y)-.5)),bottom=Math.min(h-1,Math.floor(Math.max(a.y,b.y,c.y)-.5));
    const ambient=BedField.nightAmbient+.10*sun, exposure=1.85-.85*sun;
    const {sky,beam,water,time}=this;
    for(let j=top;j<=bottom;j++)for(let i=left;i<=right;i++) {
      const dx=i+.5-a.x,dy=j+.5-a.y,u=(dx*acy-dy*acx)/area,v=(abx*dy-aby*dx)/area;
      if(u<0 || v<0 || u+v>1)continue;
      const k=j*w+i,d=a.d+u*(b.d-a.d)+v*(c.d-a.d);
      if(d>=this.depth[k])continue;
      const sx=((i+.5)*pitch-panX)/zoom,sy=((j+.5)*pitch-panY)/zoom;
      const sample=(sx>=0 && sy>=0 && sx<view.w && sy<view.h)
        ? reef.sandLookup[Math.floor(sy/pitch)*reef.sandCanvas.width+Math.floor(sx/pitch)] : undefined;
      if(d>=(sample?.eyeDepth??Infinity))continue;
      this.depth[k]=d;
      const right=(sx-view.cx)/view.scale,up=(view.cy-sy)/view.scale;
      const along=-d*view.cosP-up*view.sinP;
      const x=right*view.cosY+along*view.sinY,y=up*view.cosP-d*view.sinP,z=along*view.cosY-right*view.sinY;
      const shade=receiveShadow && reef.shadows?.active ? reef.shadows.shade(x,y,z,sun) : 1;
      const fog=sample?.fog??0;
      const qx=x-y*BedField.sun[0]/BedField.sun[1],qz=z-y*BedField.sun[2]/BedField.sun[1];
      const waves=Math.sin(1.8*qx+.8*qz+time*.27+.72*Math.sin(qz-time*.12))+Math.sin(1.9*qz-.52*qx-time*.21);
      const crest=Math.max(0,1-Math.abs(waves)),sq=crest*crest;
      const direct=diffuse*(1+TankView.detailStrength*(1-fog)*sun*sq*sq*crest);
      const light=c=>(colorB ? color[c]+u*(colorB[c]-color[c])+v*(colorC[c]-color[c]) : color[c])*tint*(sky[c]*ambient*(sample?.sky??1)+beam[c]*direct+fill)+glow*ReefKelp.glowColor[c];
      const luma=.2126*light(0)+.7152*light(1)+.0722*light(2);
      for(let ch=0;ch<3;ch++) {
        const n=light(ch),lit=n+(luma-n)*.52*fog/BedField.fog;
        const rgb=Math.sqrt(Math.min(1,exposure*((1-fog)*lit+fog*water[ch])));
        this.image.data[4*k+ch]=Math.round(rgb*shade*63)*255/63;
      }
      this.image.data[4*k+3]=255;
    }
  }

  depthAt(x,y) {
    const pitch=BedField.pixelSize;
    const i=Math.floor((x*this.zoom+this.panX)/pitch), j=Math.floor((y*this.zoom+this.panY)/pitch);
    return i<0 || j<0 || i>=this.canvas.width || j>=this.canvas.height ? Infinity : this.depth[j*this.canvas.width+i];
  }
}
