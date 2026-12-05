// Local rock axes and blade axes are those of the original instance matrices.
// Geometry is shared by WebGL, the software rasterizer and surface inspection.
class ReefModels {
  static rock() {
    const g=(1+Math.sqrt(5))/2;
    const vertices=[[-1,g,0],[1,g,0],[-1,-g,0],[1,-g,0],[0,-1,g],[0,1,g],
      [0,-1,-g],[0,1,-g],[g,0,-1],[g,0,1],[-g,0,-1],[-g,0,1]];
    const base=[0,11,5,0,5,1,0,1,7,0,7,10,0,10,11,1,5,9,5,11,4,11,10,2,
      10,7,6,7,1,8,3,9,4,3,4,2,3,2,6,3,6,8,3,8,9,4,9,5,2,4,11,6,2,10,8,6,7,9,8,1];
    const indices=[], edges=new Map();
    function middle(a,b) {
      const key=Math.min(a,b)*12+Math.max(a,b);
      if(!edges.has(key)) {
        edges.set(key,vertices.length);
        vertices.push(vertices[a].map((n,k)=>(n+vertices[b][k])*.5));
      }
      return edges.get(key);
    }
    for(let i=0;i<base.length;i+=3) {
      const [a,b,c]=base.slice(i,i+3), ab=middle(a,b),bc=middle(b,c),ca=middle(c,a);
      indices.push(a,ab,ca, ab,b,bc, ca,bc,c, ab,bc,ca);
    }
    const positions=[];
    for(const vertex of vertices) {
      const length=Math.hypot(...vertex), [x,y,z]=vertex.map(n=>Math.fround(n/length));
      const fracture=1+.17*Math.sin(3*x+4*z)*Math.cos(5*y-z);
      positions.push(x*fracture,Math.sign(y)*Math.abs(y)**.72*fracture,z*fracture);
    }
    return {positions,indices};
  }

  // Lens-shaped section. Its two ridges meet at narrow edges and a single tip.
  static blade(rows=8) {
    const positions=[],indices=[],uv=[];
    for(let row=0;row<rows;row++) {
      const t=row/rows,w=GrassBlade.halfWidth(t),bend=GrassBlade.curve(t);
      for(const [ridge,side] of [[0,-1],[.23,0],[0,1],[.09,0]]) {
        positions.push(bend+ridge*w,t,side*w);
        uv.push((side+1)*.5,t);
      }
    }
    const tip=positions.length/3;
    positions.push(1,1,0);uv.push(.5,1);
    indices.push(0,1,2,0,2,3);
    for(let row=0;row<rows;row++) for(let side=0;side<4;side++) {
      const a=row*4+side,b=row*4+(side+1)%4;
      if(row+1===rows) indices.push(a,tip,b);
      else indices.push(a,a+4,b,b,a+4,b+4);
    }
    return {positions,indices,uv};
  }

  // Coral silhouette envelope or one kelp frond in square world units.
  static coralArea(c) { return 2*c.radius*c.radius*c.type.aspect; }
  static kelpLeafArea(p) { return 1.3*p.step; }
  static colonyLod(area,scale,previous=0) {
    const cells=area*(scale/BedField.pixelSize)**2;
    return cells<(previous===1 ? 200 : 150) ? 1 : 0;
  }
  // Conservative projected area bound for the largest leaf in an instance
  // batch. Orthographic projection gives every instance the same view scale.
  static leafLod(maxLeafArea,pixelsPerUnit,previous=0) {
    const area=maxLeafArea*(pixelsPerUnit/BedField.pixelSize)**2;
    return area<(previous===1 ? 100 : 70) ? 1 : 0;
  }
  static stone=ReefModels.rock();
  static leaf=ReefModels.blade();
  static shortLeaf=ReefModels.blade(4);
  static rockPoint(r,x,y,z) {
    x*=r.sx;y*=r.sy;z*=r.sz;
    const cz=Math.cos(r.tiltZ||0),sz=Math.sin(r.tiltZ||0);
    const cy=Math.cos(r.angle),sy=Math.sin(r.angle);
    const cx=Math.cos(r.tiltX||0),sx=Math.sin(r.tiltX||0);
    const u=cz*x-sz*y,v=sz*x+cz*y,w=cy*z-sy*u;
    return {x:r.x+cy*u+sy*z,y:r.y+cx*v-sx*w,z:r.z+sx*v+cx*w};
  }
  static rockCache=new WeakMap();
  static rockVertices(rock) {
    let points=this.rockCache.get(rock);
    if(!points) {
      points=[];
      const p=this.stone.positions;
      for(let i=0;i<p.length;i+=3)points.push(this.rockPoint(rock,p[i],p[i+1],p[i+2]));
      this.rockCache.set(rock,points);
    }
    return points;
  }

  // Front-face Möller–Trumbore hit for planting on the visible stone in Canvas.
  static traceRock(rock,origin,dir) {
    const points=ReefModels.rockVertices(rock),indices=ReefModels.stone.indices;
    let closest=Infinity,hit=null;
    for(let i=0;i<indices.length;i+=3) {
      const a=points[indices[i]],b=points[indices[i+1]],c=points[indices[i+2]];
      const ex=b.x-a.x,ey=b.y-a.y,ez=b.z-a.z,fx=c.x-a.x,fy=c.y-a.y,fz=c.z-a.z;
      const px=dir.y*fz-dir.z*fy,py=dir.z*fx-dir.x*fz,pz=dir.x*fy-dir.y*fx;
      const det=ex*px+ey*py+ez*pz;
      if(det<=1e-10)continue;
      const dx=origin.x-a.x,dy=origin.y-a.y,dz=origin.z-a.z,u=(dx*px+dy*py+dz*pz)/det;
      if(u<0 || u>1)continue;
      const qx=dy*ez-dz*ey,qy=dz*ex-dx*ez,qz=dx*ey-dy*ex,v=(dir.x*qx+dir.y*qy+dir.z*qz)/det;
      const t=(fx*qx+fy*qy+fz*qz)/det;
      if(v<0 || u+v>1 || t<0 || t>=closest)continue;
      closest=t;
      const ny=ez*fx-ex*fz;
      hit={x:origin.x+t*dir.x,y:origin.y+t*dir.y,z:origin.z+t*dir.z,
        up:ny/Math.hypot(ey*fz-ez*fy,ny,ex*fy-ey*fx)};
    }
    return hit;
  }
  static leafPoint(b,x,t,z,time) {
    const wave=Math.sin(time*1.15+b.x*.53+b.z*.32-1.4*t)*t*t;
    return {x:b.x+x*b.bend*b.c+z*b.width*b.s+.27*wave,y:b.y+t*b.height,
      z:b.z-x*b.bend*b.s+z*b.width*b.c+.11*wave};
  }
}
