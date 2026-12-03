class BubbleBurst {
  static glyphs = ['。', '.', '0'];
  static colors = ['#A8E6FF', '#55BDEB', '#287FB8'];
  static live = [];
  static ticking = false;
  static last = 0;

  static at(fish, parent) {
    const large = fish.traits.tags.includes('large-fish');
    const count = (7 + Math.floor(Math.random() * 6)) * (large ? 2 : 1);
    const body = large ? FishWorld.camera.worldRect(fish.el.firstElementChild.getBoundingClientRect()) : null;
    for (let i = 0; i < count; i++) {
      const el = document.createElement('span');
      el.className = 'bubble';
      el.textContent = BubbleBurst.glyphs[Math.floor(Math.random() * BubbleBurst.glyphs.length)];
      const size = 8 + Math.random() * 16;
      el.style.color = BubbleBurst.colors[Math.floor(Math.random() * BubbleBurst.colors.length)];
      el.style.fontSize = size + 'px';
      const rise = (150 + Math.random() * 70) * (10 / size);
      // Spread large fish bubbles from head to tail across three vertical bands.
      const originX = body
        ? body.left + (i + Math.random()) * body.width / count
        : fish.screenX + (Math.random() - 0.5) * 36;
      const y = body
        ? body.top + (i % 3 + Math.random()) * body.height / 3
        : fish.screenY + (Math.random() - 0.5) * 16;
      const bubble = {
        el: mountWrappedSprite(el, parent),
        z: Depth.zOf(fish),
        originX,
        y,
        rise,
        sway: 4 + Math.random() * 8,
        phase: Math.random() * Math.PI * 2,
        wobble: 1.4 + Math.random() * 1.6,
        life: 0.55 + Math.random() * 1.5,
        age: 0,
      };
      Depth.place(bubble, fish.z);
      Depth.sortAt(bubble, fish.along);
      bubble.el.style.left = wrapX(bubble.originX, window.innerWidth) + 'px';
      bubble.el.style.top = bubble.y + 'px';
      BubbleBurst.live.push(bubble);
    }
    if (!BubbleBurst.ticking) {
      BubbleBurst.ticking = true;
      BubbleBurst.last = performance.now();
      requestAnimationFrame(BubbleBurst.step);
    }
  }

  static step(now) {
    const dt = Math.min(0.032, (now - BubbleBurst.last) / 1000);
    BubbleBurst.last = now;
    const width = window.innerWidth;
    for (const bubble of BubbleBurst.live) {
      bubble.age += dt;
      if (bubble.age >= bubble.life) {
        bubble.el.remove();
        continue;
      }
      bubble.y -= bubble.rise * dt;
      bubble.phase += bubble.wobble * dt;
      const x = bubble.originX + Math.sin(bubble.phase) * bubble.sway;
      bubble.el.style.left = wrapX(x, width) + 'px';
      bubble.el.style.top = bubble.y + 'px';
    }
    BubbleBurst.live = BubbleBurst.live.filter((bubble) => bubble.el.isConnected);
    if (BubbleBurst.live.length) requestAnimationFrame(BubbleBurst.step);
    else BubbleBurst.ticking = false;
  }

  static clear() {
    for (const bubble of BubbleBurst.live) bubble.el.remove();
    BubbleBurst.live.length = 0;
  }
}
