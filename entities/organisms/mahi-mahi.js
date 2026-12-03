class MahiMahi extends Blacktip {
  static speciesKey = 'mahi-mahi';
  static profile = FishTraits.mediumFish;
  static population = [];
  static { SmallFish.populations.set(this, this.population); }

  static rows = [
    '       /____^^\\',
    '     .////////////^\\',
    '    /////////////////^^^\\',
    '  /##++++++++++++++++///////////           /^^/',
    ' /++.:++:+++++.+:+++++:+:+++++++###/    /==/\\',
    '<:O:.:+:::+:::/^^^^\\::.:+::.:+:::+::+===>/\\',
    '\\_==.==.:=\\#####/.===.====.===.=====/==<\\=',
    ' \\==.====.=====.====.====.====/////     \\==\\',
    '    \\____====_________/////               \\==\\',
    '          \\==\\         \\                    \\=\\',
    '             \\>',
  ];

  static color(row, x, ch) {
    if (row < 3 || '.O#'.includes(ch) || (row === 3 && x >= 21 && x < 32)
        || (row === 4 && x >= 31 && x < 36) || (row === 5 && x >= 14 && x <= 17)) return '#2169B8';
    if (row === 3 && x >= 44 || row === 4 && x >= 41 || row === 5 && x >= 37) return '#E7CB36';
    if (row < 6 || row === 6 && [10, 16, 37].includes(x)
        || row === 7 && x >= 30 && x < 35 || row >= 8 && x >= 22 && x < 28) return '#82B94B';
    return '#E7CB36';
  }

  drawBody() {
    this.body.style.setProperty('--tail-base-width', '6ch');
    for (const [start, end, name] of [[0, 31, ''], [31, 37, 'blacktip-tail-base'], [37, 48, 'blacktip-tail']]) {
      const section = document.createElement('span');
      section.className = name;
      MahiMahi.rows.forEach((row, y) => {
        let run;
        let previous;
        for (let x = start; x < Math.min(end, row.length); x++) {
          const color = MahiMahi.color(y, x, row[x]);
          if (color !== previous) {
            run = document.createElement('span');
            run.style.color = color;
            section.append(run);
            previous = color;
          }
          run.textContent += row[x];
        }
        if (y < MahiMahi.rows.length - 1) section.append('\n');
      });
      this.body.append(section);
    }
  }

  static cruisingHeading(angle) { return angle; }

  chooseCourse() {
    this.decision = 3 + Math.random() * 2;
    if (Math.random() < .05) {
      this.charge = 3;
      this.burstStartSpeed = this.speed;
    } else if (Math.random() < .25) this.pause = 1 + Math.random() * 2;
    else {
      if (Math.random() < .08) this.course = Math.PI - this.course;
      if (Math.random() < .5) this.cruiseHeight = .05 + .22 * Math.random();
    }
    this.cruiseHeading = this.course;
  }

  cruiseCourse() {
    const desiredY = Math.max(this.bodyHeight / 2, innerHeight * (this.cruiseHeight ?? .15));
    const slope = Math.max(-.55, Math.min(.55, (desiredY - this.y) / Math.max(innerHeight * .25, 1)));
    return Math.atan2(slope, Math.cos(this.course) < 0 ? -1 : 1);
  }

  cruiseSpeed() {
    return this.charge > 0 ? this.burstStartSpeed + (3 - this.charge) * .55 * MahiMahi.cruise : MahiMahi.cruise;
  }

  finFrequency() { return 1.8 + this.speed / (12 * U); }

  repelAhead(dt) {
    if (this.charge <= 0) return;
    const fx = Math.cos(this.heading), fy = Math.sin(this.heading);
    const reach = Math.hypot(this.bodyLength / 2 + 4 * U, 4 * U);
    for (const fish of FishWorld.around(this, reach)) {
      if (!fish.traits.tags.includes('small-fish')) continue;
      const dx = wrappedDelta(fish.x - this.x), dy = fish.y - this.y;
      const forward = dx * fx + dy * fy, lateral = dy * fx - dx * fy;
      const dz = Depth.dz(fish, this), radial = Math.hypot(lateral, dz);
      if (forward <= 0 || forward > this.bodyLength / 2 + 4 * U || radial > 4 * U) continue;
      const side = radial ? lateral / radial : (fish.smallFishId % 2 ? 1 : -1);
      if (radial) fish.pushZ = (fish.pushZ || 0) + dz / radial * 1200 * dt;
      fish.pushX = (fish.pushX || 0) + (.3 * fx - side * fy) * 1200 * dt;
      fish.pushY = (fish.pushY || 0) + (.3 * fy + side * fx) * 1200 * dt;
    }
  }
}
