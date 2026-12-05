// Share glyphs and a complete sway cycle across all kelp. Each plant owns a small
// transparent surface so fish, coral and fronds can interleave at any world Z.
class KelpCanvas {
  static plants = new Set();
  static sunlight = 1;
  static night = 0;
  static frequency = 2 * Math.PI / 2200;
  static phaseStep = 2 * Math.PI * .24 / 2.2;
  static frames = 64;

  static add(plant) {
    const canvas = document.createElement('canvas');
    canvas.className = 'kelp-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    plant.el.append(canvas);
    plant.pen = canvas.getContext('2d');
    this.plants.add(plant);
  }
  static remove(plant) { this.plants.delete(plant); }

  // Tile 0 is an unlit frond, tiles 1–3 its reflections from a star one
  // section below, inside or above it, and tile 4 is the star itself.
  static makeTiles(em, ratio) {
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
            ctx.fillStyle = 'rgb(' + rgb.map(Math.round).join(' ') + ')';
            ctx.globalAlpha = tile ? exposure : 1;
            ctx.fillText(row[x], (.35 + .6 * x) * em, (y + .5) * em);
          }
        });
      }
      tiles.push(canvas);
    }
    return tiles;
  }

  static buildAtlas(em, ratio) {
    const tiles = this.makeTiles(em, ratio);
    const pad = Math.ceil(.4 * em * ratio);
    const width = tiles[0].width + 2 * pad, height = tiles[0].height;
    const atlas = document.createElement('canvas');
    atlas.width = width * this.frames;
    atlas.height = height * 20;
    const pen = atlas.getContext('2d');
    for (let frame = 0; frame < this.frames; frame++) {
      const phase = frame * 2 * Math.PI / this.frames;
      for (let level = 0; level < 20; level++) {
        const dx = level ? -.35 * em * ratio * Math.cos(phase - (level - 1) * this.phaseStep) : 0;
        pen.drawImage(tiles[0], frame * width + pad + dx, (19 - level) * height);
      }
    }
    return {atlas, tiles, width, height, pad, em, ratio};
  }

  static draw(now) {
    if (!this.plants.size) return;
    const em = Math.min(9, .015 * innerHeight), ratio = Math.min(2, devicePixelRatio || 1);
    if (this.cache?.em !== em || this.cache.ratio !== ratio) this.cache = this.buildAtlas(em, ratio);
    const {atlas, tiles, width, height, pad} = this.cache;
    for (const plant of this.plants) {
      const phase = now * this.frequency + plant.phase;
      const frame = Math.floor(phase * this.frames / (2 * Math.PI)) % this.frames;
      const pen = plant.pen, canvas = pen.canvas, h = plant.count * height;
      if (plant.atlas !== atlas) {
        canvas.width = width; canvas.height = h;
        canvas.style.width = (width / tiles[0].width * 3.7 * em) + 'px';
        canvas.style.height = (plant.count * 3 * em) + 'px';
        plant.atlas = atlas;
        plant.frame = -1;
      }
      if (plant.frame === frame && plant.night === this.night) continue;
      plant.frame = frame; plant.night = this.night;
      pen.clearRect(0, 0, width, h);
      pen.drawImage(atlas, frame * width, atlas.height - h, width, h, 0, 0, width, h);
      for (const star of plant.stars) {
        if (this.night <= star.threshold) continue;
        pen.globalAlpha = .69 - .31 * Math.cos(now * star.speed + star.phase);
        for (let n = Math.max(0, star.level - 1); n <= Math.min(plant.count - 1, star.level + 1); n++) {
          const dx = n ? -.35 * em * ratio * Math.cos(frame * 2 * Math.PI / this.frames - (n - 1) * this.phaseStep) : 0;
          const y = h - (n + 1) * height;
          pen.drawImage(tiles[2 + star.level - n], pad + dx, y);
          if (n === star.level) pen.drawImage(tiles[4], pad + dx, y);
        }
        pen.globalAlpha = 1;
      }
    }
  }
}

class ReefKelp {
  static radius=2.1;
  static rootRadius=.55;
  static minSpacing=2.5;
  static topology=new Map(); // One immutable index layout per section count.
  static glowColor=[.025,1.35,2.8];
  static glyphs=".:(/f|)}ffH#";
  static starGlyphs="************";

  constructor(p,reference=false) {
    this.x=p.x; this.z=p.z;
    this.y=TankView.bedHeight(p.x,p.z)-.06;
    this.radius=ReefKelp.radius;
    this.rootRadius=ReefKelp.rootRadius;
    this.count=20+Math.floor(Math.random()*11);
    this.step=.52+.12*Math.random();
    this.phase=Math.random()*2*Math.PI;
    this.vertices=[]; this.stars=[];
    const cached=ReefKelp.topology.get(this.count);
    this.indices=cached?.full??[];this.coarseIndices=cached?.coarse??[];
    const baseAngle=Math.random()*Math.PI*2;
    const centre=level=>[.21*Math.sin(baseAngle+level*.52),.15*Math.cos(baseAngle+level*.52)];
    const stem=[.30,.38,.085], olive=[.44,.56,.105], gold=[.74,.69,.17];
    const ring=(x,level,z,r,color,star)=>{
      return Array.from({length:6},(_,i)=>this.vertex(x+r*Math.cos(i*Math.PI/3),level,z+r*Math.sin(i*Math.PI/3),color,star));
    };
    let [cx,cz]=centre(0);
    let previous=ring(cx,0,cz,.18,stem);
    // Six-sided stipe and bladders. Each blade has a closed lenticular
    // section. The two LODs use the same animated vertices at shared stations.
    const cap=(indices,ring,reverse)=>{
      for(let j=1;j+1<ring.length;j++)
        indices.push(ring[0],ring[reverse ? j+1 : j],ring[reverse ? j : j+1]);
    };
    const connect=(indices,a,b)=>{
      for(let j=0;j<a.length;j++){
        const k=(j+1)%a.length;
        indices.push(a[j],b[j],a[k],a[k],b[j],b[k]);
      }
    };
    const layouts=cached ? [] : [this.indices,this.coarseIndices];
    const ribbon=reference ? [] : null; // Original open ribbon for the lab only.
    for(const indices of layouts)cap(indices,previous,false);
    for (let i=0;i<this.count;i++) {
      [cx,cz]=centre(i+1);
      const top=ring(cx,i+1,cz,.125-.045*i/this.count,stem);
      for(const indices of layouts)connect(indices,previous,top);
      if(ribbon)connect(ribbon,previous,top);
      previous=top;
      const a=baseAngle+i*2.62, c=Math.cos(a), s=Math.sin(a);
      const star=Math.random()<.05 ? {speed:2*Math.PI/(4+4*Math.random()),phase:Math.random()*2*Math.PI,
        threshold:Math.floor(Math.random()*30),level:i+1} : null;
      const bx=cx+.21*c,bz=cz+.21*s;
      if(star) this.stars.push({...star,x:this.x+bx,y:this.y+this.step*(i+.90),z:this.z+bz});
      const middle=ring(bx,i+.90,bz,.20,gold,star);
      const bottom=this.vertex(cx,i+.55,cz,gold,star), tip=this.vertex(bx,i+1.28,bz,gold,star);
      const bladder=indices=>{
        for(let j=0;j<6;j++)indices.push(bottom,middle[j],middle[(j+1)%6],middle[j],tip,middle[(j+1)%6]);
      };
      for(const indices of layouts)bladder(indices);
      if(ribbon)bladder(ribbon);
      const length=(.8+.49*Math.random())*(1-.36*i/this.count);
      let last,coarseLast;
      for(let row=0;row<=6;row++){
        const t=row/6, width=.025+.28*Math.sin(Math.PI*t), reach=.17+t*length;
        const level=i+.95+1.10*Math.sin(t*Math.PI*.77)-.35*t;
        const ridge=.20*Math.sin(Math.PI*t);
        const section=[-1,0,1,0].map((side,j)=>{
          const fold=side!==0 ? .12*side*Math.sin(3*Math.PI*t) : j===1 ? ridge : ridge-.035-.10*Math.sin(Math.PI*t);
          return this.vertex(cx+c*reach-s*width*side,level+fold,cz+s*reach+c*width*side,j===1 ? gold : olive);
        });
        if(ribbon && last)for(let j=0;j<2;j++)ribbon.push(last[j],section[j],last[j+1],last[j+1],section[j],section[j+1]);
        if(!cached){
          if(row===0 || row===6)for(const indices of layouts)cap(indices,[section[1],section[2],section[3],section[0]],row===0);
          // The leaf section runs in the opposite direction to a stipe ring.
          if(last)connect(this.indices,section,last);
          if(!(row%2)){
            if(coarseLast)connect(this.coarseIndices,section,coarseLast);
            coarseLast=section;
          }
        }
        last=section;
      }
    }
    for(const indices of layouts)cap(indices,previous,true);
    if(!cached)ReefKelp.topology.set(this.count,{full:this.indices,coarse:this.coarseIndices});
    if(ribbon)this.indices=this.coarseIndices=ribbon;
  }

  vertex(x,level,z,color,star) {
    return this.vertices.push({x:this.x+x,y:this.y+this.step*level,z:this.z+z,color,star,
      amplitude:.33*Math.min(1,level/3),phase:this.phase-level*KelpCanvas.phaseStep})-1;
  }

  static lightFish(plants,fish,time) {
    const lights=[];
    if(KelpCanvas.night) for(const plant of plants) for(const star of plant.stars) {
      if(KelpCanvas.night<=star.threshold) continue;
      lights.push({...star,gain:.69-.31*Math.cos(time*star.speed+star.phase)});
    }
    const view=TankView.forSize();
    for(const f of fish) {
      let gain=0;
      if(lights.length) {
        const {x,y,z}=view.swimWorld(f.drawX??f.x,f.drawY??f.y,f.drawZ??Depth.zOf(f));
        for(const light of lights) {
          const d2=(x-light.x)**2+(y-light.y)**2+(z-light.z)**2;
          if(d2<4) gain=Math.max(gain,light.gain*(1-d2/4));
        }
      }
      f.kelpGlow=gain;
    }
  }

  habitat() {
    const plant=this;
    let lastView, anchor, box;
    function sync() {
      const view=TankView.forSize();
      if (view===lastView) return;
      lastView=view;
      anchor=view.simulationAt(plant.x,plant.y,plant.z);
      const width=2*plant.radius*view.scale, height=plant.count*plant.step*view.h/TankView.waterHeight;
      box={left:anchor.x-width/2,right:anchor.x+width/2,top:anchor.y-height,bottom:anchor.y,width,height};
    }
    return {
      blocksFishMovement: false,
      get groupCapacity(){sync();return anchor.x>=0 && anchor.x<=lastView.w && anchor.z>=0 && anchor.z<=Depth.range ? 2 : 0;},
      get z(){sync();return anchor.z;},
      box(){sync();return box;}
    };
  }
}
