// Canvas fallback. Trace the same static height field at the centres of fixed
// screen cells once per resize. Only illumination and glyphs change over time.
class Seabed {
  constructor(canvas, bed = new DecorationBed()) {
    this.bed = bed;
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.due = 0;
  }

  static smooth(lo,hi,value) {
    const t = Math.max(0,Math.min(1,(value-lo)/(hi-lo)));
    return t*t*(3-2*t);
  }

  static hit(view,field,sx,sy,values = field.heights) {
    const base = view.flatAt(sx,sy);
    const rx = view.sinY*view.cosP/view.sinP, rz = view.cosY*view.cosP/view.sinP;
    // Front-to-back intersection also resolves a nearer ridge hiding a trough.
    let above = field.maxHeight+.02;
    const step = Math.max(.045,Math.min(field.dx,field.dz)*view.sinP/view.cosP*.9);
    for (let y=above-step; y>=field.minHeight-step; y-=step) {
      if (y > field.sample(base.x+rx*y,base.z+rz*y,values)) { above = y; continue; }
      let below = y;
      for (let i=0; i<5; i++) {
        const mid = (above+below)/2;
        if (mid > field.sample(base.x+rx*mid,base.z+rz*mid,values)) above = mid;
        else below = mid;
      }
      const h = (above+below)/2;
      return {x:base.x+rx*h,y:h,z:base.z+rz*h};
    }
  }

  static lighting(field,p,normalField = field.heights) {
    const {x,y,z} = p, sun = BedField.sun;
    const dx = (field.sample(x+field.dx,z,normalField)-field.sample(x-field.dx,z,normalField))/(2*field.dx);
    const dz = (field.sample(x,z+field.dz,normalField)-field.sample(x,z-field.dz,normalField))/(2*field.dz);
    const diffuse = Math.max(0,(sun[1]-dx*sun[0]-dz*sun[2])/Math.hypot(1,dx,dz));
    const horizontal = Math.hypot(sun[0],sun[2]), tangent = sun[1]/horizontal;
    let horizon = -1;
    for (let i=1; i<=16; i++) {
      const d = .12*i + .03*i*i;
      const obstacle = field.sample(x+d*sun[0]/horizontal,z+d*sun[2]/horizontal);
      horizon = Math.max(horizon,(obstacle-y-.045)/d);
    }
    const direct = diffuse*(1-Seabed.smooth(tangent-.04,tangent+.04,horizon));
    let obstruction = 0;
    for (let i=0; i<8; i++) {
      const a = i*Math.PI/4, u = Math.cos(a), v = Math.sin(a);
      let slope = 0;
      for (const d of [.42,1.25,3])
        slope = Math.max(slope,(field.sample(x+u*d,z+v*d)-y)/d);
      obstruction += slope/Math.hypot(1,slope);
    }
    return {direct, sky:1-obstruction/8};
  }

  rebuild(view,ratio) {
    if (view !== this.view) this.field = new BedField(view,this.bed.rocks);
    else this.field.setRocks(this.bed.rocks);
    const field = this.field;
    this.version = this.bed.version;
    this.view = view;
    this.ratio = ratio;
    this.cols = Math.ceil(view.w/BedField.cellWidth);
    this.rows = Math.ceil(view.h/BedField.cellHeight);
    this.cellW = view.w/this.cols;
    this.cellH = view.h/this.rows;
    this.canvas.width = Math.ceil(view.w*ratio);
    this.canvas.height = Math.ceil(view.h*ratio);
    this.ctx.setTransform(ratio,0,0,ratio,0,0);
    this.ctx.font = 'bold ' + this.cellH*.84 + 'px "Courier New", monospace';
    this.ctx.textBaseline = 'middle';
    this.ctx.textAlign = 'center';
    const far = view.cy*view.cosP/(view.scale*view.sinP);
    const near = (view.cy-view.h)*view.cosP/(view.scale*view.sinP);
    const sample = (sx,sy,surface) => {
      const p = Seabed.hit(view,field,sx,sy,surface);
      if (!p) return;
      const {x,y,z} = p;
      const eyeDepth = -(p.x*view.sinY+p.z*view.cosY)*view.cosP-p.y*view.sinP;
      const fog = BedField.fog*Seabed.smooth(near,far,eyeDepth);
      const qx = p.x-p.y*BedField.sun[0]/BedField.sun[1], qz = p.z-p.y*BedField.sun[2]/BedField.sun[1];
      return {x,y,z,eyeDepth,sx,sy,qx,qz,fog,rock:surface!==field.ground && p.y-field.sample(p.x,p.z,field.ground)>.025,
        ...Seabed.lighting(field,p,surface)};
    };
    this.sampleSurface = sample;
    this.rebuildSand();
    this.cells = [];
    this.sceneDepth=new Float32Array(this.cols*this.rows).fill(Infinity);
    for (let j=0; j<this.rows; j++) {
      for (let i=0; i<this.cols; i++) {
        const sx = (i+.5)*this.cellW, sy = (j+.5)*this.cellH;
        const cell = sample(sx,sy,field.heights);
        if (cell) {
          cell.index=j*this.cols+i;
          if (cell.rock) {
            cell.shadowSamples=[];
            for (let v=-1; v<=1; v++) for (let u=-1; u<=1; u++) {
              const p = Seabed.hit(view,field,sx+u*this.cellW/3,sy+v*this.cellH/3);
              if (p) cell.shadowSamples.push(p);
            }
          }
          this.cells.push(cell);
        }
      }
    }
  }

  rebuildSand() {
    const pitch = BedField.pixelSize;
    const columns = Math.ceil(this.view.w/pitch), rows = Math.ceil(this.view.h/pitch);
    this.sandCanvas ??= document.createElement('canvas');
    this.sandCanvas.width = columns;
    this.sandCanvas.height = rows;
    this.sandContext = this.sandCanvas.getContext('2d');
    this.sandImage = this.sandContext.createImageData(columns,rows);
    this.sandCells = [];
    for (let j=0; j<rows; j++) for (let i=0; i<columns; i++) {
      const cell = this.sampleSurface((i+.5)*pitch,(j+.5)*pitch,this.field.ground);
      if (!cell) continue;
      cell.index = j*columns+i;
      this.sandCells.push(cell);
    }
  }

  rasterTriangle(hits,a,b,c,material,ramp,glow=0) {
      const abx=b.x-a.x, aby=b.y-a.y, acx=c.x-a.x, acy=c.y-a.y;
      const area = abx*acy-aby*acx;
      if (Math.abs(area)<1e-7) return;
      const left = Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x)-.5));
      const right = Math.min(this.cols-1,Math.floor(Math.max(a.x,b.x,c.x)-.5));
      const top = Math.max(0,Math.ceil(Math.min(a.y,b.y,c.y)-.5));
      const bottom = Math.min(this.rows-1,Math.floor(Math.max(a.y,b.y,c.y)-.5));
      for (let j=top; j<=bottom; j++) for (let i=left; i<=right; i++) {
        const x=i+.5-a.x, y=j+.5-a.y;
        const u=(x*acy-y*acx)/area, v=(abx*y-aby*x)/area;
        if (u<0 || v<0 || u+v>1) continue;
        const depth=a.depth+u*(b.depth-a.depth)+v*(c.depth-a.depth), key=j*this.cols+i;
        if (depth < (hits.get(key)?.depth ?? Infinity)) hits.set(key,{depth,material,ramp,glow});
      }
  }

  decorationCells(time) {
    const view=this.view;
    if (this.coralView!==view || this.coralVersion!==this.bed.coralVersion) {
      this.coralCells=new Map();
      const project=p=>{
        const s=view.projectWorld(p.x,p.y,p.z);
        return {x:s.x/this.cellW,y:s.y/this.cellH,depth:-s.along*view.cosP-p.y*view.sinP};
      };
      for (const coral of this.bed.corals) {
        for (const [a,b,c,color] of coral.faces)
          this.rasterTriangle(this.coralCells,project(a),project(b),project(c),color,coral.type.glyphs);
      }
      this.coralView=view;
      this.coralVersion=this.bed.coralVersion;
    }
    const hits=new Map(this.coralCells);
    for(const plant of this.bed.kelps) {
      const points=plant.vertices.map(v=>{
        const sway=v.amplitude*Math.sin(time*KelpCanvas.frequency*1000+v.phase);
        const s=view.projectWorld(v.x+sway,v.y,v.z+.32*sway);
        return {x:s.x/this.cellW,y:s.y/this.cellH,depth:-s.along*view.cosP-v.y*view.sinP};
      });
      for(let i=0;i<plant.indices.length;i+=3) {
        const a=plant.indices[i],b=plant.indices[i+1],c=plant.indices[i+2];
        const {color,star}=plant.vertices[a];
        const glow=star && KelpCanvas.night>star.threshold ? .69-.31*Math.cos(time*star.speed+star.phase) : 0;
        this.rasterTriangle(hits,points[a],points[b],points[c],color,glow ? ReefKelp.starGlyphs : ReefKelp.glyphs,glow);
      }
    }
    for (const tuft of this.bed.tufts) for (const blade of tuft.blades) {
      let left, right;
      for (let row=0; row<=8; row++) {
        const t=row/8, bend=blade.bend*GrassBlade.curve(t);
        const width=blade.width*GrassBlade.halfWidth(t);
        const sway=Math.sin(time*1.15+blade.x*.53+blade.z*.32-t*1.4)*t*t;
        const x=blade.x+bend*blade.c+.27*sway, z=blade.z-bend*blade.s+.11*sway;
        const y=blade.y+t*blade.height;
        const edge = side => {
          const p=view.projectWorld(x+side*width*blade.s,y,z+side*width*blade.c);
          return {x:p.x/this.cellW,y:p.y/this.cellH,depth:-p.along*view.cosP-y*view.sinP};
        };
        const nextLeft=edge(-1), nextRight=edge(1);
        if (row) {
          const light=.52+.66*t, tint=blade.tint;
          const material=[(.12+.24*tint)*light,(.54+.29*tint)*light,(.14+.13*tint)*light];
          const dx=(nextLeft.x+nextRight.x-left.x-right.x)*this.cellW;
          const dy=(nextLeft.y+nextRight.y-left.y-right.y)*this.cellH;
          const ramp=GrassBlade.ramps[Math.abs(dx)<.22*Math.abs(dy) ? 0 : dx>0 ? 1 : 2];
          this.rasterTriangle(hits,left,right,nextLeft,material,ramp);
          this.rasterTriangle(hits,right,nextLeft,nextRight,material,ramp);
        }
        left=nextLeft; right=nextRight;
      }
    }
    return hits;
  }

  draw(now, sunlight) {
    const view = TankView.forSize(), ratio = Math.min(2,devicePixelRatio || 1);
    if (view !== this.view || ratio !== this.ratio || this.version !== this.bed.version) this.rebuild(view,ratio);
    else if (now < this.due && sunlight === this.sunlight) return;
    this.sunlight = sunlight;
    if (typeof FishWorld !== 'undefined') {
      this.shadows ??= new FishShadows();
      this.shadows.update(view,this.field,FishWorld.fish,globalThis.fishL2,FishWorld.minuteOfDay ?? 720);
    }
    this.due = now+250;
    const ambient = BedField.nightAmbient+.10*sunlight, exposure = 1.85-.85*sunlight;
    const sky = [.48+.17*sunlight,.84+.08*sunlight,1.32-.26*sunlight];
    const beam = [.30+1.85*sunlight,.48+1.44*sunlight,.66+.90*sunlight];
    const water = [.028+.056*sunlight,.055+.08*sunlight,.077+.079*sunlight];
    const sand = [.75,.65,.45], stone = BedField.rockTint;
    const time = now*.001, ctx = this.ctx;
    const decorations = this.decorationCells(time);
    ctx.clearRect(0,0,view.w,view.h);
    for (const layer of [this.sandCells,this.cells]) {
      const terrain = layer === this.sandCells;
      ctx.globalAlpha = terrain && document.documentElement?.dataset.water === 'color' ? .78 : 1;
      for (let i=0; i<layer.length; i++) {
        const cell = layer[i], item = terrain ? null : decorations.get(cell.index);
        const visible = item && item.depth < cell.eyeDepth;
        if (!terrain) {
          this.sceneDepth[cell.index]=visible ? item.depth : cell.eyeDepth;
          if (!visible && !cell.rock) continue;
        }
        const material = visible ? item.material : cell.rock ? stone : sand;
        const {qx,qz,fog,sx,sy} = cell;
        const waves = Math.sin(1.8*qx+.8*qz+time*.27+.72*Math.sin(qz-time*.12))+Math.sin(1.9*qz-.52*qx-time*.21);
        const caustic = Math.max(0,1-Math.abs(waves))**5;
        const direct = (visible ? .24+.7*cell.direct : cell.direct)*(1+TankView.detailStrength*(1-fog)*sunlight*caustic);
        const fill=visible && item===this.coralCells.get(cell.index) ? .10+.24*sunlight : 0;
        const lit = material.map((albedo,k) => albedo*(sky[k]*ambient*cell.sky+beam[k]*direct+fill));
        if (visible && item.glow) for (let k=0;k<3;k++) lit[k]+=item.glow*ReefKelp.glowColor[k];
        const litLuma = .2126*lit[0]+.7152*lit[1]+.0722*lit[2];
        const desaturate = .52*fog/BedField.fog;
        const rgb = lit.map((v,k) => exposure*(fog*water[k]+(1-fog)*(v+(litLuma-v)*desaturate)));
        const lum = Math.sqrt(.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]);
        const density = Seabed.smooth(.10,.98,lum);
        let shade = 1;
        if (!visible && this.shadows?.active) {
          if (cell.shadowSamples?.length) {
            let sum = 0;
            for (const p of cell.shadowSamples) sum += this.shadows.shade(p.x,p.y,p.z,sunlight);
            shade = sum/cell.shadowSamples.length;
          } else shade = this.shadows.shade(cell.x,cell.y,cell.z,sunlight);
        }
        if (terrain) {
          const gain = (.33+.50*density)*shade;
          const offset = cell.index*4, data = this.sandImage.data;
          for (let k=0;k<3;k++) data[offset+k]=Math.round(63*gain*Math.sqrt(Math.min(1,rgb[k])))*255/63;
          data[offset+3]=255;
          continue;
        }
        const rank = Math.min(BedField.glyphs.length-1,Math.floor(density*BedField.glyphs.length));
        const hash = Math.imul(i+1,0x85ebca6b) >>> 0;
        const variant = hash/4294967296 < .025 && ((Math.floor(time*.65+hash%31)+i)&1);
        ctx.fillStyle = 'rgb('+rgb.map(v => Math.round(255*shade*Math.sqrt(Math.min(1,v)))).join(' ')+')';
        ctx.globalAlpha = .13+.25*density+.075*(1-sunlight);
        ctx.fillRect(sx-this.cellW/2,sy-this.cellH/2,this.cellW,this.cellH);
        ctx.globalAlpha = 1;
        const ramp = visible ? item.ramp : variant ? BedField.variants : BedField.glyphs;
        ctx.fillText(ramp[rank],sx,sy);
      }
      if (terrain) {
        this.sandContext.putImageData(this.sandImage,0,0);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(this.sandCanvas,0,0,this.sandCanvas.width*BedField.pixelSize,this.sandCanvas.height*BedField.pixelSize);
      }
    }
  }
  depthAt(x,y){return this.sceneDepth[Math.floor(y/this.cellH)*this.cols+Math.floor(x/this.cellW)] ?? Infinity;}
}
