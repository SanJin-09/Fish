class SparkBurst {
  static colors = ['#f6d56b', '#ffd76a', '#ffe7a3', '#e6b34d'];
  static live = [];
  static ticking = false;
  static last = 0;

  static at(cluster, parent) {
    const box = cluster.box();
    const originX = cluster.root.x;
    const originY = cluster.root.y - box.height * TankView.forSize().pixelsPerY / 2;
    const count = Decoration.particleCount(box);
    for (let i = 0; i < count; i++) {
      const el = document.createElement('span');
      el.className = 'spark';
      el.textContent = '*';
      const fontSize = 11 + Math.random() * 7;
      el.style.color = SparkBurst.colors[i % SparkBurst.colors.length];
      el.style.fontSize = fontSize + 'px';
      const sprite = mountWrappedSprite(el, parent);
      Depth.place({el: sprite}, cluster.z);
      sprite.style.zIndex = String(Depth.order(cluster.root.along));
      sprite.style.left = originX + 'px';
      sprite.style.top = originY + 'px';
      SparkBurst.live.push({
        el: sprite,
        z: Depth.zOf(cluster), along: cluster.root.along,
        x: originX,
        y: originY,
        vx: (Math.random() - 0.5) * 200,
        vy: -(300 + Math.random() * 240),
        radius: fontSize / 2,
        fading: false,
      });
    }
    if (!SparkBurst.ticking) {
      SparkBurst.ticking = true;
      SparkBurst.last = performance.now();
      requestAnimationFrame(SparkBurst.step);
    }
  }

  static step(now) {
    const dt = Math.min(0.032, (now - SparkBurst.last) / 1000);
    SparkBurst.last = now;
    const gravity = 2200;
    const view = TankView.forSize();
    const width = window.innerWidth;
    for (const spark of SparkBurst.live) {
      spark.vy += gravity * dt;
      spark.x = wrapX(spark.x + spark.vx * dt, width);
      spark.y += spark.vy * dt;
      const base = view.groundAtScreenX(spark.x, spark.z);
      Depth.sortAt(spark, base.along);
      const ground = base.y - spark.radius;
      if (spark.y > ground && spark.vy > 0) {
        spark.y = ground;
        const lifted = Math.min(Math.abs(spark.vy) * (0.5 + Math.random() * 0.12), 400);
        spark.vy = -Math.max(lifted, 280);
        spark.vx *= 0.6;
        SparkBurst.fade(spark);
      }
      spark.el.style.left = spark.x + 'px';
      spark.el.style.top = spark.y + 'px';
    }
    SparkBurst.live = SparkBurst.live.filter((spark) => spark.el.isConnected);
    if (SparkBurst.live.length) requestAnimationFrame(SparkBurst.step);
    else SparkBurst.ticking = false;
  }

  static clear() {
    for (const spark of SparkBurst.live) spark.el.remove();
    SparkBurst.live.length = 0;
  }

  static fade(spark) {
    if (spark.fading) return;
    spark.fading = true;
    spark.el.style.transition = 'opacity 900ms linear';
    spark.el.style.opacity = '0';
    spark.el.addEventListener('transitionend', () => spark.el.remove(), { once: true });
  }
}
