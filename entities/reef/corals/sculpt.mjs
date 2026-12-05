// Local horizontal units are the reference colony radius, vertical units its height.
export class CoralSculpt extends CoralGeometry {
  constructor(type, radius, random) {
    super({x:0,y:0,z:0},radius,type,random);
    this.roots=[];
  }
  foot(x,z,r,rz=r) {
    this.roots.push({x:x*this.radius,z:z*this.radius,rx:r*this.radius,rz:rz*this.radius});
  }
  band(x,y,z,rx,rz,n) {
    return Array.from({length:n},(_,i)=>{
      const a=this.rotation+i*2*Math.PI/n;
      return this.point(x+rx*Math.cos(a),y,z+rz*Math.sin(a));
    });
  }
  limb(start,bend,end,r,tip,n=8) {
    const a=this.ring(...start,r,n),b=this.ring(...bend,r*.78,n),c=this.ring(...end,tip,n);
    this.cap(a,this.point(...start),.78,true);
    this.join(a,b,.92);this.join(b,c,1.08);this.cap(c,this.point(...end),1.23);
  }
  antler([x,z,h,tines]) {
    // Leaders fork from shared holdfasts, then spread before producing upright tines.
    const rootX=Math.trunc(x/.76)*.37,rootZ=Math.trunc(z/.65)*.25;
    const foot=[rootX,-.07,rootZ],bend=[rootX+.68*(x-rootX),h*.34,rootZ+.70*(z-rootZ)];
    const r=.085+.065*h;
    if(!this.roots.some(f=>f.x===rootX*this.radius && f.z===rootZ*this.radius))this.foot(rootX,rootZ,r);
    this.limb(foot,bend,[x,h,z],r,r*.31);
    for(let i=0;i<tines;i++){
      const t=.18+i*.23,side=i%2===0?-1:1;
      const joint=[bend[0]+(x-bend[0])*t,h*(.34+.66*t),bend[2]+(z-bend[2])*t];
      const dx=side*(.16+.13*h),dz=.13*Math.cos(x*3+i*2);
      this.limb(joint,[joint[0]+dx*.8,joint[1]+h*.12,joint[2]+dz],
        [joint[0]+dx,joint[1]+h*(.31-.04*i),joint[2]+dz*1.4],r*.56,r*.22);
    }
  }
  dome([x,z,rx,rz,h,lean]) {
    const n=32;
    this.foot(x,z,rx*.68,rz*.68);
    let lower=this.band(x,-.07,z,rx*.68,rz*.68,n);
    this.cap(lower,this.point(x,-.07,z),.65,true);
    for(let j=0;j<12;j++){
      const lat=-.36+(Math.PI/2+.36)*j/12,k=Math.cos(lat),y=h*(.27+.73*Math.sin(lat));
      const tones=[];
      const upper=Array.from({length:n},(_,i)=>{
        const a=this.rotation+i*2*Math.PI/n;
        const wx=x+lean*(1-k)+rx*k*Math.cos(a),wz=z+rz*k*Math.sin(a);
        const ridge=Math.cos(15*wx+2.7*Math.sin(3.7*wz+1.8*y)+1.3*Math.sin(5*y-2*wz));
        tones.push(.45+.78*(.5+.5*ridge));
        return this.point(wx+.032*rx*k*ridge*Math.cos(a),y+.027*h*ridge*k,wz+.032*rz*k*ridge*Math.sin(a));
      });
      this.join(lower,upper,i=>tones[i]);lower=upper;
    }
    this.cap(lower,this.point(x+lean,h,z),1.05);
  }
  cup([x,z,h,r]) {
    const bx=x*.36,bz=z*.42,n=16,d=Math.min(.24,h*.34);
    this.foot(bx,bz,r*.57);
    const base=this.ring(bx,-.065,bz,r*.57,n),neck=this.ring(x*.9,h-d*.6,z*.92,r*.84,n);
    const lip=this.ring(x,h,z,r,n),rim=this.ring(x,h+.009,z,r*.74,n);
    const well=this.ring(x*.93,h-d,z*.94,r*.48,n);
    this.cap(base,this.point(bx,-.065,bz),.70,true);
    this.join(base,neck,.89);this.join(neck,lip,1.08);this.join(lip,rim,1.55);
    this.join(rim,well,.30);this.cap(well,this.point(x*.93,h-d,z*.94),.17);
  }
  terrace([x,z,h,r,e,levels]) {
    const foot=[x*.81,-.065,z*.78],n=24;
    this.foot(foot[0],foot[2],r*.2);
    this.limb(foot,[x*.91,h*.52,z*.88],[x,h-.025,z],r*.20,r*.13,10);
    for(let j=0;j<levels;j++){
      const t=(j+1)/levels,y=h*(.26+.74*t),radius=r*(.56+.44*t);
      const cx=x+(1-t)*radius*.63,cz=z-(1-t)*radius*.38;
      const edge=(lift,scale)=>Array.from({length:n},(_,i)=>{
        const a=this.rotation+i*2*Math.PI/n;
        const w=radius*scale*(.96+.044*Math.cos(5*a+x)+.032*Math.sin(3*a+z));
        return this.point(cx+w*Math.cos(a),y+lift+.026*radius*Math.sin(3*a),cz+e*w*Math.sin(a));
      });
      const low=edge(-.073*r,.93),lip=edge(0,1),inner=edge(.035*r,.69);
      const collar=this.ring(x*.91+t*.09*x,y-.15*r,z*.88+t*.12*z,.13*r,n);
      this.cap(collar,this.point(x*.91+t*.09*x,y-.15*r,z*.88+t*.12*z),.55,true);
      this.join(collar,low,.67);this.join(low,lip,1.35);this.join(lip,inner,1.1);
      this.cap(inner,this.point(cx,y+.061*r,cz),.92);
    }
  }
}
