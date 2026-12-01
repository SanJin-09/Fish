class Trevally extends Cornetfish {
  static speciesKey = 'trevally';
  static profile = { ...Cornetfish.profile, groupLimit: 10 };
  static cruise = 1.2 * FishTraits.sardine.cruise;
  static acceleration = 1.5 * FishTraits.sardine.acceleration;
  static population = [];
  static { SmallFish.populations.set(this, this.population); }
  static rows = [
    '              /\\/\\/\\  /^^/           /#',
    '      _.-##########--/##\\       _/##/',
    '   _/##::#::#::#::#::###\\     _/##/',
    ' /:::O:::)::::::::::::::##\\___/##/',
    '<__::::::):/^^^^^^>=======------##<',
    ' \\_====:)::\\^^^/============/   \\##\\',
    '   `--===================--/      \\##\\',
    '           \\//        \\//            \\#',
  ];

  finFrequency() { return Clownfish.emperorFinFrequency(this.speed / Trevally.cruise); }

  drawBody() {
    const phase = Math.random() * 2.2;
    const joint = 30;
    for (let section = 0; section <= 7; section++) {
      const tail = section === 7;
      const part = document.createElement('span');
      part.className = tail ? 'trevally-tail' : 'trevally-body-section';
      if (!tail) part.style.animationDelay = SmallFish.bodyWaveDelay(6 - section, phase);
      const start = Math.round(joint * section / 7);
      const end = tail ? Infinity : Math.round(joint * (section + 1) / 7);
      Trevally.rows.forEach((row, y) => {
        appendGlyphRuns(part, row.slice(start, end), ch => {
          if (ch === '=') return '#DFE2DD';
          if (y === 0 || '#O^<>'.includes(ch) || tail) return '#394650';
          return '#758792';
        });
        if (y < Trevally.rows.length - 1) part.append('\n');
      });
      this.body.append(part);
    }
  }

  chooseCourse() {
    if (this.group.size === 1) this.findSchool();
    const grouped = this.group.size > 1;
    const choice = Sardine.cruiseDecision(this.heading, grouped);
    this.decision = choice.interval;
    this.course = choice.heading ?? this.heading;
    if (choice.pause) this.pause = .5 + Math.random();
    if (grouped && this.group.values().next().value === this) Depth.tryChange(this);
  }

  cruiseCourse() {
    return this.schoolCourse(this.course);
  }

  static cruisingHeading(angle) { return angle; }
}
