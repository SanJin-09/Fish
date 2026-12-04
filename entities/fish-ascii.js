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
  displayLength(fish) {
    const length = fish.bodyLength ?? fish.visualRestLength ?? fish.schooling.perception / FishTraits.schooling.perception;
    const shape=this.profiles.get(fish.speciesKey).shape;
    const morph=this.instances.get(fish)?.morph ?? shape.morphAmount?.(fish) ?? 0;
    return length * (shape.displayScale ?? 1) * (1+morph*(shape.morphLengthGain ?? 0));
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
      bodyLength: this.displayLength(f),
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
    let morph = state.morph ?? 0;
    let key;
    if (lod >= 3 && !ctl.inspect) {
      const bins = [
        Math.round((yaw * 12) / Math.PI) % 24,
        Math.round(pitch * 6),
        Math.round(roll * 5),
        Math.round((phase * 4) / Math.PI) % 8,
        Math.round(speed * 3)
      ];
      if (mesh.morphDelta) {
        morph=Math.round(morph*4)/4;
        bins.push(morph);
      }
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
    const turnBend = mesh.shape.turnBend ?? .18;
    const stroke = (mesh.shape.strokeAngle ?? 0) * finBeat * (.35+.65*Math.min(speed,1.5));
    const strokeSide = Math.sin(stroke), strokeLift = Math.cos(stroke)-1;
    const tailBeat = Math.sin(phase - mesh.shape.wave - .35);
    const sinPhase = Math.sin(phase),
      cosPhase = Math.cos(phase);
    const basis = (mesh.waveBasis ??= ParametricFish.waveBasis(mesh));
    for (let i = 0; i < mesh.vertices.length; i++) {
      const [s, restH, restW, hinge, flutter, lateralFin] = mesh.vertices[i];
      const delta=mesh.morphDelta, k=3*i;
      const h=delta ? restH+morph*delta[k+1] : restH;
      const w=delta ? restW+morph*delta[k+2] : restW;
      if (s !== lastS) {
        const j = 4 * i;
        bend = amp * (sinPhase * basis[j] + cosPhase * basis[j + 1]) + turnBend * roll * s * s;
        slope = amp * (sinPhase * basis[j + 2] + cosPhase * basis[j + 3]) + 2 * turnBend * roll * s;
        lateralScale = ctl.girth / Math.hypot(1, slope);
        lastS = s;
      }
      const side = w * lateralScale;
      const forward = mesh.shape.pivot - s + slope * side - (delta ? morph*delta[k] : 0);
      const flap = hinge >= 0 ? flutter * (s - hinge) * 5 : 0;
      let dy = h * ctl.girth + (lateralFin ? 0 : flap * finBeat);
      let lateral = side + bend + (lateralFin ? flap * tailBeat : 0);
      const lever = mesh.vertices[i][6];
      if (lever) {
        const sweep = Math.sign(lever)*strokeSide;
        dy += (lever*strokeLift - w*sweep)*ctl.girth;
        lateral += (lever*sweep + w*strokeLift)*ctl.girth;
      }
      const up = dy * cr - lateral * sr,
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
  groundLift(field,mesh,xyz,p,length) {
    const v=this.view;
    // Small world-space separation, independent of zoom, DPR or pixel size.
    const margin=.015;
    let bottom=Infinity;
    for(let k=0;k<3*mesh.vertices.length;k+=3)
      bottom=Math.min(bottom,p.y-length*(xyz[k+1]*v.cosP+xyz[k+2]*v.sinP));
    if(bottom>=field.groundMax+margin) return 0;

    // Extend the footprint a short way up the approaching slope. Always
    // include the current footprint, even on a sudden turn or at rest.
    const vx=p.velocity.x, vz=p.velocity.z;
    const ahead=Math.min(.12,.2*length/(Math.hypot(vx,vz)||1));
    const dx=vx*ahead, dz=vz*ahead;
    let lift=0;
    for(const indices of mesh.groundPatches()) {
      let low=Infinity, left=Infinity, right=-Infinity, far=Infinity, near=-Infinity;
      for(const i of indices) {
        const k=3*i, lateral=xyz[k]*length, down=xyz[k+1]*length, depth=xyz[k+2]*length;
        const along=down*v.sinP-depth*v.cosP;
        const x=p.x+lateral*v.cosY+along*v.sinY, z=p.z-lateral*v.sinY+along*v.cosY;
        low=Math.min(low,p.y-down*v.cosP-depth*v.sinP);
        left=Math.min(left,x); right=Math.max(right,x);
        far=Math.min(far,z); near=Math.max(near,z);
      }
      if (low+lift>=field.groundMax+margin) continue;
      const bed=field.groundCeiling(left+Math.min(0,dx),right+Math.max(0,dx),
        far+Math.min(0,dz),near+Math.max(0,dz));
      lift=Math.max(lift,bed+margin-low);
    }
    return lift;
  }
  screenLift(fish) {
    return this.instances.get(fish)?.liftPixels ?? 0;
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
    if (env.packed) {
      const bytes = this.colorBytes ??= new Uint8Array(4);
      this.colorWord ??= new Uint32Array(bytes.buffer);
      bytes[0] = channel(base[0], env.waterColor[0]);
      bytes[1] = channel(base[1], env.waterColor[1]);
      bytes[2] = channel(base[2], env.waterColor[2]);
      bytes[3] = 255;
      return this.colorWord[0];
    }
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
  raster(s, xyz, mesh, px, py, scale, worldLength, depth, reef, stamp = false, pixels = null) {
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
    const cells = pixels ? null : (s.cells ??= new Map());
    cells?.clear();
    const env = stamp ? null : this.lighting(s);
    if (pixels) env.packed = true;
    const smoothInks = vertexLight ? Object.create(null) : null;
    const reuse = !stamp && !pixels && !this.controls.inspect;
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
      const pattern = mesh.dorsal[ai] !== undefined && mesh.lod < (mesh.shape.patternLevels ?? 5) && mesh.shape.surfaceMaterial;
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
      // Edge functions are affine under the tank's orthographic projection.
      const unit = 1/(scale*area);
      const duX=cw*vy*unit, duY=-ch*vx*unit, dvX=-cw*uy*unit, dvY=ch*ux*unit;
      const dx0=(x0+.25)*cw-ax, dy0=(y0+.25)*ch-ay;
      const startU=(dx0*vy-dy0*vx)*unit, startV=(dy0*ux-dx0*uy)*unit;
      const duSample=.5*(duX+duY), dvSample=.5*(dvX+dvY);
      for (let j = y0; j <= y1; j++) {
        let u0=startU+(j-y0)*duY, v0=startV+(j-y0)*dvY;
        for (let i = x0; i <= x1; i++, u0+=duX, v0+=dvX) {
          // Fixed diagonal subcell samples retain slender tail lobes at small sizes.
          let nearest = Infinity,
            coverage = 0, sampleU = 0, sampleV = 0;
          for (let sample=0; sample<2; sample++) {
            const u=u0+sample*duSample, w=v0+sample*dvSample;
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
            region = pattern(x, h, mat, mesh.lod);
          }
          if (stamp) {
            if (!cells.has(k) || nearest < cells.get(k)[2])
              cells.set(k, [glyph, region, nearest, diffuse, specular, fill]);
            continue;
          }
          if (pattern && vertexLight) {
            const level = Math.round(32*(vertexLight[ai] + sampleU*(vertexLight[bi]-vertexLight[ai])
              + sampleV*(vertexLight[ci]-vertexLight[ai])));
            const ramp = smoothInks[region] ??= [];
            ink = ramp[level] ??= this.ink(region,level/32,env);
          } else if (pattern) {
            patternedInks ??= Object.create(null);
            ink = patternedInks[region] ??= this.ink(region,light,env);
          } else ink ??= this.ink(mat, light, env);
          this.depth[k] = nearest;
          if (pixels) {
            if (this.owner[k] !== s.fish.smallFishId) s.written++;
            this.owner[k] = s.fish.smallFishId;
            pixels[k] = ink;
            continue;
          }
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
  }
  // Small views cache glyphs, material and relative surface depth. Translation,
  // water colour and scene occlusion remain live for each school member.
  stamp(s, xyz, mesh, px, py, scale, length, reef, pixels = null) {
    const { cw, ch, cols } = this,
      span = Math.min(s.lod === 4 ? mesh.shape.thumbnailSpan ?? 3 : Infinity, Math.max(1, Math.round((scale / cw) * 2) / 2));
    this.stamps ??= new WeakMap();
    let variants = this.stamps.get(xyz);
    if (!variants) {
      variants = new Map();
      this.stamps.set(xyz, variants);
    }
    // A subcell shift matters when a tubular body is only one cell high.
    const bins = mesh.shape.stampOffsets ?? 1;
    const fx = Math.floor((px/cw-Math.floor(px/cw))*bins);
    const fy = Math.floor((py/ch-Math.floor(py/ch))*bins);
    const variant = (2*span*bins+fx)*bins+fy;
    let sprite = variants.get(variant);
    if (!sprite) {
      const tile = Object.create(this),
        pad = Math.ceil(span) + 2;
      tile.cols = tile.rows = pad * 2 + 1;
      const temp = {};
      tile.raster(temp, xyz, mesh, (pad + (fx+.5)/bins) * cw, (pad + (fy+.5)/bins) * ch, span * cw, 1, 0, null, true);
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
      variants.set(variant, sprite);
    }
    const cells = pixels ? null : (s.cells ??= new Map()),
      ix = Math.floor(px / cw),
      iy = Math.floor(py / ch);
    const env = this.lighting(s),
      sky = FishWorld.sunlight;
    if (pixels) env.packed = true;
    for (const [dx, dy, glyph, mat, offset, diffuse, specular, fill] of sprite) {
      const x = ix + dx,
        y = iy + dy,
        k = y * cols + x,
        d = s.depth + offset * length;
      if (x < 0 || y < 0 || x >= cols || y >= this.rows || !this.visibleCell(k, d, reef)) continue;
      this.depth[k] = d;
      this.owner[k] = s.fish.smallFishId;
      const ink = this.ink(mat, this.irradiance(sky, diffuse, specular, fill), env);
      if (pixels) {
        pixels[k] = ink;
        s.written++;
      } else cells.set(k, [glyph, ink, d]);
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
  packedColor(ink) {
    let color=this.packedInks.get(ink);
    if (color === undefined) {
      const rgb=ink.match(/\d+/g).map(Number);
      color=new Uint32Array(Uint8Array.of(...rgb,255).buffer)[0];
      this.packedInks.set(ink,color);
    }
    return color;
  }
  canBatch() {
    return FishWorld.fish.size >= 16 && !decorations.length && !BubbleBurst.live.length &&
      !this.controls.inspect && !FishWorld.camera.target;
  }
  // Estimate the small end-on footprint before allocating a screen-sized tile.
  // A mixed DOM/L2 tank needs individual canvases for interleaved depth order.
  useDirectSurface() {
    if (!this.canBatch()) return false;
    let cells = 0;
    for (const fish of FishWorld.fish) {
      const shape = this.profiles.get(fish.speciesKey)?.shape;
      if (!shape) return false;
      const length = (fish.bodyLength ?? fish.visualRestLength ?? 0) * (shape.displayScale ?? 1) / shape.length;
      cells += length * length * shape.projectedArea[0] / (this.cw*this.ch);
    }
    return cells > Math.max(2048,.01*this.cols*this.rows);
  }
  prepareSchool(dense, first) {
    let group = this.schoolCanvas;
    if (!group?.canvas.isConnected || group.dense !== dense) {
      group?.canvas.remove();
      const canvas = document.createElement('canvas');
      canvas.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;image-rendering:pixelated;transform-origin:0 0';
      first.canvas.parentElement.append(canvas);
      group = this.schoolCanvas = { canvas, ctx: canvas.getContext('2d'), dense, cells: new Map() };
    }
    group.fish = first.fish;
    if (dense) {
      // This branch is panorama-only. One texel maps to one screen cell.
      // Reuse the global cell index instead of merging and re-indexing Maps.
      const {canvas,ctx} = group;
      if (!group.image || canvas.width !== this.cols || canvas.height !== this.rows) {
        canvas.width=this.cols; canvas.height=this.rows;
        canvas.style.width=this.cols*this.cw+'px';
        canvas.style.height=this.rows*this.ch+'px';
        group.image=ctx.createImageData(this.cols,this.rows);
        group.pixels=new Uint32Array(group.image.data.buffer);
      }
      group.pixels.fill(0);
      this.packedInks ??= new Map();
      if (this.packedInks.size>4096) this.packedInks.clear();
      canvas.hidden=false;
      canvas.style.zIndex=Depth.order(first.fish.along);
    } else group.cells.clear();
    return group;
  }
  paintSchool(totalCells) {
    const dense = totalCells > Math.max(2048,.01*this.cols*this.rows);
    const group = this.prepareSchool(dense, this.instances.values().next().value);
    for (const s of this.instances.values()) {
      s.canvas.hidden = true;
      if (!s.cells) continue;
      for (const [k, sample] of s.cells) {
        if (this.owner[k] !== s.fish.smallFishId) continue;
        if (dense) group.pixels[k]=this.packedColor(sample[1]);
        else group.cells.set(k,sample);
      }
    }
    if (dense) group.ctx.putImageData(group.image,0,0);
    else this.paint(group, true);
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
      pixels[(Math.floor(k/this.cols)-top)*tile.width+k%this.cols-left]=this.packedColor(sample[1]);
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
    if (!this.controls.inspect && (shared ? cells.size > 2048 :
      cells.size > 120 && cells.size > (r-l+1)*(b-t+1)*.12)) {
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
    const direct = this.useDirectSurface();
    let group;
    for (const f of FishWorld.fish) {
      if (!this.supports(f)) continue;
      const s = this.instances.get(f) ?? this.create(f),
        p = s.pose;
      if (direct) {
        if (!group) {
          const start = performance.now();
          group = this.prepareSchool(true, s);
          stats.compose += performance.now()-start;
        }
        s.canvas.hidden = true;
        s.written = 0;
      }
      const { shape, models } = s.profile;
      p.update(f, v, dt);
      const ctl = this.controls;
      if (ctl.fixed) Object.assign(p, ctl.fixed);
      if (ctl.manual) Object.assign(p, ctl.manual);
      if (ctl.paused) {
        s.heldSpeed ??= p.speed;
        p.speed = s.heldSpeed;
      } else s.heldSpeed = undefined;
      const cadence = shape.idleFrequency === undefined
        ? shape.frequency * (.2 + .8*p.speed)
        : shape.idleFrequency + (shape.frequency-shape.idleFrequency)*p.speed;
      const held = FishWorld.heldFish === f;
      p.phase += 2*Math.PI*(held ? 7 : cadence)*ctl.frequency*(ctl.paused ? ctl.step || 0 : dt);
      const centre = v.projectWorld(p.x, p.y, p.z),
        px = centre.x * cam.scale + cam.x,
        baseY = centre.y * cam.scale + cam.y;
      if (shape.morphAmount) {
        const target=ctl.morphOverride ?? shape.morphAmount(f);
        s.morph ??= target;
        const elapsed=ctl.paused ? ctl.step || 0 : dt;
        s.morph += (target-s.morph)*(1-Math.exp(-shape.morphResponse*elapsed));
      }
      s.bodyLength = this.displayLength(f);
      const scale = (s.bodyLength * cam.scale * (ctl.magnify || 1)) / shape.length;
      s.cells?.clear();
      // Discard a portrait's large allocation after returning to the overview.
      if (s.samplePool?.length > 2048 && scale <= 200) s.samplePool=undefined;
      if (f.el.style.visibility === 'hidden' || px + scale < 0 || px - scale > v.w || baseY + scale < 0) {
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

      let start = performance.now();
      // Apply the struggle only to this rendering pose, leaving steering and the
      // smoothed orientation available for a continuous release.
      const pose = held ? Object.assign(s.gripPose ??= {}, p, {
        yaw: p.yaw + .19*Math.sin(p.phase), roll: p.roll + .22*Math.cos(p.phase), speed: 1.5
      }) : p;
      const mesh = models[s.lod],
        xyz = this.transform(mesh, pose, s.lod, s),
        length = scale / (v.scale * cam.scale);
      // A pinned lab pose is an explicit world coordinate (also used to probe
      // depth). Free-swimming fish keep their simulated position and velocity.
      let alongLift=0;
      if (ctl.fixed) s.lift=0;
      else if (held) {
        // A held centre follows the pointer ray. Moving up that ray changes
        // its footprint, so check the sand again at each proposed position.
        // At the near boundary only vertical clearance is still available.
        const span=v.swimSpan(f.drawX ?? f.x);
        const room=Math.max(0,span.near-centre.along);
        const probe=Object.assign(s.gripOrigin ??= {},p);
        let rise=0;
        for(let i=0;i<4;i++) {
          const needed=this.groundLift(reef.field,mesh,xyz,probe,length);
          if(needed<=.00001) break;
          rise+=needed;
          alongLift=Math.min(room,rise*v.cosP/v.sinP);
          probe.x=p.x+alongLift*v.sinY;
          probe.z=p.z+alongLift*v.cosY;
          probe.y=p.y+rise;
        }
        s.lift=rise+this.groundLift(reef.field,mesh,xyz,probe,length);
      } else {
        const required=this.groundLift(reef.field,mesh,xyz,p,length);
        const elapsed=ctl.paused ? ctl.step || 0 : dt;
        s.lift=Math.max(required,(s.lift || 0)*Math.exp(-8*elapsed));
      }
      s.worldY=p.y+s.lift;
      s.gripAlong=alongLift;
      s.liftPixels=(s.lift*v.cosP-alongLift*v.sinP)*v.scale;
      const py=baseY-s.liftPixels*cam.scale;
      if (py+scale<0 || py-scale>v.h) {
        s.canvas.hidden=true;
        continue;
      }
      stats.lods[s.lod]++;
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
      s.depth = -(centre.along+alongLift) * v.cosP - s.worldY * v.sinP;
      if (s.lod >= 3 && !ctl.inspect) this.stamp(s, xyz, mesh, px, py, scale, length, reef, group?.pixels);
      else this.raster(s, xyz, mesh, px, py, scale, length, s.depth, reef, false, group?.pixels);
      stats.raster += performance.now() - start;
      stats.cells += direct ? s.written : s.cells.size;
    }
    const start = performance.now();
    if (group) group.ctx.putImageData(group.image,0,0);
    else if (this.canBatch() && this.instances.size === FishWorld.fish.size) this.paintSchool(stats.cells);
    else {
      if (this.schoolCanvas) this.schoolCanvas.canvas.hidden = true;
      for (const s of this.instances.values()) if (s.cells) this.paint(s);
    }
    stats.compose += performance.now() - start;
    this.stats = stats;
    this.controls.step = 0;
  }
}
window.fishL2 = new FishAsciiRenderer([SardineShape, ClownfishShape, BlueTangShape, YellowTangShape,
  EmperorAngelfishShape, TrevallyShape, CornetfishShape, GrouperShape, MahiMahiShape, SunfishShape,
  BlacktipShape, PorcupineShape]);
