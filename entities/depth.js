class Depth {
  static range = 180;
  static travelSpeed = 35;
  // The far and near edges of the swim volume span one viewport height.
  // Convert motion expressed in CSS pixels to normalized simulation depth.
  static get unitsPerPixel() {
    return Math.min(1, Depth.range / Math.max(1, globalThis.innerHeight ?? window.innerHeight));
  }

  static zOf(entity) { return entity.z ?? Depth.range / 2; }

  // Vertical ASCII silhouettes face the camera around world Y. At overlapping
  // screen pixels their order is the horizontal component of camera depth.
  static order(along) { return 1000000 + Math.round(along * 10000); }
  static sortAt(entity, along) {
    entity.along = along;
    if (!entity.batched && entity.el?.style) {
      const order = String(Depth.order(along));
      if (entity.el.style.zIndex !== order) entity.el.style.zIndex = order;
    }
  }
  static dz(a, b) { return Depth.zOf(a) - Depth.zOf(b); }
  static distance(a, b, width) {
    return Math.hypot(wrappedDelta(a.x - b.x, width), a.y - b.y, Depth.dz(a, b));
  }
  static halfThickness(box) { return Math.min(22, Math.max(3, box.width * .2)); }
  static boxDistance(fish, obstacle, box, width) {
    const dx = Math.max(0, Math.abs(wrappedDelta(fish.x - (box.left + box.right) / 2, width)) - box.width / 2);
    const dy = Math.max(0, box.top - fish.y, fish.y - box.bottom);
    const dz = Math.max(0, Math.abs(Depth.dz(fish, obstacle)) - Depth.halfThickness(box));
    return Math.hypot(dx, dy, dz);
  }
  static set(entity, z = Math.random() * Depth.range) {
    entity.goalZ = entity.inSpotlight ? Depth.range : z;
    Depth.place(entity, entity.goalZ);
  }

  static place(entity, z) {
    entity.z = Math.max(0, Math.min(Depth.range, z));
    entity.syncAnchor?.();
    const style = entity.el?.style;
    if (!style || entity.batched) return;
    style.setProperty('--proximity', (entity.z / Depth.range).toFixed(4));
  }

  static tryChange(fish) {
    if (!fish.inSpotlight && Math.random() < .2) fish.goalZ = Math.random() * Depth.range;
  }

  static advance(fish, dt, destination) {
    if (!dt || fish.inSpotlight) return;
    const schoolZ = fish.group?.size > 1 ? fish.schoolZ : undefined;
    const goal = destination?.z ?? schoolZ ?? fish.goalZ ?? fish.z;
    const step = Math.min(Depth.travelSpeed, Math.max(8, fish.speed || 0)) * dt * Depth.unitsPerPixel;
    const avoidance = fish.avoidZ || 0;
    const toward = Math.max(-step, Math.min(step, goal - fish.z));
    const next = fish.z + toward * (1 - Math.abs(avoidance)) + step * avoidance;
    if (next !== fish.z && !fish.blocked?.(fish.x, fish.y, undefined, next)) Depth.place(fish, next);
  }

  // Remember the last clear horizontal direction through near-vertical swimming.
  static trackTurn(fish, heading) {
    const horizontal = Math.cos(heading);
    const previous = Math.cos(fish.depthHeading ?? heading);
    if (Math.abs(horizontal) < .08) return;
    fish.depthHeading = heading;
    if (Math.abs(previous) >= .08 && horizontal * previous < 0) Depth.tryChange(fish);
  }
}
