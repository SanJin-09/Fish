// Render the ASCII fronds in batches at each depth. Stalk geometry only
// changes when planting or shoveling. Sway and starlight use the same clock.
class KelpCanvas {
  static layers = new Map();
  static sunlight = 1;
  static night = 0;
  static frequency = 2 * Math.PI / 2200;
  static phaseStep = 2 * Math.PI * .24 / 2.2;

  static add(kelp, parent) {
    let layer = this.layers.get(kelp.depth);
    if (!layer) {
      layer = { parent, plants: new Set() };
      this.layers.set(kelp.depth, layer);
    }
    layer.plants.add(kelp);
    layer.dirty = true;
  }

  static remove(kelp) {
    const layer = this.layers.get(kelp.depth);
    layer.plants.delete(kelp);
    if (!layer.plants.size) {
      layer.canvas?.remove();
      layer.gl?.getExtension('WEBGL_lose_context')?.loseContext();
      this.layers.delete(kelp.depth);
    } else layer.dirty = true;
  }

  // The base tile and four light tiles occupy one atlas. Each frond needs
  // two triangles; all the fronds and their stars use one draw per depth.
  static makeBatch(layer, canvas) {
    const gl = canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, stencil: false });
    if (!gl) return false;
    const program = gl.createProgram();
    const vertex = `
      attribute vec2 corner;
      attribute vec4 frond; // viewport x fraction, level above floor, sway phase, atlas tile
      attribute vec3 star;  // pulse frequency, phase, night threshold
      uniform vec2 size;
      uniform float em, time, night;
      varying vec2 uv;
      varying float alpha;
      void main() {
        float dx = frond.y == 0.0 ? 0.0 : -.35 * cos(time * ${(this.frequency * 1000).toFixed(8)}
          + frond.z - (frond.y - 1.0) * ${this.phaseStep.toFixed(8)});
        vec2 p = vec2(frond.x * size.x + em * (3.7 * (corner.x - .5) + dx),
                      em * 3.0 * (frond.y + 1.0 - corner.y));
        gl_Position = vec4(2.0 * p / size - 1.0, 0, 1);
        uv = vec2((frond.w + corner.x) / 5.0, corner.y);
        alpha = frond.w == 0.0 ? 1.0 : step(star.z + .5, night) *
          (.69 - .31 * cos(time * star.x + star.y));
      }`;
    const fragment = `
      precision mediump float;
      uniform sampler2D atlas;
      varying vec2 uv;
      varying float alpha;
      void main() { gl_FragColor = texture2D(atlas, uv) * alpha; }`;
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return false;
    }
    gl.useProgram(program);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (const [name, count, offset] of [['corner', 2, 0], ['frond', 4, 2], ['star', 3, 6]]) {
      const location = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, count, gl.FLOAT, false, 36, offset * 4);
    }
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D, key, gl.LINEAR);
    for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    layer.uniforms = Object.fromEntries(['size', 'em', 'time', 'night'].map(key => [key, gl.getUniformLocation(program, key)]));
    layer.gl = gl;
    return true;
  }

  static createSurface(layer, depth) {
    let canvas = document.createElement('canvas');
    if (this.makeBatch(layer, canvas)) {
      canvas.addEventListener('webglcontextlost', () => {
        if (layer.canvas !== canvas || !layer.plants.size) return;
        layer.gl = null;
        canvas.replaceWith(layer.canvas = canvas.cloneNode());
        layer.ctx = layer.canvas.getContext('2d');
        layer.dirty = true;
      });
    } else {
      canvas = document.createElement('canvas');
      layer.ctx = canvas.getContext('2d');
    }
    canvas.className = 'kelp-canvas';
    canvas.dataset.depth = Depth.layers[depth];
    canvas.setAttribute('aria-hidden', 'true');
    layer.canvas = canvas;
    layer.parent.prepend(canvas);
  }

  static uploadFronds(layer) {
    const data = [];
    const corners = [[0, 0], [0, 1], [1, 0], [1, 0], [0, 1], [1, 1]];
    for (const plant of layer.plants) {
      const center = parseFloat(plant.el.style.left) / 100;
      const quad = (level, tile, star) => {
        for (const [x, y] of corners) data.push(x, y, center, level, plant.phase, tile,
          star ? star.speed * 1000 : 0, star?.phase ?? 0, star?.threshold ?? 0);
      };
      for (let level = 0; level < plant.count; level++) quad(level, 0);
      for (const star of plant.stars) {
        for (let n = Math.max(0, star.level - 1); n <= Math.min(plant.count - 1, star.level + 1); n++)
          quad(n, 2 + star.level - n, star);
        quad(star.level, 4, star);
      }
    }
    layer.gl.bufferData(layer.gl.ARRAY_BUFFER, new Float32Array(data), layer.gl.STATIC_DRAW);
    layer.vertices = data.length / 9;
  }

  // Tile 0 is an unlit frond, tiles 1–3 its reflections from a star one
  // section below, inside or above it, and tile 4 is the star itself.
  static makeTiles(em, ratio, depth) {
    const visibility = [.52, .73, .92][depth], saturation = [.57, .78, .94][depth];
    const ambient = .86 * (.6 + .4 * this.sunlight);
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
            const luma = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
            ctx.fillStyle = 'rgb(' + rgb.map(c => Math.round((luma + saturation * (c - luma)) *
              (ambient + (1 - ambient) * exposure))).join(' ') + ')';
            ctx.globalAlpha = tile ? exposure : visibility;
            ctx.fillText(row[x], (.35 + .6 * x) * em, (y + .5) * em);
          }
        });
      }
      tiles.push(canvas);
    }
    return tiles;
  }

  static draw(now) {
    if (!this.layers.size) return;
    const em = Math.min(9, .015 * innerHeight), ratio = Math.min(2, devicePixelRatio || 1);
    const tileW = 3.7 * em, tileH = 3 * em;
    for (const [depth, layer] of this.layers) {
      if (!layer.canvas) this.createSurface(layer, depth);
      const { ctx, gl, canvas, plants } = layer;
      if (layer.dirty && gl) this.uploadFronds(layer);
      if (layer.dirty || layer.width !== innerWidth || layer.height !== innerHeight || layer.ratio !== ratio) {
        let tallest = 0;
        for (const plant of plants) tallest = Math.max(tallest, plant.count);
        layer.cssHeight = Math.min(innerHeight, Math.ceil(tallest * tileH));
        const width = Math.ceil(innerWidth * ratio), height = Math.ceil(layer.cssHeight * ratio);
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        canvas.style.height = layer.cssHeight + 'px';
        if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
        else ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        layer.width = innerWidth;
        layer.height = innerHeight;
        layer.ratio = ratio;
        layer.dirty = false;
      }
      // Quantize the slowly changing day/night tint so dawn does not require
      // re-rasterizing text every time the aquarium clock advances.
      const tint = Math.round(this.sunlight * 32);
      if (layer.em !== em || layer.tileRatio !== ratio || layer.tint !== tint) {
        layer.tiles = this.makeTiles(em, ratio, depth);
        if (gl) {
          const atlas = document.createElement('canvas');
          const tile = layer.tiles[0];
          atlas.width = 5 * tile.width;
          atlas.height = tile.height;
          const pen = atlas.getContext('2d');
          layer.tiles.forEach((image, i) => pen.drawImage(image, i * tile.width, 0));
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas);
        }
        Object.assign(layer, { em, tileRatio: ratio, tint });
      }
      if (gl) {
        const u = layer.uniforms;
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.uniform2f(u.size, innerWidth, layer.cssHeight);
        gl.uniform1f(u.em, em);
        gl.uniform1f(u.time, now / 1000);
        gl.uniform1f(u.night, this.night);
        gl.drawArrays(gl.TRIANGLES, 0, layer.vertices);
        continue;
      }
      ctx.clearRect(0, 0, innerWidth, layer.cssHeight);
      for (const plant of plants) {
        const left = plant.box().left;
        const phase = now * this.frequency + plant.phase;
        for (let level = 0; level < plant.count; level++) {
          const dx = level ? -.35 * em * Math.cos(phase - (level - 1) * this.phaseStep) : 0;
          plant.offsets[level] = dx;
          ctx.drawImage(layer.tiles[0], left + dx, layer.cssHeight - (level + 1) * tileH, tileW, tileH);
        }
        for (const star of plant.stars) {
          if (this.night <= star.threshold) continue;
          const pulse = .69 - .31 * Math.cos(now * star.speed + star.phase);
          const y = layer.cssHeight - (star.level + 1) * tileH;
          const x = left + plant.offsets[star.level];
          ctx.globalAlpha = pulse;
          for (let level = Math.max(0, star.level - 1); level <= Math.min(plant.count - 1, star.level + 1); level++) {
            const tile = 2 + star.level - level;
            ctx.drawImage(layer.tiles[tile], left + plant.offsets[level], layer.cssHeight - (level + 1) * tileH, tileW, tileH);
          }
          ctx.drawImage(layer.tiles[4], x, y, tileW, tileH);
          ctx.globalAlpha = 1;
        }
      }
    }
  }
}
