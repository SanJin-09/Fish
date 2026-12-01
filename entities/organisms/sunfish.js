class Sunfish extends Blacktip {
  static speciesKey = 'sunfish';
  static profile = { ...FishTraits.largeFish, smallFishDistance: 5 * U };
  static cruise = 2.4 * U;
  static acceleration = .5 * U;
  static population = [];
  static { SmallFish.populations.set(this, this.population); }

  static rows = [
    '                     /#',
    '                  /###',
    '                /####|',
    '      _.--:::::/#####|',
    '  _.-::::.:::::::::::::\\',
    ' /::O:::.::::::::::::::)',
    '>:::::::(/##\\:::::::::::}',
    ' \\:.:.:::\\##/::::::.::::)',
    '  \\=======:::.:.:::::::}',
    '    \\=============::::)',
    '      `--======/#####',
    '               \\####|',
    '                \\###|',
    '                 \\#/',
  ];

  drawBody() {
    const rows = Sunfish.rows;
    const colors = { '.': '#c2d2cd', '=': '#a6bec1', '#': '#405862', O: '#263d48', '>': '#263d48' };
    const trunk = rows.map((row, i) => i < 4 || i >= 10 ? row.slice(0, 15).padEnd(15) : row);
    for (const run of trunk.join('\n').match(/([.=#O>])\1*|[^.=#O>]+/g)) {
      const part = document.createElement('span');
      part.textContent = run;
      if (colors[run[0]]) part.style.color = colors[run[0]];
      this.body.append(part);
    }
    for (const [side, lines] of [['upper', rows.slice(0, 4)], ['lower', rows.slice(10)]]) {
      const fin = document.createElement('span');
      fin.className = 'sunfish-fin ' + side;
      fin.textContent = lines.map(line => line.slice(15)).join('\n');
      this.body.append(fin);
    }
  }

  static cruisingHeading(angle) { return angle; }

  chooseCourse() {
    this.decision = 5 + Math.random() * 4;
    if (Math.random() < .025) this.pause = 3;
    else if (Math.random() < .04) this.course += (Math.random() - .5) * 1.4;
    this.cruiseHeading = this.course;
  }

  static finFrequencyAt(cruiseRatio) { return 2.4 + .8 * cruiseRatio; }
  finFrequency() { return Sunfish.finFrequencyAt(this.speed / Sunfish.cruise); }
}
