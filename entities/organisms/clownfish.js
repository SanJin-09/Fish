class Clownfish {
  static species = [
    { key: 'clownfish', name: '小丑鱼', glyph: '><(|:|o)' },
    { key: 'blue-tang', name: '蓝倒吊', glyph: '><(##o)' },
    { key: 'yellow-tang', name: '黄倒吊', glyph: '><{(o)>' },
    { key: 'emperor-angelfish', name: '皇帝神仙鱼', glyph: '<o#|==>+|', facesLeft: true,
      profile: { ...FishTraits.clownfish, groupLimit: 8, peerClearance: 4.8 * U,
        tags: FishTraits.clownfish.tags.filter(tag => tag !== 'plant-seeking') },
      draw: Clownfish.drawEmperor },
  ];

  static emperorFinFrequency(cruiseRatio) { return .7 + .5 * cruiseRatio; }

  static drawEmperor(el) {
    const rows = [
      '    /=======\\',
      '  /#--------/ /|',
      '<o#|=========>+|',
      ' \\_#--------\\ \\|',
      '   \\_====___/',
    ];
    const trunk = document.createElement('span');
    const tail = document.createElement('span');
    tail.className = 'emperor-tail';
    tail.textContent = rows.map(row => row.slice(13)).join('\n');
    rows.forEach((row, y) => {
      appendGlyphRuns(trunk, row.slice(0, 13), (char, x) => {
        if ('o#'.includes(char)) return '#171923';
        if (char === '<' || (y === 3 && x < 3)) return '#D6E4F4';
        if (char === '-' || (y === 4 && char !== '=') || (x === 12 && [1, 3].includes(y))) return '#1259C6';
      });
      if (y < rows.length - 1) trunk.append('\n');
    });
    el.append(trunk, tail);
  }

  static school = [];
  static { SmallFish.populations.set(this, this.school); }
  static groups = new Set();


  static add(parent, habitats, species) {
    const fish = new Clownfish(parent, habitats, species);
    Clownfish.school.push(fish);
    return fish;
  }

  static clear() {
    for (const fish of Clownfish.school) {
      FishWorld.remove(fish);
      fish.el.remove();
    }
    Clownfish.school.length = 0;
    Clownfish.groups.clear();
  }

  constructor(parent, habitats, species = Clownfish.species[0]) {
    this.habitats = habitats;
    this.species = species;
    this.smallFishId = SmallFish.nextId++;
    this.joinGroup();
    this.soloUntil = 0;
    this.vx = 0;
    this.vy = 0;
    this.body = document.createElement('div');
    FishTraits.apply(this, species.key, species.profile ?? FishTraits.clownfish, this.body);
    SmallFish.drawSpecies(this.body, species);
    this.el = mountSprite(this.body, parent);
    FishTraits.sizeSchool(this, this.body.offsetWidth || 22);
    Depth.set(this);
    this.home = Math.random();
    this.x = this.home * innerWidth;
    this.y = innerHeight - 14 - Math.random() * Math.min(64, innerHeight * 0.15);
    this.facing = 1;
    this.pitch = 0;
    this.remaining = 0;
    this.resting = true;
    this.speed = 0;
    if (species.draw) this.finPhase = Math.random() * 2 * Math.PI;
    this.last = performance.now();
    this.step(this.last);
    FishWorld.add(this, innerWidth);
  }

  turnAway(angle, now) {
    this.facing = Math.cos(angle) < 0 ? -1 : 1;
    this.pitch = 22 * Math.sin(angle);
    this.escapeUntil = now + 300;
    drawFishPose(this);
  }

  joinGroup(next) {
    const previous = this.group;
    if (next) {
      let nearest, distance = Infinity;
      for (const fish of next) {
        const d = Depth.distance(this, fish);
        if (d < distance) {
          nearest = fish;
          distance = d;
        }
      }
      if (!nearest || !FishTraits.join(this, nearest)) return;
    } else {
      previous?.delete(this);
      this.group = new Set([this]);
    }
    if (previous && !previous.size) Clownfish.groups.delete(previous);
    Clownfish.groups.add(this.group);
  }

  onSchoolMerged(previous) {
    Clownfish.groups.delete(previous);
    for (const fish of this.group) fish.remaining = 0;
  }

  findGroup(now = this.last) {
    if (this.group.destination || now < this.soloUntil) return;
    if (this.group.size > 1 && Math.random() < 0.10) {
      this.joinGroup();
      this.soloUntil = now + 3000;
      return;
    }
    const sight = this.schooling.perception;
    for (const fish of this.group) {
      if (fish !== this && Depth.distance(this, fish) < sight) return;
    }
    let next, nearest = Infinity;
    for (const fish of Clownfish.school) {
      if (!FishTraits.canJoin(this, fish)) continue;
      if (fish.soloUntil > now || fish.group.destination) continue;
      if (fish.group === this.group) continue;
      const distance = Depth.distance(this, fish);
      if (distance >= sight) continue;
      const grouped = fish.group.size > 1;
      if (next && grouped !== (next.size > 1)) {
        if (!grouped) continue;
      } else if (distance >= nearest) continue;
      nearest = distance;
      next = fish.group;
    }
    if (!next && this.group.size === 1) return;
    this.joinGroup(next);
  }

  flock(dx, dy) {
    const flock = FishTraits.flock(this, this.group, innerWidth, this.vx / (this.speed || 1), this.vy / (this.speed || 1));
    const scale = Math.min(1, 22 / (Math.hypot(dx, dy) || 1));
    const spacing = SmallFish.separation(this, innerWidth);
    if (spacing.peerHeading !== undefined) {
      this.crowded = this.avoidingFish = true;
      return [Math.cos(spacing.peerHeading) * this.traits.cruise, Math.sin(spacing.peerHeading) * this.traits.cruise];
    }
    this.crowded = spacing.pressure > 0.15;
    this.avoidingFish = spacing.pressure > 0;
    return [dx * scale + flock.x * this.traits.cruise + spacing.x * 70,
      dy * scale + flock.y * this.traits.cruise + spacing.y * 70];
  }

  chooseTarget(minX, maxX, minY, maxY) {
    let centerX = this.home * innerWidth;
    let centerY = (minY + maxY) / 2;
    let radius = 50;
    const group = this.group;
    const visible = [];
    const full = [];
    for (const { cluster, box, distance } of FishTraits.visibleHabitats(this)) {
      let occupied = 0;
      for (const other of Clownfish.groups) {
        if (other !== group && (other.habitat === cluster || other.destination === cluster)) occupied++;
      }
      if (occupied < cluster.groupCapacity) visible.push({ cluster, distance });
      else if (cluster.blocksFishMovement !== false && Math.abs(Depth.dz(this, cluster)) <= Depth.halfThickness(box) + 35) full.push(box);
    }
    const reefs = visible.filter(site => site.cluster.preferredHabitat);
    const candidates = reefs.length ? reefs : visible;
    if (!group.habitat && candidates.length) {
      const nearest = candidates.reduce((a, b) => a.distance <= b.distance ? a : b);
      group.habitat = nearest.cluster;
    }
    const here = visible.find(site => site.cluster === group.habitat);
    if (group.values().next().value === this && here && here.distance <= 32) {
      const options = candidates.filter(site => site !== here);
      if (options.length && Math.random() < FishTraits.reefSeeking.migrationChance) {
        group.destination = options[Math.floor(Math.random() * options.length)].cluster;
        const box = group.destination.box();
        group.goalX = (box.left + box.right) / 2 / Math.max(1, innerWidth);
        group.goalHeight = innerHeight - (box.top + box.height * 0.35);
        return;
      }
    }
    if (group.habitat) {
      const box = group.habitat.box();
      centerX = (box.left + box.right) / 2;
      centerY = box.top + box.height * 0.35;
      radius = box.width / 2 + 16;
    } else {
      // Roam in the nearest open stretch when all visible habitats are occupied.
      const gaps = [];
      let left = minX;
      for (const box of full.sort((a, b) => a.left - b.left)) {
        if (box.left - 35 > left) gaps.push([left, Math.min(maxX, box.left - 35)]);
        left = Math.max(left, box.right + 35);
      }
      if (left <= maxX) gaps.push([left, maxX]);
      if (gaps.length) {
        const open = gaps.map(([a, b]) => Math.max(a, Math.min(centerX, b)));
        const i = open.reduce((best, x, i) =>
          Math.abs(x - centerX) < Math.abs(open[best] - centerX) ? i : best, 0);
        minX = gaps[i][0];
        maxX = gaps[i][1];
      }
    }
    this.targetX = Math.max(minX, Math.min(maxX, centerX + (Math.random() * 2 - 1) * radius));
    this.targetY = Math.max(minY, Math.min(maxY, centerY + (Math.random() * 2 - 1) * 18));
  }

  step = (now, draw = true) => {
    const dt = Math.min(.12, (now - this.last) / 1000);
    this.last = now;
    Depth.advance(this, dt, this.group.destination ?? this.group.habitat);
    const minX = 0;
    const maxX = innerWidth - minX;
    const maxY = innerHeight - Math.min(10, innerHeight / 2);
    const minY = Math.min(maxY, Math.max(innerHeight * this.traits.minHeightFraction, innerHeight - this.traits.bottomBand));
    this.y = Math.max(minY, Math.min(maxY, this.y));

    this.spacingSuspended = FishTraits.spacingTrapped(this, innerWidth, minY, maxY);
    const frightened = now < this.dragFleeUntil;
    const escape = frightened ? [Math.cos(this.frightHeading), Math.sin(this.frightHeading)]
      : SmallFish.schoolEscape(this, innerWidth, now, minY, maxY);
    this.remaining -= dt;
    if (!escape && !this.group.destination && this.remaining <= 0) {
      this.resting = !this.resting;
      this.remaining = this.resting ? 0.25 + Math.random() * 0.65 : 0.9 + Math.random() * 1.1;
      if (!this.resting) {
        this.findGroup();
        if (this.group.size > 1 && this.group.values().next().value === this) Depth.tryChange(this);
        this.chooseTarget(minX, maxX, minY, maxY);
      }
    }
    const group = this.group;
    const migrating = Boolean(group.destination);
    if (migrating) {
      this.resting = false;
      this.targetX = Math.max(minX, Math.min(maxX, group.goalX * innerWidth));
      this.targetY = Math.max(minY, Math.min(maxY, innerHeight - group.goalHeight));
      if ([...group].every(fish => Math.hypot(wrappedDelta(fish.x - this.targetX), fish.y - this.targetY, Depth.dz(fish, group.destination)) < 38)) {
        group.habitat = group.destination;
        group.destination = null;
        for (const fish of group) fish.remaining = 0;
      }
    }
    // Give the click impulse priority over alignment and the habitat target.
    let [dx, dy] = this.flock(wrappedDelta(this.targetX - this.x), this.targetY - this.y);
    if (escape) {
      dx = escape[0] * this.traits.cruise;
      dy = escape[1] * this.traits.cruise;
    }
    if (this.spacingSuspended) [dx, dy] = [this.facing || 1, 0];
    if (!frightened && now < this.escapeUntil) [dx, dy] = [this.pushX, this.pushY];
    const drifting = !this.spacingSuspended && !escape && this.resting && !this.crowded && !(now < this.escapeUntil);
    if (drifting) {
      dx = this.vx;
      dy = this.vy;
      if ((dy < 0 && this.y <= minY) || (dy > 0 && this.y >= maxY)) dy = 0;
      if (Math.hypot(dx, dy) < 0.01) dx = this.facing;
    }
    const distance = Math.hypot(dx, dy);
    if (distance > 0) {
      const escaping = escape || this.avoidingFish || this.spacingSuspended;
      const heading = FishTraits.escapeHeading(this, Math.atan2(dy, dx), escaping, now);
      dx = distance * Math.cos(heading);
      dy = distance * Math.sin(heading);
    }
    const cruise = migrating || frightened ? this.traits.migrationSpeed : this.traits.cruise;
    const targetSpeed = this.spacingSuspended ? this.traits.migrationSpeed : drifting ? cruise * FishTraits.pauseSpeedRatio : Math.min(cruise, distance * 2.5);
    this.speed += (targetSpeed - this.speed) * (1 - Math.exp(-this.traits.speedResponse * dt));
    const fraction = distance > 0 ? this.speed * dt / distance : 0;
    const travel = this.spacingSuspended || drifting ? fraction : Math.min(1, fraction);
    this.vx = dt > 0 ? dx * travel / dt : 0;
    this.vy = dt > 0 ? dy * travel / dt : 0;
    SmallFish.applyPush(this, dt);
    this.x += dx * travel;
    this.y = Math.max(minY, Math.min(maxY, this.y + dy * travel));
    if (!this.resting && distance < 2) this.remaining = 0;
    if (Math.abs(dx) > 1 && this.speed > 1) this.facing = Math.sign(dx);
    if (this.speed > 1 && distance > 0) Depth.trackTurn(this, Math.atan2(dy, dx), dt);
    const tilt = distance > 1 ? 22 * dy / distance * this.speed / cruise : 0;
    this.pitch += (tilt - this.pitch) * (1 - Math.exp(-7 * dt));
    if (this.finPhase !== undefined) {
      this.finPhase += 2 * Math.PI * dt * Clownfish.emperorFinFrequency(this.speed / this.traits.cruise);
    }
    if (draw) drawFishPose(this);
    renderFishPosition(this, innerWidth);
  };
}
