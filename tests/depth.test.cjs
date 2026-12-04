const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function entityClass(name, file, math = Math) {
  const source = fs.readFileSync(path.join(__dirname, '../entities', file), 'utf8');
  const deps = file === 'depth.js' ? '' :
    fs.readFileSync(path.join(__dirname, '../entities/depth.js'), 'utf8') + '\n' +
    fs.readFileSync(path.join(__dirname, '../entities/fish-traits.js'), 'utf8');
  return vm.runInNewContext(deps + '\n' + source + '\n' + name, { Math: math, innerWidth: 800, innerHeight: 600 });
}

test('a continuous turn rolls once, at 20%, and always selects a different depth on success', () => {
  const math = Object.create(Math);
  let rolls = 0;
  math.random = () => { rolls++; return 0.2; };
  const Depth = entityClass('Depth', 'depth.js', math);
  const fish = { el: { dataset: {} } };
  Depth.set(fish, 90);
  for (let i = 0; i <= 20; i++) Depth.trackTurn(fish, i / 10, 0.1);
  assert.equal(rolls, 1);
  assert.equal(fish.z, 90);
  math.random = () => 0.199;
  for (let i = 20; i >= 12; i--) Depth.trackTurn(fish, i / 10, 0.1);
  assert.equal(fish.goalZ, Depth.range * .199);
  assert.equal(fish.z, 90);
  fish.speed = 35;
  for (let i = 0; i < 360; i++) Depth.advance(fish, 1/60);
  assert.equal(fish.z, fish.goalZ);
});

test('decoration placement uses the gap between solid volumes across depth and the seam', () => {
  const Cluster = entityClass('Decoration', 'organisms/decoration.js');
  const cluster = (x, width, height, z) => Object.assign(Object.create(Cluster.prototype), {
    z, box: () => ({ left: x, right: x + width, top: -height, bottom: 0, width, height }),
  });
  const large = cluster(0, 100, 80, 0);
  const small = cluster(94, 20, 20, 32);
  assert.equal(large.hits(small), false);
  assert.equal(small.hits(large), false);
  small.z -= .01;
  assert.equal(large.hits(small), true);
  assert.equal(large.hits(cluster(794, 10, 10, 0)), true);
  // Two face gaps of 6 leave more than 8 units between the closest edges.
  assert.equal(large.hits(cluster(106, 20, 20, 30)), false);
  assert.equal(large.hits(cluster(105, 20, 20, 29)), true);
});
