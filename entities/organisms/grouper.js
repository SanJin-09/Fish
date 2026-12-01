class Grouper extends Blacktip {
  static spawnTop = .5;
  static speciesKey = 'grouper';
  static profile = { ...FishTraits.mediumFish, tags: [...FishTraits.mediumFish.tags, 'reef-hovering'], sight: 15 * U };
  static cruise = .6 * FishTraits.sardine.cruise;
  static population = [];
  static { SmallFish.populations.set(this, this.population); }
  static rows = [
    '           /\\/\\/\\/\\/\\',
    '        _/##::###::##://///\\',
    '    .-##::###::##::###::###\\   /##\\',
    ' /:O:..##:):::##::##:::####\\_/##::|',
    '_  \\_.:..:)##::/^^^^\\::##::##::####|',
    '\\_\\...:::):::\\/////|##::###::#::##|',
    '    \\__.../____\\///_::_____/  \\###/',
    '           \\///\\      \\/////',
  ];

  drawBody() {
    for (const [start, end] of [[0, 29], [29, Infinity]]) {
      const section = document.createElement('span');
      if (start) section.className = 'grouper-fin';
      Grouper.rows.forEach((row, y) => {
        appendGlyphRuns(section, row.slice(start, end), (char, i) => {
          if ('O.'.includes(char) || (y >= 4 && '_)'.includes(char))) return '#d3bf92';
          if (char === '#' || ('/\\^'.includes(char) && (start + i) % 2)) return '#756048';
        });
        if (y < Grouper.rows.length - 1) section.append('\n');
      });
      this.body.append(section);
    }
  }

  static cruisingHeading(angle) { return angle; }
  finFrequency() { return .7 + .5 * this.speed / Grouper.cruise; }

  chooseCourse() {
    this.decision = 3 + Math.random() * 2;
    if (!this.decorations.includes(this.reef)) this.reef = null;
    const visible = [];
    for (const reef of this.decorations) {
      if (!reef.supportsReefHovering || reef === this.reef) continue;
      const b = reef.box();
      const dx = Math.max(0, Math.abs(wrappedDelta(this.x - (b.left + b.right) / 2)) - b.width / 2);
      const distance = Math.hypot(dx, Math.max(b.top - this.y, 0, this.y - b.bottom));
      if (distance <= this.traits.sight) visible.push({ reef, distance });
    }
    if (visible.length && (!this.reef || Math.random() < .08)) {
      this.migrating = !!this.reef;
      this.reef = visible.sort((a,b) => a.distance - b.distance)[0].reef;
    }
    if (Math.random() < .08) this.course = Math.PI - this.course;
    if (this.hoverHeight === undefined || Math.random() < .5) this.hoverHeight = Math.random();
    this.cruiseHeading = this.course;
  }

  cruiseCourse() {
    if (!this.reef || !this.decorations.includes(this.reef)) {
      const slope = ((this.hoverHeight ?? .5) - .5) * 1.1;
      return Math.atan2(slope, Math.cos(this.course) < 0 ? -1 : 1);
    }
    const b = this.reef.box();
    const dx = wrappedDelta((b.left + b.right) / 2 - this.x);
    const h = this.footprint(this.pitch).h;
    const y = Math.max(h, b.top - h - 2 - (this.hoverHeight ?? .5) * Math.max(0, 16 * U - 2 * h - 2));
    const dy = y - this.y;
    if (Math.abs(dx) < b.width && Math.abs(dy) < U) this.migrating = false;
    if (Math.abs(dx) >= b.width - U) this.course = dx < 0 ? Math.PI : 0;
    return Math.atan2(dy, (Math.cos(this.course) < 0 ? -1 : 1) * 2 * U);
  }

  cruiseSpeed() { return Grouper.cruise * (this.reef && this.migrating ? 1.8 : 1); }

  updateTerritory(now) {
    if (this.excursion) {
      const trip = this.excursion;
      if (now >= trip.until) trip.chasing = false;
      if (!trip.chasing && Math.hypot(wrappedDelta(trip.x - this.x), trip.y - this.y) < .5 * U) this.excursion = null;
      return;
    }
    if (now < this.challengeUntil || now < this.frightUntil) return;
    for (const other of FishWorld.near(this.x, this.y, 7 * U, this.depth)) {
      if (other === this || other.depth !== this.depth || !other.traits.tags.includes('medium-fish')) continue;
      if (Math.hypot(wrappedDelta(other.x - this.x), other.y - this.y) > 7 * U) continue;
      const peer = other instanceof Grouper;
      if (peer && (now < other.challengeUntil || other.excursion)) continue;
      const attacker = peer && Math.random() < .5 ? other : this;
      const runner = attacker === this ? other : this;
      attacker.challengeUntil = now + 20000;
      if (peer) runner.challengeUntil = attacker.challengeUntil;
      attacker.excursion = { x: attacker.x, y: attacker.y, rival: runner, chasing: true, until: now + 900 };
      runner.frightHeading = Math.atan2(runner.y - attacker.y, wrappedDelta(runner.x - attacker.x));
      runner.frightUntil = now + 1200;
      return;
    }
  }

  excursionHeading() {
    const trip = this.excursion, point = trip.chasing ? trip.rival : trip;
    return Math.atan2(point.y - this.y, wrappedDelta(point.x - this.x));
  }
}
