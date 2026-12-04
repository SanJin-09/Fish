const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function model() {
  const context = vm.createContext({ window: { innerWidth: 1280, innerHeight: 720 } });
  for (const file of ['tank-view', 'depth', 'tang-shapes', 'parametric-fish', 'fish-ascii']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../entities', file + '.js'), 'utf8'), context);
  }
  return vm.runInContext(
    '({ renderer:window.fishL2, shape:SardineShape, view:TankView.forSize(), FishVisualPose, ParametricFish, tangs:[BlueTangShape, YellowTangShape] })',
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
        if (!['side', 'belly', 'back', 'band', 'rim'].includes(material)) continue;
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

test('tang appendages attach inside the volume and orthographic views expose different silhouettes', () => {
  const {renderer,view,ParametricFish,tangs} = model();
  renderer.view=view;
  for (const shape of tangs) {
    const mesh=new ParametricFish(shape,0);
    assert.equal(shape.fans.length,7);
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
    assert(widths[0]>2*widths[1] && widths[0]>2*widths[2]);
  }
});

test('tang pose follows world velocity across frame rates and ignores the wrap discontinuity', () => {
  const {view,FishVisualPose,tangs} = model();
  for (const shape of tangs) {
    function run(hz) {
      const f={smallFishId:7,x:300,y:400,z:80,vx:24,vy:-12,speed:26,facing:1,traits:{cruise:26}};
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
