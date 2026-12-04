const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function model() {
  const context = vm.createContext({ window: { innerWidth: 1280, innerHeight: 720 } });
  for (const file of ['tank-view', 'depth', 'parametric-fish', 'tang-shapes', 'reef-fish-shapes', 'ocean-fish-shapes', 'blacktip-porcupine-shapes', 'fish-ascii']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../entities', file + '.js'), 'utf8'), context);
  }
  return vm.runInContext(
    '({ renderer:window.fishL2, shape:SardineShape, view:TankView.forSize(), FishVisualPose, ParametricFish, species:[BlueTangShape, YellowTangShape, EmperorAngelfishShape, TrevallyShape, CornetfishShape, GrouperShape, MahiMahiShape, SunfishShape, BlacktipShape, PorcupineShape] })',
    context
  );
}

test('body topology is closed and nondegenerate at every mesh resolution', () => {
  const { renderer } = model();
  for (const { models } of renderer.profiles.values())
    for (const mesh of models) {
      const edges = new Map();
      for (const [a, b, c, material] of mesh.faces) {
        const points = [a, b, c].map((i) => mesh.vertices[i]);
        assert(points.every((p) => p && p.every(Number.isFinite)));
        const u = points[1].map((n, k) => n - points[0][k]),
          v = points[2].map((n, k) => n - points[0][k]);
        assert(
          Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) > 1e-10
        );
        if (!['side', 'belly', 'back', 'band', 'rim', 'filament'].includes(material)) continue;
        for (const [i, j] of [
          [a, b],
          [b, c],
          [c, a]
        ]) {
          const key = Math.min(i, j) + ',' + Math.max(i, j);
          const record = edges.get(key) ?? [0, 0];
          record[0]++;
          record[1] += Math.sign(i - j);
          edges.set(key, record);
        }
      }
      for (const edge of edges.values()) assert.deepEqual(edge, [2, 0]);
    }
});

test('the visual phase is independent per fish and the travelling wave follows its tangent', () => {
  const { renderer, view, FishVisualPose } = model();
  renderer.view = view;
  const pose = new FishVisualPose({ id: 0, direction: 0 });
  assert.notEqual(pose.phase, new FishVisualPose({ id: 1, direction: 0 }).phase);
  Object.assign(pose, { yaw: 0, pitch: 0, roll: 0, speed: 1 });
  const mesh = {
    shape: renderer.profiles.get('sardine').shape,
    vertices: [
      [0, 0, 0, -1, 0],
      [0.99, 0, 0, -1, 0],
      [1, 0, 0, -1, 0],
      [1, 0, 0.01, -1, 0]
    ]
  };
  const rest = renderer.transform(mesh, pose, 0, {});
  pose.phase += Math.PI;
  const other = renderer.transform(mesh, pose, 0, {});
  assert.deepEqual([...rest.slice(0, 3)], [...other.slice(0, 3)]);
  assert(Math.hypot(...rest.slice(6, 9).map((n, k) => n - other[6 + k])) > 0.05);
  const tangent = rest.slice(6, 9).map((n, k) => n - rest[3 + k]);
  const radius = rest.slice(9, 12).map((n, k) => n - rest[6 + k]);
  assert(Math.abs(Math.hypot(...radius) - 0.01) < 1e-6);
  assert(Math.abs(tangent.reduce((v, n, k) => v + n * radius[k], 0)) < 4e-6);
});

test('LOD hysteresis retains detail near the threshold in both directions', () => {
  const { renderer } = model();
  assert.equal(renderer.chooseLOD({ lod: 2 }, 69), 2);
  assert.equal(renderer.chooseLOD({ lod: 1 }, 69), 1);
  assert.equal(renderer.chooseLOD({ lod: 2 }, 80), 1);
  assert.equal(renderer.chooseLOD({ lod: 1 }, 58), 2);
});

test('the three clownfish bands wrap around the volume and low-detail views are cached per species', () => {
  const {renderer,view}=model();
  renderer.view=view;
  const clown=renderer.profiles.get('clownfish'), sardine=renderer.profiles.get('sardine');
  for(const mesh of clown.models){
    const sections=clown.shape.sections.filter(section=>section[4]==='band');
    assert.equal(sections.length,3);
    for(const [position] of sections){
      const stripe=mesh.faces.filter(([a,b,c,mat])=>mat==='band' &&
        [a,b,c].some(i=>Math.abs(mesh.vertices[i][0]-position)<.05));
      const sides=stripe.flatMap(face=>face.slice(0,3).map(i=>mesh.vertices[i][2]));
      assert(Math.min(...sides)<0 && Math.max(...sides)>0);
    }
  }
  const pose={yaw:0,pitch:0,roll:0,phase:.6,speed:1};
  const small=renderer.transform(clown.models[3],pose,3,{});
  assert.notEqual(small,renderer.transform(sardine.models[3],pose,3,{}));
  assert.equal(small,renderer.transform(clown.models[3],pose,3,{}));
});

test('species appendages attach inside the volume and orthographic views expose different silhouettes', () => {
  const {renderer,view,ParametricFish,species} = model();
  renderer.view=view;
  for (const shape of species) {
    const mesh=new ParametricFish(shape,0);
    assert.equal(shape.fans.length,({sunfish:5,trevally:8,porcupinefish:5,blacktip:9})[shape.key] ?? 7);
    for (const {root:[x,y,z],name} of shape.fans) {
      const j=shape.sections.findIndex(row => row[0]>=x);
      const a=shape.sections[j-1], b=shape.sections[j], t=(x-a[0])/(b[0]-a[0]);
      const [h,w,offset]=[1,2,3].map(i=>a[i]+t*(b[i]-a[i]));
      assert(((y-offset)/h)**2+(z/w)**2<=1,shape.key+' '+name+' root outside body');
    }
    const widths=[];
    for (const [yaw,pitch,roll] of [[-Math.PI/6,0,0],[Math.PI/3,Math.PI/9,0],
      [4*Math.PI/3,-Math.PI/9,0],[-Math.PI/6,0,Math.PI/2],[.19,.1,0]]) {
      const coords=renderer.transform(mesh,{yaw,pitch,roll,phase:0,speed:0},0,{});
      assert(coords.every(Number.isFinite));
      const xs=coords.filter((_,i)=>i%3===0);
      widths.push(Math.max(...xs)-Math.min(...xs));
    }
    const ratio = shape.key==='blacktip' ? 1.7 : 2; // wide, swept pectorals
    assert(widths[0]>ratio*widths[1] && widths[0]>ratio*widths[2],shape.key+' '+widths);
  }
});

test('species pose follows world velocity across frame rates and ignores the wrap discontinuity', () => {
  const {view,FishVisualPose,species} = model();
  for (const shape of species) {
    function run(hz) {
      const f={smallFishId:7,x:300,y:400,z:80,vx:24,vy:-12,speed:26,facing:1,traits:{cruise:26}};
      if (['trevally','cornetfish','grouper','mahi-mahi','sunfish','blacktip','porcupinefish'].includes(shape.key)) {
        delete f.vx; delete f.vy; delete f.facing;
        f.heading=Math.atan2(-12,24); f.constructor={cruise:26}; f.traits={};
      }
      const pose = new FishVisualPose(f,shape.velocityResponse);
      for (let i=0;i<=hz*2;i++) {
        f.x=300+24*i/hz; f.y=400-12*i/hz; f.z=80+3*i/hz;
        pose.update(f,view,1/hz);
      }
      const before=[pose.yaw,pose.pitch,pose.roll,pose.speed];
      f.x+=view.w-3;
      pose.update(f,view,1/hz);
      assert(Math.hypot(pose.velocity.x,pose.velocity.z)<5);
      for (let i=0;i<hz*3;i++) pose.update(f,view,1/hz);
      assert(Math.abs(pose.roll)<.001);
      return before;
    }
    const reference=run(120);
    for (const hz of [30,60]) run(hz).forEach((v,i)=>assert(Math.abs(v-reference[i])<.02));
  }
});


test('target fin attachments stay in their section frames through the maximum turn and beat', () => {
  const {renderer,view,species}=model();
  renderer.view=view;
  for (const shape of species.slice(2)) {
    const mesh=renderer.profiles.get(shape.key).models[0];
    for (const {root:[x,y,z]} of shape.fans) {
      const hub=mesh.vertices.findIndex(([a,b,c])=>a===x && b===y && c===z);
      assert(hub>=0);
      const j=shape.sections.findIndex(row=>row[0]>=x);
      const a=shape.sections[j-1], b=shape.sections[j], t=(x-a[0])/(b[0]-a[0]);
      const [h,w,offset]=[1,2,3].map(k=>a[k]+t*(b[k]-a[k]));
      const probe={shape,vertices:[[x,offset,0,-1,0],[x,offset+h,0,-1,0],[x,offset,w,-1,0]]};
      for(const phase of [0,Math.PI/2,Math.PI,3*Math.PI/2]) {
        const pose={yaw:2,pitch:.67,roll:.20,phase,speed:2.4};
        const skin=renderer.transform(probe,pose,0,{});
        const body=renderer.transform(mesh,pose,0,{});
        for(let axis=0;axis<3;axis++) {
          const attached=skin[axis]+(y-offset)/h*(skin[axis+3]-skin[axis])+z/w*(skin[axis+6]-skin[axis]);
          assert(Math.abs(attached-body[3*hub+axis])<2e-7,shape.key+' detached fin');
        }
      }
    }
  }
});


test('the cornetfish caudal filament continues between the forked lobes during a beat', () => {
  const {renderer,view}=model();
  renderer.view=view;
  const profile=renderer.profiles.get('cornetfish');
  const tail=profile.shape.fans.find(fin=>fin.name==='tail');
  const notchX=tail.root[0]+tail.outline.find(([dx,y])=>dx>0 && y===0)[0];
  for (const mesh of profile.models) {
    const tip=mesh.vertices.findIndex(([x,y,z])=>x===notchX && y===0 && z===0);
    const ring=mesh.vertices.map((p,i)=>[p,i]).filter(([[x,y,z]])=>x===notchX && (y!==0 || z!==0));
    assert(tip>=0 && ring.length===4);
    for(const phase of [0,1,2,3,4,5]) {
      const coords=renderer.transform(mesh,{yaw:1.2,pitch:.45,roll:.2,speed:2.4,phase},0,{});
      for(let k=0;k<3;k++) {
        const centre=ring.reduce((sum,[,i])=>sum+coords[i*3+k],0)/4;
        assert(Math.abs(coords[tip*3+k]-centre)<1e-7);
      }
    }
  }
});


test('sunfish opposing foils sweep together about rooted hinges at every visual LOD', () => {
  const {renderer,view}=model();
  renderer.view=view;
  const profile=renderer.profiles.get('sunfish');
  assert.deepEqual(Array.from(profile.shape.fans,fin=>fin.name).sort(),['anal','clavus','dorsal','pectoral','pectoral']);
  const localY=[0,-view.cosP,-view.sinP], localZ=[-view.sinY,view.cosY*view.sinP,-view.cosY*view.cosP];
  for (const mesh of profile.models) {
    const rest=Object.create(mesh);
    rest.shape={...mesh.shape,strokeAngle:0};
    const levers=Array.from(mesh.vertices,vertex=>vertex[6] ?? 0);
    const tips=[Math.max(...levers),Math.min(...levers)];
    assert(tips[0]>.35 && tips[1]<-.35);
    for (const sign of [-1,1]) {
      const ridge=mesh.vertices.filter((p,i)=>levers[i]*sign>.1).map(p=>p[2]);
      assert(Math.max(...ridge)>.02 && Math.min(...ridge)<-.02,'edge-on foil lost thickness');
    }
    for(const wave of [-1,1]) {
      const pose={yaw:0,pitch:0,roll:0,speed:1,phase:wave*Math.PI/2-.8};
      const moved=renderer.transform(mesh,pose,0,{});
      const fixed=renderer.transform(rest,pose,0,{});
      for(const lever of tips) {
        const i=levers.indexOf(lever);
        const delta=Array.from(moved.slice(3*i,3*i+3),(n,k)=>n-fixed[3*i+k]);
        const dot=axis=>delta.reduce((sum,n,k)=>sum+n*axis[k],0);
        assert(Math.abs(dot(localZ)-Math.abs(lever)*Math.sin(wave*profile.shape.strokeAngle))<1e-6);
        assert(Math.abs(Math.hypot(dot(localY)+lever,dot(localZ))-Math.abs(lever))<1e-6);
      }
      levers.forEach((lever,i)=>{
        if(lever===0) assert.deepEqual(moved.subarray(3*i,3*i+3),fixed.subarray(3*i,3*i+3));
      });
    }
  }
});

test('inflation preserves hull triangles, erects spines and keys the miniature by form', () => {
  const {renderer,view}=model();
  renderer.view=view;
  const pose={yaw:.2,pitch:.1,roll:0,phase:1,speed:.4};
  for (const mesh of renderer.profiles.get('porcupinefish').models) {
    const {vertices,morphDelta}=mesh;
    const rest=renderer.transform(mesh,pose,mesh.lod,{morph:0});
    const puff=renderer.transform(mesh,pose,mesh.lod,{morph:1});
    assert(puff.every(Number.isFinite));
    assert.notDeepEqual(rest,puff);
    const radius = amount => Math.max(...vertices.slice(0,mesh.bodyVertexCount)
      .map((v,i)=>v[2]+amount*morphDelta[3*i+2]));
    // LOD 4 samples only four body intervals and omits the widest mid-body ring.
    assert(radius(1)>(mesh.lod===4 ? 1.8 : 1.9)*radius(0));
    for(const amount of [0,.25,.5,.75,1]) {
      const xyz=vertices.map((v,i)=>v.slice(0,3).map((n,j)=>n+amount*morphDelta[3*i+j]));
      for(const [a,b,c] of mesh.faces.slice(0,mesh.bodyFaceCount)) {
        const u=xyz[b].map((n,j)=>n-xyz[a][j]), v=xyz[c].map((n,j)=>n-xyz[a][j]);
        assert(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])>1e-9);
      }
    }
    if (mesh.lod<4) {
      const tip=mesh.faces.find(f=>f[3]==='spine')[2];
      assert(morphDelta[3*tip]<-.03);
      assert(Math.hypot(morphDelta[3*tip+1],morphDelta[3*tip+2])>.09);
    }
    if (mesh.lod>=3) assert.equal(puff,renderer.transform(mesh,pose,mesh.lod,{morph:1}));
  }
});
