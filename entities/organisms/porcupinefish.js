class Porcupinefish {
  static population = [];
  static { SmallFish.populations.set(this, this.population); }
  static species = { key: 'porcupinefish', name: '刺豚', glyph: '>(.:o)' };

  constructor(parent, habitats) {
    this.habitats = habitats;
    this.smallFishId = SmallFish.nextId++;
    this.body = document.createElement('div');
    FishTraits.apply(this, Porcupinefish.species.key, FishTraits.porcupinefish, this.body);
    SmallFish.drawSpecies(this.body, Porcupinefish.species);
    this.el = mountSprite(this.body, parent);
    this.visualRestLength = this.body.offsetWidth;
    Depth.set(this);
    this.inflatedUntil = 0;
    this.inRange = new Set();
    this.x = Math.random() * innerWidth;
    this.y = innerHeight * (.45 + .5 * Math.random());
    this.heading = Math.random() * 2 * Math.PI;
    this.course = this.heading;
    this.speed = 0;
    this.decision = 0;
    this.last = performance.now();
    Porcupinefish.population.push(this);
    this.step(this.last);
    FishWorld.add(this, innerWidth);
  }

  static clear() {
    for (const fish of this.population) {
      FishWorld.remove(fish);
      fish.el.remove();
    }
    this.population.length = 0;
  }

  turnAway(angle) {
    this.course = this.heading = angle;
    drawFishPose(this);
  }

  inflate(now) {
    if (!this.inflatedUntil) {
      FishCanvas.release(this);
      const art = document.createElement('pre');
      art.innerHTML = [
        '  /<span class="spines">^^^</span>\\',
        '>(<span class="spines">....</span><span class="eye">o</span>)',
        '  \\<span class="spines">vvv</span>/',
      ].join('\n');
      this.body.classList.add('inflated');
      this.body.replaceChildren(art);
      const tilt = 20 * Math.PI / 180;
      this.inflatedMargin = Math.ceil((this.body.offsetHeight + this.body.offsetWidth * Math.sin(tilt)) / 2);
      this.speed *= .5;
    }
    this.inflatedUntil = now + 5000;
  }

  updateInflation(now) {
    let entered = false;
    const inRange = new Set();
    for (const other of FishWorld.around(this, this.traits.inflateRadius)) {
      if (other.speciesKey === this.speciesKey) continue;
      if (!this.inRange.has(other)) entered = true;
      inRange.add(other);
    }
    this.inRange = inRange;
    if (entered) {
      this.inflate(now);
      SmallFish.repel(this.x, this.y, this.traits.repelRadius, this);
    } else if (this.inflatedUntil && now >= this.inflatedUntil) {
      FishCanvas.release(this);
      this.inflatedUntil = 0;
      this.body.classList.remove('inflated');
      this.body.replaceChildren();
      SmallFish.drawSpecies(this.body, Porcupinefish.species);
    }
  }

  nearest(x, y, z = this.z) {
    let gap = Infinity, dx = 0, dy = 0;
    for (const other of FishWorld.near(x, y, FishTraits.smallFish.largeFishClearance + 32, z)) {
      if (other === this || other.traits.tags.includes('medium-fish')) continue;
      const d = Math.hypot(wrappedDelta(x - other.x), y - other.y, z - Depth.zOf(other));
      const clearance = other.traits.tags.includes('large-fish') ? FishTraits.smallFishDistanceFrom(other) : this.traits.clearance;
      if (d - clearance >= gap) continue;
      gap = d - clearance;
      dx = d ? wrappedDelta(x - other.x) / d : Math.sign(this.smallFishId - other.smallFishId);
      dy = d ? (y - other.y) / d : 0;
    }
    return { gap, dx, dy };
  }

  perch({ cluster, box, distance }, minY) {
    const y = Math.max(minY, box.top - 12);
    for (const fraction of [.5, .25, .75]) {
      const x = box.left + fraction * box.width;
      if (this.nearest(x, y, Depth.zOf(cluster)).gap >= 0) return { cluster, x, y, distance };
    }
  }

  step = (now, draw = true) => {
    const dt = Math.min(.12, (now - this.last) / 1000);
    this.last = now;
    Depth.advance(this, dt, this.target?.cluster);
    this.updateInflation(now);
    const margin = this.inflatedUntil ? this.inflatedMargin : 8;
    const minY = Math.min(innerHeight, innerHeight * this.traits.minHeightFraction + margin);
    const maxY = Math.max(minY, innerHeight - margin);
    const clampY = y => Math.max(minY, Math.min(maxY, y));
    this.y = clampY(this.y);
    const threat = this.nearest(this.x, this.y);
    const trapped = threat.gap < 0 && FishTraits.spacingTrapped(this, innerWidth, minY, maxY);
    if (threat.gap >= 0) this.avoidZ = 0;
    const frightened = now < this.dragFleeUntil;
    const avoiding = (!trapped && threat.gap < 0) || frightened;
    const unsafePerch = this.target && (!this.habitats.includes(this.target.cluster) ||
      this.nearest(this.target.x, this.target.y, Depth.zOf(this.target.cluster)).gap < 0);
    if (avoiding || unsafePerch) {
      this.target = null;
      this.fast = false;
    }
    this.decision -= dt;
    if (!avoiding && this.decision <= 0) {
      this.decision = 2 + Math.random() * 2;
      const sites = [...FishTraits.visibleHabitats(this)]
        .map(h => this.perch(h, minY)).filter(Boolean).sort((a, b) => a.distance - b.distance);
      const home = sites.find(site => site.cluster === this.target?.cluster);
      const others = sites.filter(site => site !== home);
      if (home && !this.fast && others.length && Math.random() < FishTraits.reefSeeking.migrationChance) {
        this.target = others[Math.floor(Math.random() * others.length)];
        this.fast = true;
      } else {
        this.target = home || sites[0];
        if (!home) this.fast = false;
      }
      if (!this.target && Math.random() < .08) this.course += (Math.random() - .5) * 1.4;
    }

    let angle = this.course, speed = this.traits.cruise;
    if (avoiding) {
      // Near a wall, choose a reachable escape heading, including tangential paths.
      let best = -Infinity;
      const away = threat.gap < 0 ? Math.atan2(threat.dy, threat.dx) : this.frightHeading;
      for (let i = 0; i < 8; i++) {
        const direction = away + i * Math.PI / 4;
        const x = this.x + 16 * Math.cos(direction);
        const y = clampY(this.y + 16 * Math.sin(direction));
        const score = this.nearest(x, y).gap;
        if (score > best) { best = score; angle = direction; }
      }
      this.course = angle;
      speed = this.traits.escapeSpeed;
    } else if (this.target) {
      const x = this.target.x + 8 * Math.sin(now / 3400 + this.smallFishId);
      const y = this.target.y + 3 * Math.cos(now / 2900);
      const distance = Math.hypot(wrappedDelta(x - this.x), y - this.y);
      angle = Math.atan2(y - this.y, wrappedDelta(x - this.x));
      if (Math.hypot(distance, Depth.dz(this, this.target.cluster)) < 12) this.fast = false;
      speed = Math.min(this.fast ? this.traits.migrationSpeed : this.traits.cruise, distance);
    } else {
      if (clampY(this.y + 12 * Math.sin(angle)) !== this.y + 12 * Math.sin(angle)) angle = -angle;
      this.course = angle;
    }
    angle = FishTraits.escapeHeading(this, angle, avoiding || trapped, now);
    const turn = Sardine.angleDelta(angle, this.heading);
    const rate = avoiding ? 4 : 1;
    this.heading += Math.max(-rate * dt, Math.min(rate * dt, turn));
    if (trapped) speed = this.traits.escapeSpeed;
    if (this.inflatedUntil) speed *= .5;
    const acceleration = avoiding || trapped ? this.traits.escapeAcceleration : this.traits.acceleration;
    this.speed += Math.max(-acceleration * dt, Math.min(acceleration * dt, speed - this.speed));
    SmallFish.applyPush(this, dt);
    this.x += dt * this.speed * Math.cos(this.heading);
    this.y = clampY(this.y + dt * this.speed * Math.sin(this.heading));
    if (this.speed > 1) Depth.trackTurn(this, this.heading, dt);
    if (draw) drawFishPose(this);
    renderFishPosition(this, innerWidth);
  };
}
