import * as THREE from '../../vendor/three-r180/three.module.min.js';
import { surfaceVertex, surfaceFragment, screenVertex, asciiFragment } from './shaders.js';

const glyphs = BedField.glyphs;
function glyphAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = glyphs.length * 24;
  const rows = [glyphs,BedField.variants,...GrassBlade.ramps,...CoralColony.types.map(type=>type.glyphs),ReefKelp.glyphs,ReefKelp.starGlyphs];
  canvas.height = rows.length*36;
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#fff';
  pen.font = 'bold 30px "Courier New", monospace';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  // CanvasTexture flips Y on upload; the base ramp occupies the bottom row.
  rows.reverse().forEach((row,j) => {
    [...row].forEach((char,i) => pen.fillText(char,(i+.5)*24,18+j*36));
  });
  const atlas = new THREE.CanvasTexture(canvas);
  atlas.generateMipmaps = false;
  atlas.minFilter = THREE.LinearFilter;
  return atlas;
}

function rockGeometry() {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    const fracture = 1 + .17*Math.sin(3*x + 4*z)*Math.cos(5*y - z);
    positions.setXYZ(i, x*fracture, Math.sign(y)*Math.abs(y)**.72*fracture, z*fracture);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function setRockTransform(transform,rock) {
  transform.position.set(rock.x,rock.y,rock.z);
  transform.scale.set(rock.sx,rock.sy,rock.sz);
  transform.rotation.set(rock.tiltX,rock.angle,rock.tiltZ);
  transform.updateMatrix();
}

function rockMesh(rocks, geometry, material) {
  const mesh = new THREE.InstancedMesh(geometry, material, rocks.length);
  const transform = new THREE.Object3D(), color = new THREE.Color();
  rocks.forEach((rock, i) => {
    setRockTransform(transform,rock);
    mesh.setMatrixAt(i, transform.matrix);
    mesh.setColorAt(i, color.setRGB(.78+.44*rock.warmth,.90+.20*rock.warmth,1.05-.10*rock.warmth));
  });
  return mesh;
}

function coralMesh(colonies,material) {
  const positions=[], colors=[], kinds=[];
  for (const colony of colonies) {
    const kind=4+CoralColony.types.indexOf(colony.type);
    for (const [a,b,c,color] of colony.faces) {
      for (const p of [a,b,c]) {
        positions.push(p.x,p.y,p.z);
        colors.push(...color);
        kinds.push(kind);
      }
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute('coralKind',new THREE.Float32BufferAttribute(kinds,1));
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry,material);
}

// One folded, tapered ribbon, instanced once per leaf. Local X bends away
// from the root, Y grows upwards and Z spans the two sides of the midrib.
function kelpMesh(plants,material) {
  const positions=[],colors=[],waves=[],lights=[],indices=[];
  for (const plant of plants) {
    const offset=positions.length/3;
    for(const v of plant.vertices) {
      positions.push(v.x,v.y,v.z);
      colors.push(...v.color);
      waves.push(v.amplitude,v.phase);
      lights.push(v.star?.threshold ?? 31,v.star?.speed ?? 0,v.star?.phase ?? 0);
    }
    for(const i of plant.indices) indices.push(i+offset);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute('kelpWave',new THREE.Float32BufferAttribute(waves,2));
  g.setAttribute('kelpLight',new THREE.Float32BufferAttribute(lights,3));
  g.setIndex(indices);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.boundingSphere.radius+=.4;
  return new THREE.Mesh(g,material);
}

function grassMesh(tufts, material) {
  const vertices = [], uvs = [], indices = [];
  for (let row=0; row<=8; row++) {
    const t = row/8, width = GrassBlade.halfWidth(t);
    for (let col=0; col<3; col++) {
      vertices.push(GrassBlade.curve(t) + (col===1 ? width*.23 : 0),t,(col-1)*width);
      uvs.push(col/2,t);
    }
    if (row===8) break;
    for (let col=0; col<2; col++) {
      const a = row*3+col;
      indices.push(a,a+3,a+1,a+1,a+3,a+4);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const count = tufts.reduce((n,g) => n+g.blades.length,0);
  const mesh = new THREE.InstancedMesh(geometry,material,count);
  const transform = new THREE.Object3D(), color = new THREE.Color();
  let i = 0;
  for (const tuft of tufts) for (const b of tuft.blades) {
    transform.position.set(b.x,b.y,b.z);
    transform.rotation.y = Math.atan2(b.s,b.c);
    transform.scale.set(b.bend,b.height,b.width);
    transform.updateMatrix();
    mesh.setMatrixAt(i,transform.matrix);
    mesh.setColorAt(i++,color.setRGB(.12+.24*b.tint,.54+.29*b.tint,.14+.13*b.tint));
  }
  mesh.computeBoundingSphere();
  mesh.boundingSphere.radius += .32;
  return mesh;
}

export class ReefRenderer {
  constructor(canvas, bed) {
    this.bed = bed;
    this.renderer = new THREE.WebGLRenderer({canvas, alpha: true, antialias: false});
    this.renderer.autoClear = false;
    this.renderer.setClearColor(0, 0);
    this.camera = new THREE.OrthographicCamera();
    this.scene = new THREE.Scene();
    this.screen = new THREE.Scene();
    this.target = new THREE.WebGLRenderTarget(1, 1, {
      minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    });
    this.sandTarget = this.target.clone();
    this.shadows = new FishShadows();
    const shadowMap = new THREE.DataTexture(this.shadows.data, FishShadows.textureWidth, 1, THREE.RGBAFormat, THREE.FloatType);
    shadowMap.needsUpdate = true;
    this.light = {
      fishShadowMap: {value:shadowMap}, shadowGrid: {value:new THREE.Vector4()},
      shadowSlope: {value:0}, shadowTileSize: {value:FishShadows.tileSize},
      encodeDepth: {value: false}, sunlight: {value: 1}, time: {value: 0},
      rockTint: {value: new THREE.Vector3(...BedField.rockTint)},
      depthRange: {value: new THREE.Vector2()}, heights: {value: null},
      fieldUV: {value: new THREE.Vector4()}, heightScale: {value: new THREE.Vector2()},
      sunDir: {value: new THREE.Vector3(...BedField.sun)}, fogStrength: {value: BedField.fog},
      nightAmbient: {value: BedField.nightAmbient}, detailStrength: {value: TankView.detailStrength},
    };
    const surface = {
      uniforms: this.light, vertexShader: surfaceVertex, fragmentShader: surfaceFragment,
    };
    this.floor = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({...surface, defines:{SAND:1}}));
    this.floor.layers.enable(1);
    this.scene.add(this.floor);
    this.rockMaterial = new THREE.ShaderMaterial({...surface, defines: {ROCK: 1}});
    this.rockGeometry = rockGeometry();
    const picker = new THREE.Mesh(this.rockGeometry,this.rockMaterial);
    const ray = new THREE.Raycaster(), normalMatrix = new THREE.Matrix3();
    this.bed.traceRock = (rock,origin,dir) => {
      setRockTransform(picker,rock);
      picker.updateMatrixWorld();
      ray.ray.origin.copy(origin);
      ray.ray.direction.copy(dir);
      const hit=ray.intersectObject(picker,false)[0];
      if (!hit) return null;
      const up=hit.face.normal.applyNormalMatrix(normalMatrix.getNormalMatrix(picker.matrixWorld)).y;
      return {x:hit.point.x,y:hit.point.y,z:hit.point.z,up};
    };
    this.coralMaterial = new THREE.ShaderMaterial({...surface,defines:{CORAL:1},vertexColors:true});
    this.grassMaterial = new THREE.ShaderMaterial({...surface,defines:{GRASS:1},side:THREE.DoubleSide});
    this.light.kelpNight={value:0};
    this.light.kelpGlowColor={value:new THREE.Vector3(...ReefKelp.glowColor)};
    this.kelpMaterial=new THREE.ShaderMaterial({...surface,defines:{KELP:1},side:THREE.DoubleSide,vertexColors:true});
    this.screenUniforms = {
      field: {value: this.target.texture}, time: this.light.time, sunlight: this.light.sunlight,
      sandField: {value: this.sandTarget.texture}, sandUVScale: {value: new THREE.Vector2()},
      sandOpacity: {value:1}, hasDecor: {value:false},
      cells: {value: new THREE.Vector2()}, atlas: {value: glyphAtlas()}, glyphCount: {value: glyphs.length},
    };
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2,2), new THREE.ShaderMaterial({
      uniforms: this.screenUniforms, vertexShader: screenVertex, fragmentShader: asciiFragment,
    }));
    quad.frustumCulled = false;
    this.screen.add(quad);
    this.due = 0;
  }

  fit(view, ratio) {
    const {w,h,scale,sinP,cosP,cy} = view;
    view.configureCamera(this.camera);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w,h,false);
    const columns = Math.ceil(w/BedField.cellWidth), rows = Math.ceil(h/BedField.cellHeight);
    this.target.setSize(columns,rows);
    const pitch = BedField.pixelSize;
    this.sandTarget.setSize(Math.ceil(w/pitch),Math.ceil(h/pitch));
    this.screenUniforms.sandUVScale.value.set(w/(this.sandTarget.width*pitch),h/(this.sandTarget.height*pitch));
    this.depthBytes=new Uint8Array(columns*rows*4);
    this.eyeOffset=this.camera.near-this.camera.position.length();
    this.depthReady=false;
    this.screenUniforms.cells.value.set(columns,rows);
    const reach = this.camera.position.length();
    this.light.depthRange.value.set(reach-(h-cy)*cosP/(scale*sinP),reach+cy*cosP/(scale*sinP));

    this.field = new BedField(view,this.bed.rocks);
    this.syncRocks();
    const field = this.field;
    const mesh = new THREE.PlaneGeometry(field.width,field.depth,field.cols-1,field.rows-1);
    mesh.rotateX(-Math.PI/2);
    mesh.translate(field.x+field.width/2,0,field.z+field.depth/2);
    const pos = mesh.attributes.position;
    for (let i=0; i<pos.count; i++) pos.setY(i,field.ground[i]);
    mesh.computeVertexNormals();
    this.floor.geometry.dispose();
    this.floor.geometry = mesh;
    this.view = view;
    this.ratio = ratio;
  }

  syncRocks() {
    const rocks = this.bed.rocks;
    if (this.outcrops) {
      this.scene.remove(this.outcrops);
      this.outcrops.dispose();
    }
    this.outcrops = rocks.length ? rockMesh(rocks,this.rockGeometry,this.rockMaterial) : null;
    if (this.outcrops) this.scene.add(this.outcrops);
    this.version = this.bed.version;
    const field = this.field;
    const low = field.minHeight, high = field.maxHeight;
    let map = this.light.heights.value;
    if (!map || map.image.width !== field.cols || map.image.height !== field.rows) {
      map?.dispose();
      map = new THREE.DataTexture(new Uint8Array(field.heights.length),field.cols,field.rows,THREE.RedFormat);
      map.minFilter = map.magFilter = THREE.LinearFilter;
      this.light.heights.value = map;
    }
    const gain = 255/Math.max(1e-6,high-low);
    for (let i=0;i<field.heights.length;i++) map.image.data[i] = Math.round((field.heights[i]-low)*gain);
    map.needsUpdate = true;
    this.light.heightScale.value.set(low,high-low);
    const u = 1/(field.cols*field.dx), v = 1/(field.rows*field.dz);
    this.light.fieldUV.value.set(u,v,.5/field.cols-field.x*u,.5/field.rows-field.z*v);
  }

  draw(now, sunlight) {
    const view = TankView.forSize();
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    if (view !== this.view || ratio !== this.ratio) this.fit(view, ratio);
    else if (now < this.due && this.light.sunlight.value === sunlight &&
      (this.depthReady || !window.fishL2?.hasFish())) return;
    if (this.version !== this.bed.version) {
      this.field.setRocks(this.bed.rocks);
      this.syncRocks();
    }
    if (this.grassVersion !== this.bed.grassVersion) {
      if (this.grass) {
        this.scene.remove(this.grass);
        this.grass.geometry.dispose();
        this.grass.dispose();
      }
      this.grass = this.bed.tufts.length ? grassMesh(this.bed.tufts,this.grassMaterial) : null;
      if (this.grass) this.scene.add(this.grass);
      this.grassVersion = this.bed.grassVersion;
    }
    if (this.coralVersion !== this.bed.coralVersion) {
      if (this.coral) {
        this.scene.remove(this.coral);
        this.coral.geometry.dispose();
      }
      this.coral=this.bed.corals.length ? coralMesh(this.bed.corals,this.coralMaterial) : null;
      if (this.coral) this.scene.add(this.coral);
      this.coralVersion=this.bed.coralVersion;
    }
    if (this.kelpVersion!==this.bed.kelpVersion) {
      if(this.kelp) {
        this.scene.remove(this.kelp);
        this.kelp.geometry.dispose();
      }
      this.kelp=this.bed.kelps.length ? kelpMesh(this.bed.kelps,this.kelpMaterial) : null;
      if(this.kelp) this.scene.add(this.kelp);
      this.kelpVersion=this.bed.kelpVersion;
    }
    this.light.kelpNight.value=KelpCanvas.night;
    this.due = now + 100;
    this.light.sunlight.value = sunlight;
    const shadows = this.shadows;
    shadows.update(view,this.field,FishWorld.fish,window.fishL2,FishWorld.minuteOfDay ?? 720);
    if (shadows.active) {
      const map = this.light.fishShadowMap.value;
      if (map.image.data !== shadows.data) {
        map.dispose();
        map.image = {data:shadows.data,width:FishShadows.textureWidth,height:shadows.data.length/(4*FishShadows.textureWidth)};
      }
      map.needsUpdate = true;
      this.light.shadowSlope.value = shadows.slope;
      this.light.shadowGrid.value.set(shadows.x,shadows.z,shadows.cols,shadows.rows);
    } else this.light.shadowGrid.value.z = 0;
    this.light.time.value = now*.001;
    const renderer = this.renderer;
    renderer.setRenderTarget(this.target);
    // Reuse the existing geometry, render target and animated vertex shaders.
    // Creating additional Three.js resources would consume the global RNG for UUIDs.
    const needDepth=window.fishL2?.hasFish();
    const moving=this.bed.tufts.length || this.bed.kelps.length;
    const changed=this.depthRocks!==this.version || this.depthCorals!==this.coralVersion ||
      this.depthGrass!==this.grassVersion || this.depthKelp!==this.kelpVersion;
    if(needDepth && (!this.depthReady || moving || changed)){
      this.light.encodeDepth.value=true;
      renderer.clear();
      renderer.render(this.scene,this.camera);
      renderer.readRenderTargetPixels(this.target,0,0,this.target.width,this.target.height,this.depthBytes);
      this.light.encodeDepth.value=false;
      this.depthReady=true;
      this.depthRocks=this.version;this.depthCorals=this.coralVersion;
      this.depthGrass=this.grassVersion;this.depthKelp=this.kelpVersion;
    }else if(!needDepth)this.depthReady=false;
    const hasDecor = !!(this.outcrops || this.grass || this.coral || this.kelp);
    if (hasDecor) {
      renderer.clear();
      renderer.render(this.scene, this.camera);
    }
    this.screenUniforms.hasDecor.value = hasDecor;
    this.screenUniforms.sandOpacity.value = document.documentElement.dataset.water === 'color' ? .78 : 1;
    // Pad only the last terrain row and column. The character and depth
    // passes retain their original camera frustum and non-square grid.
    const cam = this.camera, right = cam.right, bottom = cam.bottom;
    cam.right += (this.sandTarget.width*BedField.pixelSize-view.w)/view.scale;
    cam.bottom -= (this.sandTarget.height*BedField.pixelSize-view.h)/view.scale;
    cam.updateProjectionMatrix();
    cam.layers.set(1);
    renderer.setRenderTarget(this.sandTarget);
    renderer.clear();
    renderer.render(this.scene,cam);
    cam.layers.set(0);
    cam.right = right;
    cam.bottom = bottom;
    cam.updateProjectionMatrix();
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(this.screen, this.camera);
  }

  depthAt(x,y){
    if(!this.depthReady)return Infinity;
    const w=this.target.width,h=this.target.height;
    const i=4*((h-1-Math.floor(y*h/this.view.h))*w+Math.floor(x*w/this.view.w));
    if(!this.depthBytes[i+3])return Infinity;
    return this.eyeOffset+(this.depthBytes[i]*256+this.depthBytes[i+1])*(this.camera.far-this.camera.near)/65535;
  }
}
