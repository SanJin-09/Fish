// Authored rocks live in world space for the lifetime of the aquarium.
class RockBed {
  constructor() {
    this.rocks = [];
    this.version = 0;
  }

  clear() {
    this.rocks.length = 0;
    this.version++;
  }

  stamp(view,field,x,y,radius,zoom) {
    const count = Math.max(1,Math.round(radius*radius/600));
    for (let i=0; i<count; i++) {
      const angle = Math.random()*Math.PI*2;
      const offset = i === 0 ? 0 : radius*Math.sqrt(Math.random())/zoom;
      const p = Seabed.hit(view,field,x+Math.cos(angle)*offset,y+Math.sin(angle)*offset,field.ground);
      if (!p) continue;
      const size = .38+1.32*Math.random()**1.65;
      const sx = size*(1+.34*Math.random()), sz = size*(.70+.32*Math.random());
      if (this.rocks.some(r => Math.abs(r.x-p.x)<sx+r.sx &&
        Math.hypot(r.x-p.x,r.z-p.z)<.58*(sx+r.sx))) continue;
      this.rocks.push({x:p.x,y:TankView.bedHeight(p.x,p.z),z:p.z,sx,sz,sy:size*(.43+.36*Math.random()),
        tiltX:(Math.random()-.5)*.36,angle:Math.random()*Math.PI,tiltZ:(Math.random()-.5)*.32,warmth:Math.random()});
      this.version++;
    }
  }
}

// World-space upper surface used for horizon shadows and ambient occlusion.
// Static rocks contribute ellipsoid envelopes; the GPU still draws their faceted meshes.
class BedField {
  static fog = .71;
  static nightAmbient = .20;
  static cellWidth = 7;
  static cellHeight = 11;
  static glyphs = ' .:-=+oxO%#@';
  static variants = " ',~==cx0%#@";
  static sun = [-.72,.24,-.65].map(v => v/Math.hypot(.72,.24,.65));
  static rockTint = [.135,.42,.88];

  constructor(view, rocks) {
    const corners = [[0,0],[view.w,0],[0,view.h],[view.w,view.h]].map(([x,y]) => view.flatAt(x,y));
    // Relief can project beyond the reference plane. Also include offscreen shadow casters.
    const pad = 3*view.cosP/view.sinP + 7;
    this.x = Math.min(...corners.map(p => p.x))-pad;
    this.z = Math.min(...corners.map(p => p.z))-pad;
    this.width = Math.max(...corners.map(p => p.x))+pad-this.x;
    this.depth = Math.max(...corners.map(p => p.z))+pad-this.z;
    this.cols = Math.min(512, Math.ceil(this.width*7)+1);
    this.rows = Math.min(512, Math.ceil(this.depth*7)+1);
    this.dx = this.width/(this.cols-1);
    this.dz = this.depth/(this.rows-1);
    this.heights = new Float32Array(this.cols*this.rows);
    for (let j=0; j<this.rows; j++) {
      for (let i=0; i<this.cols; i++)
        this.heights[j*this.cols+i] = TankView.bedHeight(this.x+i*this.dx,this.z+j*this.dz);
    }
    this.ground = this.heights.slice();
    this.setRocks(rocks);
  }

  setRocks(rocks) {
    this.heights.set(this.ground);
    for (const rock of rocks) this.addRock(rock);
    this.minHeight = Infinity;
    this.maxHeight = -Infinity;
    for (const y of this.heights) {
      this.minHeight = Math.min(this.minHeight,y);
      this.maxHeight = Math.max(this.maxHeight,y);
    }
  }

  addRock(rock) {
    const radius = Math.max(rock.sx,rock.sz), c = Math.cos(rock.angle), s = Math.sin(rock.angle);
    const i0 = Math.max(0,Math.ceil((rock.x-radius-this.x)/this.dx));
    const i1 = Math.min(this.cols-1,Math.floor((rock.x+radius-this.x)/this.dx));
    const j0 = Math.max(0,Math.ceil((rock.z-radius-this.z)/this.dz));
    const j1 = Math.min(this.rows-1,Math.floor((rock.z+radius-this.z)/this.dz));
    for (let j=j0; j<=j1; j++) {
      for (let i=i0; i<=i1; i++) {
        const x = this.x+i*this.dx-rock.x, z = this.z+j*this.dz-rock.z;
        const r2 = ((c*x-s*z)/rock.sx)**2 + ((s*x+c*z)/rock.sz)**2;
        if (r2 >= 1) continue;
        const idx = j*this.cols+i;
        this.heights[idx] = Math.max(this.heights[idx],rock.y+rock.sy*Math.sqrt(1-r2));
      }
    }
  }

  sample(x,z, values = this.heights) {
    const u = Math.max(0,Math.min(this.cols-1.00001,(x-this.x)/this.dx));
    const v = Math.max(0,Math.min(this.rows-1.00001,(z-this.z)/this.dz));
    const i = Math.floor(u), j = Math.floor(v), k = j*this.cols+i;
    const tx = u-i, tz = v-j;
    return (values[k]*(1-tx)+values[k+1]*tx)*(1-tz)
      + (values[k+this.cols]*(1-tx)+values[k+this.cols+1]*tx)*tz;
  }
}
