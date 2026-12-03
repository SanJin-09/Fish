// At aquarium scale, rasterize the existing ASCII artwork once per species and
// animation phase. Each depth then needs just one canvas draw pass per frame.
class FishCanvas {
  static frames = 12;
  static atlas = new Map();
  static layers = [];
  static active = false;
  static pixelRatio = 1;
  static ambient = 1;
  static width = 0;
  static height = 0;

  static begin(width, height) {
    const active = FishWorld.fish.size >= 64 || (typeof KelpCanvas !== 'undefined' && KelpCanvas.layers.size > 0);
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (active !== this.active || width !== this.width || height !== this.height || ratio !== this.pixelRatio) {
      this.reset();
      this.active = active;
      this.width = width;
      this.height = height;
      this.pixelRatio = ratio;
      if (active) {
        for (const depth of Depth.layers) {
          const canvas = document.createElement('canvas');
          canvas.className = 'fish-canvas';
          canvas.setAttribute('aria-hidden', 'true');
          canvas.dataset.depth = depth;
          canvas.width = Math.ceil(width * ratio);
          canvas.height = Math.ceil(height * ratio);
          Depth.fishLayers[this.layers.length].before(canvas);
          this.layers.push(canvas.getContext('2d'));
        }
      }
    }
    this.startedBake = false;
    for (const [depth, ctx] of this.layers.entries()) {
      ctx.resetTransform();
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      // Shade the fish before compositing light onto their silhouettes.
      ctx.filter = 'saturate(' + [.57, .78, .94][depth] + ') brightness(' + this.ambient + ')';
    }
  }

  static release(fish) {
    if (!fish.art) return;
    fish.art = null;
    fish.waterLight = undefined;
    fish.el.style.display = '';
    drawFishAt(fish, fish.x, fish.y);
  }

  static reset() {
    for (const fish of FishWorld.fish) this.release(fish);
    for (const ctx of this.layers) ctx.canvas.remove();
    this.layers.length = 0;
    this.atlas.clear();
    this.active = false;
  }

  static prepare(fish) {
    if (!this.active || fish.art) return;
    const key = fish.speciesKey + (fish.inflatedUntil ? '-inflated' : '');
    let art = this.atlas.get(key);
    if (!art) {
      if (this.startedBake) return;
      this.startedBake = true;
      const body = fish.el.firstElementChild;
      art = { width: body.offsetWidth, height: body.offsetHeight };
      this.atlas.set(key, art);
      this.bake(body, art).catch(() => { /* Keep the original DOM drawing if image decoding fails. */ });
    }
    if (art.texture) {
      fish.art = art;
      fish.el.style.display = 'none';
    }
  }

  static async bake(body, art) {
    const frames = this.frames, columns = 4, rows = frames / columns;
    const ratio = this.pixelRatio;
    const w = Math.ceil(art.width * 1.45 + 8), h = Math.ceil(art.height * 1.6 + 8);
    const tail = body.querySelector('.trevally-tail');
    if (tail) art.tailJoint = -art.width / 2 + tail.offsetLeft;
    const xml = new XMLSerializer();
    const copy = body.cloneNode(true);
    copy.style.fontSize = getComputedStyle(body).fontSize;
    copy.style.setProperty('left', '50%', 'important');
    copy.style.setProperty('top', '50%', 'important');
    copy.style.setProperty('transform', 'translate(-50%, -50%)', 'important');
    copy.style.setProperty('opacity', '1', 'important');
    copy.style.setProperty('filter', 'none', 'important');
    const style = document.createElement('style');
    style.textContent = document.querySelector('style').textContent +
      '\n* { animation: none !important; transition: none !important; }';
    const tiles = [];
    for (let i = 0; i < frames; i++) {
      const phase = i / frames * Math.PI * 2;
      const swing = Math.sin(phase);
      copy.style.setProperty('--tail-swing', swing);
      copy.style.setProperty('--fin-swing', swing);
      if (copy.matches('.small-fish:not(.emperor-angelfish):not(.inflated)')) {
        Array.from(copy.children).forEach((part, j) => {
          part.style.transform = 'translateY(' + .35 * Math.sin(phase - j * .25) + 'em)';
        });
      }
      copy.querySelectorAll('.trevally-body-section').forEach((part, j) => {
        part.style.transform = 'translateY(' + .35 * Math.sin(phase - (6 - j) * .25) + 'em)';
      });
      tiles.push('<foreignObject x="' + i % columns * w + '" y="' + Math.floor(i / columns) * h +
        '" width="' + w + '" height="' + h + '"><div xmlns="http://www.w3.org/1999/xhtml" class="wrapped-sprite" ' +
        'style="position:relative;width:100%;height:100%">' + xml.serializeToString(copy) + '</div></foreignObject>');
    }
    const sw = Math.ceil(w * ratio), sh = Math.ceil(h * ratio);
    const source = '<svg xmlns="http://www.w3.org/2000/svg" width="' + sw * columns + '" height="' + sh * rows +
      '" viewBox="0 0 ' + w * columns + ' ' + h * rows + '">' + xml.serializeToString(style) + tiles.join('') + '</svg>';
    const image = new Image();
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(source);
    await image.decode();
    const texture = document.createElement('canvas');
    texture.width = sw * columns;
    texture.height = sh * rows;
    const ctx = texture.getContext('2d');
    ctx.drawImage(image, 0, 0);
    // A browser can allow drawing SVG text but restrict reading its pixels.
    // In that case use the padded tile as the conservative crossing boundary.
    const outlines = [];
    try {
      const pixels = ctx.getImageData(0, 0, texture.width, texture.height).data;
      for (let frame = 0; frame < frames; frame++) {
        const rows = [];
        for (let y = 0; y < sh; y++) {
          const row = (Math.floor(frame / columns) * sh + y) * texture.width + frame % columns * sw;
          let left = 0, right = sw - 1;
          while (left <= right && !pixels[4 * (row + left) + 3]) left++;
          if (left > right) continue;
          while (!pixels[4 * (row + right) + 3]) right--;
          rows.push((left / sw - .5) * w, ((right + 1) / sw - .5) * w, ((y + .5) / sh - .5) * h);
        }
        if (!rows.length) return;
        outlines.push(new Float32Array(rows));
      }
    } catch (error) {
      if (error.name !== 'SecurityError') throw error;
    }
    Object.assign(art, { texture, w, h, sw, sh, outlines });
  }

  static phaseIndex(fish, now) {
    const phase = fish.drawPhase ?? fish.tailPhase ?? fish.finPhase ?? (now * Math.PI / 1100 + fish.smallFishId);
    return Math.floor(wrapX(phase, 2 * Math.PI) * this.frames / (2 * Math.PI));
  }

  static extent(fish) {
    const art = fish.art;
    const [face, pitch, mirror] = fishPose(fish);
    const c = face * mirror * Math.cos(pitch), s = -face * Math.sin(pitch);
    const rows = art.outlines[this.phaseIndex(fish, FishWorld.lastDraw)];
    if (!rows) {
      const half = (Math.abs(c) * art.w + Math.abs(s) * art.h) / 2;
      return { left: -half, right: half };
    }
    let left = Infinity, right = -Infinity;
    for (let i = 0; i < rows.length; i += 3) {
      const offset = s * rows[i + 2];
      const a = c * rows[i] + offset, b = c * rows[i + 1] + offset;
      left = Math.min(left, a, b);
      right = Math.max(right, a, b);
    }
    const padding = Math.abs(s) * art.h / (2 * art.sh);
    return { left: left - padding, right: right + padding };
  }

  static draw(fish, now) {
    if (fish.el.style.visibility === 'hidden') return;
    const art = fish.art, ctx = this.layers[fish.depth];
    const frame = this.phaseIndex(fish, now);
    const [face, pitch, mirror] = fishPose(fish);
    const angle = fish.drawPitch ?? pitch;
    const c = Math.cos(angle), s = Math.sin(angle), scale = this.pixelRatio;
    ctx.setTransform(face * mirror * c * scale, mirror * s * scale, -face * s * scale, c * scale,
      (fish.drawX ?? fish.x) * scale, (fish.drawY ?? fish.y) * scale);
    ctx.globalAlpha = [0.52, 0.73, 0.92][fish.depth] * (fish.waterLight ?? 100) / 103;
    if (art.tailJoint !== undefined) {
      // The body and tail use independent clocks but share one frame atlas.
      const bodyFrame = Math.floor(wrapX(now * Math.PI / 1100 + fish.smallFishId, 2 * Math.PI) * this.frames / (2 * Math.PI));
      const joint = art.w / 2 + art.tailJoint;
      const split = joint * art.sw / art.w;
      ctx.drawImage(art.texture, bodyFrame % 4 * art.sw, Math.floor(bodyFrame / 4) * art.sh, split, art.sh,
        -art.w / 2, -art.h / 2, joint, art.h);
      ctx.drawImage(art.texture, frame % 4 * art.sw + split, Math.floor(frame / 4) * art.sh, art.sw - split, art.sh,
        art.tailJoint, -art.h / 2, art.w - joint, art.h);
      return;
    }
    ctx.drawImage(art.texture, frame % 4 * art.sw, Math.floor(frame / 4) * art.sh, art.sw, art.sh,
      -art.w / 2, -art.h / 2, art.w, art.h);
  }
}
