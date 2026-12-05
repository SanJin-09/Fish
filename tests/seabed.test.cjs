const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function scene() {
  const context = vm.createContext({innerWidth: 800, innerHeight: 600, document: {
    createElement: () => ({style: {setProperty() {}}, offsetWidth: 20, offsetHeight: 80})
  }});
  const files = ['depth', 'tank-view', 'reef/landscape', 'reef/decoration-models', 'reef/decoration-canvas', 'kelp-canvas', 'fish-shadows', 'seabed', 'organisms/decoration'];
  const source = files.map(f => fs.readFileSync(path.join(__dirname, '../entities', f + '.js'), 'utf8')).join('\n');
  return {...vm.runInContext(source + '\n({Depth, TankView, Seabed, BedField, Decoration, DecorationBed})', context), context};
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
  const {TankView,DecorationBed,BedField,Seabed} = scene();
  const bed = new DecorationBed(), view = TankView.forSize(1360,765);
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

test('grass brush stores 5–12 shoots per tuft, anchored in world space until reset', () => {
  const {TankView,DecorationBed,BedField,context} = scene();
  const bed = new DecorationBed(), view = TankView.forSize(800,450);
  const field = new BedField(view,[]);
  for (const [random,x] of [[.01,220],[.99,560]]) {
    vm.runInContext('Math.random = () => '+random,context);
    bed.stamp(view,field,x,220,12,1,'grass');
  }
  assert.deepEqual(Array.from(bed.tufts,g=>g.shoots),[5,12]);
  for (const g of bed.tufts) {
    assert.equal(g.blades.length,2*g.shoots);
    for (const b of g.blades) assert(Math.abs(b.y-TankView.bedHeight(b.x,b.z)+.035)<1e-8);
  }
  assert.equal(bed.version,0);
  assert.equal(bed.rocks.length,0);
  bed.clear();
  assert.equal(bed.tufts.length,0);
});

test('brushes reject intersecting footprints even before the height field is refreshed', () => {
  const {TankView,DecorationBed,BedField,context} = scene();
  vm.runInContext('Math.random = () => 0.5',context);
  TankView.bedHeight = () => 0;
  const view = TankView.forSize(800,450), field = new BedField(view,[]);
  for (const first of ['rock','grass']) for (const second of ['rock','grass']) {
    const bed = new DecorationBed();
    function stamp(x,kind) {
      const p = view.projectWorld(x,0,0);
      bed.stamp(view,field,p.x,p.y,0,1,kind);
    }
    stamp(0,first);
    const placed = (bed.rocks[0] ?? bed.tufts[0]);
    const occupied = first === 'grass' && second === 'grass' ? placed.rootRadius : placed.radius;
    stamp(occupied+.1,second); // The new centre is free, but its outer edge intersects.
    assert.equal(bed.version+bed.grassVersion,1,first+' then '+second);
    stamp(10,second);
    assert.equal(bed.version+bed.grassVersion,2);
    bed.clear();
    stamp(0,second);
    assert.equal(bed.rocks.length+bed.tufts.length,1);
  }
});

test('both brushes retry inside the zoomed cursor, stop on success and terminate on a full bed', () => {
  const {DecorationBed,Seabed,context} = scene();
  vm.runInContext('Math.random = () => .5',context);
  for (const kind of ['rock','grass']) for (const full of [false,true]) {
    const bed = new DecorationBed(), samples = [];
    bed.rocks.push({x:0,z:0,radius:2});
    Seabed.hit = (_view,_field,x,y) => {
      samples.push([x,y]);
      return {x:full || samples.length < 4 ? 0 : 15,z:0};
    };
    bed.stamp({}, {}, 120,100,20,2,kind);
    assert.deepEqual(samples[0],[120,100]);
    assert(samples.every(([x,y]) => Math.hypot(x-120,y-100)<=10+1e-8));
    assert.equal(new Set(samples.map(p=>p.join(','))).size,samples.length);
    assert.equal(samples.length,full ? DecorationBed.brushAttempts : 4);
    assert.equal(bed.version+bed.grassVersion,full ? 0 : 1);
  }
});

test('a tight centre takes a fitting rock and neighbouring grass canopies connect without sharing roots', () => {
  const {DecorationBed,context} = scene();
  vm.runInContext('Math.random = () => .98',context);
  const bed = new DecorationBed();
  assert(bed.placeRock({x:0,z:0}));
  const edge = bed.rocks[0].radius;
  const tightGap=1.25*DecorationBed.minRockSize+.05;
  assert(!bed.placeRock({x:edge+tightGap-.10,z:0}));
  assert(bed.placeRock({x:edge+tightGap,z:0}));
  assert(bed.rocks[1].radius<=tightGap+1e-8);
  bed.clear();
  assert(bed.plantTuft({x:0,z:0}));
  const first = bed.tufts[0];
  const distance = first.rootRadius+.7;
  assert(bed.plantTuft({x:distance,z:0}));
  const second = bed.tufts[1];
  assert(first.rootRadius+second.rootRadius<=distance+1e-8);
  assert(first.radius+second.radius>distance);
  assert(!bed.plantTuft({x:distance,z:0}));
  assert(!bed.placeRock({x:first.radius+.1,z:0}));
});

test('a foreground grass blade may project across a rock on a separate patch of sand', () => {
  const {TankView,DecorationBed,BedField,context} = scene();
  vm.runInContext('Math.random = () => 0.5',context);
  TankView.bedHeight = () => 0;
  const view = TankView.forSize(800,450), field = new BedField(view,[]), bed = new DecorationBed();
  bed.stamp(view,field,400,240,12,1,'grass');
  const b = bed.tufts[0].blades[0];
  const tip = view.projectWorld(b.x+b.bend*b.c,b.y+b.height,b.z-b.bend*b.s);
  bed.stamp(view,field,tip.x,tip.y,12,1,'rock');
  assert.equal(bed.rocks.length,1);
  const r = bed.rocks[0], anchor = view.projectWorld(r.x,r.y,r.z);
  assert(anchor.along < tip.along);
  assert(Math.hypot(anchor.x-tip.x,anchor.y-tip.y)<.05);
});

test('the minimum and maximum generated rocks each have twice their previous volume', () => {
  const {TankView,DecorationBed,BedField,context} = scene();
  const view = TankView.forSize(800,450), field = new BedField(view,[]);
  for (const random of [0,1-1e-9]) {
    vm.runInContext('Math.random = () => '+random,context);
    const bed = new DecorationBed();
    bed.stamp(view,field,400,240,12,1,'rock');
    const r = bed.rocks[0];
    const previousAxes = random === 0 ? [.8,.8*.43,.8*.70] : [2.8*1.34,2.8*.79,2.8*1.02];
    const previousProduct=previousAxes.reduce((product,axis)=>product*axis,1);
    assert(Math.abs(r.sx*r.sy*r.sz/previousProduct-2)<1e-7);
  }
});

test('coral anchors to exposed stone, prefers the cursor and snaps only inside the brush', () => {
  const {TankView,DecorationBed,BedField,context}=scene();
  TankView.bedHeight=()=>0;
  vm.runInContext('Math.random=()=>.5',context);
  const bed=new DecorationBed(), view=TankView.forSize(1000,600), field=new BedField(view,[]);
  const small={x:0,y:0,z:0,sx:.85,sy:.48,sz:.68,radius:1.07,angle:0};
  const top=view.projectWorld(0,small.sy,0);
  const stamp=(x,y,r)=>bed.stamp(view,field,x,y,r,1,'coral');
  assert.equal(stamp(top.x,top.y,24),0);
  bed.rocks.push(small);
  assert.equal(stamp(top.x,top.y,0),1);
  const first=bed.corals[0];
  assert.equal(first.rock,small);
  assert(Math.hypot(first.x,first.y-small.sy,first.z)<1e-6);
  assert.equal(stamp(top.x,top.y,80),0);
  const large={...small,x:12,sx:3.2,sy:1.8,sz:2.7,radius:4};
  bed.rocks.push(large);
  const peak=view.projectWorld(large.x,large.sy,large.z);
  const outside=peak.x+large.radius*view.scale+8;
  assert.equal(stamp(outside,peak.y,6),0);
  assert(stamp(outside,peak.y,80)>0);
  assert(stamp(peak.x,peak.y,80)>0 || large.coralCount>=2);
  const colonies=bed.corals.filter(c=>c.rock===large);
  assert(colonies.length>=2 && colonies.some(c=>c.radius>first.radius));
  for (const [i,c] of colonies.entries()) {
    assert(Math.abs(((c.x-large.x)/large.sx)**2+(c.y/large.sy)**2+(c.z/large.sz)**2-1)<1e-6);
    for (const other of colonies.slice(i+1))
      assert(Math.hypot(c.x-other.x,c.z-other.z)>=c.radius+other.radius-1e-8);
  }
  bed.clear();
  assert.equal(bed.corals.length,0);
  assert.equal(stamp(peak.x,peak.y,80),0);
});

test('the coral brush samples four distinct forms and keeps their independent growth envelopes', () => {
  const {TankView,BedField,DecorationBed,context}=scene();
  TankView.bedHeight=()=>0;
  const view=TankView.forSize(1200,650), field=new BedField(view,[]);
  const top=view.projectWorld(0,2,0);
  const ids=['staghorn','brain','tube','table'];
  const ramps=new Set(), ranges=new Set();
  for (const [i,id] of ids.entries()) for (const amount of [0,.99999]) {
    const bed=new DecorationBed();
    bed.rocks.push({x:0,y:0,z:0,sx:4,sy:2,sz:4,radius:5,angle:0});
    vm.runInContext('Math.random=(()=>{let first=true; return ()=>{if(first){first=false;return '+
      ((i+.5)/4)+'} return '+amount+'}})()',context);
    assert.equal(bed.stamp(view,field,top.x,top.y,0,1,'coral'),1);
    const c=bed.corals[0], [lo,hi]=c.type.volume;
    assert.equal(c.type.id,id);
    assert(Math.abs(c.volume-(lo+(hi-lo)*amount))<1e-8);
    assert(Math.abs(Math.PI*c.radius**3*c.type.aspect-c.volume)<1e-8);
    assert.equal(c.type.glyphs.length,BedField.glyphs.length);
    for (const [a,b,d] of c.faces) for (const p of [a,b,d])
      assert(Math.hypot(p.x-c.x,p.z-c.z)<=c.radius+1e-8);
    ramps.add(c.type.glyphs);
    ranges.add(c.type.volume.join(','));
  }
  assert.equal(ramps.size,4);
  assert.equal(ranges.size,4);
});

test('kelp brush grows anchored 20–30 section habitats with separate roots and overlapping leaves', () => {
  const {DecorationBed,TankView,BedField,context}=scene();
  TankView.bedHeight=()=>0;
  const view=TankView.forSize(800,600),field=new BedField(view,[]);
  for(const random of [0,.99999]) {
    vm.runInContext('Math.random=()=>'+random,context);
    const bed=new DecorationBed(), centre=view.projectWorld(0,0,0);
    bed.stamp(view,field,centre.x,centre.y,12,1,'kelp');
    const [kelp]=bed.kelps;
    assert.equal(kelp.count,random ? 30 : 20);
    assert.equal(kelp.stars.length,random ? 0 : 20);
    assert(kelp.vertices[0].amplitude===0 && kelp.indices.length>0);
    assert.equal(bed.habitats[0].groupCapacity,2);
    assert(!bed.placeRock(kelp) && !bed.plantTuft(kelp) && !bed.plantKelp(kelp));
    assert(!bed.plantKelp({x:kelp.x+2.49,z:kelp.z}));
    assert(bed.plantKelp({x:kelp.x+2.5,z:kelp.z}));
    assert(bed.plantTuft({x:kelp.x-1.45,z:kelp.z}));
    bed.clear();
    assert.equal(bed.kelps.length+bed.habitats.length,0);
  }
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

test('sand pixels tile the viewport at fractional DPR and retain lit relief at night', () => {
  const {Seabed,TankView,BedField,context} = scene();
  context.innerWidth = 211; context.innerHeight = 133; context.devicePixelRatio = 1.5;
  let image, blit;
  context.document.createElement = () => ({getContext: () => ({
    createImageData: (w,h) => ({data:new Uint8ClampedArray(w*h*4)}),
    putImageData(value) { image=value; }
  })});
  const ctx = {setTransform() {},clearRect() {},fillText() {assert.fail('sand emitted a glyph');},
    drawImage(source,x,y,w,h) {
      assert.equal(this.globalAlpha,1);
      assert.equal(this.imageSmoothingEnabled,false);
      blit=[x,y,w,h];
    }};
  const sand = new Seabed({getContext: () => ctx});
  sand.draw(0,0);
  const pitch = BedField.pixelSize;
  assert.equal(pitch,2);
  const columns=Math.ceil(211/pitch), rows=Math.ceil(133/pitch);
  assert.deepEqual(blit,[0,0,columns*pitch,rows*pitch]);
  assert.equal(image.data.length,columns*rows*4);
  const colors=new Set();
  for (let i=0;i<image.data.length;i+=4) {
    assert.equal(image.data[i+3],255);
    assert(image.data[i+1]>0);
    colors.add(image.data[i+1]);
  }
  assert(colors.size>=3);
  assert(sand.sandCells[0].fog > sand.sandCells.at(-1).fog);
  const caster = {x:105,y:100,z:90,bodyLength:38,el:{style:{}}};
  context.FishWorld={fish:new Set(), minuteOfDay:720};
  sand.due=0; sand.draw(0,1);
  const clear=image.data.slice();
  context.FishWorld.fish.add(caster);
  const shadedPixels=()=>{
    sand.due=0; sand.draw(0,1);
    let count=0;
    for (let i=1;i<clear.length;i+=4) if (image.data[i]<clear[i]) count++;
    return count;
  };
  const small=shadedPixels();
  assert(small>0);
  caster.bodyLength*=2;
  assert(shadedPixels()>small*2);
  context.FishWorld.fish.clear();
  assert.equal(shadedPixels(),0);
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
      assert(Math.abs(root.x - x) < 1e-8);
      assert(Math.abs(root.x - top.x) < 1e-8);
    }
  }
});

test('camera depth includes world X as well as Z; moving vertically preserves billboard order', () => {
  const {Depth, TankView} = scene(), view = TankView.forSize(800,600);
  const far = view.projectWorld(-10,1,0), near = view.projectWorld(10,1,0);
  assert(Depth.order(near.along) > Depth.order(far.along));
  assert.equal(view.point(700,550,90).along, view.point(700,450,90).along);
  assert(Depth.order(near.along) > Depth.order(near.along-.001));
});

test('the swimming bed reaches every viewport edge and world habitats round-trip after resizing', () => {
  const {TankView,Depth,DecorationBed,context}=scene();
  const bed=new DecorationBed();
  for(const [w,h] of [[1280,720],[390,844],[2400,600]]){
    context.innerWidth=w;context.innerHeight=h;
    const view=TankView.forSize(w,h);
    for(const x of [0,w*.18,w*.5,w*.8,w]){
      const back=view.point(x,h,0),front=view.point(x,h,Depth.range);
      assert(Math.abs(back.y)<2 && Math.abs(front.y-h)<2);
      for(const z of [0,Depth.range*.4,Depth.range]){
        const p=view.swimWorld(x,.88*h,z), sim=view.simulationAt(p.x,p.y,p.z);
        assert(Math.hypot(sim.x-x,sim.y-.88*h,sim.z-z)<1e-8);
        assert(Math.abs(view.projectWorld(p.x,p.y,p.z).x-x)<1e-8);
      }
    }
    bed.clear();
    const p=view.swimWorld(.9*w,h,.81*Depth.range);
    assert(bed.plantKelp(p));
    const [habitat]=bed.habitats,box=habitat.box();
    assert.equal(habitat.groupCapacity,2);
    assert(Math.abs(habitat.z-.81*Depth.range)<1e-8);
    assert(Math.abs((box.left+box.right)/2-.9*w)<1e-8);
  }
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

test('sand clearance includes every touched cell corner across tile seams and ignores rock envelopes', () => {
  const {TankView,BedField}=scene(), field=new BedField(TankView.forSize(640,360),[]);
  const original=field.groundMax;
  field.setRocks([{x:0,z:0,y:0,sx:2,sz:2,sy:12,angle:0}]);
  assert(field.maxHeight>original);
  for(const [x,z,w,h] of [[7.8,7.9,.4,.4],[10.1,10.2,30.3,26.1],[-2.1,-1.1,6.3,9.3],
    [field.cols-4,field.rows-3,8,9],[2.5,20.3,.02,.01]]) {
    const xs=[x,x+w].map(n=>field.x+n*field.dx);
    const zs=[z,z+h].map(n=>field.z+n*field.dz);
    let highest=-Infinity;
    for(let j=Math.max(0,Math.floor(z));j<=Math.min(field.rows-1,Math.ceil(z+h));j++)
      for(let i=Math.max(0,Math.floor(x));i<=Math.min(field.cols-1,Math.ceil(x+w));i++)
        highest=Math.max(highest,field.ground[j*field.cols+i]);
    assert.equal(field.groundCeiling(...xs,...zs),highest);
  }
});

test('kelp and every coral have sealed oriented components at both geometric LODs',()=>{
  const {context}=scene();
  const models=vm.runInContext(`(()=>{
    Math.random=()=>.42;
    const p={x:0,y:0,z:0},k=new ReefKelp(p),other=new ReefKelp(p);
    if(k.indices!==other.indices || k.coarseIndices!==other.coarseIndices)throw Error('unshared topology');
    const triangles=indices=>Array.from({length:indices.length/3},(_,i)=>indices.slice(3*i,3*i+3).map(j=>k.vertices[j]));
    return [[triangles(k.indices),triangles(k.coarseIndices)],...CoralColony.types.map(type=>{
      const c=CoralColony.grow({},p,type,1,4);
      return [c.faces,c.coarseFaces];
    })];
  })()`,context);
  for(const pair of models){
    assert(pair[1].length<pair[0].length);
    for(const mesh of pair){
      const vertices=new Map(),edges=new Map();
      function id(p){if(!vertices.has(p))vertices.set(p,vertices.size);return vertices.get(p);}
      for(const [a,b,c] of mesh){
        const u=[b.x-a.x,b.y-a.y,b.z-a.z],v=[c.x-a.x,c.y-a.y,c.z-a.z];
        assert(Math.hypot(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])>1e-10);
        const tri=[id(a),id(b),id(c)];
        for(let i=0;i<3;i++){
          const s=tri[i],t=tri[(i+1)%3],key=Math.min(s,t)+','+Math.max(s,t);
          const list=edges.get(key)??[];list.push(Math.sign(t-s));edges.set(key,list);
        }
      }
      for(const directions of edges.values())assert(directions.length===2 && directions[0]===-directions[1]);
    }
  }
});
