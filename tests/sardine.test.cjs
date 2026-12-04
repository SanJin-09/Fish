// Run with: node --test tests/sardine.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function scene(width = 1280, height = 720, seed = 42) {
  const math = Object.create(Math);
  math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  const node = () => ({
    dataset: {}, style: { setProperty() {} }, offsetWidth: 34, offsetHeight: 8, children: [],
    get firstElementChild() { return this.children[0]; },
    append(child) { child.parent = this; this.children.push(child); },
    remove() {},
    getBoundingClientRect() {
      const center = parseFloat(this.style.left ?? this.parent?.style.left ?? this.parent?.parent?.style.left ?? '0');
      const halfWidth = this.className?.startsWith('sardine ') ? this.offsetWidth / 2 : 0;
      return { left: center - halfWidth, right: center + halfWidth };
    },
  });
  const context = vm.createContext({ Math: math, performance: { now: () => 0 },
    get innerWidth() { return this.window.innerWidth; },
    window: { innerWidth: width, innerHeight: height }, requestAnimationFrame() {},
    document: { createElement: node } });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../entities/tank-view.js'), 'utf8') + '\n' +
    fs.readFileSync(path.join(__dirname, '../entities/depth.js'), 'utf8') + '\n' +
    fs.readFileSync(path.join(__dirname, '../entities/fish-canvas.js'), 'utf8') + '\n' +
    fs.readFileSync(path.join(__dirname, '../entities/fish-world.js'), 'utf8') + '\n' +
    fs.readFileSync(path.join(__dirname, '../entities/fish-traits.js'), 'utf8') + '\n' +
    fs.readFileSync(path.join(__dirname, '../entities/organisms/small-fish.js'), 'utf8') + '\n' +
    fs.readFileSync(path.join(__dirname, '../entities/organisms/sardine.js'), 'utf8'), context);
  const { Sardine, FishTraits, FishWorld } = vm.runInContext('({ Sardine, FishTraits, FishWorld })', context);
  const add = (x, y, direction = 0) => {
    const f = new Sardine({ append() {} });
    Object.assign(f, { x, y, z: 90, goalZ: 90, direction, wander: direction, wanderTarget: direction,
      speed: f.cruise, nextDecision: Infinity });
    f.sample();
    return f;
  };
  const mergeSchools = () => {
    for (const fish of Sardine.school) FishWorld.index(fish);
    FishTraits.mergeSchools(width);
  };
  return { Sardine, add, mergeSchools, context, rngState: () => seed, window: context.window };
}

test('grid includes all neighbors in range, including cell boundaries', () => {
  const { Sardine, add } = scene(4000, 3000);
  for (let i = 0; i < 300; i++) add((i * 137) % 4000, (i * 241) % 3000);
  Sardine.buildGrid(Sardine.school);
  let candidates = 0;
  for (const f of Sardine.school) {
    const actual = new Set(f.neighbors());
    candidates += actual.size;
    for (const other of Sardine.school) {
      const dx = Math.abs(f.x - other.x);
      if (Math.hypot(Math.min(dx, 4000 - dx), f.y - other.y) <= f.schooling.perception) {
        assert(actual.has(other));
      }
    }
  }
  assert(candidates < Sardine.school.length ** 2 / 4);
});

test('crosses both horizontal edges only after the whole fish exits', () => {
  const { add } = scene(800);
  for (const [x, direction, leaving, entering] of [[798, 0, 803, -14], [2, Math.PI, -3, 814]]) {
    const fish = add(x, 360, direction);
    fish.speed = 100;
    fish.move(0.05, fish.bounds());
    fish.render();
    assert.equal(fish.x, leaving);
    assert.equal(fish.el.children.length, 1);
    fish.move(0.17, fish.bounds());
    fish.render();
    assert.equal(fish.x, entering);
    assert.equal(fish.y, 360);
    assert.equal(fish.direction, direction);
  }
});

test('fish see and avoid neighbors across the seam once per update', () => {
  for (const width of [200, 500, 1100]) {
    const { Sardine, add } = scene(width);
    const a = add(width - 2, 350), b = add(2, 350);
    Sardine.buildGrid(Sardine.school);
    const neighbors = [...a.neighbors()];
    assert.equal(neighbors.filter(fish => fish === b).length, 1);
    const flock = a.flock(neighbors);
    assert.equal(flock.count, 1);
    assert(flock.ahead > 0.8);
  }
});

test('exactly overlapping fish separate and remain finite', () => {
  const { Sardine, add } = scene();
  const a = add(640, 360), b = add(640, 360);
  for (let frame = 1; frame <= 120; frame++) Sardine.step(frame * 1000 / 60);
  assert(Math.hypot(a.x - b.x, a.y - b.y) > a.bodyLength);
  for (const f of [a, b]) assert(Number.isFinite(f.x + f.y + f.direction + f.speed));
});

test('separation fades smoothly and rear neighbors do not cause braking', () => {
  const { add } = scene();
  const a = add(500, 350), b = add(499, 350);
  b.z = a.z + 60;
  b.sample();
  assert.equal(a.flock([a, b]).pressure, 0);
  b.z = a.z;
  b.sample();
  let flock = a.flock([a, b]);
  assert(flock.pressure > 0.9);
  assert.equal(flock.ahead, 0);
  b.x = a.x + 51 - 0.001;
  b.sample();
  flock = a.flock([a, b]);
  assert(flock.pressure < 1e-8);
});

test('local school aligns without random pauses or instantaneous turns', () => {
  const { Sardine, add } = scene(5000, 3000);
  const a = add(2000, 1500, 0.65);
  add(2055, 1450, 0); add(2055, 1550, 0); add(2120, 1500, 0);
  const initial = Math.abs(a.direction);
  for (let frame = 1; frame <= 120; frame++) {
    const before = Sardine.school.map(f => f.direction);
    Sardine.step(frame * 1000 / 60);
    Sardine.school.forEach((f, i) => {
      assert(Math.abs(Sardine.angleDelta(f.direction, before[i])) <= Sardine.settings.turnRate / 60 + 1e-8);
      assert.equal(f.state, 'swim');
    });
  }
  assert(Math.abs(a.direction) < initial * 0.6);
  const heading = Sardine.school[0].direction;
  const before = a.direction;
  a.decide(2000, true);
  assert.equal(a.direction, before);
  assert(Number.isFinite(heading));
});

test('fixed timestep gives the same trajectories at 30, 60 and 120 Hz', () => {
  const run = fps => {
    const { Sardine, add } = scene();
    for (let i = 0; i < 12; i++) add(200 + i * 55, 250 + (i % 3) * 55, i / 5);
    add(1250, 530);
    for (let frame = 1; frame <= fps * 5; frame++) Sardine.step(frame * 1000 / fps);
    return Sardine.school.map(f => [f.x, f.y, f.direction, f.speed]);
  };
  const reference = run(60);
  for (const fps of [30, 120]) run(fps).forEach((fish, i) => fish.forEach((v, j) => {
    assert(Math.abs(v - reference[i][j]) < 1e-8);
  }));
});

test('dense school stays in bounds through resizing and background gaps', () => {
  const { Sardine, add, window } = scene();
  for (let i = 0; i < 100; i++) add(200 + i % 10 * 20, 250 + Math.floor(i / 10) * 20, i);
  for (let frame = 1; frame <= 600; frame++) {
    if (frame === 200) { window.innerWidth = 40; window.innerHeight = 12; }
    if (frame === 240) { window.innerWidth = 800; window.innerHeight = 500; }
    Sardine.step(frame * 1000 / 60 + (frame >= 400 ? 60000 : 0));
    for (const f of Sardine.school) {
      const b = f.bounds();
      assert(Number.isFinite(f.x + f.y + f.direction + f.speed));
      assert(f.x >= -f.bodyLength / 2 && f.x < b.width + f.bodyLength / 2 && f.y >= b.minY && f.y <= b.maxY);
    }
  }
  Sardine.clear();
  Sardine.step(80000);
  assert.equal(Sardine.school.length, 0);
  assert.equal(Sardine.grid.size, 0);
  assert.equal(Sardine.ticking, false);
});

test('each connected school has one leader, including schools crossing the window seam', () => {
  const { Sardine, add } = scene(2000, 900);
  const fish = [5, 1950, 1750, 1000, 1080, 500].map(x => add(x, 350));
  Sardine.buildGrid(fish, 2000);
  assert.deepEqual(fish.map(f => f.isSchoolLeader(2000)), [true, false, false, false, true, false]);
});

test('sardines cap each school at fifty and aim for the nearest member on admission', () => {
  const { Sardine, add } = scene(2000, 900);
  const fish = Array.from({ length: 102 }, (_, i) => add(500 + i, 400));
  Sardine.buildGrid(Sardine.school);
  assert.deepEqual([...new Set(fish.map(f => f.group))].map(group => group.size), [50, 50, 2]);
  const closest = fish.at(-1);
  closest.z = 92;
  closest.sample();
  const arrival = add(closest.x + 2, 400);
  arrival.z = 91;
  arrival.sample();
  Sardine.buildGrid(Sardine.school);
  assert.equal(arrival.group, closest.group);
  assert.equal(arrival.goalZ, 92);
  closest.z = 90;
  Sardine.buildGrid(Sardine.school);
  assert.equal(arrival.z, 91);
  for (const group of [fish[0].group, arrival.group]) {
    const members = [...group].sort((a, b) => a.x - b.x);
    for (const member of members) {
      member.direction = Math.PI;
      member.sample();
    }
    // In this leftward school the leftmost member must be the only leader.
    assert.deepEqual(members.filter(member => member.isSchoolLeader(2000)), [members[0]]);
  }
});

test('sardine accelerates from rest to cruise in four simulation steps', () => {
  const { add } = scene();
  const fish = add(500, 400);
  fish.speed = 0;
  fish.targetSpeed = fish.cruise;
  for (let i = 0; i < 4; i++) fish.approach(1 / 60);
  assert(Math.abs(fish.speed - fish.cruise) < 1e-8);
});

test('schools meet by leader distance across the seam, up to exactly fifty members', () => {
  const winners = new Set();
  for (let seed = 1; seed <= 24; seed++) {
    const { Sardine, add, mergeSchools } = scene(2000, 900, seed);
    const left = Array.from({ length: 2 }, (_, i) => add(1960 + i, 400));
    const right = Array.from({ length: 48 }, (_, i) => add(300 + i, 400));
    const tick = () => {
      for (const f of Sardine.school) f.sample();
      Sardine.buildGrid(Sardine.school, 2000);
      mergeSchools();
    };
    tick();
    const a = left.at(-1), b = right.at(-1);
    const threshold = 60;
    const shift = a.x + threshold + 1 - b.x;
    for (const f of right) f.x = (f.x + shift) % 2000;
    tick();
    assert.notEqual(a.group, b.group);
    for (const f of right) f.x = (f.x + 1999) % 2000;
    tick();
    assert.equal(a.group, b.group);
    assert.equal(a.group.size, 50);
    const leader = a.schoolLeader(2000);
    assert([a, b].includes(leader));
    winners.add(leader === a ? 'left' : 'right');
    tick();
    assert.equal(b.schoolLeader(2000), leader);
    assert.equal(Sardine.school.filter(f => f.isSchoolLeader(2000)).length, 1);
  }
  assert.equal(winners.size, 2);
});

test('nearby leaders keep separate schools when merging would exceed fifty', () => {
  const { Sardine, add, mergeSchools } = scene(2000, 900);
  const left = Array.from({ length: 26 }, (_, i) => add(400 + i, 400));
  const right = Array.from({ length: 25 }, (_, i) => add(1000 + i, 400));
  Sardine.buildGrid(Sardine.school);
  for (const f of right) { f.x -= 550; f.sample(); }
  Sardine.buildGrid(Sardine.school);
  mergeSchools();
  assert.notEqual(left[0].group, right[0].group);
  assert.deepEqual([left[0].group.size, right[0].group.size], [26, 25]);
});


for (const setup of ['single file across seam', 'two merging schools']) {
  test('fifty sardines settle into a school with breadth and depth from ' + setup, () => {
    const width = 2000;
    const { Sardine, add, mergeSchools } = scene(width, 900);
    const fish = Sardine.school;
    if (setup === 'single file across seam') {
      for (let i = 0; i < 50; i++) add((1550 + i * 18) % width, 450);
      Sardine.buildGrid(fish);
    } else {
      for (const start of [170, 970]) {
        for (let i = 0; i < 25; i++) add(start + i % 5 * 22, 430 + Math.floor(i / 5) * 12);
      }
      Sardine.buildGrid(fish);
      assert.deepEqual([fish[0].group.size, fish[25].group.size], [25, 25]);
      for (const f of fish.slice(25)) { f.x -= 750; f.sample(); }
      mergeSchools();
    }
    assert.equal(fish[0].group.size, 50);
    const span = values => Math.max(...values) - Math.min(...values);
    for (let tick = 1; tick <= 1800; tick++) {
      Sardine.step(tick * 1000 / 60);
      assert.equal(fish[0].group.size, 50);
      if (tick < 1200 || tick % 300) continue;
      // Use the shortest occupied screen interval, including a school straddling the seam.
      const xs = fish.map(f => (f.screenX % width + width) % width).sort((a,b) => a-b);
      const gap = Math.max(width + xs[0] - xs.at(-1), ...xs.slice(1).map((x,i) => x - xs[i]));
      const schoolWidth = width - gap, schoolHeight = span(fish.map(f => f.screenY));
      assert(schoolWidth < 700 && schoolWidth / schoolHeight < 3);
      assert(span(fish.map(f => f.z)) > 20);
      const nearest = fish.map(f => Math.min(...fish.filter(o => o !== f).map(o => f.distanceTo(o, width))));
      assert(nearest.sort((a,b) => a-b)[25] >= fish[0].bodyLength);
    }
  });
}

test('L2 sampling preserves the trajectory, decisions, school membership and RNG of the formation controller', () => {
  const { createHash } = require('node:crypto');
  function replay(visual) {
    const { Sardine, add, context, rngState } = scene(900,540,775);
    for (const file of ['parametric-fish','tang-shapes','reef-fish-shapes', 'ocean-fish-shapes','blacktip-porcupine-shapes','fish-ascii']) {
      vm.runInContext(fs.readFileSync(path.join(__dirname,'../entities',file+'.js'),'utf8'),context);
    }
    const { FishVisualPose, view, renderer } = vm.runInContext(
      '({FishVisualPose, view:TankView.forSize(), renderer:window.fishL2})', context);
    renderer.view=view;
    const digest=createHash('sha256'), actors=[];
    for (let i=0;i<18;i++) {
      const f=add(80+(i*89)%750,100+(i*41)%320,i*.41);
      f.nextDecision=i*90;
      actors.push({ fish:f, pose:visual?new FishVisualPose(f):null });
    }
    for (let tick=1;tick<=480;tick++) {
      if(tick===90)Sardine.school[3].scatter(.4,-.8,.2);
      Sardine.step(tick*1000/60);
      for (const actor of actors) {
        const f=actor.fish;
        if(visual && tick%2===0){
          actor.pose.update(f,view,1/30);
          actor.pose.phase+=.25;
          renderer.transform(renderer.profiles.get('sardine').models[2],actor.pose,2,actor);
        }
        digest.update(JSON.stringify([f.x,f.y,f.z,f.direction,f.speed,f.targetSpeed,f.state,
          f.nextDecision,f.sprintLeft,f.fleeTime,f.regroupTime,f.goalZ,[...f.group].map(g=>g.id)]));
      }
    }
    return [digest.digest('hex'),rngState()];
  }
  const baseline=replay(false);
  assert.equal(baseline[0],'b846037722c8279008e249298582447f19ccd06dff8f1863c71e4061dcfe9ea8');
  assert.deepEqual(replay(true),baseline);
});
