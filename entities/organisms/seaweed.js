class SeaweedCluster extends Decoration {
  groupCapacity = 2;

  constructor({ x, heights, size }) {
    super(x, 'cluster');
    this.el.style.setProperty('--bracket-size', size + 'px');
    const swayPhase = Math.random() * 2.2;
    heights.forEach((count) => {
      const plant = document.createElement('div');
      plant.className = 'plant';
      for (let row = 0; row < count; row++) {
        const bracket = document.createElement('span');
        const level = count - 1 - row;
        bracket.className = 'bracket';
        bracket.style.setProperty('--tip-light', Math.round(100 * level / Math.max(1, count - 1)) + '%');
        bracket.textContent = row % 2 ? ')' : '(';
        SeaweedCluster.applySway(bracket, level, swayPhase);
        plant.append(bracket);
      }
      this.el.append(plant);
    });
  }

  static applySway(unit, level, phase) {
    if (level === 0) {
      unit.style.animation = 'none';
      return;
    }
    const progress = ((phase - (level - 1) * .24) % 2.2 + 2.2) % 2.2;
    unit.style.animationDelay = -progress + 's';
  }

  static randomSpec() {
    const stems = 3 + Math.floor(Math.random() * 4);
    return {
      x: 8 + Math.random() * 84,
      size: 9 + Math.random() * 10,
      heights: Array.from({ length: stems }, () => 2 + Math.floor(Math.random() * 7)),
    };
  }
}

class GiantKelp extends Decoration {
  groupCapacity = 2;

  constructor() {
    super(8 + Math.random() * 84, 'cluster giant-kelp');
    const count = 10 + Math.floor(Math.random() * 11);
    const phase = Math.random() * 2.2;
    const stars = Array.from({ length: count }, () => {
      if (Math.random() >= .05) return null;
      const period = 4 + 4 * Math.random();
      return { period, delay: -Math.random() * period, threshold: Math.floor(Math.random() * 30) };
    });

    for (let i = 0; i < count; i++) {
      const unit = document.createElement('span');
      const sources = [];
      for (const offset of [-1, 0, 1]) {
        const star = stars[i + offset];
        if (star) sources.push({ star, offset });
      }
      if (sources.length) GiantKelp.drawLitUnit(unit, sources);
      else unit.textContent = '  |/)\n(\\|\n  |\\';
      SeaweedCluster.applySway(unit, count - 1 - i, phase);
      this.el.append(unit);
    }
    this.stars = this.el.querySelectorAll('.kelp-star');
  }

  static drawLitUnit(unit, sources) {
    const light = document.createElement('span');
    light.className = 'kelp-lit-unit';
    // Each neighbor uses the source star's clock and dusk/dawn threshold.
    light.style.animation = sources.map(({ star, offset }) =>
      'kelp-pulse-' + (offset + 1) + ' ' + star.period + 's ease-in-out ' + star.delay + 's infinite'
    ).join(', ');
    for (const { star, offset } of sources) {
      light.style.setProperty('--light-' + (offset + 1),
        'calc(var(--pulse-' + (offset + 1) + ') * clamp(0, var(--kelp-night, 30) - ' + star.threshold + ', 1))');
    }
    const hasStar = sources.some(source => source.offset === 0);
    const rows = ['  |/)', hasStar ? '(\\|*' : '(\\|', '  |\\'];
    rows.forEach((row, y) => {
      for (const [x, ch] of [...row].entries()) {
        if (ch === ' ') { light.append(ch); continue; }
        const glyph = document.createElement('span');
        glyph.textContent = ch;
        if (ch === '*') glyph.className = 'kelp-star';
        else {
          const reflections = sources.map(({ offset }) => {
            const distance = Math.hypot((x - 3) * .6, y - 1 - offset * 3);
            const strength = 1 / (1 + .22 * distance ** 2);
            return 'var(--light-' + (offset + 1) + ') * ' + strength.toFixed(3);
          });
          glyph.style.setProperty('--exposure', 'max(' + reflections.join(', ') + ')');
        }
        light.append(glyph);
      }
      if (y < rows.length - 1) light.append('\n');
    });
    unit.append(light);
  }
}
