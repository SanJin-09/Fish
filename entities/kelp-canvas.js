// Share glyphs and a complete sway cycle across all kelp. Each plant owns a small
// transparent surface so fish, coral and fronds can interleave at any world Z.
class KelpCanvas {
  static plants = new Set();
  static sunlight = 1;
  static night = 0;
  static frequency = 2 * Math.PI / 2200;
  static phaseStep = 2 * Math.PI * .24 / 2.2;
  static frames = 64;

  static add(plant) {
    const canvas = document.createElement('canvas');
    canvas.className = 'kelp-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    plant.el.append(canvas);
    plant.pen = canvas.getContext('2d');
    this.plants.add(plant);
  }
  static remove(plant) { this.plants.delete(plant); }

  // Tile 0 is an unlit frond, tiles 1–3 its reflections from a star one
  // section below, inside or above it, and tile 4 is the star itself.
  static makeTiles(em, ratio) {
    const rows = ['  |/)', '(\\|', '  |\\'];
    const tileW = Math.ceil(3.7 * em * ratio), tileH = Math.ceil(3 * em * ratio);
    const tiles = [];
    for (let tile = 0; tile < 5; tile++) {
      const canvas = document.createElement('canvas');
      canvas.width = tileW;
      canvas.height = tileH;
      const ctx = canvas.getContext('2d');
      ctx.scale(tileW / (3.7 * em), tileH / (3 * em));
      ctx.font = 'bold ' + em + 'px "Courier New", monospace';
      ctx.textBaseline = 'middle';
      if (tile === 4) {
        ctx.translate(2.45 * em, 1.5 * em);
        ctx.scale(1.45, 1.45);
        ctx.font = em + 'px "Courier New", monospace';
        ctx.fillStyle = '#fbfff1';
        ctx.shadowColor = '#beff7c99';
        ctx.shadowBlur = .28 * em * ratio;
        ctx.textAlign = 'center';
        ctx.fillText('*', 0, 0);
      } else {
        rows.forEach((row, y) => {
          for (let x = 0; x < row.length; x++) {
            if (row[x] === ' ') continue;
            const dy = y - 1 + (tile - 2) * 3;
            const exposure = tile ? 1 / (1 + .22 * (((x - 3) * .6) ** 2 + dy ** 2)) : 0;
            const rgb = [131 + 106 * exposure, 143 + 112 * exposure, 66 + 92 * exposure];
            ctx.fillStyle = 'rgb(' + rgb.map(Math.round).join(' ') + ')';
            ctx.globalAlpha = tile ? exposure : 1;
            ctx.fillText(row[x], (.35 + .6 * x) * em, (y + .5) * em);
          }
        });
      }
      tiles.push(canvas);
    }
    return tiles;
  }

  static buildAtlas(em, ratio) {
    const tiles = this.makeTiles(em, ratio);
    const pad = Math.ceil(.4 * em * ratio);
    const width = tiles[0].width + 2 * pad, height = tiles[0].height;
    const atlas = document.createElement('canvas');
    atlas.width = width * this.frames;
    atlas.height = height * 20;
    const pen = atlas.getContext('2d');
    for (let frame = 0; frame < this.frames; frame++) {
      const phase = frame * 2 * Math.PI / this.frames;
      for (let level = 0; level < 20; level++) {
        const dx = level ? -.35 * em * ratio * Math.cos(phase - (level - 1) * this.phaseStep) : 0;
        pen.drawImage(tiles[0], frame * width + pad + dx, (19 - level) * height);
      }
    }
    return {atlas, tiles, width, height, pad, em, ratio};
  }

  static draw(now) {
    if (!this.plants.size) return;
    const em = Math.min(9, .015 * innerHeight), ratio = Math.min(2, devicePixelRatio || 1);
    if (this.cache?.em !== em || this.cache.ratio !== ratio) this.cache = this.buildAtlas(em, ratio);
    const {atlas, tiles, width, height, pad} = this.cache;
    for (const plant of this.plants) {
      const phase = now * this.frequency + plant.phase;
      const frame = Math.floor(phase * this.frames / (2 * Math.PI)) % this.frames;
      const pen = plant.pen, canvas = pen.canvas, h = plant.count * height;
      if (plant.atlas !== atlas) {
        canvas.width = width; canvas.height = h;
        canvas.style.width = (width / tiles[0].width * 3.7 * em) + 'px';
        canvas.style.height = (plant.count * 3 * em) + 'px';
        plant.atlas = atlas;
        plant.frame = -1;
      }
      if (plant.frame === frame && plant.night === this.night) continue;
      plant.frame = frame; plant.night = this.night;
      pen.clearRect(0, 0, width, h);
      pen.drawImage(atlas, frame * width, atlas.height - h, width, h, 0, 0, width, h);
      for (const star of plant.stars) {
        if (this.night <= star.threshold) continue;
        pen.globalAlpha = .69 - .31 * Math.cos(now * star.speed + star.phase);
        for (let n = Math.max(0, star.level - 1); n <= Math.min(plant.count - 1, star.level + 1); n++) {
          const dx = n ? -.35 * em * ratio * Math.cos(frame * 2 * Math.PI / this.frames - (n - 1) * this.phaseStep) : 0;
          const y = h - (n + 1) * height;
          pen.drawImage(tiles[2 + star.level - n], pad + dx, y);
          if (n === star.level) pen.drawImage(tiles[4], pad + dx, y);
        }
        pen.globalAlpha = 1;
      }
    }
  }
}
