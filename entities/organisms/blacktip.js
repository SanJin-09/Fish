class Blacktip {
  static speciesKey = 'blacktip';
  static profile = FishTraits.largeFish;
  static cruise = 2 * FishTraits.sardine.cruise;
  static acceleration = FishTraits.sardine.acceleration;
  static population = [];
  static maxPitch = 25 * Math.PI / 180;

  static cruisingHeading(angle) {
    // Half of voluntary headings stay horizontal, preserving left/right facing.
    if (Math.random() < .5) return Math.cos(angle) < 0 ? Math.PI : 0;
    return angle;
  }
  static { SmallFish.populations.set(this, this.population); }
  static rows = [
    '                    /##',
    '                  /+++|                     /##',
    '            ____/+++++|__          /#|  __/++#/',
    '     __:::::::::::::::::::::-----_/++|_/++++#/',
    '_.::o:::::|||||:::::::::::::::::::::::::::##/',
    '\\_==========\\+++++=====================/++#\\',
    '  ===========\\+++++      \\_#    \\#      \\++##',
    '               \\+++###',
  ];

  constructor(parent, decorations) {
    this.smallFishId = SmallFish.nextId++;
    this.decorations = decorations;
    this.body = document.createElement('pre');
    FishTraits.apply(this, this.constructor.speciesKey, this.constructor.profile, this.body);
    this.drawBody();
    this.tailPhase = Math.random() * 2 * Math.PI;
    this.el = mountSprite(this.body, parent);
    this.measureBody(innerWidth, innerHeight);
    this.course = Math.random() * 2 * Math.PI;
    this.cruiseHeading = this.constructor.cruisingHeading(this.course);
    this.heading = this.cruiseHeading;
    this.depthHeading = this.heading;
    this.pitch = 0;
    this.speed = 0;
    this.decision = 2;
    this.pause = 0;
    this.charge = 0;
    this.x = Math.random() * innerWidth;
    this.spawnTop = this.constructor.spawnTop ?? 0;
    const top = this.spawnTop * innerHeight;
    const margin = this.spawnTop ? this.body.offsetHeight / 2 : 0;
    this.y = top + margin + Math.random() * Math.max(0, innerHeight - top - 2 * margin);
    this.last = performance.now();
    Depth.set(this);
    this.constructor.population.push(this);
    this.step(this.last);
    FishWorld.add(this, innerWidth);
  }

  drawBody() {
    const baseStart = 33;
    const joint = 39;
    const trunk = document.createElement('span');
    const base = document.createElement('span');
    base.className = 'blacktip-tail-base';
    const tail = document.createElement('span');
    tail.className = 'blacktip-tail';
    this.body.style.setProperty('--tail-base-width', (joint - baseStart) + 'ch');
    Blacktip.drawGlyphs(trunk, Blacktip.rows.map(row => row.slice(0, baseStart)));
    Blacktip.drawGlyphs(base, Blacktip.rows.map(row => row.slice(baseStart, joint)));
    Blacktip.drawGlyphs(tail, Blacktip.rows.map(row => row.slice(joint)));
    this.body.append(trunk, base, tail);
  }

  static drawGlyphs(el, rows) {
    const colors = { '+': '#AE9478', '#': '#202327', o: '#202327', '=': '#FFFCF0' };
    for (const run of rows.join('\n').match(/([+#o=])\1*|[^+#o=]+/g)) {
      const part = document.createElement('span');
      part.textContent = run;
      if (colors[run[0]]) part.style.color = colors[run[0]];
      el.append(part);
    }
  }

  measureBody(width, height) {
    if (width === this.viewportWidth && height === this.viewportHeight) return;
    this.viewportWidth = width;
    this.viewportHeight = height;
    this.bodyLength = this.body.offsetWidth || this.bodyLength;
    FishTraits.sizeSchool(this, this.bodyLength);
    this.bodyHeight = this.body.offsetHeight;
  }

  footprint(pitch) {
    const cos = Math.cos(pitch), sin = Math.abs(Math.sin(pitch));
    const w = this.bodyLength / 2, h = this.bodyHeight / 2;
    return { w: w * cos + h * sin, h: w * sin + h * cos };
  }

  blocked(x, y, { w, h } = this.footprint(this.pitch), z = this.z) {
    return y < h || y > innerHeight - h ||
      this.decorations.some(item => {
        if (item.blocksFishMovement === false) return false;
        const b = item.box();
        if (Math.abs(z - Depth.zOf(item)) >= Depth.halfThickness(b) + this.bodyHeight * .25) return false;
        return Math.abs(wrappedDelta(x - (b.left + b.right) / 2)) < w + b.width / 2 && y + h > b.top && y - h < b.bottom;
      });
  }

  place() {
    const { w, h } = this.footprint(this.pitch);
    const y = this.spawnTop * innerHeight + h;
    if (this.y >= y && !this.blocked(this.x, this.y)) return true;
    // Every decoration rests on the floor. If a free column exists, it is
    // reachable along the top edge at the viewport or an obstacle boundary.
    const columns = [Math.max(w, Math.min(innerWidth - w, this.x)), w, innerWidth - w];
    for (const item of this.decorations) {
      if (item.blocksFishMovement === false) continue;
      const box = item.box();
      if (Math.abs(Depth.dz(this, item)) >= Depth.halfThickness(box) + this.bodyHeight * .25) continue;
      columns.push(box.left - w, box.right + w);
    }
    for (const x of columns) {
      if (!this.blocked(x, y)) { this.x = wrapX(x, innerWidth); this.y = y; return true; }
    }
    return false;
  }

  startCharge(group) {
    const members = new Set(group);
    const anchor = members.values().next().value;
    let x = 0, y = 0, z = 0, vx = 0, vy = 0;
    for (const fish of members) {
      x += wrappedDelta(fish.x - anchor.x);
      y += fish.y;
      z += Depth.zOf(fish);
      vx += Math.cos(fish.direction) * fish.speed;
      vy += Math.sin(fish.direction) * fish.speed;
    }
    // Lead the center by a quarter second, then run past it on a fixed course.
    const dx = wrappedDelta(anchor.x + (x + .25 * vx) / members.size - this.x);
    const dy = (y + .25 * vy) / members.size - this.y;
    const heading = Math.atan2(dy, dx);
    const dz = this.inSpotlight ? 0 : z / members.size - this.z;
    const distance = Math.hypot(dx, dy, dz);
    this.target = { members, startled: new Set(), centerSide: 1, heading,
      planar: distance ? Math.hypot(dx, dy) / distance : 1,
      vertical: distance ? dz / distance : 0, remaining: distance + 12 * U };
    this.charge = 1 + this.target.remaining * this.chargeStretch(this.target) / (3.6 * FishTraits.sardine.cruise);
  }

  chargeStretch(run) {
    // Scale distance along the whole charge ray, preserving its aim in simulation space.
    return Math.hypot(run.planar, run.vertical / Depth.unitsPerPixel);
  }

  scatterAhead() {
    const run = this.target;
    const fx = Math.cos(run.heading), fy = Math.sin(run.heading);
    const vx = fx * run.planar, vy = fy * run.planar, vz = run.vertical;
    for (const fish of run.members) {
      if (run.startled.has(fish)) continue;
      const dx = wrappedDelta(fish.x - this.x), dy = fish.y - this.y;
      const dz = Depth.dz(fish, this);
      const forward = dx * vx + dy * vy + dz * vz;
      if (forward < 0 || forward > 20 * U) continue;
      const ox = dx - forward * vx, oy = dy - forward * vy, oz = dz - forward * vz;
      const radial = Math.hypot(ox, oy, oz);
      if (radial > 8 * U) continue;
      if (radial > .001) fish.scatter(.35 * vx + ox / radial, .35 * vy + oy / radial, .35 * vz + oz / radial);
      else {
        fish.scatter(.35 * vx - run.centerSide * fy, .35 * vy + run.centerSide * fx, .35 * vz);
        run.centerSide *= -1;
      }
      run.startled.add(fish);
    }
  }

  turnAway(angle, now, fleeSeconds = 0) {
    this.course = this.cruiseHeading = this.heading = angle;
    this.decision = Math.max(3, fleeSeconds);
    if (fleeSeconds) this.charge = 0;
    this.target = null;
    this.pause = 0;
    this.render();
  }

  render(dt = 0, draw = true) {
    if (dt > 0 || this.heading !== this.depthHeading) Depth.trackTurn(this, this.heading, dt);
    if (draw) drawFishPose(this);
    renderFishPosition(this, innerWidth);
  }

  chooseCourse() {
    this.decision = 3 + Math.random() * 2;
    let closest, distance = 900;
    for (const fish of Sardine.school) {
      if (fish.group.size < 10) continue;
      const d = Depth.distance(this, fish);
      if (d < distance) { closest = fish; distance = d; }
    }
    if (closest && Math.random() < .2) {
      this.startCharge(closest.group);
    } else if (Math.random() < .06) this.pause = 5;
    else if (Math.random() < .12) this.course += (Math.random() - .5) * 1.6;
    this.cruiseHeading = this.constructor.cruisingHeading(this.course);
  }

  cruiseCourse() { return this.cruiseHeading; }

  cruiseSpeed() { return this.constructor.cruise * (this.target ? 1.8 : 1); }

  finFrequency() { return this.speed / (24 * U); }

  step = (now, draw = true) => {
    const dt = Math.min(.12, (now - this.last) / 1000);
    this.last = now;
    this.decision -= dt;
    this.pause -= dt;
    this.charge -= dt;
    if (!this.target && this.decision <= 0 && this.pause <= 0) {
      this.chooseCourse();
    }
    this.updateTerritory?.(now);
    this.heading = this.cruiseCourse();
    if (this.target && (this.charge <= 0 || this.target.remaining <= 0)) this.target = null;
    if (this.target) this.heading = this.target.heading;
    const frightened = now < this.frightUntil || now < this.dragFleeUntil;
    if (frightened) this.heading = this.frightHeading;
    else if (this.excursion) this.heading = this.excursionHeading();
    const chasing = !frightened && this.excursion?.chasing;
    const trapped = FishTraits.spacingTrapped(this, innerWidth, 0, innerHeight);
    const escape = trapped ? null : FishTraits.clearanceEscape(this);
    const evading = escape !== null;
    if (!chasing) this.heading = FishTraits.escapeHeading(this, escape ?? this.heading, evading, now);
    if (evading) {
      this.pause = 0;
      this.target = null;
    }
    const cruise = this.constructor.cruise;
    const goal = trapped ? cruise * 1.8 : this.pause > 0 ? cruise * FishTraits.pauseSpeedRatio : this.cruiseSpeed();
    const movementSpeed = chasing ? cruise * 2.4 : frightened || trapped ? cruise * 1.8
      : this.excursion ? cruise : goal;
    const accel = this.constructor.acceleration * dt;
    this.speed += Math.max(-accel, Math.min(accel, movementSpeed - this.speed));
    const hasRoom = this.place();
    this.el.style.visibility = hasRoom ? '' : 'hidden';
    if (!hasRoom) {
      return;
    }
    this.spawnTop = 0;
    const x = this.x, y = this.y;
    SmallFish.applyPush(this, dt);
    const run = this.inSpotlight ? null : this.target;
    const stride = dt * this.speed / (run ? this.chargeStretch(run) : 1);
    const travel = stride * (run?.planar ?? 1);
    const nx = this.x + travel * Math.cos(this.heading);
    const ny = this.y + travel * Math.sin(this.heading);
    if (!run) {
      const destination = frightened ? { z: this.frightZ } : this.excursion
        ? (this.excursion.chasing ? this.excursion.rival : this.excursion) : this.reef;
      Depth.advance(this, dt, destination);
    }
    const nz = this.z + stride * (run?.vertical ?? 0);
    this.x = x; this.y = y;
    if (!this.blocked(nx, ny, undefined, nz)) {
      if (run) Depth.place(this, nz);
      if (this.target) {
        this.scatterAhead();
        this.target.remaining -= stride;
      }
      this.repelAhead?.(dt);
      this.x = nx;
      this.y = ny;
    }
    else {
      this.target = null;
      this.escapeHeadingUntil = 0;
      const hitX = this.blocked(nx, y), hitY = this.blocked(x, ny);
      if (hitX || !hitY) this.heading = Math.PI - this.heading;
      if (hitY) this.heading = -this.heading;
      if (now < this.dragFleeUntil) this.frightHeading = this.heading;
      this.course = this.heading;
      this.cruiseHeading = this.constructor.cruisingHeading(this.course);
      this.pushX = this.pushY = 0;
    }
    // The ASCII shark faces left, so raising its nose takes a positive rotation.
    const targetPitch = -Blacktip.maxPitch * Math.sin(this.heading);
    const pitch = this.pitch + (targetPitch - this.pitch) * (1 - Math.exp(-6 * dt));
    if (!this.blocked(this.x, this.y, this.footprint(pitch))) this.pitch = pitch;
    // Integrate speed so a sprint changes the cadence without restarting a beat.
    this.tailPhase = (this.tailPhase + 2 * Math.PI * this.finFrequency() * dt) % (2 * Math.PI);
    this.render(dt, draw);
  };

  static clear() {
    for (const fish of this.population) { FishWorld.remove(fish); fish.el.remove(); }
    this.population.length = 0;
  }
}
