// Painted decorations live in world space for the lifetime of the aquarium.
class DecorationBed {
  static minRockSize = .80*Math.cbrt(2);
  static maxRockSize = 2.80*Math.cbrt(2);
  static brushAttempts = 9;

  constructor() {
    this.rocks = [];
    this.version = 0; // Rock changes require rebuilding the solid height field.
    this.tufts = [];
    this.kelps = [];
    this.habitats = [];
    this.kelpVersion = 0;
    this.grassVersion = 0;
    this.corals = [];
    this.coralVersion = 0;
    this.traceRock = CoralColony.traceEllipsoid;
  }

  clear() {
    this.colonySystem?.reset();
    this.kelps.length = this.habitats.length = 0;
    this.kelpVersion++;
    this.corals.length = 0;
    this.coralVersion++;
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
    if (kind === 'coral') return CoralColony.paint(this,view,field,x,y,reach,count);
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
        const planted=kind==='kelp' ? this.plantKelp(p) : kind==='grass' ? this.plantTuft(p) : this.placeRock(p);
        if (planted) break;
      }
    }
  }

  placeRock(p) {
    const gap = Math.min(this.clearance(p,this.rocks,'radius'),this.clearance(p,this.tufts,'radius'),
      this.clearance(p,this.corals,'radius'),this.clearance(p,this.kelps,'radius'));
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
    const grassGap = this.rootClearance(p);
    const rockGap = Math.min(this.clearance(p,this.rocks,'radius'),this.clearance(p,this.corals,'radius'));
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

  rootClearance(p) {
    return Math.min(this.clearance(p,this.tufts,'rootRadius'),this.clearance(p,this.kelps,'rootRadius'));
  }

  plantKelp(p) {
    if (this.kelps.some(k=>Math.hypot(k.x-p.x,k.z-p.z)<ReefKelp.minSpacing)) return false;
    if (this.clearance(p,this.tufts,'rootRadius')<ReefKelp.rootRadius) return false;
    const rockGap=Math.min(this.clearance(p,this.rocks,'radius'),this.clearance(p,this.corals,'radius'));
    if (rockGap<ReefKelp.radius) return false;
    const plant=new ReefKelp(p);
    this.kelps.push(plant);
    this.habitats.push(plant.habitat());
    this.kelpVersion++;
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
  static get pixelSize() { return 2; } // CSS pixels per terrain or L2 fish sample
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
    // Immutable bare-sand bounds. A brush stroke changes the rock envelope,
    // but must not turn an entire rock column into a swimming exclusion zone.
    this.tileSize = 8;
    this.tileCols = Math.ceil(this.cols/this.tileSize);
    this.groundTiles = new Float32Array(this.tileCols*Math.ceil(this.rows/this.tileSize)).fill(-Infinity);
    this.groundMax = -Infinity;
    for (let j=0; j<this.rows; j++) for (let i=0; i<this.cols; i++) {
      const h=this.ground[j*this.cols+i];
      const k=Math.floor(j/this.tileSize)*this.tileCols+Math.floor(i/this.tileSize);
      this.groundTiles[k]=Math.max(this.groundTiles[k],h);
      this.groundMax=Math.max(this.groundMax,h);
    }
    this.setRocks(rocks);
  }

  // Both floor triangles in a grid cell are bounded by the four corner heights.
  // Include boundary samples, but only take a whole tile if fully enclosed.
  groundCeiling(left,right,far,near) {
    const clamp=(n,end)=>Math.max(0,Math.min(end-1,n));
    const x0=clamp(Math.floor((left-this.x)/this.dx),this.cols);
    const x1=clamp(Math.ceil((right-this.x)/this.dx),this.cols);
    const z0=clamp(Math.floor((far-this.z)/this.dz),this.rows);
    const z1=clamp(Math.ceil((near-this.z)/this.dz),this.rows);
    const size=this.tileSize;
    let highest=-Infinity;
    for(let z=z0; z<=z1;) {
      const tz=Math.floor(z/size), endZ=Math.min(z1+1,(tz+1)*size);
      for(let x=x0; x<=x1;) {
        const tx=Math.floor(x/size), endX=Math.min(x1+1,(tx+1)*size);
        if(endZ-z===size && endX-x===size)
          highest=Math.max(highest,this.groundTiles[tz*this.tileCols+tx]);
        else for(let j=z;j<endZ;j++) for(let i=x;i<endX;i++)
          highest=Math.max(highest,this.ground[j*this.cols+i]);
        x=endX;
      }
      z=endZ;
    }
    return highest;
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

// Painted coral colonies. The rock surface is picked in world space before
// any branches are generated, so picking is independent of the ASCII grid.
class CoralColony {
  // Volume is the colony's growth envelope (pi * radius² * height) in world units³.
  // Hollow cups and gaps between branches count towards the space a colony occupies.
  static types = [
    {id:'staghorn',name:'鹿角珊瑚',volume:[1.4,40],aspect:2.25,foot:.18,glyphs:'yYyYYvYYXK#@',color:[1,.28,.18]},
    {id:'brain',name:'脑珊瑚',volume:[2.4,28],aspect:1.04,foot:.48,glyphs:'~s~sS%S%8&8@',color:[.49,.88,.22]},
    {id:'tube',name:'管状珊瑚',volume:[.48,16],aspect:2.45,foot:.24,glyphs:'oouuOO0U0O@@',color:[.68,.36,1]},
    {id:'table',name:'桌状珊瑚',volume:[7.5,54],aspect:.81,foot:.19,glyphs:'-__=====++==',color:[1,.61,.12]}
  ];
  static sites = new WeakMap();

  // Canvas renders the upper envelope of this same yawed ellipsoid.
  static traceEllipsoid(rock,origin,dir) {
    const c=Math.cos(rock.angle), s=Math.sin(rock.angle);
    const local = (x,y,z) => [(c*x-s*z)/rock.sx,y/rock.sy,(s*x+c*z)/rock.sz];
    const a=local(origin.x-rock.x,origin.y-rock.y,origin.z-rock.z);
    const b=local(dir.x,dir.y,dir.z);
    const bb=b[0]**2+b[1]**2+b[2]**2, ab=a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
    const disc=ab*ab-bb*(a[0]**2+a[1]**2+a[2]**2-1);
    if (disc<0) return null;
    const t=(-ab-Math.sqrt(disc))/bb;
    if (t<0) return null;
    const u=(a[0]+t*b[0])/rock.sx, v=(a[1]+t*b[1])/rock.sy, w=(a[2]+t*b[2])/rock.sz;
    return {x:origin.x+t*dir.x,y:origin.y+t*dir.y,z:origin.z+t*dir.z,up:v/Math.hypot(u,v,w)};
  }

  static topSites(bed,rock) {
    let sites=this.sites.get(rock);
    if (sites) return sites;
    sites=[];
    const c=Math.cos(rock.angle), s=Math.sin(rock.angle);
    for (let ring=0;ring<=3;ring++) {
      const steps=Math.max(1,ring*6);
      for (let i=0;i<steps;i++) {
        const angle=(i+.5*ring)*2*Math.PI/steps;
        const u=.28*ring*rock.sx*Math.cos(angle), v=.28*ring*rock.sz*Math.sin(angle);
        const origin={x:rock.x+c*u+s*v,y:rock.y+rock.radius+1,z:rock.z-s*u+c*v};
        const site=bed.traceRock(rock,origin,{x:0,y:-1,z:0});
        if (site && site.up>.35) sites.push(site);
      }
    }
    this.sites.set(rock,sites);
    return sites;
  }

  static paint(bed,view,field,x,y,reach,count) {
    const nearby=bed.rocks.filter(rock => {
      const p=view.projectWorld(rock.x,rock.y,rock.z);
      return Math.hypot(p.x-x,p.y-y)<=reach+view.scale*rock.radius;
    });
    const dir={x:-view.sinY*view.cosP,y:-view.sinP,z:-view.cosY*view.cosP};
    const rayOrigin=(sx,sy) => {
      const base=view.flatAt(sx,sy);
      const height=field.maxHeight+2*DecorationBed.maxRockSize+2;
      return {x:base.x+height*dir.x/dir.y,y:height,z:base.z+height*dir.z/dir.y};
    };
    const centre=rayOrigin(x,y), candidates=[];
    for (const rock of nearby) {
      const direct=bed.traceRock(rock,centre,dir);
      const sites=this.topSites(bed,rock);
      for (const p of direct ? [direct,...sites] : sites) {
        if (p.up<=.35 || p.y<=field.sample(p.x,p.z,field.ground)+.04) continue;
        const screen=view.projectWorld(p.x,p.y,p.z);
        const distance=Math.hypot(screen.x-x,screen.y-y);
        if (distance<=reach+1e-6) candidates.push({rock,p,screen,distance});
      }
    }
    candidates.sort((a,b)=>a.distance-b.distance || b.p.y-a.p.y);
    let placed=0;
    for (const {rock,p,screen} of candidates) {
      const capacity=Math.max(1,Math.floor(.65*rock.sx*rock.sz));
      if ((rock.coralCount || 0)>=capacity) continue;
      const gap=Math.min(bed.clearance(p,bed.corals,'radius'),bed.clearance(p,bed.tufts,'radius'),bed.clearance(p,bed.kelps,'radius'));
      let limit=Math.min(.96*Math.min(rock.sx,rock.sz),gap);
      for (const other of bed.rocks) if (other!==rock)
        limit=Math.min(limit,Math.hypot(other.x-p.x,other.z-p.z)-other.radius);
      if (limit<=0) continue;
      const fits=this.types.filter(type=>Math.PI*limit**3*type.aspect>=type.volume[0]);
      if (!fits.length) continue;
      const origin=rayOrigin(screen.x,screen.y);
      const hidden=nearby.some(other => {
        const hit=bed.traceRock(other,origin,dir);
        return hit && hit.y>p.y+.012;
      });
      if (hidden) continue;
      const ground=Seabed.hit(view,field,screen.x,screen.y,field.ground);
      if (ground && ground.y>p.y+.025) continue;
      const colony=this.fit(bed,field,rock,p,limit,fits);
      if (!colony) continue;
      bed.corals.push(colony);
      rock.coralCount=(rock.coralCount || 0)+1;
      bed.coralVersion++;
      if (++placed===count) break;
    }
    return placed;
  }

  static fit(bed,field,rock,p,limit,fits) {
    while (fits.length) {
      const index=Math.floor(Math.random()*fits.length);
      const [type]=fits.splice(index,1);
      const [min,max]=type.volume;
      const available=Math.min(max,Math.PI*limit**3*type.aspect);
      const volume=min+(available-min)*Math.random();
      for (const v of new Set([volume,min])) {
        const radius=Math.cbrt(v/(Math.PI*type.aspect));
        let supported=true;
        for (let i=0;i<8;i++) {
          const angle=i*Math.PI/4;
          const x=p.x+radius*type.foot*Math.cos(angle), z=p.z+radius*type.foot*Math.sin(angle);
          const base=bed.traceRock(rock,{x,y:rock.y+rock.radius+1,z},{x:0,y:-1,z:0});
          if (!base || base.y<field.sample(x,z,field.ground)+.02 || Math.abs(base.y-p.y)>.35*radius) {
            supported=false;
            break;
          }
        }
        if (supported) return this.grow(rock,p,type,radius,v);
      }
    }
  }

  static grow(rock,p,type,radius,volume,reference=false) {
    const mesh=new CoralGeometry(p,radius,type);
    mesh.reference=reference;
    mesh[type.id]();
    return {x:p.x,y:p.y,z:p.z,rock,radius,volume,type,faces:mesh.faces,coarseFaces:mesh.coarseFaces};
  }
}

// Mesh profiles use horizontal units of colony radius and vertical units of
// colony height. The same coloured triangles drive the GPU and Canvas paths.
class CoralGeometry {
  constructor(p,radius,type,random=Math.random) {
    this.random=random;
    this.p=p;
    this.radius=radius;
    this.height=radius*type.aspect;
    this.color=type.color.map(c=>c*(.92+.12*this.random()));
    this.rotation=this.random()*2*Math.PI;
    this.faces=[];
    this.coarseFaces=[];
  }

  point(x,y,z) {
    return {x:this.p.x+x*this.radius,y:this.p.y+y*this.height,z:this.p.z+z*this.radius};
  }

  ring(x,y,z,r,n,profile) {
    return Array.from({length:n},(_,i)=>{
      const a=this.rotation+i*2*Math.PI/n;
      const [width,h]=profile ? profile(a) : [r,y];
      return this.point(x+width*Math.cos(a),h,z+width*Math.sin(a));
    });
  }

  join(lower,upper,light) {
    for(const [faces,stride] of [[this.faces,1],[this.coarseFaces,2]]) {
      for(let i=0;i<lower.length;i+=stride) {
        const j=i+stride<lower.length ? i+stride : 0;
        const shade=typeof light==='function' ? light(i) : light;
        const color=this.color.map(c=>c*shade);
        faces.push([lower[i],upper[i],lower[j],color],[lower[j],upper[i],upper[j],color]);
      }
    }
  }

  cap(ring,centre,light,bottom=false) {
    if(bottom && this.reference)return;
    const color=this.color.map(c=>c*light);
    for(const [faces,stride] of [[this.faces,1],[this.coarseFaces,2]]) {
      for(let i=0;i<ring.length;i+=stride) {
        const j=i+stride<ring.length ? i+stride : 0;
        faces.push(bottom ? [ring[j],centre,ring[i],color] : [ring[i],centre,ring[j],color]);
      }
    }
  }

  staghorn() {
    const shoot=(from,angle,reach,rise,width,tip,light)=>{
      const [x,y,z]=from, end=[x+reach*Math.cos(angle),y+rise,z+reach*Math.sin(angle)];
      const top=this.ring(...end,tip,7);
      const base=this.ring(x,y,z,width,7);
      this.cap(base,this.point(x,y,z),light*.8,true);
      this.join(base,top,light);
      this.cap(top,this.point(...end),light*1.15);
      return end;
    };
    const fork=shoot([0,-.09,0],0,0,.29,.18,.16,.8);
    // Fan the antlers around the screen-right axis of the fixed camera.
    const axis=-TankView.yaw*Math.PI/180+.48*Math.sin(this.rotation);
    for (const side of [0,Math.PI]) {
      const a=axis+side;
      const elbow=shoot(fork,a,.37,.20+.07*this.random(),.16,.13,.94);
      const joint=shoot(elbow,a,.32,.14+.09*this.random(),.14,.11,1);
      shoot(elbow,a+Math.PI-.55,.14,.35+.16*this.random(),.105,.055,1.22);
      shoot(joint,a+.32,.19,.28+.10*this.random(),.11,.06,1.23);
    }
    shoot(fork,axis+Math.PI/2,.29,.41,.115,.065,1.06);
  }

  brain() {
    const n=36, layers=12;
    let lower=this.ring(0,-.16,0,.47,n);
    this.cap(lower,this.point(0,-.16,0),.65,true);
    // Meandering ridges run across the dome in continuous object space.
    const groove=(x,y,z)=>Math.cos(15*x+2.7*Math.sin(3.7*z+1.8*y)+1.3*Math.sin(5*y-2*z)+this.rotation);
    for (let j=0;j<layers;j++) {
      const lat=-.38+(Math.PI/2+.38)*j/layers;
      const r=.95*Math.cos(lat), h=.28+.68*Math.sin(lat);
      const relief=a=>groove(r*Math.cos(a),h,r*Math.sin(a));
      const upper=this.ring(0,h,0,r,n,a=>[r*(1+.035*relief(a)),h+.035*relief(a)]);
      this.join(lower,upper,i=>.45+.78*(.5+.5*relief(this.rotation+2*Math.PI*(i+.5)/n)));
      lower=upper;
    }
    this.cap(lower,this.point(0,.96,0),1.06);
  }

  tube() {
    const n=14, axis=-TankView.yaw*Math.PI/180+.38*Math.sin(this.rotation);
    for (const side of [-1,0,1]) {
      const x=side*Math.cos(axis), z=side*Math.sin(axis);
      const depth=side===0 ? -.24 : .13;
      const dx=depth*Math.sin(axis), dz=-depth*Math.cos(axis);
      const h=side===0 ? 1 : (side===1 ? .47 : .68)+.11*this.random();
      const cup=.26+.055*this.random();
      const base=this.ring(.08*x,-.08,.08*z,.15,n);
      const shoulder=this.ring(.60*x+dx,h-.13,.60*z+dz,cup*.88,n);
      const lip=this.ring(.65*x+dx,h,.65*z+dz,cup,n);
      const rim=this.ring(.65*x+dx,h+.01,.65*z+dz,cup*.73,n);
      const well=this.ring(.60*x+dx,h-.24,.60*z+dz,cup*.51,n);
      this.cap(base,this.point(.08*x,-.08,.08*z),.7,true);
      this.join(base,shoulder,.89);
      this.join(shoulder,lip,1.08);
      this.join(lip,rim,1.55);
      this.join(rim,well,.30);
      this.cap(well,this.point(.60*x+dx,h-.24,.60*z+dz),.17);
    }
  }

  table() {
    const n=28;
    const trunk=this.ring(0,.79,0,.15,n);
    const foot=this.ring(0,-.11,0,.19,n);
    this.cap(foot,this.point(0,-.11,0),.6,true);
    this.join(foot,trunk,.72);
    if(!this.reference)this.cap(trunk,this.point(0,.79,0),.8);
    const shelf=(x,z,y,r)=>{
      const edge=a=>r*(.95+.032*Math.cos(5*a+this.rotation)+.018*Math.sin(9*a));
      const underside=this.ring(x,y-.10,z,r,n,a=>[edge(a)*.91,y-.10]);
      const lip=this.ring(x,y,z,r,n,a=>[edge(a),y+.024*Math.sin(3*a)]);
      const inner=this.ring(x,y+.04,z,.70*r,n);
      const base=this.ring(x,y-.25,z,.13,n);
      this.cap(base,this.point(x,y-.25,z),.55,true);
      this.join(base,underside,.67);
      this.join(underside,lip,1.35);
      this.join(lip,inner,1.10);
      this.cap(inner,this.point(x,y+.065,z),.92);
    };
    shelf(.22*Math.cos(this.rotation),.22*Math.sin(this.rotation),.48,.60);
    shelf(0,0,.93,1);
  }
}
