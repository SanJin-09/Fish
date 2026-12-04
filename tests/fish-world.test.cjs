const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function scene() {
  const document = { hidden: false, addEventListener(type, fn) { this[type] = fn; } };
  const frames = new Map();
  let now = 0, nextFrame = 0;
  const context = vm.createContext({
    document, innerWidth: 513, innerHeight: 400,
    performance: { now: () => now },
    requestAnimationFrame(fn) { frames.set(++nextFrame, fn); return nextFrame; },
    cancelAnimationFrame(id) { frames.delete(id); },
    Sardine: { school: [] },
    FishCanvas: { begin() {}, prepare() {}, reset() {} },
  });
  for (const name of ['depth', 'tank-view', 'fish-traits', 'fish-world']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../entities', name + '.js'), 'utf8'), context);
  }
  const world = vm.runInContext('FishWorld', context);
  const add = (id, x, y) => {
    const fish = { smallFishId: id, x, y, z: id * 17 % 181, calls: 0, heading: 0, el: { style: { setProperty() {} } },
      step(time) { this.calls++; this.last = time; this.x++; } };
    world.add(fish, context.innerWidth);
    return fish;
  };
  const frame = time => {
    now = time;
    assert.equal(frames.size, 1);
    const [id, fn] = frames.entries().next().value;
    frames.delete(id);
    fn(time);
  };
  return { world, document, frames, add, frame };
}

test('periodic spatial queries match a scan after moving, resizing and removing fish', () => {
  const { world, add } = scene();
  const fish = Array.from({ length: 120 }, (_, id) => add(id, id * 77 % 540 - 14, id * 53 % 360 - 30));
  fish[0].x = 509;
  world.index(fish[0]);
  world.remove(fish.pop());
  for (const width of [513, 201, 64]) {
    world.resize(width);
    for (const x of [-8, 0, width - 2, width + 6]) {
      for (const radius of [25, 110, 600]) {
        for (const z of [undefined, 33, 150]) {
          const expected = fish.filter(f => {
            const dx = ((f.x - x) % width + width) % width;
            const dz = z === undefined ? 0 : f.z - z;
            return Math.min(dx, width - dx) ** 2 + (f.y - 100) ** 2 + dz ** 2 <= radius ** 2;
          });
          const result = [...world.near(x, 100, radius, z)];
          assert.equal(result.length, expected.length);
          assert.deepEqual(new Set(result), new Set(expected));
        }
      }
    }
  }
  fish.forEach(f => world.remove(f));
  assert.equal(world.cells.size, 0);
});

test('render frames interpolate depth between behaviour ticks', () => {
  const { add, frame, world } = scene();
  const fish = add(0, 200, 120);
  fish.step = function(time) { this.last = time; this.z += 2; };
  frame(20);
  const firstY = fish.screenY;
  assert.equal(fish.drawZ, 0);
  frame(20 + world.interval / 2);
  assert.equal(fish.z, 2);
  assert(Math.abs(fish.drawZ - 1) < 1e-9);
  const middleY = fish.screenY;
  frame(20 + world.interval);
  assert.equal(fish.drawZ, 2);
  assert(firstY < middleY && middleY < fish.screenY);
});

test('one clock spreads 300 AI updates across four frames and idles on hide or reset', () => {
  const { world, add, frames, frame, document } = scene();
  const fish = Array.from({ length: 300 }, (_, id) => add(id, id + 1, 50));
  for (let i = 1; i <= 4; i++) {
    frame(i * 1000 / 60 + .01);
    assert.equal(fish.reduce((sum, f) => sum + f.calls, 0), 75 * i);
  }
  assert(fish.every(f => f.calls === 1));
  document.hidden = true;
  document.visibilitychange();
  assert.equal(frames.size, 0);
  document.hidden = false;
  document.visibilitychange();
  frame(5 * 1000 / 60 + .02);
  assert.equal(fish.filter(f => f.calls === 2).length, 75);
  fish.forEach(f => world.remove(f));
  assert.equal(frames.size, 0);
  add(301, 12, 50);
  assert.equal(frames.size, 1);
});

test('spherical queries match a full scan after resize, including depth boundaries and the X seam', () => {
  const { world, add } = scene();
  const origin = { x: 0, y: 120, z: 59 };
  const school = Array.from({ length: 200 }, (_, i) => {
    const fish = add(i, i * 73 % 530, i * 47 % 420);
    fish.z = i * 79 % 181;
    return fish;
  });
  for (const width of [513, 87]) {
    world.resize(width);
    for (const radius of [0, 7, 40, 100, 230, 600]) {
      const expected = school.filter(fish => {
        const dx = Math.abs(fish.x - origin.x) % width;
        return Math.hypot(Math.min(dx, width - dx), fish.y - origin.y, fish.z - origin.z) <= radius;
      });
      assert.deepEqual(new Set(world.around(origin, radius)), new Set(expected));
    }
  }
  const close = add(220, 512, 120), far = add(221, 0, 120);
  close.z = 61;
  far.z = 0;
  assert([...world.around(origin, 3)].includes(close));
  assert(![...world.around(origin, 3)].includes(far));
  assert([...world.near(0, 120, 3)].includes(far));
});
