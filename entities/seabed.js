// Canvas fallback. Cache the bare sand hits and composite the L2 surfaces
// in the final screen grid using their eye-space depth.
class Seabed {
  constructor(canvas, bed = new DecorationBed()) {
    this.bed = bed;
    if(bed.traceRock===CoralColony.traceEllipsoid)bed.traceRock=ReefModels.traceRock;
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
    this.canvas.width = Math.ceil(view.w*ratio);
    this.canvas.height = Math.ceil(view.h*ratio);
    if(this.canvas.style){
      this.canvas.style.width=this.canvas.width/ratio+'px';
      this.canvas.style.height=this.canvas.height/ratio+'px';
    }
    this.ctx.setTransform(ratio,0,0,ratio,0,0);
    const far = view.cy*view.cosP/(view.scale*view.sinP);
    const near = (view.cy-view.h)*view.cosP/(view.scale*view.sinP);
    const sample = (sx,sy,surface) => {
      const p = Seabed.hit(view,field,sx,sy,surface);
      if (!p) return;
      const {x,y,z} = p;
      const eyeDepth = -(p.x*view.sinY+p.z*view.cosY)*view.cosP-p.y*view.sinP;
      const fog = BedField.fog*Seabed.smooth(near,far,eyeDepth);
      const qx = p.x-p.y*BedField.sun[0]/BedField.sun[1], qz = p.z-p.y*BedField.sun[2]/BedField.sun[1];
      return {x,y,z,eyeDepth,sx,sy,qx,qz,fog,
        ...Seabed.lighting(field,p,surface)};
    };
    this.sampleSurface = sample;
    this.rebuildSand();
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
    this.sandLookup=new Array(columns*rows);
    for (let j=0; j<rows; j++) for (let i=0; i<columns; i++) {
      const cell = this.sampleSurface((i+.5)*pitch,(j+.5)*pitch,this.field.ground);
      if (!cell) continue;
      cell.index = j*columns+i;
      this.sandLookup[cell.index]=cell;
      this.sandCells.push(cell);
    }
  }

  draw(now, sunlight) {
    const view = TankView.forSize(), ratio = devicePixelRatio || 1;
    const solid=!!(this.bed.rocks.length || this.bed.tufts.length || this.bed.kelps.length || this.bed.corals.length);
    const camera=typeof FishWorld==='undefined' ? null : FishWorld.camera;
    const zoom=solid ? camera?.scale || 1 : 1,x=solid ? camera?.x || 0 : 0,y=solid ? camera?.y || 0 : 0;
    if(this.canvas.style)this.canvas.style.transform=solid ? '' : camera?.world.style.transform || '';
    if (view !== this.view || ratio !== this.ratio || this.version !== this.bed.version) this.rebuild(view,ratio);
    else if (now < this.due && sunlight===this.sunlight && this.zoom===zoom && this.panX===x && this.panY===y &&
      this.drawnGrass===this.bed.grassVersion && this.coralVersion===this.bed.coralVersion && this.drawnKelp===this.bed.kelpVersion) return;
    this.zoom=zoom;this.panX=x;this.panY=y;
    this.coralVersion=this.bed.coralVersion;this.drawnGrass=this.bed.grassVersion;this.drawnKelp=this.bed.kelpVersion;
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
    const sand = [.75,.65,.45];
    const time = now*.001, ctx = this.ctx;
    ctx.setTransform(ratio,0,0,ratio,0,0);
    ctx.clearRect(0,0,view.w,view.h);
    ctx.setTransform(ratio*zoom,0,0,ratio*zoom,ratio*x,ratio*y);
    ctx.globalAlpha = document.documentElement?.dataset.water === 'color' ? .78 : 1;
    const lit=[0,0,0],rgb=[0,0,0];
    for (const cell of this.sandCells) {
      const {qx,qz,fog} = cell;
      const waves = Math.sin(1.8*qx+.8*qz+time*.27+.72*Math.sin(qz-time*.12))+Math.sin(1.9*qz-.52*qx-time*.21);
      const crest=Math.max(0,1-Math.abs(waves)), square=crest*crest;
      const caustic=square*square*crest;
      const direct = cell.direct*(1+TankView.detailStrength*(1-fog)*sunlight*caustic);
      for(let k=0;k<3;k++)lit[k]=sand[k]*(sky[k]*ambient*cell.sky+beam[k]*direct);
      const litLuma = .2126*lit[0]+.7152*lit[1]+.0722*lit[2], desaturate=.52*fog/BedField.fog;
      for(let k=0;k<3;k++)rgb[k]=exposure*(fog*water[k]+(1-fog)*(lit[k]+(litLuma-lit[k])*desaturate));
      const lum = Math.sqrt(.2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2]);
      const shade=this.shadows?.active ? this.shadows.shade(cell.x,cell.y,cell.z,sunlight) : 1;
      const gain=(.33+.50*Seabed.smooth(.10,.98,lum))*shade;
      const offset = cell.index*4, data = this.sandImage.data;
      for (let k=0;k<3;k++) data[offset+k]=Math.round(63*gain*Math.sqrt(Math.min(1,rgb[k])))*255/63;
      data[offset+3]=255;
    }
    this.sandContext.putImageData(this.sandImage,0,0);
    ctx.imageSmoothingEnabled=false;
    ctx.drawImage(this.sandCanvas,0,0,this.sandCanvas.width*BedField.pixelSize,this.sandCanvas.height*BedField.pixelSize);
    if(solid) {
      this.solids ??= new ReefDecorationCanvas();
      this.solids.draw(this,time,sunlight,zoom,x,y);
    } else this.solids=null;
  }

  depthAt(x,y) {
    if(x<0 || y<0 || x>=this.view.w || y>=this.view.h)return Infinity;
    const pitch=BedField.pixelSize;
    const sand=this.sandLookup[Math.floor(y/pitch)*this.sandCanvas.width+Math.floor(x/pitch)];
    return Math.min(this.solids?.depthAt(x,y)??Infinity,sand?.eyeDepth??Infinity);
  }
}
