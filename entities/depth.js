class Depth {
  static layers = ['back', 'middle', 'front'];

  static set(entity, level = Math.floor(Math.random() * 3)) {
    entity.depth = level;
    entity.el.dataset.depth = Depth.layers[level];
    const layer = Depth.fishLayers?.[level];
    if (entity.traits && layer && entity.el.parentNode !== layer) layer.append(entity.el);
  }

  static tryChange(fish) {
    if (Math.random() < 0.2) Depth.set(fish, (fish.depth + 1 + Math.floor(Math.random() * 2)) % 3);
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
