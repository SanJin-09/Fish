class SeaweedCluster extends Decoration {
  blocksFishMovement = false;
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
  blocksFishMovement = false;
  groupCapacity = 2;

  constructor() {
    super(8 + Math.random() * 84, 'cluster giant-kelp');
    this.count = 10 + Math.floor(Math.random() * 11);
    this.phase = Math.random() * 2 * Math.PI;
    this.stars = [];
    for (let level = this.count - 1; level >= 0; level--) {
      if (Math.random() >= .05) continue;
      const period = 4000 + 4000 * Math.random();
      this.stars.push({
        level, speed: 2 * Math.PI / period, phase: Math.random() * 2 * Math.PI,
        threshold: Math.floor(Math.random() * 30),
      });
    }
    this.el.style.height = (3 * this.count) + 'em';
  }

  // Known before mounting, so a rejected placement never allocates a canvas.
  dimensions() {
    const em = Math.min(9, .015 * innerHeight);
    return { width: 3.7 * em, height: 3 * em * this.count };
  }

  mount(parent) {
    super.mount(parent);
    KelpCanvas.add(this);
  }

  unmount() {
    KelpCanvas.remove(this);
    super.unmount();
  }
}
