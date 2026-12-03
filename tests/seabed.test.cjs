const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function scene() {
  const context = vm.createContext({innerWidth: 800, innerHeight: 600, document: {
    createElement: () => ({style: {setProperty() {}}, offsetWidth: 20, offsetHeight: 80})
  }});
  const files = ['depth', 'tank-view', 'reef/landscape', 'seabed', 'organisms/decoration'];
  const source = files.map(f => fs.readFileSync(path.join(__dirname, '../entities', f + '.js'), 'utf8')).join('\n');
  return {...vm.runInContext(source + '\n({Depth, TankView, Seabed, BedField, Decoration, RockBed})', context), context};
}

test('orthographic rays cover every viewport corner with the specified yaw, pitch and zero roll', () => {
  const {TankView} = scene();
  for (const [w,h] of [[1440,810], [540,820], [2600,650]]) {
    const view = TankView.forSize(w,h);
    const a = view.projectWorld(-10,0,-5), b = view.projectWorld(10,0,-5);
    const c = view.projectWorld(10,0,5), d = view.projectWorld(-10,0,5);
    const near = (x,y) => assert(Math.abs(x-y) < 1e-8);
    for (const [px,py] of [[0,0],[w,0],[w,h],[0,h]]) {
      const ground = view.flatAt(px,py), projected = view.projectWorld(ground.x,0,ground.z);
      near(projected.x,px); near(projected.y,py);
    }
    near(b.x-a.x, c.x-d.x); near(b.y-a.y, c.y-d.y);
    near(d.x-a.x, c.x-b.x); near(d.y-a.y, c.y-b.y);
    const s = Math.sin(20*Math.PI/180), t = Math.tan(30*Math.PI/180);
    near((b.y-a.y)/(b.x-a.x), s*t);
    near((d.y-a.y)/(d.x-a.x), -s/t);
    const high = view.projectWorld(-TankView.width/2, 1, -TankView.depth/2);
    near(high.x, a.x);
    near(a.y-high.y, view.scale*Math.cos(20*Math.PI/180));
    assert(c.y > a.y && d.x < a.x && b.x > a.x);
  }
});

test('the fixed 20-degree frustum covers four times the previous area and still aligns with entities', async () => {
  const {TankView} = scene();
  const {OrthographicCamera, Vector3} = await import('../vendor/three-r180/three.module.min.js');
  const camera = new OrthographicCamera();
  for (const [w,h] of [[1360,765], [390,844], [2400,600]]) {
    const view = TankView.forSize(w,h);
    assert.equal(view.pitch, 20);
    const fullWidth = TankView.width*view.cosY + TankView.depth*view.sinY;
    view.configureCamera(camera);
    const fullDepth = TankView.width*view.sinY + TankView.depth*view.cosY;
    const fullHeight = fullDepth*view.sinP + TankView.waterHeight*view.cosP;
    const previousScale = .625*Math.min(1.16*w/fullWidth,1.18*h/fullHeight);
    assert(Math.abs((camera.right-camera.left)/(w/previousScale)-2) < 1e-12);
    assert(Math.abs((camera.top-camera.bottom)/(h/previousScale)-2) < 1e-12);
    for (const [x,y,z] of [[-9,0,-4], [1,3,2], [8,.5,4]]) {
      const p = new Vector3(x,y,z).project(camera);
      const entity = view.projectWorld(x,y,z);
      assert(Math.abs((p.x+1)*w/2 - entity.x) < 1e-8);
      assert(Math.abs((1-p.y)*h/2 - entity.y) < 1e-8);
      assert(Math.abs(p.z) < 1);
    }
  }
});

test('brush deposits random rocks on the picked bed, keeps world positions on resize and clears them on reset', () => {
  const {TankView,RockBed,BedField,Seabed} = scene();
  const bed = new RockBed(), view = TankView.forSize(1360,765);
  const field = new BedField(view,bed.rocks);
  assert.equal(bed.rocks.length,0);
  bed.stamp(view,field,180,330,12,1);
  assert.equal(bed.rocks.length,1);
  const first = bed.rocks[0], hit = Seabed.hit(view,field,180,330,field.ground);
  assert(Math.hypot(first.x-hit.x,first.z-hit.z)<1e-8);
  for (let i=0;i<6;i++) bed.stamp(view,field,430+i*80,440,80,1);
  assert(bed.rocks.length>7);
  assert(new Set(bed.rocks.map(r=>r.sy)).size>1);
  const resized = new BedField(TankView.forSize(390,844),bed.rocks);
  assert(resized.sample(first.x,first.z)>resized.sample(first.x,first.z,resized.ground));
  bed.clear();
  field.setRocks(bed.rocks);
  assert.equal(bed.rocks.length,0);
  assert.equal(field.sample(first.x,first.z),field.sample(first.x,first.z,field.ground));
});

test('terrain noise joins continuously across lattice cells and stays repeatable', () => {
  const {TankView} = scene();
  const e = 1e-4;
  for (let i=-3; i<=3; i++) {
    const sample = x => TankView.noise(x,.37);
    const dLeft = (sample(i)-sample(i-e))/e, dRight = (sample(i+e)-sample(i))/e;
    assert(Math.abs(dLeft-dRight) < .001);
    assert.equal(TankView.bedHeight(i,.37),TankView.bedHeight(i,.37));
  }
});

test('a ridge on the light path occludes the direct beam and reduces ambient sky', () => {
  const {Seabed} = scene();
  const field = {dx:.1,dz:.1,sample: () => 0}, p = {x:0,y:0,z:0};
  const open = Seabed.lighting(field,p);
  assert(open.direct > .2 && open.sky === 1);
  field.sample = x => x < -.35 && x > -1.5 ? 1.4 : 0;
  const shadow = Seabed.lighting(field,p);
  assert.equal(shadow.direct,0);
  assert(shadow.sky < open.sky && shadow.sky > 0);
});

test('the Canvas fallback fills the fixed character grid and keeps night shadows visible', () => {
  const {Seabed,TankView,BedField,context} = scene();
  context.innerWidth = 210; context.innerHeight = 132; context.devicePixelRatio = 1;
  const cells = [];
  const ctx = {setTransform() {},clearRect() {},fillText(char,x,y) { cells.push([char,x,y]); },
    fillRect() { assert(this.globalAlpha > 0 && this.fillStyle !== 'rgb(0 0 0)'); }};
  const sand = new Seabed({getContext: () => ctx});
  sand.draw(0,0);
  assert.equal(cells.length,Math.ceil(210/BedField.cellWidth)*Math.ceil(132/BedField.cellHeight));
  assert(cells.every(([glyph]) => (BedField.glyphs+BedField.variants).includes(glyph)));
  assert(new Set(cells.map(([glyph]) => glyph)).size >= 3);
  assert(sand.cells[0].fog > sand.cells.at(-1).fog);
  const field = new BedField(TankView.forSize(),[{x:0,y:1,z:0,sx:1,sy:1,sz:1,angle:0}]);
  assert(field.sample(0,0) > field.sample(0,0,field.ground)+.5);
});

test('plants, fish and the sampled sand share their world-to-screen transform after resize', () => {
  const {Depth, TankView, Decoration, context} = scene();
  const plant = new Decoration(25, 'cluster');
  for (const [w, h] of [[800,600], [480,820]]) {
    context.innerWidth = w; context.innerHeight = h;
    const view = TankView.forSize(w,h);
    for (const z of [10,60.1,61.2,102,154]) {
      Depth.set(plant, z);
      const box = plant.box(), x = w/4;
      const root = view.point(x,box.bottom,z), top = view.point(x,box.top,z);
      assert(Math.abs(parseFloat(plant.el.style.left) - root.x) < 1e-8);
      assert(Math.abs(h - parseFloat(plant.el.style.bottom) - root.y) < 1e-8);
      assert(Math.abs(root.y - top.y - 80*view.plantScale) < 1e-8);
      assert(Math.abs(view.simulationX(root.x,z) - x) < 1e-8);
      assert(Math.abs(root.x - top.x) < 1e-8);
    }
  }
});

test('camera depth includes world X as well as Z; moving vertically preserves billboard order', () => {
  const {Depth, TankView} = scene(), view = TankView.forSize(800,600);
  const far = view.point(100,450,100), near = view.point(700,550,90);
  assert(Depth.order(near.along) > Depth.order(far.along));
  assert.equal(near.along, view.point(700,450,90).along);
  assert(Depth.order(near.along) > Depth.order(near.along-.001));
});

test('dense sprite batches split at interleaved plants and rebuild when a fish crosses them', () => {
  const fish = Array.from({length: 50}, (_, i) => ({z: 100 - i, along: 6 + i / 100, art: {}}));
  const weed = {z: 10, along: 6.245};
  const source = fs.readFileSync(path.join(__dirname, '../entities/scene-batch.js'), 'utf8');
  const batch = vm.runInNewContext(source + '\nSceneBatch', {
    FishWorld: {fish: new Set(fish)}, decorations: [weed], BubbleBurst: {live: []},
    SparkBurst: {live: []}, plants: {querySelectorAll: () => []},
    FishCanvas: {draw() { throw Error('large runs should share the draw surface'); }},
  });
  let runs;
  batch.surface = index => (runs[index] = []);
  batch.paint = (run, entity) => run.push(entity);
  batch.show = () => {};
  for (const [position, expectedBackCount] of [[6.01, 25], [6.4, 24]]) {
    runs = [];
    fish[1].along = position;
    batch.draw(100);
    assert.equal(runs.length, 2);
    assert.equal(runs[0].length, expectedBackCount);
    assert.equal(runs[1].length, fish.length - expectedBackCount);
    assert(runs[0].every(f => f.along < weed.along));
    assert(runs[1].every(f => f.along > weed.along));
  }
});
