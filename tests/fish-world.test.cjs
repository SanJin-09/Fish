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
  for (const name of ['fish-traits', 'fish-world']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../entities', name + '.js'), 'utf8'), context);
  }
  const world = vm.runInContext('FishWorld', context);
  const add = (id, x, y) => {
    const fish = { smallFishId: id, x, y, depth: id % 3, calls: 0, heading: 0, el: { style: { setProperty() {} } },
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
        for (const depth of [undefined, 0, 2]) {
          const expected = fish.filter(f => {
            const dx = ((f.x - x) % width + width) % width;
            return (depth === undefined || depth === f.depth)
              && Math.hypot(Math.min(dx, width - dx), f.y - 100) <= radius;
          });
          const result = [...world.near(x, 100, radius, depth)];
          assert.equal(result.length, expected.length);
          assert.deepEqual(new Set(result), new Set(expected));
        }
      }
    }
  }
  fish.forEach(f => world.remove(f));
  assert.equal(world.cells.size, 0);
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
