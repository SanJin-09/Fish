class AquariumCamera {
  constructor(world) {
    this.world = world;
    this.fishLayer = world.querySelector('#fish');
    this.observer = new ResizeObserver(entries => {
      for (const entry of entries) {
        if (entry.target !== this.target?.el.firstElementChild) continue;
        const { width, height } = entry.contentRect;
        if (width && height) this.bodySize = { width, height };
      }
    });
    this.seen = new Set();
    this.scale = 1;
    this.x = this.y = 0;
  }

  introduce(fish) {
    if (this.observing || this.seen.has(fish.speciesKey)) return;
    this.seen.add(fish.speciesKey);
    this.focus(fish, false);
  }

  focus(fish, observing = true) {
    FishWorld.drag?.finish();
    if (observing && this.observing && this.target === fish) return;
    if (this.target) this.target.inSpotlight = false;
    this.target = fish;
    this.observing = observing;
    this.areaFraction = fish.traits.tags.includes('small-fish') ? .30 : .50;
    if (!observing) {
      fish.inSpotlight = true;
      Depth.set(fish, Depth.range);
      drawFishAt(fish, fish.x, fish.y);
    }
    this.start = performance.now();
    this.from = { x: this.x, y: this.y, scale: this.scale };
    const body = fish.el.firstElementChild;
    this.bodySize = { width: body.offsetWidth || fish.art?.width || 1,
      height: body.offsetHeight || fish.art?.height || 1 };
    this.observer.disconnect();
    this.observer.observe(body);
    this.fishLayer.classList.add('focusing');
  }

  update(now) {
    const fish = this.target;
    if (!fish) return;
    const elapsed = Math.max(0, now - this.start);
    const focusMs = this.observing ? Infinity : 5000, returnMs = 500;
    if (elapsed >= focusMs + returnMs || !FishWorld.fish.has(fish)) {
      this.restore();
      return;
    }
    // Ease into the moving target, track it exactly, then ease back to the tank.
    const entering = elapsed < 250;
    const angle = fish.drawPitch ?? fishPose(fish)[1];
    const c = Math.abs(Math.cos(angle)), s = Math.abs(Math.sin(angle));
    const { width, height } = this.bodySize;
    const w = width * c + height * s, h = width * s + height * c;
    // A centered box covers min(1, scale / sx) * min(1, scale / sy)
    // of the viewport. Account for clipping on very elongated fish.
    const sx = innerWidth / w, sy = innerHeight / h;
    const area = this.areaFraction;
    let zoom = Math.max(Math.sqrt(area * sx * sy), area * sx, area * sy);
    // Keep long appendages in frame even when the projected body is nearly end-on.
    const l2 = window.fishL2;
    const span = l2?.supports(fish) && l2.profiles.get(fish.speciesKey).shape.focusSpan;
    if (span) zoom = Math.min(zoom, span * Math.min(innerWidth, innerHeight) / l2.displayLength(fish));
    const t = entering ? elapsed / 250 : 1 - Math.max(0, elapsed - focusMs) / returnMs;
    const weight = t * t * (3 - 2 * t);
    const restScale = entering ? this.from.scale : 1;
    this.scale = restScale + (zoom - restScale) * weight;
    this.x = (entering ? this.from.x : 0) * (1 - weight) +
      (innerWidth / 2 - zoom * fish.screenX) * weight;
    this.y = (entering ? this.from.y : 0) * (1 - weight) +
      (innerHeight / 2 - zoom * this.displayY(fish)) * weight;
    this.fishLayer.style.setProperty('--fish-zoom', this.scale);
    this.fishLayer.style.setProperty('--inverse-zoom', 1 / this.scale);
    this.fishLayer.style.setProperty('--camera-inverse-x', -this.x / this.scale);
    this.fishLayer.style.setProperty('--camera-inverse-y', -this.y / this.scale);
    this.world.style.transform = 'matrix(' + [this.scale, 0, 0, this.scale, this.x, this.y].join(',') + ')';
  }

  restore() {
    if (this.target) this.target.inSpotlight = false;
    this.target = null;
    this.observing = false;
    this.observer.disconnect();
    this.fishLayer.classList.remove('focusing');
    this.fishLayer.style.removeProperty('--fish-zoom');
    this.fishLayer.style.removeProperty('--inverse-zoom');
    this.scale = 1;
    this.x = this.y = 0;
    this.fishLayer.style.removeProperty('--camera-inverse-x');
    this.fishLayer.style.removeProperty('--camera-inverse-y');
    this.world.style.removeProperty('transform');
  }

  displayY(fish) {
    return fish.screenY-(window.fishL2?.screenLift?.(fish) ?? 0);
  }

  worldPoint(x, y) {
    return { x: (x - this.x) / this.scale, y: (y - this.y) / this.scale };
  }

  fishAt(clientX, clientY) {
    const point = this.worldPoint(clientX, clientY);
    const l2 = window.fishL2;
    const owner = l2?.visibleFishId(clientX, clientY);
    let front;
    for (const fish of FishWorld.fish) {
      if (fish.el.style.visibility === 'hidden' || (front && fish.along < front.along)) continue;
      if (l2?.instances.has(fish)) {
        if (fish.smallFishId === owner) front = fish;
      } else if (fish.art) {
        if (FishCanvas.hit(fish, point.x, point.y)) front = fish;
      } else {
        for (const body of fish.el.children) {
          const rect = body.getBoundingClientRect();
          if (clientX >= rect.left && clientX < rect.right && clientY >= rect.top && clientY < rect.bottom) {
            front = fish;
            break;
          }
        }
      }
    }
    return front;
  }

  worldRect(rect) {
    const { x, y } = this.worldPoint(rect.left, rect.top);
    return new DOMRect(x, y, rect.width / this.scale, rect.height / this.scale);
  }
}
