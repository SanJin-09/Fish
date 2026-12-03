// Painted decorations live in world space for the lifetime of the aquarium.
class DecorationBed {
  static minRockSize = .80*Math.cbrt(2);
  static maxRockSize = 2.80*Math.cbrt(2);
  static brushAttempts = 9;

  constructor() {
    this.rocks = [];
    this.version = 0; // Rock changes require rebuilding the solid height field.
    this.tufts = [];
    this.grassVersion = 0;
  }

  clear() {
    this.tufts.length = 0;
    this.grassVersion++;
    this.rocks.length = 0;
    this.version++;
  }

  clearance(p,items,radiusKey) {
    let gap = Infinity;
    for (const item of items) {
      gap = Math.min(gap, Math.hypot(p.x-item.x,p.z-item.z)-item[radiusKey]);
      if (gap <= 0) break;
    }
    return gap;
  }

  stamp(view,field,x,y,radius,zoom,kind = 'rock') {
    const count = Math.max(1,Math.round(radius*radius/600));
    const reach = radius/zoom, attempts = DecorationBed.brushAttempts;
    for (let i=0; i<count; i++) {
      const rotation = Math.random()*Math.PI*2;
      for (let attempt=0; attempt<attempts; attempt++) {
        // First slot targets the cursor. Retries fan out across distinct parts
        // of the brush even if the random number generator repeats a value.
        const offset = attempt === 0 ? (i === 0 ? 0 : reach*Math.sqrt(Math.random()))
          : reach*Math.sqrt(attempt/(attempts-1));
        const angle = rotation+attempt*Math.PI*(3-Math.sqrt(5));
        const p = Seabed.hit(view,field,x+Math.cos(angle)*offset,y+Math.sin(angle)*offset,field.ground);
        if (!p) continue;
        const planted=kind==='grass' ? this.plantTuft(p) : this.placeRock(p);
        if (planted) break;
      }
    }
  }

  placeRock(p) {
    const gap = Math.min(this.clearance(p,this.rocks,'radius'),this.clearance(p,this.tufts,'radius'));
    // The 1.25 margin encloses both the tilted mesh and the height-field ellipsoid.
    const axisLimit = gap/1.25;
    const maxSize = Math.min(DecorationBed.maxRockSize,axisLimit);
    if (maxSize < DecorationBed.minRockSize) return false;
    const size = DecorationBed.minRockSize+(maxSize-DecorationBed.minRockSize)*Math.random()**1.65;
    const sx = Math.min(axisLimit,size*(1+.34*Math.random()));
    const sz = Math.min(axisLimit,size*(.70+.32*Math.random()));
    this.rocks.push({x:p.x,y:TankView.bedHeight(p.x,p.z),z:p.z,sx,sz,radius:1.25*Math.max(sx,sz),
      sy:size*(.43+.36*Math.random()),tiltX:(Math.random()-.5)*.36,angle:Math.random()*Math.PI,
      tiltZ:(Math.random()-.5)*.32,warmth:Math.random()});
    this.version++;
    return true;
  }

  plantTuft(p) {
    const grassGap = this.clearance(p,this.tufts,'rootRadius');
    const rockGap = this.clearance(p,this.rocks,'radius');
    // At the sand, the widest ribbon extends .28 of its width beyond its root.
    // Above the sand neighbouring tufts can share canopy space.
    const rootsPerSize = .75+.28*.74;
    // Against stone, reserve room for roots, leaf bend, half-width and sway.
    const spreadLimit = Math.min(grassGap/rootsPerSize,(rockGap-.30)/(.75+1.7+.37));
    if (spreadLimit < .55) return false;
    const shoots = 5+Math.floor(Math.random()*8);
    const blades = [];
    const size = .8+.55*Math.random();
    const spread = Math.min(size,spreadLimit);
    const rootRadius = rootsPerSize*spread;
    let radius = 0;
    for (let i=0; i<shoots; i++) {
      const heading = Math.random()*2*Math.PI, offset = Math.sqrt(Math.random())*.75*spread;
      const x = p.x + Math.sin(heading)*offset, z = p.z + Math.cos(heading)*offset;
      const y = TankView.bedHeight(x,z)-.035;
      const h = size*(1.7+1.85*Math.random());
      for (let leaf=0; leaf<2; leaf++) {
        const angle = heading + leaf*(1.4+Math.random());
        const blade = {x,y,z,c:Math.cos(angle),s:Math.sin(angle),
          height:h*(1-.26*leaf),width:spread*(.42+.32*Math.random()),
          bend:spread*(.5+1.2*Math.random()),tint:.22+.75*Math.random()};
        blades.push(blade);
        // The midrib bends along the root-to-tip segment. Pad for the folded
        // ribbon cross section and the maximum horizontal current displacement.
        const tipDistance = Math.hypot(x-p.x+blade.c*blade.bend,z-p.z-blade.s*blade.bend);
        const edge = .5*Math.max(blade.width,.23*blade.bend);
        radius = Math.max(radius,Math.max(offset,tipDistance)+edge+.30);
      }
    }
    this.tufts.push({x:p.x,z:p.z,radius,rootRadius,shoots,blades});
    this.grassVersion++;
    return true;
  }

}

class GrassBlade {
  // Upright, right-leaning and left-leaning strokes, in luminance order.
  static ramps = [" .':!||iIlIH"," .'/r//ff//X"," .'\\j\\\\jj\\\\X"];
  static curve(t) { return t*t + .09*Math.sin(2*Math.PI*t); }
  static halfWidth(t) { return .5*(.56+.44*Math.sin(Math.PI*t))*(1-t*t); }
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
