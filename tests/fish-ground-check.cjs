// Run inside the aquarium. Compare the actual rendered surface with bare ground
// independently of the collision proxy, at vertices and inside every triangle.
module.exports = function checkGround() {
  resetScene(); FishWorld.stop(); FishWorld.start=()=>{};
  cancelAnimationFrame(sceneryFrame);
  const v=seabed.view, field=seabed.field, r=fishL2, ctl=r.controls;
  Object.assign(ctl,{paused:true,lod:2});
  // GPU floor triangles use the anti-diagonal; Canvas traces a bilinear patch.
  function groundAt(x,z) {
    const u=Math.max(0,Math.min(field.cols-1.00001,(x-field.x)/field.dx));
    const v=Math.max(0,Math.min(field.rows-1.00001,(z-field.z)/field.dz));
    const i=Math.floor(u), j=Math.floor(v), tx=u-i, tz=v-j;
    const g=field.ground, k=j*field.cols+i;
    const a=g[k], b=g[k+1], c=g[k+field.cols], d=g[k+field.cols+1];
    const triangle=tx+tz<=1 ? a+(b-a)*tx+(c-a)*tz : d+(c-d)*(1-tx)+(b-d)*(1-tz);
    return Math.max(triangle,field.sample(x,z,g));
  }
  const results=[];
  for(const [species,y,pitch,roll,morph,moving] of [
    ['blacktip',.90,0,0,0],['blacktip',.9,-.58,.17,0],
    ['sunfish',.85,-.16,-.16,0],['porcupinefish',.97,-.25,.18,1],
    ['blacktip',.94,-.2,.1,0,true]
  ]) {
    const f=makeBenchFish(species);
    Object.assign(f,{x:v.w*.5,y:v.h*y,z:90,fromX:undefined});
    drawFishAt(f,f.x,f.y,f.z);
    ctl.manual={yaw:-Math.PI/6,pitch,roll};
    ctl.morphOverride=morph;
    let minimum=Infinity, raw=Infinity, visible=0;
    const steps=moving ? Array(60).fill(2) : [2,0,1,3,4];
    for(const [frame,lod] of steps.entries()){
      if(moving) {
        f.x=v.w*.32+frame*4;
        f.z=80+frame*.25;
        drawFishAt(f,f.x,f.y,f.z);
        ctl.step=1/30;
      }
      ctl.lod=lod;
      const time=1000+frame*1000/30;
      r.last=time-1000/30; r.draw(time,seabed);
      const state=r.instances.get(f), p=state.pose, mesh=state.profile.models[lod];
      const xyz=r.transform(mesh,p,lod,state), length=state.bodyLength/(mesh.shape.length*v.scale);
      const positions=mesh.vertices.map((_,i)=>{
        const right=xyz[3*i]*length, down=xyz[3*i+1]*length, depth=xyz[3*i+2]*length;
        const along=down*v.sinP-depth*v.cosP;
        return [p.x+right*v.cosY+along*v.sinY,state.worldY-down*v.cosP-depth*v.sinP,
          p.z-right*v.sinY+along*v.cosY];
      });
      const simulated=v.swimWorld(f.x,f.y,f.z);
      for(const [ia,ib,ic] of mesh.faces){
        const a=positions[ia],b=positions[ib],c=positions[ic];
        for(let j=0;j<=4;j++) for(let k=0;k<=4-j;k++){
          const q=a.map((n,i)=>n+(b[i]-n)*j/4+(c[i]-n)*k/4);
          const gap=q[1]-groundAt(q[0],q[2]);
          minimum=Math.min(minimum,gap);
          raw=Math.min(raw,gap-(state.worldY-simulated.y));
        }
      }
      visible+=state.cells.size;
    }
    // Follow the lifted world point with a real camera and pick its painted
    // cells. A zoom must not scale the physical clearance.
    ctl.step=0; ctl.lod=2;
    r.last=0; r.draw(1000,seabed);
    const state=r.instances.get(f), cam=FishWorld.camera, lift=state.lift;
    cam.focus(f); cam.update(performance.now()+400);
    r.last=0; r.draw(1000,seabed);
    const corrected=v.projectWorld(state.pose.x,state.worldY,state.pose.z);
    if (Math.abs(corrected.y*cam.scale+cam.y-v.h/2)>1e-4 || Math.abs(state.lift-lift)>1e-6)
      throw Error('focus lost corrected centre or changed clearance');
    const k=state.cells.keys().next().value;
    if (k===undefined || cam.fishAt(2*(k%r.cols)+1,2*Math.floor(k/r.cols)+1)!==f)
      throw Error('lifted fish cannot be picked');
    cam.restore();
    results.push({species,pitch,moving:!!moving,unconstrained:raw,corrected:minimum});
    if(!visible || minimum < -1e-6) throw Error('sand penetration '+JSON.stringify(results));
    if (moving) {
      f.y=0;
      ctl.manual.pitch=0;
      drawFishAt(f,f.x,f.y,f.z);
      for(let frame=0;frame<60;frame++) {
        ctl.step=1/30;
        const now=4000+frame*1000/30;
        r.last=now-1000/30; r.draw(now,seabed);
      }
      if (state.lift>.001) throw Error('retained lift in open water');
    }
    resetScene();
  }
  return results;
};
