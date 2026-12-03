const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

function scene() {
  const math = Object.create(Math);
  math.random = () => 0.5;
  const node = () => ({ dataset: {}, style: { setProperty() {} }, cloneNode: () => ({ setAttribute() {} }), append() {}, remove() {} });
  const { Clownfish, FishWorld, FishTraits } = vm.runInNewContext(
    fs.readFileSync(path.join(__dirname, '../entities/tank-view.js'), 'utf8') + '\n' +
    fs.readFileSync(path.join(__dirname, '../entities/depth.js'), 'utf8') + '\n' +
    fs.readFileSync(path.join(__dirname, '../entities/fish-canvas.js'), 'utf8') + '\n' +
    fs.readFileSync(path.join(__dirname, '../entities/fish-world.js'), 'utf8') + '\n' +
    fs.readFileSync(path.join(__dirname, '../entities/fish-traits.js'), 'utf8') + '\n' +
    fs.readFileSync(path.join(__dirname, '../entities/organisms/small-fish.js'), 'utf8') + '\n' +
    fs.readFileSync(path.join(__dirname, '../entities/organisms/clownfish.js'), 'utf8') + '\n({ Clownfish, FishWorld, FishTraits })',
    { Math: math, innerWidth: 800, innerHeight: 500, document: { createElement: node },
      performance: { now: () => 0 }, requestAnimationFrame() {}, cancelAnimationFrame() {} });
  return { Clownfish, FishWorld, FishTraits, math, add: (habitats = [], species) => Clownfish.add(node(), habitats, species) };
}

test('nearby clownfish form independent groups of up to four and can regroup', () => {
  const { Clownfish, FishWorld, add } = scene();
  const fish = Array.from({ length: 10 }, () => add());
  assert.deepEqual([...new Set(fish.map(f => f.group))].map(g => g.size), [4, 4, 2]);
  for (const f of fish) assert(f.group.has(f));

  const stray = fish[0];
  stray.x += 200;
  stray.findGroup();
  assert.equal(stray.group.size, 1);
  assert.equal(fish[1].group.size, 3);
  stray.x = fish[1].x;
  stray.findGroup();
  assert.equal(stray.group, fish[1].group);
  assert.equal(stray.group.size, 4);

  const pair = fish.slice(-2);
  for (const f of pair) f.x += 200;
  pair[1].x += 40;
  for (const f of fish) FishWorld.index(f);
  assert(pair[0].flock(0, 0)[0] > 0);
  pair[1].x = pair[0].x + 5;
  FishWorld.index(pair[1]);
  assert(pair[0].flock(0, 0)[0] < 0);
  const vertical = pair[0].flock(0, 0)[1];
  pair[1].vy = 10;
  assert(pair[0].flock(0, 0)[1] > vertical);
  Clownfish.clear();
  assert.equal(Clownfish.school.length, 0);
});

test('the schooling tag merges same-species groups by leader distance and releases the old habitat slot', () => {
  const { Clownfish, FishWorld, FishTraits, add } = scene();
  const fish = Array.from({ length: 4 }, () => add());
  const [a, b, c, d] = fish;
  c.joinGroup();
  d.joinGroup(c.group);
  const blue = Clownfish.species[1];
  const bluePair = [add([], blue), add([], blue)];

  const boundary = 100 + 22 * (60 / 34);
  for (const [fish, x] of [[a, 100], [b, 150], [c, boundary + 1], [d, 151], [bluePair[0], 161], [bluePair[1], 162]]) {
    fish.x = x;
    fish.y = 450;
    FishWorld.index(fish);
  }
  FishTraits.mergeSchools(800);
  assert.notEqual(a.group, c.group);
  assert.equal(Clownfish.groups.size, 3);

  c.x = boundary - 1e-8;
  FishWorld.index(c);
  FishTraits.mergeSchools(800);
  assert.equal(a.group, c.group);
  assert.equal(a.group.size, 4);
  assert([a, c].includes(FishTraits.schoolLeader(a.group, 800)));
  assert.notEqual(a.group, bluePair[0].group);
  assert.equal(Clownfish.groups.size, 2);
});

test('leaving is rolled per individual and the fish stays solo briefly', () => {
  const { add, math } = scene();
  const a = add(), b = add();
  math.random = () => 0.10;
  a.findGroup(100);
  assert.equal(a.group, b.group);
  math.random = () => 0.099;
  a.findGroup(100);
  a.findGroup(200);
  b.findGroup(200);
  assert.notEqual(a.group, b.group);
  a.findGroup(3200);
  assert.equal(a.group, b.group);
});

test('migration reserves a visible plant for the entire group until arrival', () => {
  const { add, math } = scene();
  const plant = x => ({ z: 90, groupCapacity: 2, box: () => ({ left: x - 10, right: x + 10, width: 20,
    top: 440, bottom: 500, height: 60 }) });
  const origin = plant(400), other = plant(655), remote = plant(730);
  const plants = [origin, other, remote];
  const leader = add(plants), follower = add(plants);
  const occupied = add(plants), inbound = add(plants);
  occupied.joinGroup();
  occupied.group.habitat = other;
  inbound.joinGroup();
  inbound.group.destination = other;
  const decide = f => f.chooseTarget(14, 786, 390, 490);
  math.random = () => 0.049;
  decide(leader);
  assert.equal(leader.group.destination, undefined);
  inbound.joinGroup(occupied.group);
  decide(follower);
  assert.equal(leader.group.destination, undefined);
  math.random = () => 0.05;
  decide(leader);
  assert.equal(leader.group.destination, undefined);
  math.random = () => 0.049;
  decide(leader);
  assert.equal(leader.group.destination, other);
  assert.equal(follower.group.destination, other);
  occupied.x = inbound.x = 690;
  let peak = 0;
  for (let n = 1; n <= 1200 && leader.group.destination; n++) {
    for (const f of [leader, follower]) f.step(n * 1000 / 60);
    peak = Math.max(peak, follower.speed);
  }
  assert(peak > 40);
  assert.equal(leader.group.habitat, other);
  assert.equal(leader.group.destination, null);
  assert(Math.abs(follower.x - 655) < 40);
});

test('clownfish steers toward the depth of the nearest member, including a non-leader', () => {
  const { add } = scene();
  const first = add(), near = add();
  first.x = 360;
  first.z = 20;
  near.x = 420;
  near.z = 110;
  const arrival = add();
  arrival.joinGroup();
  arrival.z = 90;
  arrival.x = 415;
  arrival.findGroup();
  assert.equal(arrival.group, near.group);
  assert.equal(arrival.goalZ, near.z);
  assert.equal(arrival.z, 90);
});

test('migration waits when the whole group projects onto the destination but one fish is behind the reef', () => {
  const { add } = scene();
  const reef = { z: 130, preferredHabitat: true, groupCapacity: 3,
    box: () => ({ left: 390, right: 410, width: 20, top: 430, bottom: 500, height: 70 }) };
  const a = add([reef]), b = add([reef]);
  assert.equal(a.group, b.group);
  a.group.habitat = null;
  Object.assign(a.group, { destination: reef, goalX: .5, goalHeight: 50 });
  a.x = b.x = 400; a.y = b.y = 450; a.z = 130; b.z = 20;
  a.step(0);
  assert.equal(a.group.destination, reef);
  b.z = 129;
  a.step(0);
  assert.equal(a.group.habitat, reef);
  assert.equal(a.group.destination, null);
});

test('all three species prefer available reefs and share their reserved capacity', () => {
  const { Clownfish, FishTraits, add, math } = scene();
  const habitat = (x, groupCapacity, preferredHabitat = false) => ({
    groupCapacity, preferredHabitat, box: () => ({ left: x - 10, right: x + 10,
      top: 440, bottom: 500, width: 20, height: 60 }),
  });
  const weed = habitat(400, 2), reef = habitat(630, 3, true);
  const sites = [weed, reef, habitat(750, 3, true)];
  const residents = Clownfish.species.filter(species => (species.profile ?? FishTraits.clownfish).tags.includes('plant-seeking')).map(species => add(sites, species));
  for (const f of residents) assert.equal(f.group.habitat, reef);
  // Two settled groups plus one inbound group fill this reef.
  residents[2].group.habitat = null;
  residents[2].group.destination = reef;
  const newcomer = add([]);
  newcomer.joinGroup();
  newcomer.habitats = sites;
  newcomer.chooseTarget(14, 786, 390, 490);
  assert.equal(newcomer.group.habitat, weed);
  math.random = () => 0.04;
  const secondWeed = habitat(440, 2);
  sites.push(secondWeed);
  residents[2].group.destination = null;
  newcomer.chooseTarget(14, 786, 390, 490);
  assert.equal(newcomer.group.destination, reef);
});

test('emperor angelfish ignore seaweed and form schools of up to eight', () => {
  const { Clownfish, add } = scene();
  const emperor = Clownfish.species.find(s => s.key === 'emperor-angelfish');
  const weed = { groupCapacity: 2, box: () => ({ left: 390, right: 410, top: 440, bottom: 500, width: 20 }) };
  const fish = Array.from({ length: 9 }, () => add([weed], emperor));
  assert.deepEqual([...new Set(fish.map(f => f.group))].map(g => g.size), [8, 1]);
  assert(fish.every(f => !f.group.habitat && !f.group.destination));
  const reef = { ...weed, preferredHabitat: true, groupCapacity: 3 };
  fish[0].habitats.push(reef);
  fish[0].chooseTarget(0, 800, 390, 490);
  assert.equal(fish[0].group.habitat, reef);
});

test('schooling distances scale together with the resting body length', () => {
  const { FishTraits, add } = scene();
  const fish = add();
  FishTraits.sizeSchool(fish, 34);
  assert.deepEqual([fish.schooling.perception, fish.schooling.separation, fish.schooling.merge], [238, 51, 60]);
  FishTraits.sizeSchool(fish, 68);
  assert.deepEqual([fish.schooling.perception, fish.schooling.separation, fish.schooling.merge], [476, 102, 120]);
});
