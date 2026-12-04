// Fish vertices and the reef depth sampler use signed camera depth relative to
// the tank origin. The production grid is fixed in screen CSS pixels.
class FishAsciiRenderer {
  static lodThresholds = [200,70,10,4];
  constructor(shapes) {
    this.profiles = new Map(
      shapes.map((shape) => [
        shape.key,
        {
          shape,
          models: Array.from({ length: 5 }, (_, lod) => new ParametricFish(shape, lod))
        }
      ])
    );
    this.enabled = true;
    this.instances = new Map();
    this.last = 0;
    this.controls = { lod: -1, amplitude: 1, frequency: 1, girth: 1, tint: 1 };
    this.stats = {};
    this.lowViews = new Map();
  }
  supports(fish) {
    return this.enabled && this.profiles.has(fish.speciesKey);
  }
  hasFish() {
    for (const fish of FishWorld.fish) if (this.supports(fish)) return true;
    return false;
  }
  remove(state) {
    state.canvas.remove();
    state.fish.el.classList.remove('l2-visual');
    this.instances.delete(state.fish);
  }
  create(f) {
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none;image-rendering:pixelated';
    f.el.parentElement.append(canvas);
    f.el.classList.add('l2-visual');
    const state = {
      fish: f,
      profile: this.profiles.get(f.speciesKey),
      bodyLength: f.bodyLength ?? f.schooling.perception / FishTraits.schooling.perception,
      pose: new FishVisualPose(f, this.profiles.get(f.speciesKey).shape.velocityResponse),
      canvas,
      ctx: canvas.getContext('2d'),
      lod: 2
    };
    this.instances.set(f, state);
    return state;
  }
  chooseLOD(s, area) {
    if (this.controls.lod >= 0) return this.controls.lod;
    // Thresholds use projected area in raster cells.
    const thresholds = s.profile?.shape.lodThresholds ?? FishAsciiRenderer.lodThresholds;
    let i = s.lod;
    while (i > 0 && area > thresholds[i - 1] * 1.12) i--;
    while (i < 4 && area < thresholds[i] * 0.88) i++;
    return i;
  }
  // Transform normalized vertices into orthographic camera axes before any
  // pixel scaling. Cross-section lateral axes follow the derivative of the wave.
  transform(mesh, pose, lod, state) {
    const ctl = this.controls,
      v = this.view;
    let { yaw, pitch, roll, phase, speed } = pose;
    let key;
    if (lod >= 3 && !ctl.inspect) {
      const bins = [
        Math.round((yaw * 12) / Math.PI) % 24,
        Math.round(pitch * 6),
        Math.round(roll * 5),
        Math.round((phase * 4) / Math.PI) % 8,
        Math.round(speed * 3)
      ];
      key = mesh.shape.key + ':' + lod + ':' + bins.join(',');
      if (this.lowViews.has(key)) return this.lowViews.get(key);
      [yaw, pitch, roll, phase, speed] = [
        (bins[0] * Math.PI) / 12,
        bins[1] / 6,
        bins[2] / 5,
        (bins[3] * Math.PI) / 4,
        bins[4] / 3
      ];
    }
    const cy = Math.cos(yaw),
      sy = Math.sin(yaw),
      cp = Math.cos(pitch),
      sp = Math.sin(pitch),
      cr = Math.cos(roll),
      sr = Math.sin(roll);
    const amp = mesh.shape.amplitude * ctl.amplitude * (0.18 + 0.82 * Math.min(speed, 1.5));
    const count = mesh.vertices.length * 3;
    if (!state.coords || state.coords.length < count) state.coords = new Float32Array(count);
    const out = key ? new Float32Array(count) : state.coords;
    let lastS, bend, slope, lateralScale;
    const finBeat = Math.sin(phase + 0.8);
    const tailBeat = Math.sin(phase - mesh.shape.wave - .35);
    const sinPhase = Math.sin(phase),
      cosPhase = Math.cos(phase);
    const basis = (mesh.waveBasis ??= ParametricFish.waveBasis(mesh));
    for (let i = 0; i < mesh.vertices.length; i++) {
      const [s, h, w, hinge, flutter, lateralFin] = mesh.vertices[i];
      if (s !== lastS) {
        const j = 4 * i;
        bend = amp * (sinPhase * basis[j] + cosPhase * basis[j + 1]) + 0.18 * roll * s * s;
        slope = amp * (sinPhase * basis[j + 2] + cosPhase * basis[j + 3]) + 0.36 * roll * s;
        lateralScale = ctl.girth / Math.hypot(1, slope);
        lastS = s;
      }
      const side = w * lateralScale;
      const forward = mesh.shape.pivot - s + slope * side;
      const flap = hinge >= 0 ? flutter * (s - hinge) * 5 : 0;
      const dy = h * ctl.girth + (lateralFin ? 0 : flap * finBeat);
      const lateral = side + bend + (lateralFin ? flap * tailBeat : 0),
        up = dy * cr - lateral * sr,
        right = dy * sr + lateral * cr;
      const x = cy * (cp * forward - sp * up) - sy * right,
        y = sp * forward + cp * up,
        z = sy * (cp * forward - sp * up) + cy * right;
      const along = x * v.sinY + z * v.cosY;
      out[i * 3] = x * v.cosY - z * v.sinY;
      out[i * 3 + 1] = along * v.sinP - y * v.cosP;
      out[i * 3 + 2] = -along * v.cosP - y * v.sinP;
    }
    if (key) {
      if (this.lowViews.size >= 512) this.lowViews.clear();
      this.lowViews.set(key, out);
    }
    return out;
  }
  lighting(s) {
    const v = this.view;
    const near = ((v.cy - v.h) * v.cosP) / (v.scale * v.sinP),
      span = (v.h * v.cosP) / (v.scale * v.sinP);
    const normalized = Math.max(0, Math.min(1, (s.depth - near) / span));
    const fog = BedField.fog * normalized * normalized * (3 - 2 * normalized);
    const water = (s.fish.waterLight ?? 100) / 100;
    const dark = 1 - FishWorld.sunlight;
    return {
      colors: s.profile.shape.colors,
      fog,
      water,
      dark,
      waterColor: [
        255 * Math.sqrt(0.028 + 0.056 * FishWorld.sunlight),
        255 * Math.sqrt(0.055 + 0.08 * FishWorld.sunlight),
        255 * Math.sqrt(0.077 + 0.079 * FishWorld.sunlight)
      ]
    };
  }
  ink(mat, intensity, env) {
    const base = env.colors[mat],
      gain = intensity * env.water * this.controls.tint * (1 - env.fog) * (1 - 0.18 * env.dark);
    const channel = (n, waterColor) => Math.min(255, 4 * Math.round((n * gain + waterColor * env.fog) / 4));
    return (
      'rgb(' +
      channel(base[0], env.waterColor[0]) +
      ' ' +
      channel(base[1], env.waterColor[1]) +
      ' ' +
      channel(base[2], env.waterColor[2]) +
      ')'
    );
  }
  visibleCell(k, nearest, reef) {
    if (nearest >= this.depth[k] || nearest < this.clipNear || nearest > this.clipFar) return false;
    const wx = (((k % this.cols) + 0.5) * this.cw - this.panX) / this.zoom;
    const wy = ((Math.floor(k / this.cols) + 0.5) * this.ch - this.panY) / this.zoom;
    return (
      wx >= 0 &&
      wy >= 0 &&
      wx < this.view.w &&
      wy < this.view.h &&
      (this.hideReef || nearest <= reef.depthAt(wx, wy) + 0.015)
    );
  }
  visibleFishId(screenX, screenY) {
    if (!this.enabled || !this.owner) return;
    const col = Math.floor(screenX / this.cw);
    const row = Math.floor(screenY / this.ch);
    if (col >= 0 && col < this.cols && row >= 0 && row < this.rows) return this.owner[row * this.cols + col];
  }
  // Smooth deformed hull normals at close range. Keep one irradiance value per
  // vertex, then interpolate over covered cells. Fins retain two-sided lighting.
  hullLight(s, mesh, xyz, lx, ly, lz) {
    const n = mesh.bodyVertexCount;
    if (!(s.normals?.length >= 3*n)) {
      s.normals = new Float32Array(3*n);
      s.hullLight = new Float32Array(n);
    }
    const normals = s.normals;
    normals.fill(0,0,3*n);
    for (let i=0; i<mesh.bodyFaceCount; i++) {
      const [ia,ib,ic] = mesh.faces[i];
      const a=3*ia, b=3*ib, c=3*ic;
      const ux=xyz[b]-xyz[a], uy=xyz[b+1]-xyz[a+1], uz=xyz[b+2]-xyz[a+2];
      const vx=xyz[c]-xyz[a], vy=xyz[c+1]-xyz[a+1], vz=xyz[c+2]-xyz[a+2];
      const nx=uz*vy-uy*vz, ny=ux*vz-uz*vx, nz=uy*vx-ux*vy;
      for (const k of [a,b,c]) {
        normals[k]+=nx; normals[k+1]+=ny; normals[k+2]+=nz;
      }
    }
    for (let i=0; i<n; i++) {
      const k=3*i, x=normals[k], y=normals[k+1], z=normals[k+2];
      const inv=1/(Math.hypot(x,y,z)||1);
      const diffuse=Math.max(0,(x*lx+y*ly+z*lz)*inv);
      const up=(-y*this.view.cosP-z*this.view.sinP)*inv;
      s.hullLight[i]=this.irradiance(FishWorld.sunlight,diffuse,.035*diffuse**6)
        + mesh.shape.skyFill * (up+.18) * (.4+.6*FishWorld.sunlight);
    }
    return s.hullLight;
  }
  raster(s, xyz, mesh, px, py, scale, worldLength, depth, reef, stamp = false) {
    const { cw, ch, cols, rows } = this,
      sun = BedField.sun,
      v = this.view,
      sky = FishWorld.sunlight;
    const lightX = sun[0] * v.cosY - sun[2] * v.sinY,
      along = sun[0] * v.sinY + sun[2] * v.cosY;
    const lightY = along * v.sinP - sun[1] * v.cosP,
      lightZ = -along * v.cosP - sun[1] * v.sinP;
    const vertexLight = mesh.shape.skyFill && !stamp && s.lod < 2
      ? this.hullLight(s,mesh,xyz,lightX,lightY,lightZ) : null;
    const cells = (s.cells ??= new Map());
    cells.clear();
    const env = stamp ? null : this.lighting(s);
    const reuse = !stamp && scale > 200 && !this.controls.inspect;
    if (reuse) s.samplePool ??= [];
    else s.samplePool = undefined;
    let used = 0;
    const ascii = this.controls.inspect === 'ascii';
    const points = (s.lines = ['wire', 'normals'].includes(this.controls.inspect) ? [] : null);
    for (const [ai, bi, ci, mat] of mesh.faces) {
      const a = ai * 3,
        b = bi * 3,
        c = ci * 3;
      const ux = xyz[b] - xyz[a],
        uy = xyz[b + 1] - xyz[a + 1],
        uz = xyz[b + 2] - xyz[a + 2];
      const vx = xyz[c] - xyz[a],
        vy = xyz[c + 1] - xyz[a + 1],
        vz = xyz[c + 2] - xyz[a + 2];
      let nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz = ux * vy - uy * vx;
      if (Math.abs(nz) < 1e-9) continue;
      if (nz < 0 && (mat === 'side' || mat === 'back' || mat === 'belly' || mat === 'band' || mat === 'rim'))
        continue;
      const inv = (nz > 0 ? -1 : 1) / Math.hypot(nx, ny, nz);
      const area = nz;
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const ax = px + xyz[a] * scale,
        ay = py + xyz[a + 1] * scale;
      const bx = ax + ux * scale,
        by = ay + uy * scale,
        cx = ax + vx * scale,
        cy = ay + vy * scale;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) / cw)),
        x1 = Math.min(cols - 1, Math.floor(Math.max(ax, bx, cx) / cw));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy) / ch)),
        y1 = Math.min(rows - 1, Math.floor(Math.max(ay, by, cy) / ch));
      if (x1 < x0 || y1 < y0) continue;
      const diffuse = Math.max(0, nx * lightX + ny * lightY + nz * lightZ);
      const specular = 0.09 * Math.pow(diffuse * -nz, 6);
      const fill = mesh.dorsal[ai] !== undefined && mesh.shape.skyFill
        ? mesh.shape.skyFill*(-ny*v.cosP-nz*v.sinP+.18) : 0;
      const light = this.irradiance(sky, diffuse, specular, fill);
      const pattern = mesh.dorsal[ai] !== undefined && mesh.shape.surfaceMaterial;
      let patternedInks;
      let ink;
      let glyph;
      if (ascii) {
        if (mat === 'eye') glyph = '@';
        else if (mat === 'gill') glyph = ')';
        else if (mat === 'band') glyph = -nz > 0.55 ? 'O' : '+';
        else if (mat === 'rim') glyph = ':';
        else if (mat === 'fin' || mat === 'finRim')
          glyph = Math.abs(uy) > Math.abs(ux) * 1.8 ? '|' : ux * uy < 0 ? '/' : '\\';
        else if (Math.abs(nz) < 0.22) glyph = Math.abs(nx) > Math.abs(ny) ? '|' : '-';
        else {
          const orientation = -nz,
            density = 0.54 * orientation + 0.36 * diffuse + (mat === 'belly' ? 0.16 : mat === 'side' ? 0.1 : 0);
          glyph = '.:~=+xoO'[Math.min(7, Math.floor(density * 8))];
        }
      }
      if (points) points.push([ax, ay, bx, by, cx, cy, nx, ny]);
      for (let j = y0; j <= y1; j++)
        for (let i = x0; i <= x1; i++) {
          // Fixed diagonal subcell samples retain slender tail lobes at small sizes.
          let nearest = Infinity,
            coverage = 0, sampleU = 0, sampleV = 0;
          for (let f = 0.25; f < 1; f += 0.5) {
            const dx = ((i + f) * cw - ax) / scale,
              dy = ((j + f) * ch - ay) / scale;
            const u = (dx * vy - dy * vx) / area,
              w = (ux * dy - uy * dx) / area;
            if (u < 0 || w < 0 || u + w > 1) continue;
            coverage++;
            const surfaceDepth = depth + (xyz[a + 2] + u * uz + w * vz) * worldLength;
            if (surfaceDepth < nearest) {
              nearest = surfaceDepth;
              sampleU = u;
              sampleV = w;
            }
          }
          if (!coverage) continue;
          const k = j * cols + i;
          if (!stamp && !this.visibleCell(k, nearest, reef)) continue;
          let region = mat;
          if (pattern) {
            const t = 1 - sampleU - sampleV;
            const x = mesh.vertices[ai][0]*t + mesh.vertices[bi][0]*sampleU + mesh.vertices[ci][0]*sampleV;
            const h = mesh.dorsal[ai]*t + mesh.dorsal[bi]*sampleU + mesh.dorsal[ci]*sampleV;
            region = pattern(x, h, mat);
          }
          if (stamp) {
            if (!cells.has(k) || nearest < cells.get(k)[2])
              cells.set(k, [glyph, region, nearest, diffuse, specular, fill]);
            continue;
          }
          if (pattern && vertexLight) {
            patternedInks ??= Object.create(null);
            const level = Math.round(32*(vertexLight[ai] + sampleU*(vertexLight[bi]-vertexLight[ai])
              + sampleV*(vertexLight[ci]-vertexLight[ai])));
            const ramp = patternedInks[region] ??= [];
            ink = ramp[level] ??= this.ink(region,level/32,env);
          } else if (pattern) {
            patternedInks ??= Object.create(null);
            ink = patternedInks[region] ??= this.ink(region,light,env);
          } else ink ??= this.ink(mat, light, env);
          this.depth[k] = nearest;
          this.owner[k] = s.fish.smallFishId;
          if (reuse) {
            let pixel = cells.get(k);
            if (!pixel) {
              pixel = s.samplePool[used] ??= [];
              used++;
              cells.set(k,pixel);
            }
            pixel[1] = ink;
            pixel[2] = nearest;
            continue;
          }
          cells.set(k, [
            this.controls.inspect === 'depth'
              ? '#'
              : coverage === 1 && mat === 'side' && Math.abs(nz) < 0.36
                ? '-'
                : glyph,
            ink,
            nearest
          ]);
        }
    }
  }
  // Small views cache glyphs, material and relative surface depth. Translation,
  // water colour and scene occlusion remain live for each school member.
  stamp(s, xyz, mesh, px, py, scale, length, reef) {
    const { cw, ch, cols } = this,
      span = Math.min(s.lod === 4 ? 3 : Infinity, Math.max(1, Math.round((scale / cw) * 2) / 2));
    this.stamps ??= new WeakMap();
    let variants = this.stamps.get(xyz);
    if (!variants) {
      variants = new Map();
      this.stamps.set(xyz, variants);
    }
    let sprite = variants.get(span);
    if (!sprite) {
      const tile = Object.create(this),
        pad = Math.ceil(span) + 2;
      tile.cols = tile.rows = pad * 2 + 1;
      const temp = {};
      tile.raster(temp, xyz, mesh, (pad + 0.5) * cw, (pad + 0.5) * ch, span * cw, 1, 0, null, true);
      sprite = Array.from(temp.cells, ([k, data]) => [
        (k % tile.cols) - pad,
        Math.floor(k / tile.cols) - pad,
        ...data
      ]);
      if (s.lod === 4 && sprite.length > 4) {
        // Grow a connected thumbnail from the centre of the sampled silhouette.
        sprite.sort((a,b) => a[0]**2+a[1]**2-b[0]**2-b[1]**2);
        const compact = [sprite.shift()];
        while (compact.length < 4) {
          const next = sprite.findIndex(([x,y]) => compact.some(([u,v]) => Math.abs(x-u)+Math.abs(y-v) === 1));
          if (next < 0) break;
          compact.push(sprite.splice(next,1)[0]);
        }
        sprite = compact;
      }
      if (!sprite.length) sprite = [[0, 0, '.', 'side', 0, 0.4, 0]];
      if (variants.size >= 8) variants.clear();
      variants.set(span, sprite);
    }
    const cells = (s.cells ??= new Map()),
      ix = Math.floor(px / cw),
      iy = Math.floor(py / ch);
    const env = this.lighting(s),
      sky = FishWorld.sunlight;
    for (const [dx, dy, glyph, mat, offset, diffuse, specular, fill] of sprite) {
      const x = ix + dx,
        y = iy + dy,
        k = y * cols + x,
        d = s.depth + offset * length;
      if (x < 0 || y < 0 || x >= cols || y >= this.rows || !this.visibleCell(k, d, reef)) continue;
      this.depth[k] = d;
      this.owner[k] = s.fish.smallFishId;
      cells.set(k, [glyph, this.ink(mat, this.irradiance(sky, diffuse, specular, fill), env), d]);
    }
  }
  irradiance(sky, diffuse, specular, fill = 0) {
    return 0.43 + 0.55 * sky + (0.21 + 0.15 * sky) * diffuse + specular + fill*(.4+.6*sky);
  }
  // Cache the actual display font and its opaque cell backing in a small atlas.
  // A single drawImage replaces a per-cell font layout and two paint changes.
  glyphTile(glyph, ink) {
    if (!this.atlas) {
      this.atlas = document.createElement('canvas');
      this.atlas.width = 512;
      this.atlas.height = 768;
      this.pen = this.atlas.getContext('2d');
      this.tiles = new Map();
      this.pen.font = 'bold 15px monospace';
      this.pen.textAlign = 'center';
      this.pen.textBaseline = 'middle';
    }
    const key = glyph + ink;
    let tile = this.tiles.get(key);
    if (tile !== undefined) return tile;
    if (this.tiles.size === 2048) this.tiles.clear();
    tile = this.tiles.size;
    this.tiles.set(key, tile);
    const x = (tile % 64) * 8,
      y = Math.floor(tile / 64) * 24;
    this.pen.fillStyle = glyph === '@' ? '#849ba0' : '#14252b';
    this.pen.fillRect(x, y, 8, 24);
    this.pen.fillStyle = ink;
    this.pen.fillText(glyph, x + 4, y + 12, 8);
    return tile;
  }
  paintSchool() {
    const first = this.instances.values().next().value;
    if (!this.schoolCanvas?.canvas.isConnected) {
      const canvas = first.canvas.cloneNode(false);
      first.canvas.parentElement.append(canvas);
      this.schoolCanvas = { canvas, ctx: canvas.getContext('2d'), cells: new Map() };
    }
    const group = this.schoolCanvas;
    group.fish = first.fish;
    group.cells.clear();
    for (const s of this.instances.values()) {
      s.canvas.hidden = true;
      if (!s.cells) continue;
      for (const [k, sample] of s.cells) if (this.owner[k] === s.fish.smallFishId) group.cells.set(k, sample);
    }
    this.paint(group, true);
  }
  // A large portrait can cover tens of thousands of cells. Upload the cell
  // colours once, then let Canvas expand the tile with nearest-neighbour sampling.
  paintDense(s, left, top, right, bottom, shared) {
    const w=right-left+1, h=bottom-top+1;
    const tile=s.tile ??= document.createElement('canvas');
    if (!s.tileImage || tile.width<w || tile.height<h || tile.width>w*2 || tile.height>h*2) {
      tile.width=Math.ceil(w/32)*32;
      tile.height=Math.ceil(h/32)*32;
      s.tileCtx=tile.getContext('2d');
      s.tileImage=s.tileCtx.createImageData(tile.width,tile.height);
      s.tilePixels=new Uint32Array(s.tileImage.data.buffer);
    }
    const pixels=s.tilePixels;
    pixels.fill(0);
    const palette=this.packedInks ??= new Map();
    if (palette.size>4096) palette.clear();
    for (const [k,sample] of s.cells) {
      if (!shared && this.owner[k]!==s.fish.smallFishId) continue;
      const ink=sample[1];
      let color=palette.get(ink);
      if (color===undefined) {
        const rgb=ink.match(/\d+/g).map(Number);
        color=new Uint32Array(Uint8Array.of(...rgb,255).buffer)[0];
        palette.set(ink,color);
      }
      pixels[(Math.floor(k/this.cols)-top)*tile.width+k%this.cols-left]=color;
    }
    s.tileCtx.putImageData(s.tileImage,0,0,0,0,w,h);
    s.ctx.imageSmoothingEnabled=false;
    s.ctx.drawImage(tile,0,0,w,h,0,0,w*this.cw,h*this.ch);
  }
  paint(s, shared = false) {
    const { cells, ctx, canvas } = s,
      { cw, ch, cols } = this;
    let l = Infinity,
      r = -1,
      t = Infinity,
      b = -1;
    for (const k of cells.keys())
      if (shared || this.owner[k] === s.fish.smallFishId) {
        const x = k % cols,
          y = Math.floor(k / cols);
        l = Math.min(l, x);
        r = Math.max(r, x);
        t = Math.min(t, y);
        b = Math.max(b, y);
      }
    if (r < 0) {
      canvas.hidden = true;
      return;
    }
    canvas.hidden = false;
    const width = Math.ceil((r - l + 1) * cw),
      height = Math.ceil((b - t + 1) * ch);
    const bucketW = Math.ceil(width / 16) * 16,
      bucketH = Math.ceil(height / 16) * 16;
    // A moving school crosses bucket boundaries repeatedly. Keep spare pixels
    // until the occupied region shrinks appreciably to avoid reallocating the surface.
    if (shared ? canvas.width < bucketW || canvas.width > 2 * bucketW : canvas.width !== bucketW)
      canvas.width = bucketW;
    if (shared ? canvas.height < bucketH || canvas.height > 2 * bucketH : canvas.height !== bucketH)
      canvas.height = bucketH;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    canvas.style.transform =
      'matrix(var(--inverse-zoom,1),0,0,var(--inverse-zoom,1),var(--camera-inverse-x,0),var(--camera-inverse-y,0)) ' +
      'translate(' + l*cw + 'px,' + t*ch + 'px)';
    canvas.style.zIndex = Depth.order(s.fish.along);
    if (cells.size > 2048 && cells.size > (r-l+1)*(b-t+1)*.2 && !this.controls.inspect) {
      this.paintDense(s,l,t,r,b,shared);
      return;
    }
    s.tile = s.tileCtx = s.tileImage = s.tilePixels = undefined;
    for (const [k, [glyph, ink, d]] of cells) {
      if (!shared && this.owner[k] !== s.fish.smallFishId) continue;
      const x = ((k % cols) - l) * cw,
        y = (Math.floor(k / cols) - t) * ch;
      if (this.controls.inspect === 'ascii') {
        const left = Math.round(x),
          top = Math.round(y),
          width = Math.round(x + cw) - left,
          height = Math.round(y + ch) - top;
        const tile = this.glyphTile(glyph, ink);
        ctx.drawImage(
          this.atlas,
          (tile % 64) * 8,
          Math.floor(tile / 64) * 24 + 5,
          8,
          14,
          left,
          top,
          width,
          height
        );
        continue;
      }
      ctx.fillStyle = ink;
      if (this.controls.inspect === 'depth') {
        const gray = Math.max(0, Math.min(255, 128 - (d - s.depth) * 80));
        ctx.fillStyle = 'rgb(' + [gray, gray, gray].join(' ') + ')';
      }
      ctx.fillRect(x, y, cw, ch);
    }
    if (s.lines || this.controls.inspect === 'spine') {
      ctx.save();
      ctx.translate(-l * cw, -t * ch);
      ctx.strokeStyle = '#72edb0';
      ctx.beginPath();
      if (this.controls.inspect === 'spine') {
        for (const [i, p] of s.spine.entries()) {
          if (i) ctx.lineTo(...p);
          else ctx.moveTo(...p);
        }
      } else
        for (const [x, y, bx, by, cx, cy, nx, ny] of s.lines) {
          if (this.controls.inspect === 'wire') {
            ctx.moveTo(x, y);
            ctx.lineTo(bx, by);
            ctx.lineTo(cx, cy);
            ctx.closePath();
          } else {
            const a = (x + bx + cx) / 3,
              b = (y + by + cy) / 3;
            ctx.moveTo(a, b);
            ctx.lineTo(a + nx * 9, b + ny * 9);
          }
        }
      ctx.stroke();
      ctx.restore();
    }
  }
  draw(now, reef) {
    if (now - this.last < 1000 / 30 - 1) return;
    const dt = Math.min(0.15, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    for (const [fish, s] of this.instances) if (!this.enabled || !FishWorld.fish.has(fish)) this.remove(s);
    if (!this.enabled || !this.hasFish()) {
      this.schoolCanvas?.canvas.remove();
      this.schoolCanvas = null;
      return;
    }
    const v = (this.view = reef.view),
      cam = FishWorld.camera;
    const reach = v.cameraReach;
    this.clipNear = 0.1 - reach;
    this.clipFar = reach;
    this.zoom = cam.scale;
    this.panX = cam.x;
    this.panY = cam.y;
    this.cw = this.ch = BedField.pixelSize;
    if (this.controls.inspect === 'ascii') {
      const displayZoom = cam.scale * (this.controls.magnify || 1);
      this.cw = Math.min(BedField.cellWidth, 2.5 * Math.sqrt(displayZoom));
      this.ch = this.cw * BedField.cellHeight / BedField.cellWidth;
    }
    this.cols = Math.ceil(v.w / this.cw);
    this.rows = Math.ceil(v.h / this.ch);
    const n = this.cols * this.rows;
    if (this.depth?.length !== n) {
      this.depth = new Float32Array(n);
      this.owner = new Int32Array(n);
    }
    this.depth.fill(Infinity);
    this.owner.fill(-1);
    const stats = { deform: 0, raster: 0, compose: 0, lods: [0, 0, 0, 0, 0], cells: 0 };
    for (const f of FishWorld.fish) {
      if (!this.supports(f)) continue;
      const s = this.instances.get(f) ?? this.create(f),
        p = s.pose;
      const { shape, models } = s.profile;
      p.update(f, v, dt);
      const ctl = this.controls;
      if (ctl.fixed) Object.assign(p, ctl.fixed);
      if (ctl.manual) Object.assign(p, ctl.manual);
      if (ctl.paused) {
        s.heldSpeed ??= p.speed;
        p.speed = s.heldSpeed;
      } else s.heldSpeed = undefined;
      p.phase +=
        2 *
        Math.PI *
        shape.frequency *
        (0.2 + 0.8 * p.speed) *
        ctl.frequency *
        (ctl.paused ? ctl.step || 0 : dt);
      const centre = v.projectWorld(p.x, p.y, p.z),
        px = centre.x * cam.scale + cam.x,
        py = centre.y * cam.scale + cam.y;
      const scale = (s.bodyLength * cam.scale * (ctl.magnify || 1)) / shape.length;
      s.cells?.clear();
      if (scale<=200) s.samplePool=undefined;
      if (px + scale < 0 || px - scale > v.w || py + scale < 0 || py - scale > v.h) {
        s.canvas.hidden = true;
        continue;
      }
      const foreshorten = Math.hypot(
        Math.cos(p.pitch) * Math.cos(p.yaw) * v.cosY - Math.cos(p.pitch) * Math.sin(p.yaw) * v.sinY,
        Math.cos(p.pitch) * Math.sin(p.yaw + Math.atan2(v.sinY, v.cosY)) * v.sinP - Math.sin(p.pitch) * v.cosP
      );
      s.lod = this.chooseLOD(
        s,
        (scale * scale * (shape.projectedArea[0] + shape.projectedArea[1] * foreshorten)) / (this.cw * this.ch)
      );
      stats.lods[s.lod]++;
      let start = performance.now();
      const mesh = models[s.lod],
        xyz = this.transform(mesh, p, s.lod, s),
        length = scale / (v.scale * cam.scale);
      if (ctl.inspect === 'spine') {
        const verts = this.transform(
          { shape, vertices: shape.sections.map(([x]) => [x, 0, 0, -1, 0]) },
          p,
          s.lod,
          {}
        );
        s.spine = shape.sections.map((_, i) => [px + verts[3 * i] * scale, py + verts[3 * i + 1] * scale]);
      }
      stats.deform += performance.now() - start;
      start = performance.now();
      s.depth = -centre.along * v.cosP - p.y * v.sinP;
      if (s.lod >= 3 && !ctl.inspect) this.stamp(s, xyz, mesh, px, py, scale, length, reef);
      else this.raster(s, xyz, mesh, px, py, scale, length, s.depth, reef);
      stats.raster += performance.now() - start;
      stats.cells += s.cells.size;
    }
    const start = performance.now();
    if (
      this.instances.size >= 16 &&
      this.instances.size === FishWorld.fish.size &&
      !decorations.length &&
      !BubbleBurst.live.length &&
      !this.controls.inspect &&
      !FishWorld.camera.target
    )
      this.paintSchool();
    else {
      if (this.schoolCanvas) this.schoolCanvas.canvas.hidden = true;
      for (const s of this.instances.values()) if (s.cells) this.paint(s);
    }
    stats.compose = performance.now() - start;
    this.stats = stats;
    this.controls.step = 0;
  }
}
window.fishL2 = new FishAsciiRenderer([SardineShape, ClownfishShape, BlueTangShape, YellowTangShape]);
