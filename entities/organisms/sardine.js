class Sardine {
  static school = [];
  static usesSeparationGrid = true;
  static { SmallFish.populations.set(this, this.school); }
  static ticking = false;
  static last = 0;
  static edge = 72;
  static nextId = 0;
  static accumulator = 0;
  static fixedDt = 1 / 60;
  static phase = 0;
  static grid = new Map();
  static cellSize = 216;
  static columns = 1;
  static columnWidth = 1;
  static settings = {
    turnRate: 2.4,        // Radians per second.
    maxPitch: 35 * Math.PI / 180,
    cruiseAspect: 2,
    formationSpeedRatio: .10,
  };

  constructor(parent) {
    this.smallFishId = SmallFish.nextId++;
    this.id = Sardine.nextId++;
    const angle = this.id * 2.39996323; // Golden angle breaks symmetric spacing ties without RNG.
    this.openSide = Math.cos(angle);
    this.openDepth = Math.sin(angle);
    this.fleeTime = 0;
    this.regroupTime = 0;
    this.group = new Set([this]);
    const el = document.createElement('div');
    FishTraits.apply(this, 'sardine', FishTraits.sardine, el);
    SmallFish.drawBody(el, '><(((o>');
    const pad = 28;
    this.x = Math.random() * window.innerWidth;
    this.y = pad + Math.random() * Math.max(1, window.innerHeight - pad * 2);
    this.direction = Math.random() * Math.PI * 2;
    this.pitch = Sardine.settings.maxPitch * Math.sin(this.direction);
    this.speed = 0;
    this.sprintLeft = 0;
    this.state = 'swim';
    this.pauseUntil = 0;
    this.nextDecision = performance.now() + (2 + Math.random() * 3) * 1000;
    this.el = mountSprite(el, parent);
    Depth.set(this);
    this.depthHeading = this.direction;
    this.bodyLength = el.offsetWidth || 34;
    FishTraits.sizeSchool(this, this.bodyLength);
    this.bodyHeight = el.offsetHeight || 8;
    this.wander = this.direction;
    this.wanderTarget = this.direction;
    this.cruise = this.traits.cruise;
    this.targetSpeed = this.cruise;
    this.sprintSpeed = this.cruise;
    this.render();
    Sardine.school.push(this);
    FishWorld.add(this, window.innerWidth);
    if (!Sardine.ticking) {
      Sardine.ticking = true;
      Sardine.last = performance.now();
      Sardine.accumulator = 0;
    }
  }

  scatter(dx, dy, dz = 0, duration = .8 + Math.random() * .4) {
    const oldGroup = this.group;
    oldGroup.delete(this);
    if (oldGroup.mergeLeader === this) delete oldGroup.mergeLeader;
    this.group = new Set([this]);
    this.fleeTime = duration;
    this.regroupTime = Math.max(2, duration);
    this.fleeX = dx;
    this.fleeY = dy;
    this.fleeZ = this.z + dz * this.cruise * this.fleeTime;
    this.state = 'swim';
    this.pauseUntil = this.sprintLeft = 0;
  }

  turnAway(angle) {
    this.direction = this.wander = this.wanderTarget = angle;
    this.pitch = Sardine.settings.maxPitch * Math.sin(angle);
    this.render();
  }

  render(width = window.innerWidth, height = window.innerHeight) {
    if (!this.art) {
      this.el.style.setProperty('--facing', Math.cos(this.direction) < 0 ? '-1' : '1');
      this.el.style.setProperty('--pitch', this.pitch + 'rad');
    }
    renderFishPosition(this, width, height);
  }

  bounds(width = window.innerWidth, height = window.innerHeight) {
    const tiltHeight = this.bodyLength * Math.sin(Sardine.settings.maxPitch);
    const padY = Math.min(8 + (this.bodyHeight + tiltHeight) / 2, height / 2);
    return { width, minY: padY, maxY: height - padY };
  }

  // Snapshot all fish before steering so update order cannot bias the school.
  sample(width = window.innerWidth) {
    this.seenX = wrapX(this.x, width);
    this.seenY = this.y;
    this.seenZ = Depth.zOf(this);
    this.seenDirection = this.direction;
    this.seenSpeed = this.speed;
    this.seenVX = Math.cos(this.direction);
    this.seenVY = Math.sin(this.direction);
  }

  static angleDelta(target, current) {
    return Math.atan2(Math.sin(target - current), Math.cos(target - current));
  }

  steerToward(target, dt, rate) {
    const diff = Sardine.angleDelta(target, this.direction);
    const turn = diff * (1 - Math.exp(-5 * dt));
    this.direction += Math.max(-rate * dt, Math.min(rate * dt, turn));
    this.direction = Sardine.angleDelta(this.direction, 0);
  }

  static buildGrid(school, width = window.innerWidth, updateGroups = true) {
    Sardine.grid.clear();
    Sardine.cellSize = school.reduce((max, fish) => Math.max(max, fish.schooling.perception), 1);
    // Equal-width columns keep the cells on either side of the seam adjacent.
    Sardine.columns = Math.max(1, Math.floor(width / Sardine.cellSize));
    Sardine.columnWidth = Math.max(1, width / Sardine.columns);
    for (const fish of school) {
      const key = Math.floor(fish.seenX / Sardine.columnWidth) + ',' + Math.floor(fish.seenY / Sardine.cellSize);
      if (!Sardine.grid.has(key)) Sardine.grid.set(key, []);
      Sardine.grid.get(key).push(fish);
    }
    if (updateGroups) {
      Sardine.updateGroups(school, width);
      for (const group of new Set(school.map(fish => fish.group))) {
        group.formation = group.size >= 3 ? Sardine.measureFormation(group, width) : null;
      }
    }
  }

  *neighbors() {
    const cx = Math.floor(this.seenX / Sardine.columnWidth);
    const cy = Math.floor(this.seenY / Sardine.cellSize);
    const columns = Sardine.columns;
    for (let y = cy - 1; y <= cy + 1; y++) {
      for (let i = 0; i < Math.min(3, columns); i++) {
        const x = wrapX(cx - 1 + i, columns);
        const cell = Sardine.grid.get(x + ',' + y);
        if (cell) yield* cell;
      }
    }
  }

  distanceTo(other, width) {
    const dx = Math.abs(this.seenX - other.seenX);
    return Math.hypot(Math.min(dx, width - dx), this.seenY - other.seenY, this.seenZ - other.seenZ);
  }

  static updateGroups(school, width) {
    // Preserve membership across frames, splitting only when visual contact is lost.
    for (const group of new Set(school.map(fish => fish.group))) {
      if (group.size < 2) continue;
      const remaining = new Set(group);
      while (remaining.size) {
        const first = remaining.values().next().value;
        const connected = new Set([first]);
        remaining.delete(first);
        for (const member of connected) {
          for (const other of remaining) {
            if (member.distanceTo(other, width) > member.schooling.perception) continue;
            remaining.delete(other);
            connected.add(other);
          }
        }
        if (connected.size !== group.size) {
          for (const member of connected) member.group = connected;
        }
      }
    }

    for (const fish of school) {
      if (fish.group.size > 1 || fish.regroupTime > 0) continue;
      const sight = fish.schooling.perception;
      let closest, distance = Infinity;
      for (const other of fish.neighbors()) {
        if (other === fish || other.regroupTime > 0 || !FishTraits.canJoin(fish, other)) continue;
        // When two solo fish meet, the newer fish joins the older one.
        if (other.group.size === 1 && other.id > fish.id) continue;
        const d = fish.distanceTo(other, width);
        if (d > sight) continue;
        const grouped = other.group.size > 1;
        if (closest && grouped !== (closest.group.size > 1)) {
          if (!grouped) continue;
        } else if (d >= distance) continue;
        closest = other;
        distance = d;
      }
      if (closest) FishTraits.join(fish, closest);
    }
  }

  isSchoolLeader(width) {
    return this.schoolLeader(width) === this;
  }

  schoolLeader(width) {
    return FishTraits.schoolLeader(this.group, width);
  }

  static schoolFrame(group, width) {
    const members = [...group].sort((a, b) => a.seenX - b.seenX);
    // Cut the periodic axis at the widest empty gap for both leadership and shape.
    let start = members[0].seenX;
    let gap = start + width - members.at(-1).seenX;
    let vx = 0, vy = 0;
    for (let i = 0; i < members.length; i++) {
      const fish = members[i];
      vx += fish.seenVX * fish.seenSpeed;
      vy += fish.seenVY * fish.seenSpeed;
      if (i && fish.seenX - members[i - 1].seenX > gap) {
        gap = fish.seenX - members[i - 1].seenX;
        start = fish.seenX;
      }
    }
    return { members, start, vx, vy };
  }

  selectSchoolLeader(width) {
    const { members, start, vx, vy } = Sardine.schoolFrame(this.group, width);
    if (Math.hypot(vx, vy) < 1e-6) return null;
    let leader, front = -Infinity;
    for (const fish of members) {
      const projection = wrapX(fish.seenX - start, width) * vx + fish.seenY * vy;
      if (projection > front || (projection === front && fish.id < leader.id)) {
        leader = fish;
        front = projection;
      }
    }
    return leader;
  }

  flock(others, width = window.innerWidth) {
    return FishTraits.flock(this, others, width);
  }

  static measureFormation(group, width) {
    const { members, start, vx, vy } = Sardine.schoolFrame(group, width);
    const magnitude = Math.hypot(vx, vy);
    if (magnitude < 1e-6) return null;
    const fx = vx / magnitude, fy = vy / magnitude, count = members.length;
    let cx = 0, cy = 0, cz = 0, speed = 0;
    for (const fish of members) {
      cx += wrapX(fish.seenX - start, width);
      cy += fish.seenY;
      cz += fish.seenZ;
      speed += fish.seenSpeed;
    }
    cx = wrapX(start + cx / count, width);
    cy /= count;
    cz /= count;
    let length2 = 0, breadth2 = 0;
    for (const fish of members) {
      const dx = wrappedDelta(fish.seenX - cx, width), dy = fish.seenY - cy;
      length2 += (dx * fx + dy * fy) ** 2;
      breadth2 += (dy * fx - dx * fy) ** 2;
    }
    const length = Math.sqrt(length2 / count);
    const breadth = Math.max(members[0].bodyLength * .65, Math.sqrt(breadth2 / count));
    const stretch = Math.min(1, Math.max(0, length / breadth - Sardine.settings.cruiseAspect));
    const coherence = Math.min(1, magnitude / speed);
    const radius = members[0].schooling.separation * Math.cbrt(count) * .65;
    return { cx, cy, cz, fx, fy, length, radius, coherence, stretch: stretch * coherence };
  }

  adjustSchoolFormation(steering, neighbors, width) {
    const frame = this.group.formation;
    if (!frame || !neighbors.length || this.fleeTime > 0 || this.group.threat || this.spacingSuspended) return;
    const { cx, cy, cz, fx, fy, length, stretch } = frame;
    const dxCenter = wrappedDelta(this.seenX - cx, width), dyCenter = this.seenY - cy;
    const along = dxCenter * fx + dyCenter * fy;
    const limit = value => Math.max(-1, Math.min(1, value));
    steering.pace = -limit(along / Math.max(this.bodyLength, length)) * stretch * Sardine.settings.formationSpeedRatio;
    // During a merge each half may see only its former neighbors. Ease the
    // outer flanks inward while leaving the interior free to rearrange.
    const flank = dyCenter * fx - dxCenter * fy;
    const { radius, coherence } = frame;
    const inward = Math.sign(flank) * Math.max(0, Math.min(1, Math.abs(flank) / radius - .8));
    steering.x += fy * inward;
    steering.y -= fx * inward;
    const headingAgreement = this.seenVX * fx + this.seenVY * fy;
    const regroup = coherence * Math.max(0, 1 - headingAgreement) * Math.min(1, Math.hypot(along, flank) / radius);
    steering.x += fx * regroup * 2;
    steering.y += fy * regroup * 2;

    // Sample open water to either side of the fish and in depth. A stable
    // individual bias breaks ties when a perfectly straight file has no free-side cue.
    const reach = 2.5 * this.bodyLength;
    let side = 0, depth = 0, blocked = 0;
    for (const { other, dx, dy, dist } of neighbors) {
      const proximity = Math.max(0, 1 - dist / reach);
      if (!proximity) continue;
      const forward = dx * this.seenVX + dy * this.seenVY;
      const lateral = dy * this.seenVX - dx * this.seenVY;
      side -= proximity * limit(lateral / this.bodyLength);
      depth += proximity * limit((this.seenZ - other.seenZ) / this.bodyLength);
      if (forward > 0) blocked = Math.max(blocked, proximity);
    }
    const turn = stretch * blocked * limit(side + .55 * this.openSide);
    steering.x -= this.seenVY * turn;
    steering.y += this.seenVX * turn;
    if (this.schoolZ !== undefined) {
      // Retain depth inside the neighborhood band. Its group reference keeps
      // a chain of overlapping local neighborhoods from drifting apart.
      const band = .45 * this.bodyLength;
      const center = .4 * this.schoolZ + .6 * cz;
      const held = center + band * limit((this.seenZ - center) / band);
      this.schoolZ = held + .18 * this.bodyLength * limit(depth + blocked * .65 * this.openDepth);
    }
  }

  wallForce(box) {
    const margin = Math.max(1, Math.min(Math.max(Sardine.edge, 8.5 * U),
      (box.maxY - box.minY) / 3));
    // Look ahead so the fish starts its arc before reaching the wall.
    const look = Math.max(this.speed, this.cruise) * 0.65;
    const py = this.y + this.seenVY * look;
    const force = distance => Math.max(0, Math.min(2, 1 - distance / margin)) ** 2;
    const y = force(py - box.minY) - force(box.maxY - py);
    return { y, urgency: Math.min(1, Math.abs(y)) };
  }

  static cruiseDecision(direction, grouped) {
    const interval = 2 + Math.random() * 3;
    if (Math.random() < .45) {
      const sign = Math.random() < .5 ? -1 : 1;
      return { interval, heading: direction + sign * (.3 + Math.random() * .6) };
    }
    return { interval, pause: !grouped && Math.random() < .12 };
  }

  decide(now, grouped = false) {
    const choice = Sardine.cruiseDecision(this.direction, grouped);
    this.nextDecision = now + choice.interval * 1000;
    if (choice.heading !== undefined) {
      this.wanderTarget = choice.heading;
      return 'turn';
    }
    if (choice.pause) {
      this.state = 'pause';
      this.pauseUntil = 0;
      this.sprintLeft = 0;
      return 'pause';
    }
    if (!grouped && this.sprintLeft <= 0 && Math.random() < 0.18) {
      this.sprintLeft = (7.48 + Math.random() * 6.12) * U;
      this.sprintSpeed = this.cruise * (1.7 + Math.random() * 0.5);
    }
    return 'swim';
  }

  approach(dt) {
    const diff = this.targetSpeed - this.speed;
    const rate = diff > 0 ? this.traits.acceleration : this.traits.braking;
    this.speed += Math.max(-rate * dt, Math.min(rate * dt, diff));
  }

  move(dt, box) {
    Depth.advance(this, dt, this.fleeTime > 0 ? { z: this.fleeZ } : undefined);
    SmallFish.applyPush(this, dt);
    const step = this.speed * dt;
    this.x += Math.cos(this.direction) * step;
    this.y += Math.sin(this.direction) * step;
    if (this.sprintLeft > 0) this.sprintLeft = Math.max(0, this.sprintLeft - step);
    if (this.y < box.minY || this.y > box.maxY) {
      this.y = Math.min(box.maxY, Math.max(box.minY, this.y));
      const outward = this.y <= box.minY ? -1 : 1;
      if (Math.sin(this.direction) * outward > 0) {
        this.direction = Math.atan2(-outward * Math.abs(Math.sin(this.direction)), Math.cos(this.direction));
      }
    }
  }

  update(dt, now, others, box = this.bounds()) {
    this.fleeTime = this.dragFleeUntil ? Math.max(0,(this.dragFleeUntil-now)/1000) : Math.max(0, this.fleeTime - dt);
    if (this.dragFleeUntil && !this.fleeTime) this.dragFleeUntil = 0;
    this.regroupTime = Math.max(0, this.regroupTime - dt);
    const fleeing = this.fleeTime > 0;
    if (!this.senses || this.id % 4 === Sardine.phase) {
      this.spacingSuspended = FishTraits.spacingTrapped(this, box.width, box.minY, box.maxY);
      const escape = SmallFish.schoolEscape(this, box.width, now, box.minY, box.maxY);
      this.senses = {
        flock: this.flock(others, box.width),
        spacing: SmallFish.separation(this, box.width),
        escape,
      };
    }
    const { flock, spacing, escape } = this.senses;
    const wall = this.wallForce(box);
    const grouped = !!escape || flock.count > 0 || flock.pressure > 0;
    if (this.spacingSuspended || grouped || spacing.pressure > 0 || wall.urgency > 0.05) {
      this.state = 'swim';
      this.pauseUntil = 0;
      this.sprintLeft = 0;
    }
    if (!fleeing && now >= this.nextDecision && this.state !== 'pause') {
      if (this.isSchoolLeader(box.width)) Depth.tryChange(this);
      this.decide(now, grouped);
    }
    this.wander += Sardine.angleDelta(this.wanderTarget, this.wander) * (1 - Math.exp(-dt));
    const wanderWeight = grouped ? 0.08 : 0.65;
    const socialWeight = 1 - wall.urgency * 0.7;
    const sx = fleeing ? this.fleeX + flock.pressure * flock.x : escape ? escape[0] : spacing.x * 6 + flock.x * socialWeight + Math.cos(this.wander) * wanderWeight;
    const sy = fleeing ? this.fleeY + flock.pressure * flock.y + wall.y : escape ? escape[1] : spacing.y * 6 + flock.y * socialWeight + wall.y * 4 + Math.sin(this.wander) * wanderWeight;
    if (sx * sx + sy * sy > 1e-8) {
      const escaping = fleeing || escape || this.spacingSuspended || spacing.pressure > 0 || flock.pressure > 0;
      const heading = FishTraits.escapeHeading(this, Math.atan2(sy, sx), escaping, now);
      this.steerToward(heading, dt, fleeing ? 7 : Sardine.settings.turnRate + wall.urgency * 1.4);
    }
    const matched = Math.max(this.cruise * 0.75, Math.min(this.cruise * 1.15,
      this.cruise * 0.65 + flock.speed * 0.35));
    this.targetSpeed = fleeing || this.spacingSuspended ? 1.8 * this.cruise : this.state === 'pause' ? this.cruise * FishTraits.pauseSpeedRatio
      : (this.sprintLeft > 0 ? this.sprintSpeed : matched * (1 + (escape ? 0 : flock.pace ?? 0) * socialWeight))
        * (1 - flock.ahead * 0.65) * (1 - wall.urgency * 0.35);
    this.approach(dt);
    if (this.state === 'pause' && this.speed <= this.targetSpeed && !this.pauseUntil) {
      this.pauseUntil = now + (0.5 + Math.random() * 1.5) * 1000;
    }
    if (this.state === 'pause' && this.pauseUntil && now >= this.pauseUntil) {
      this.state = 'swim';
      this.pauseUntil = 0;
      this.targetSpeed = this.cruise;
    }
    this.move(dt, box);
    if (this.speed > 1) Depth.trackTurn(this, this.direction, dt);
    const targetPitch = Sardine.settings.maxPitch * Math.sin(this.direction);
    this.pitch += (targetPitch - this.pitch) * (1 - Math.exp(-8 * dt));
    // Finish crossings during the fixed step, even if several steps share a frame.
    if (this.x < 0 || this.x >= box.width) this.render(box.width, box.height);
    FishWorld.index(this);
  }

  static clear() {
    for (const fish of Sardine.school) { FishWorld.remove(fish); fish.el.remove(); }
    Sardine.ticking = false;
    Sardine.school.length = 0;
    Sardine.grid.clear();
    Sardine.accumulator = 0;
  }

  static step(now) {
    // Fixed simulation steps keep behavior consistent at 30/60/120 Hz.
    // Cap catch-up after backgrounding to avoid a burst of work or a jump.
    Sardine.accumulator += Math.max(0, Math.min(0.1, (now - Sardine.last) / 1000));
    Sardine.last = now;
    const school = Sardine.school;
    FishWorld.resize(window.innerWidth);
    const width = window.innerWidth, height = window.innerHeight;
    while (Sardine.accumulator + 1e-9 >= Sardine.fixedDt) {
      Sardine.accumulator = Math.max(0, Sardine.accumulator - Sardine.fixedDt);
      for (const fish of school) fish.sample(width);
      Sardine.phase = (Sardine.phase + 1) % 4;
      Sardine.buildGrid(school, width, Sardine.phase === 0);
      const simulationTime = now - Sardine.accumulator * 1000;
      for (const fish of school) {
        if (fish === FishWorld.heldFish) continue;
        fish.update(Sardine.fixedDt, simulationTime, fish.neighbors(), fish.bounds(width, height));
      }
    }
    for (const fish of school) fish.render(width, height);
    Sardine.ticking = school.length > 0;
  }
}
