const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function entityClass(name, file, math = Math) {
  const source = fs.readFileSync(path.join(__dirname, '../entities', file), 'utf8');
  return vm.runInNewContext(source + '\n' + name, { Math: math });
}

test('a continuous turn rolls once, at 20%, and always selects a different depth on success', () => {
  const math = Object.create(Math);
  let rolls = 0;
  math.random = () => { rolls++; return 0.2; };
  const Depth = entityClass('Depth', 'depth.js', math);
  const fish = { el: { dataset: {} } };
  Depth.set(fish, 1);
  for (let i = 0; i <= 20; i++) Depth.trackTurn(fish, i / 10, 0.1);
  assert.equal(rolls, 1);
  assert.equal(fish.depth, 1);
  math.random = () => 0.199;
  for (let i = 20; i >= 12; i--) Depth.trackTurn(fish, i / 10, 0.1);
  assert.equal(fish.depth, 2);
  assert.equal(fish.el.dataset.depth, 'front');
});

test('different depths permit exactly 30% overlap of the smaller decoration', () => {
  const Cluster = entityClass('Decoration', 'organisms/decoration.js');
  const cluster = (x, width, height, depth) => Object.assign(Object.create(Cluster.prototype), {
    depth, box: () => ({ left: x, right: x + width, top: -height, bottom: 0, width, height }),
  });
  const large = cluster(0, 100, 80, 0);
  const small = cluster(94, 20, 20, 2);
  assert.equal(large.hits(small), false);
  assert.equal(small.hits(large), false);
  assert.equal(large.hits(cluster(93.9, 20, 20, 2)), true);
  small.depth = large.depth;
  assert.equal(large.hits(small), true);
});
