// A fish and a receiving surface lie on the same light ray when their
// (x - slope*y, z) coordinates match. Bin ellipses in that plane so a
// terrain sample only tests nearby casters, including on vertical rock faces.
class FishShadows {
  static tileSize = 4;
  static textureWidth = 256;
  data = new Float32Array(4 * FishShadows.textureWidth);
  bins = [];
  active = false;

  update(view, field, fish, renderer, minute) {
    this.active = false;
    if (!fish.size) return;
    this.slope = 1.45 * Math.sin((minute - 720) * Math.PI / 720);
    const pad = Math.max(Math.abs(field.minHeight), Math.abs(field.maxHeight)) * Math.abs(this.slope);
    const tile = FishShadows.tileSize;
    this.x = field.x - pad;
    this.z = field.z;
    this.cols = Math.ceil((field.width + 2*pad) / tile);
    this.rows = Math.ceil(field.depth / tile);
    for (const bin of this.bins) if (bin) bin.length = 0;
    let size = this.cols * this.rows;
    for (const f of fish) {
      if (f.el.style.visibility === 'hidden') continue;
      const state = renderer?.supports(f) ? renderer.instances.get(f) : undefined;
      const p = state?.pose?.previousView === view ? state.pose :
        view.swimWorld(f.drawX ?? f.x, f.drawY ?? f.y, f.drawZ ?? f.z);
      const along = state?.gripAlong || 0;
      const y = p.y + (state?.lift || 0);
      const x = p.x + along*view.sinY - this.slope*y, z = p.z + along*view.cosY;
      const length = state?.bodyLength ?? f.bodyLength ?? f.visualRestLength ?? f.art?.width ??
        (f.schooling?.perception / FishTraits.schooling.perception);
      if (!(length > 0)) continue;
      const yaw = state?.pose.yaw ?? -Math.atan2(view.sinY, view.cosY);
      const a = Math.max(.03, length * .48 / view.scale);
      const b = a * .32;
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const rx = Math.hypot(a*c, b*s), rz = Math.hypot(a*s, b*c);
      const left = Math.max(0, Math.floor((x-rx-this.x)/tile));
      const right = Math.min(this.cols-1, Math.floor((x+rx-this.x)/tile));
      const far = Math.max(0, Math.floor((z-rz-this.z)/tile));
      const near = Math.min(this.rows-1, Math.floor((z+rz-this.z)/tile));
      const ellipse = [x,z,y,0,c/a,s/a,-s/b,c/b];
      for (let j=far; j<=near; j++) for (let i=left; i<=right; i++) {
        (this.bins[j*this.cols+i] ??= []).push(ellipse);
        size += 2;
        this.active = true;
      }
    }
    if (!this.active) return;
    const width = FishShadows.textureWidth;
    if (this.data.length < 4*size) {
      this.data = new Float32Array(4 * width * 2**Math.ceil(Math.log2(size/width)));
    }
    let offset = this.cols*this.rows;
    for (let i=0; i<this.cols*this.rows; i++) {
      const bin = this.bins[i];
      this.data[i*4] = offset;
      this.data[i*4+1] = bin?.length ?? 0;
      if (bin) for (const ellipse of bin) {
        this.data.set(ellipse, offset*4);
        offset += 2;
      }
    }
  }

  // Canvas counterpart of fishShade in the reef shader.
  shade(x,y,z,sunlight) {
    if (!this.active) return 1;
    x -= this.slope*y;
    const tile = FishShadows.tileSize;
    const i = Math.floor((x-this.x)/tile), j = Math.floor((z-this.z)/tile);
    if (i<0 || i>=this.cols || j<0 || j>=this.rows) return 1;
    const bin = this.bins[j*this.cols+i];
    let darkness = 0;
    if (bin) for (const e of bin) {
      const gap = e[2]-y;
      if (gap < 0) continue;
      const dx = x-e[0], dz = z-e[1];
      const r2 = (dx*e[4]+dz*e[5])**2 + (dx*e[6]+dz*e[7])**2;
      if (r2>=1) continue;
      const edge = Math.min(1, (1-r2)*2.5);
      darkness = Math.max(darkness, edge*edge*(3-2*edge)/(1+.42*gap));
    }
    return 1-darkness*(.12+.52*sunlight);
  }
}
