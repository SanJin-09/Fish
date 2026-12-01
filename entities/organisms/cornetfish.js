class Cornetfish extends Blacktip {
  static speciesKey = 'cornetfish';
  static profile = { ...FishTraits.mediumFish, tags: [...FishTraits.mediumFish.tags, 'schooling'], groupLimit: 4 };
  static cruise = 1.4 * FishTraits.sardine.cruise;
  static acceleration = 3 * U;
  static population = [];
  static { SmallFish.populations.set(this, this.population); }
  static rows = [
    '                                                                        _///\\_           _/|',
    '_______________..-/O:::)---------------------------------------------------------------/|/',
    ' -----------------\\___:))==:===:===:===:===:===:===:===:===:===:===:===:===:===:=------\\|\\',
    '                           \\_/                                          \\||/            \\__\\',
  ];

  drawBody() {
    const columns = Math.max(...Cornetfish.rows.map(row => row.length));
    let start = 0, precedingStretch = 0;
    for (let segment = 0; segment <= 4; segment++) {
      const end = Math.round(columns * (.5 + segment / 8));
      const art = document.createElement('span');
      this.drawColumns(art, start, end);
      if (segment) {
        const amplitude = segment / 4;
        art.className = 'cornet-tail-section';
        art.style.setProperty('--amplitude', amplitude);
        art.style.setProperty('--joint-shift', precedingStretch + 'ch');
        precedingStretch += (end - start) * .38 * amplitude;
      }
      this.body.append(art);
      start = end;
    }
  }

  drawColumns(art, start, end) {
    Cornetfish.rows.forEach((row, y) => {
      let run, previous;
      for (let x = start; x < Math.min(row.length, end); x++) {
        const char = row[x];
        let color = '#E5E1D7';
        if (y === 1 && x < row.indexOf('/|/')) color = ':)'.includes(char) ? '#598EA5' : '#204F4A';
        if (y === 2 && x > 18 && x < row.lastIndexOf('\\|') && char !== ':') color = '#598EA5';
        if (color !== previous) {
          run = document.createElement('span');
          run.style.color = color;
          art.append(run);
          previous = color;
        }
        run.textContent += char;
      }
      if (y < Cornetfish.rows.length - 1) art.append('\n');
    });
  }

  finFrequency() { return .5 * Sunfish.finFrequencyAt(this.speed / Cornetfish.cruise); }

  constructor(parent, decorations) {
    super(parent, decorations);
    this.group = new Set([this]);
    this.findSchool();
  }

  findSchool() {
    let nearest, distance = this.schooling.perception;
    for (const fish of this.constructor.population) {
      if (fish.group === this.group || !FishTraits.canJoin(this, fish)) continue;
      const d = Math.hypot(wrappedDelta(fish.x - this.x), fish.y - this.y);
      if (d < distance) { nearest = fish; distance = d; }
    }
    if (nearest) FishTraits.join(this, nearest);
  }

  chooseCourse() {
    this.decision = 3 + Math.random() * 2;
    if (this.group.size === 1) this.findSchool();
    if (Math.random() < .25) this.pause = 1 + Math.random() * 2;
    else {
      if (Math.random() < .08) this.course = Math.PI - this.course;
      if (Math.random() < .5) this.cruiseHeight = .72 + .25 * Math.random();
    }
    if (this.group.size > 1 && this.group.values().next().value === this) Depth.tryChange(this);
  }

  cruiseCourse() {
    const direction = Math.cos(this.course);
    const targetY = innerHeight * (this.cruiseHeight ?? .85);
    const slope = Math.max(-.6, Math.min(.6, (targetY - this.y) / (10 * U)));
    return this.schoolCourse(Math.atan2(slope, direction < 0 ? -1 : 1));
  }

  schoolCourse(course) {
    if (!this.group || this.group.size < 2) return course;
    const flock = FishTraits.flock(this, this.group, innerWidth, Math.cos(course), Math.sin(course));
    return Math.atan2(flock.y, flock.x);
  }
}
