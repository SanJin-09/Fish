// A run ends at the actual Z of the next live DOM asset. This permits one draw
// surface for a kelp forest while retaining DOM glyphs, picking and particle order.
class SceneBatch {
  static surfaces = [];
  static hidden = new Set();
  static separateVisual(entity) { return globalThis.fishL2?.supports(entity); }

  static show(entity, shared) {
    if (Boolean(entity.batched) === shared) return;
    entity.batched = shared;
    if (shared) this.hidden.add(entity);
    else this.hidden.delete(entity);
    if (entity.stars) entity.pen.canvas.hidden = shared;
    else {
      entity.el.style.display = shared ? 'none' : '';
      if (!shared) {
        Depth.place(entity, entity.z);
        drawFishAt(entity, entity.drawX ?? entity.x, entity.drawY ?? entity.y, entity.drawZ);
      }
    }
  }

  static reset() {
    for (const entity of this.hidden) this.show(entity, false);
    for (const ctx of this.surfaces) ctx.canvas.remove();
    this.surfaces.length = 0;
  }

  static draw(now) {
    if (FishWorld.fish.size < 48) {
      if (this.surfaces.length || this.hidden.size) this.reset();
      for (const f of FishWorld.fish) if (f.art && !this.separateVisual(f)) FishCanvas.draw(f, now);
      return;
    }
    const items = [...FishWorld.fish, ...decorations, ...BubbleBurst.live];
    items.sort((a, b) => a.along - b.along);
    const runs = [];
    const current = new Set();
    let run;
    for (const item of items) {
      if (this.separateVisual(item)) {
        run = null;
        if (item.art) { this.show(item, true); current.add(item); }
        continue;
      }
      if (item.art || (item.stars && item.atlas)) {
        if (!run) { run = []; runs.push(run); }
        run.push(item);
      } else run = null;
    }
    // Avoid allocating a viewport-sized canvas for an isolated sprite.
    const shared = new Set(runs.filter(r => r.length >= 8).sort((a,b) => b.length-a.length).slice(0, 6));
    let index = 0;
    for (const group of runs) {
      const batch = shared.has(group);
      const ctx = batch ? this.surface(index++, group[0].along) : null;
      for (const entity of group) {
        this.show(entity, batch);
        if (batch) { current.add(entity); this.paint(ctx, entity, now); }
        else if (entity.art) FishCanvas.draw(entity, now);
      }
    }
    for (const entity of this.hidden) if (!current.has(entity)) this.show(entity, false);
    while (this.surfaces.length > index) this.surfaces.pop().canvas.remove();
  }

  static surface(index, along) {
    let ctx = this.surfaces[index];
    if (!ctx) {
      const canvas = document.createElement('canvas');
      canvas.className = 'scene-batch';
      canvas.setAttribute('aria-hidden', 'true');
      FishWorld.camera.world.append(canvas);
      ctx = canvas.getContext('2d');
      this.surfaces[index] = ctx;
    }
    const scale = FishCanvas.pixelRatio;
    const width = Math.ceil(innerWidth * scale), height = Math.ceil(innerHeight * scale);
    if (ctx.canvas.width !== width) ctx.canvas.width = width;
    if (ctx.canvas.height !== height) ctx.canvas.height = height;
    ctx.canvas.style.zIndex = String(Depth.order(along));
    ctx.resetTransform();
    ctx.clearRect(0, 0, width, height);
    return ctx;
  }

  static paint(ctx, entity, now) {
    if (entity.el.style.visibility === 'hidden') return;
    const scale = FishCanvas.pixelRatio;
    const visibility = .52 + .4 * entity.z / Depth.range;
    const ambient = .6 + .4 * FishWorld.sunlight;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    if (entity.stars) {
      const {canvas} = entity.pen, scale = TankView.forSize().plantScale;
      const w = parseFloat(canvas.style.width) * scale, h = parseFloat(canvas.style.height) * scale;
      ctx.globalAlpha = visibility * .86 * ambient;
      ctx.drawImage(canvas, entity.root.x - w / 2, entity.root.y - h, w, h);
      return;
    }
    const x = entity.screenX, y = entity.screenY;
    const opacity = Math.min(1,visibility * ambient * (entity.waterLight ?? 100) / 103);
    if (entity.kelpLights?.length) {
      FishCanvas.draw(entity, now);
      const size = entity.pen.canvas.width / scale;
      ctx.globalAlpha = opacity;
      ctx.drawImage(entity.pen.canvas, x-size/2, y-size/2, size, size);
    } else FishCanvas.drawBody(entity, now, ctx, x, y, opacity);
  }
}
