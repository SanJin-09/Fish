// All fish share the animation clock and a horizontally periodic spatial hash.
class FishWorld {
  static fish = new Set();
  static cells = new Map();
  static width = 0;
  static columns = 1;
  static cellHeight = 100;
  static interval = 1000 / 15;
  static schoolMergeInterval = 250;
  static frameId = null;
  static lastDraw = -Infinity;
  static sunlight = 1;
  static lastSchoolMerge = -Infinity;

  static resize(width) {
    width = Math.max(1, width);
    if (FishWorld.width === width) return;
    FishWorld.width = width;
    FishWorld.columns = Math.max(1, Math.floor(width / FishWorld.cellHeight));
    FishWorld.cells.clear();
    for (const fish of FishWorld.fish) {
      fish.cell = null;
      FishWorld.index(fish);
    }
  }

  static index(fish) {
    const col = Math.floor(wrapX(fish.x, FishWorld.width) / FishWorld.width * FishWorld.columns);
    const key = Math.floor(fish.y / FishWorld.cellHeight) * FishWorld.columns + col;
    if (fish.cell === key) return;
    FishWorld.unindex(fish);
    let cell = FishWorld.cells.get(key);
    if (!cell) FishWorld.cells.set(key, cell = new Set());
    cell.add(fish);
    fish.cell = key;
  }

  static unindex(fish) {
    const cell = FishWorld.cells.get(fish.cell);
    if (cell) {
      cell.delete(fish);
      if (!cell.size) FishWorld.cells.delete(fish.cell);
    }
    fish.cell = null;
  }

  // Projected queries remain useful for pointer picking. Physical interactions
  // provide a Z coordinate; the XY hash is a conservative broad phase.
  static *near(x, y, radius, z) {
    if (!FishWorld.fish.size) return;
    const width = FishWorld.width;
    const columns = FishWorld.columns;
    const cellWidth = width / columns;
    const center = wrapX(x, width);
    const first = Math.floor((center - radius) / cellWidth);
    const count = Math.min(columns, Math.floor((center + radius) / cellWidth) - first + 1);
    const lastRow = Math.floor((y + radius) / FishWorld.cellHeight);
    for (let row = Math.floor((y - radius) / FishWorld.cellHeight); row <= lastRow; row++) {
      for (let i = 0; i < count; i++) {
        const cell = FishWorld.cells.get(row * columns + wrapX(first + i, columns));
        if (!cell) continue;
        for (const fish of cell) {
          const dx = wrappedDelta(fish.x - x, width), dy = fish.y - y;
          const dz = z === undefined ? 0 : z - Depth.zOf(fish);
          if (dx * dx + dy * dy + dz * dz <= radius * radius) yield fish;
        }
      }
    }
  }

  static around(entity, radius, x = entity.x, y = entity.y) {
    return FishWorld.near(x, y, radius, Depth.zOf(entity));
  }

  static add(fish, width) {
    FishWorld.resize(width);
    FishWorld.fish.add(fish);
    FishWorld.index(fish);
    const phase = (fish.smallFishId % 4 + 1) / 4;
    fish.nextTick = performance.now() + phase * FishWorld.interval;
    if (FishWorld.frameId === null && !document.hidden) FishWorld.start();
  }

  static remove(fish) {
    if (FishWorld.drag?.pending?.fish === fish) FishWorld.drag.finish();
    FishWorld.fish.delete(fish);
    FishWorld.unindex(fish);
    if (!FishWorld.fish.size) {
      FishWorld.stop();
      FishCanvas.reset();
    }
  }

  static start() {
    if (FishWorld.fish.size && FishWorld.frameId === null) {
      FishWorld.frameId = requestAnimationFrame(FishWorld.frame);
    }
  }

  static stop() {
    if (FishWorld.frameId != null) cancelAnimationFrame(FishWorld.frameId);
    FishWorld.frameId = null;
    FishWorld.lastDraw = -Infinity;
    FishWorld.lastLighting = -Infinity;
    FishWorld.lastSchoolMerge = -Infinity;
  }

  static frame(now) {
    FishWorld.frameId = null;
    if (now !== FishWorld.lastDraw) {
      FishWorld.lastDraw = now;
      const width = innerWidth, height = innerHeight;
      FishCanvas.begin(width, height);
      FishWorld.resize(width);
      // Read geometry together before changing any drawing or pose.
      for (const fish of FishWorld.fish) {
        FishCanvas.prepare(fish);
        if (fish.measureBody) fish.measureBody(width, height);
        fish.edgeBounds = !fish.art && (fish.x < 0 || fish.x >= width) ? fishExtent(fish.el) : null;
      }
      if (Sardine.school.length) Sardine.step(now);
      for (const fish of FishWorld.fish) {
        if (fish.constructor.usesSeparationGrid || fish === FishWorld.heldFish) continue;
        if (now >= fish.nextTick) {
          const x = fish.x, y = fish.y, z = Depth.zOf(fish);
          fish.crossing = null;
          fish.fromPitch = fishPose(fish)[1];
          fish.fromPhase = fish.tailPhase ?? fish.finPhase;
          fish.step(now, false);
          FishWorld.index(fish);
          fish.fromX = x;
          fish.travelX = fish.x - x;
          if (fish.crossing) fish.travelX = wrappedDelta(fish.travelX, fish.crossing.length);
          else if (Math.abs(fish.travelX) > width / 2) {
            fish.fromX = fish.x;
            fish.travelX = 0;
          }
          fish.fromY = y;
          fish.fromZ = z;
          const missed = Math.floor((now - fish.nextTick) / FishWorld.interval);
          fish.nextTick += (missed + 1) * FishWorld.interval;
        }
        if (fish.fromX !== undefined) {
          const progress = Math.max(0, Math.min(1, (now - fish.last) / FishWorld.interval));
          drawFishPose(fish, fish.fromPitch, fish.fromPhase, progress);
          let x = fish.fromX + fish.travelX * progress;
          if (fish.crossing) x = fish.crossing.start + wrapX(x - fish.crossing.start, fish.crossing.length);
          drawFishAt(fish, x, fish.fromY + (fish.y - fish.fromY) * progress,
            fish.fromZ + (Depth.zOf(fish) - fish.fromZ) * progress);
        }
      }
      if (now - FishWorld.lastSchoolMerge >= FishWorld.schoolMergeInterval) {
        FishWorld.lastSchoolMerge = now;
        FishTraits.mergeSchools(width);
      }
      if (FishCanvas.active) SceneBatch.draw(now);
      FishWorld.camera?.update(now);
    }
    FishWorld.start();
  }
}

document.addEventListener?.('visibilitychange', () => {
  if (document.hidden) FishWorld.stop();
  else {
    const now = performance.now();
    Sardine.last = now;
    Sardine.accumulator = 0;
    for (const fish of FishWorld.fish) {
      fish.last = now;
      fish.fromX = undefined;
      fish.nextTick = now + (fish.smallFishId % 4 + 1) * FishWorld.interval / 4;
    }
    FishWorld.start();
  }
});
