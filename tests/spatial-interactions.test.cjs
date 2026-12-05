const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function aquarium(height = 600) {
  const files = ['depth', 'tank-view', 'kelp-canvas', 'fish-traits', 'fish-world', 'organisms/small-fish',
    'organisms/blacktip', 'organisms/mahi-mahi', 'organisms/grouper', 'organisms/porcupinefish'];
  const source = files.map(file => fs.readFileSync(path.join(__dirname, '../entities', file + '.js'), 'utf8')).join('\n');
  return vm.runInNewContext(source + '\n({ ReefKelp, TankView, Depth, FishWorld, SmallFish, Blacktip, MahiMahi, Grouper, Porcupinefish })', {
    innerWidth: 800, innerHeight: height, document: { hidden: true, addEventListener() {} },
    performance: { now: () => 1000 },
  });
}

test('habitat surface distance uses the nearest point of its volume on the periodic tank', () => {
  const { Depth } = aquarium(), plant = { z: 90 };
  const box = { left: 784, right: 804, width: 20, top: 400, bottom: 500 };
  assert.equal(Depth.boxDistance({ x: 2, y: 450, z: 94 }, plant, box), 0);
  // Beyond the nearest X, Y and Z faces by 3, 4 and 12.
  assert.equal(Depth.boxDistance({ x: 7, y: 396, z: 106 }, plant, box), 13);
});

test('kelp habitat allows fish placement and travel through its centre', () => {
  const { Blacktip, ReefKelp } = aquarium();
  const kelp = ReefKelp.prototype.habitat.call({ x: 0, y: 0, z: 0, radius: 1, count: 25, step: .6 });
  const box = kelp.box();
  const fish = Object.assign(Object.create(Blacktip.prototype), {
    x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2, z: kelp.z,
    decorations: [kelp], pitch: 0, spawnTop: 0, bodyHeight: 12, bodyLength: 60,
  });
  const start = [fish.x, fish.y];
  assert.equal(fish.blocked(fish.x, fish.y), false);
  assert.equal(fish.place(), true);
  assert.deepEqual([fish.x, fish.y], start);
  fish.decorations = [{ box: () => box, z: kelp.z }];
  assert.equal(fish.blocked(fish.x, fish.y), true);
});

test('projected depth travel on flat ground has the same speed across viewport heights', () => {
  for (const height of [360, 720, 1080]) {
    const { Depth, TankView } = aquarium(height);
    TankView.reliefScale = 0;
    const view = TankView.forSize(), fish = { x: 400, y: height / 2, z: 90, speed: 35 };
    for (const sign of [1, -1]) {
      const before = view.point(fish.x, fish.y, fish.z);
      Depth.advance(fish, 1 / 15, { z: fish.z + sign * 20 });
      const after = view.point(fish.x, fish.y, fish.z);
      assert(Math.abs(after.y - before.y - sign * fish.speed / 15) < 1e-8);
    }
  }
});

test('depth travel respects speed, habitat obstruction, tank limits and the introductory camera lock', () => {
  const { Depth } = aquarium(), f = { el: { dataset: {} }, speed: 100 };
  Depth.set(f, 90);
  const target = { z: 150 };
  Depth.advance(f, .2, target);
  assert.equal(f.z, 92.1);
  f.blocked = (x, y, footprint, z) => z > 93;
  Depth.advance(f, .2, target);
  assert.equal(f.z, 92.1);
  f.inSpotlight = true; Depth.advance(f, 1, { z: 10 });
  assert.equal(f.z, 92.1);
  Depth.place(f, 1000); assert.equal(f.z, Depth.range);
  Depth.place(f, -1); assert.equal(f.z, 0);
});

test('puffer senses across layer and tank seams and pushes in physical depth', () => {
  const { Depth, FishWorld, SmallFish, Porcupinefish } = aquarium();
  const p = Object.assign(Object.create(Porcupinefish.prototype), {
    x: 799, y: 100, z: 59, speciesKey: 'puffer', smallFishId: 1,
    traits: { inflateRadius: 22, repelRadius: 44 }, inRange: new Set(),
    inflate(now) { this.inflatedUntil = now + 5000; },
  });
  const s = { x: 1, y: 100, z: 0, smallFishId: 2, traits: {}, el: { dataset: {}, style: { setProperty() {} } } };
  FishWorld.add(p, 800); FishWorld.add(s, 800);
  p.updateInflation(1000);
  assert.equal(p.inflatedUntil, undefined);
  Depth.place(s, 61);
  p.updateInflation(1010);
  assert.equal(p.inflatedUntil, 6010);
  assert(s.pushZ > 0 && s.pushX > 0);
  SmallFish.applyPush(s, .01);
  assert(s.z > 61);
  p.updateInflation(1020);
  assert.equal(p.inflatedUntil, 6010);
});

test('shark charge hits fish along its 3D axis and skips fish at the same projected position outside the cylinder', () => {
  const { Blacktip } = aquarium();
  const shark = Object.assign(Object.create(Blacktip.prototype), { x: 799, y: 250, z: 0 });
  const fish = z => ({ x: 4, y: 250, z, direction: 0, speed: 0, scatter(x, y, z) { this.hit = true; this.escapeZ = z; } });
  const near = fish(0), far = fish(150);
  shark.startCharge([near]);
  shark.target.members.add(far);
  shark.scatterAhead();
  assert.equal(near.hit, true); assert.equal(far.hit, undefined);
  const beside = fish(9);
  shark.target.members.add(beside); shark.scatterAhead();
  assert(beside.escapeZ > 0);
  const deep = fish(130);
  shark.startCharge([deep]); shark.scatterAhead();
  assert(shark.target.vertical > .99);
  assert.equal(deep.hit, true);
});

test('mahi burst deflects fish away from its axis in depth and ignores the far copy of the same silhouette', () => {
  const { FishWorld, MahiMahi } = aquarium();
  const mahi = Object.assign(Object.create(MahiMahi.prototype), { x: 798, y: 200, z: 50,
    smallFishId: 1, heading: 0, charge: 2, bodyLength: 90, traits: { tags: ['medium-fish'] } });
  const fish = z => ({ x: 3, y: 200, z, smallFishId: 2, traits: { tags: ['small-fish'] } });
  const near = fish(65), far = fish(150);
  for (const f of [mahi, near, far]) FishWorld.add(f, 800);
  mahi.repelAhead(.1);
  assert(near.pushZ > 0 && near.pushX > 0); assert.equal(near.pushY, 0);
  assert.equal(far.pushZ, undefined);
});

test('territorial fish challenge across adjacent bands, then have to reach their saved depth to finish returning', () => {
  const { FishWorld, Grouper } = aquarium();
  const g = Object.assign(Object.create(Grouper.prototype), { x: 20, y: 250, z: 59, smallFishId: 1 });
  const rival = { x: 20, y: 250, z: 160, smallFishId: 2, traits: { tags: ['medium-fish'] } };
  FishWorld.add(g, 800); FishWorld.add(rival, 800);
  g.updateTerritory(1000); assert.equal(g.excursion, undefined);
  rival.z = 61;
  g.updateTerritory(1100); assert.equal(g.excursion.z, 59);
  assert(rival.frightZ > rival.z);
  g.z = 76; g.updateTerritory(2300); assert.equal(g.excursion.chasing, false);
  g.z = 59; g.updateTerritory(2310); assert.equal(g.excursion, null);
});
