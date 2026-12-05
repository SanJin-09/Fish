import {CoralBatches} from './corals/batches.mjs';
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

function modelGeometry(model) {
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(model.positions,3));
  if(model.uv) geometry.setAttribute('uv',new THREE.Float32BufferAttribute(model.uv,2));
  geometry.setIndex(model.indices);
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
  mesh.renderOrder=-1;
  const transform = new THREE.Object3D(), color = new THREE.Color();
  rocks.forEach((rock, i) => {
    setRockTransform(transform,rock);
    mesh.setMatrixAt(i, transform.matrix);
    mesh.setColorAt(i, color.setRGB(.78+.44*rock.warmth,.90+.20*rock.warmth,1.05-.10*rock.warmth));
  });
  return mesh;
}

// Pack full and reduced meshes in the same ascending area order. The suffix
// of full models and prefix of reduced models form one contiguous draw range.
function modelRanges(items,area,counts) {
  let full=0,coarse=0;
  return items.map(item=>{
    const [a,b]=counts(item);
    full+=a;coarse+=b;
    return {area:area(item),full,coarse};
  });
}

function selectDetail(mesh,scale,forced) {
  const ranges=mesh.ranges,previous=mesh.reduced??0;
  let reduced=0;
  if(forced===1)reduced=ranges.length;
  else if(forced==null) {
    while(reduced<ranges.length && ReefModels.colonyLod(ranges[reduced].area,scale,reduced<previous ? 1 : 0))reduced++;
  }
  const full=ranges.at(-1).full,skip=ranges[reduced-1];
  mesh.geometry.setDrawRange(skip?.full??0,full-(skip?.full??0)+(skip?.coarse??0));
  mesh.reduced=reduced;
  mesh.lod=reduced===ranges.length ? 1 : 0;
}

function coralMesh(colonies,material) {
  const positions=[], colors=[], kinds=[];
  colonies=colonies.slice().sort((a,b)=>ReefModels.coralArea(a)-ReefModels.coralArea(b));
  for(const detail of ['faces','coarseFaces']) {
    for (const colony of colonies) {
      const kind=4+CoralColony.types.indexOf(colony.type);
      for (const [a,b,c,color] of colony[detail]) {
        for (const p of [a,b,c]) {
          positions.push(p.x,p.y,p.z);
          colors.push(...color);
          kinds.push(kind);
        }
      }
    }
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setAttribute('coralKind',new THREE.Float32BufferAttribute(kinds,1));
  geometry.computeVertexNormals();
  const mesh=new THREE.Mesh(geometry,material);
  mesh.ranges=modelRanges(colonies,ReefModels.coralArea,c=>[3*c.faces.length,3*c.coarseFaces.length]);
  mesh.renderOrder=-1;
  return mesh;
}

function kelpMesh(plants,material) {
  const positions=[],colors=[],waves=[],lights=[],indices=[],coarse=[];
  plants=plants.slice().sort((a,b)=>ReefModels.kelpLeafArea(a)-ReefModels.kelpLeafArea(b));
  for (const plant of plants) {
    const offset=positions.length/3;
    for(const v of plant.vertices) {
      positions.push(v.x,v.y,v.z);
      colors.push(...v.color);
      waves.push(v.amplitude,v.phase);
      lights.push(v.star?.threshold ?? 31,v.star?.speed ?? 0,v.star?.phase ?? 0);
    }
    for(const i of plant.indices) indices.push(i+offset);
    for(const i of plant.coarseIndices)coarse.push(i+offset);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  g.setAttribute('kelpWave',new THREE.Float32BufferAttribute(waves,2));
  g.setAttribute('kelpLight',new THREE.Float32BufferAttribute(lights,3));
  g.setIndex(indices.concat(coarse));
  g.computeVertexNormals();
  g.computeBoundingSphere();
  g.boundingSphere.radius+=.4;
  const mesh=new THREE.Mesh(g,material);
  mesh.ranges=modelRanges(plants,ReefModels.kelpLeafArea,p=>[p.indices.length,p.coarseIndices.length]);
  mesh.renderOrder=-1;
  return mesh;
}

function grassMesh(tufts, material) {
  const geometry=modelGeometry(ReefModels.leaf);
  // Four-section LOD indexes the same leaf, including its single sealed tip.
  const high=ReefModels.leaf.indices, low=ReefModels.shortLeaf.indices;
  const remap=i=>i===16 ? 32 : 8*Math.floor(i/4)+i%4;
  geometry.setIndex([...high,...low.map(remap)]);
  geometry.setDrawRange(0,high.length);
  const count = tufts.reduce((n,g) => n+g.blades.length,0);
  const mesh = new THREE.InstancedMesh(geometry,material,count);
  mesh.renderOrder=-1;
  const transform = new THREE.Object3D(), color = new THREE.Color();
  let i = 0;
  mesh.maxLeafArea=0;
  for (const tuft of tufts) for (const b of tuft.blades) {
    mesh.maxLeafArea=Math.max(mesh.maxLeafArea,b.height*b.width);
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
      albedoGain: {value:1}, inspect: {value:0}, legacyDecor: {value:false}, swayGain: {value:1}, sandMask: {value:false}, encodeDepth: {value: false}, sunlight: {value: 1}, time: {value: 0},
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
    this.rockGeometry = modelGeometry(ReefModels.stone);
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
    this.colonyBatches=new CoralBatches(this.scene,this.coralMaterial);
    this.grassMaterial = new THREE.ShaderMaterial({...surface,defines:{GRASS:1},side:THREE.DoubleSide});
    this.light.kelpNight={value:0};
    this.light.kelpGlowColor={value:new THREE.Vector3(...ReefKelp.glowColor)};
    this.kelpMaterial=new THREE.ShaderMaterial({...surface,defines:{KELP:1},side:THREE.DoubleSide,vertexColors:true});
    this.screenUniforms = {
      field: {value: this.target.texture}, time: this.light.time, sunlight: this.light.sunlight,
      sandField: {value: this.sandTarget.texture}, sandUVScale: {value: new THREE.Vector2()},
      screenExtent: {value:new THREE.Vector2()}, viewport: {value:new THREE.Vector2()}, pan: {value:new THREE.Vector2()}, zoom: {value:1},
      combined: {value:false}, black: {value:false}, sandOpacity: {value:1}, hasDecor: {value:false},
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
    // Align the canvas CSS extent with its physical backing store. A CSS
    // stretch of even a fraction of a device pixel blends adjacent cells.
    const width=Math.ceil(w*ratio)/ratio,height=Math.ceil(h*ratio)/ratio;
    this.renderer.setSize(width,height,false);
    const canvas=this.renderer.domElement;
    canvas.style.width=width+'px';canvas.style.height=height+'px';
    this.screenUniforms.screenExtent.value.set(width/w,height/h);
    const columns = Math.ceil(w/BedField.cellWidth), rows = Math.ceil(h/BedField.cellHeight);
    const pitch = BedField.pixelSize;
    this.sandTarget.setSize(Math.ceil(w/pitch),Math.ceil(h/pitch));
    this.screenUniforms.viewport.value.set(w,h);
    this.screenUniforms.sandUVScale.value.set(w/(this.sandTarget.width*pitch),h/(this.sandTarget.height*pitch));
    this.gridMode=null;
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
    const ratio = window.devicePixelRatio || 1;
    if (view !== this.view || ratio !== this.ratio) this.fit(view, ratio);
    const fine=!!(this.bed.rocks.length || this.bed.tufts.length || this.bed.kelps.length || this.bed.corals.length) && !this.lab?.legacy;
    const camera=FishWorld.camera;
    const zoom=fine ? camera?.scale || 1 : 1, x=fine ? camera?.x || 0 : 0, y=fine ? camera?.y || 0 : 0;
    this.renderer.domElement.style.transform=fine ? '' : camera?.world.style.transform || '';
    const moved=this.zoom!==zoom || this.panX!==x || this.panY!==y;
    if(this.gridMode!==fine) {
      const cells=this.screenUniforms.cells.value;
      this.target.setSize(fine ? this.sandTarget.width : cells.x,fine ? this.sandTarget.height : cells.y);
      this.depthBytes=new Uint8Array(this.target.width*this.target.height*4);
      this.depthReady=false;
      this.gridMode=fine;
    } else if (!moved && now < this.due && this.light.sunlight.value === sunlight &&
      this.version===this.bed.version && this.grassVersion===this.bed.grassVersion &&
      this.coralVersion===this.bed.coralVersion && this.kelpVersion===this.bed.kelpVersion &&
      (this.depthReady || !window.fishL2?.hasFish())) return;
    this.zoom=zoom;this.panX=x;this.panY=y;
    this.screenUniforms.pan.value.set(x,y);
    this.screenUniforms.zoom.value=zoom;
    // Crop the orthographic frustum to the visible screen before rasterization.
    // Padding the right/bottom lets the viewport clip the last partial cell.
    const cam=this.camera;
    const setFrustum=(width,height)=>{
      cam.left=(-x/zoom-view.cx)/view.scale;
      cam.top=(view.cy+y/zoom)/view.scale;
      cam.right=cam.left+width/(view.scale*zoom);
      cam.bottom=cam.top-height/(view.scale*zoom);
      cam.updateProjectionMatrix();
    };
    setFrustum(fine ? this.target.width*BedField.pixelSize : view.w,
      fine ? this.target.height*BedField.pixelSize : view.h);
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
      const classic=this.bed.colonySystem?.legacy()||this.bed.corals;
      this.coral=classic.length ? coralMesh(classic,this.coralMaterial) : null;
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
    if(this.bed.colonySystem)this.colonyBatches.update(this.bed.colonySystem,view.scale*zoom);
    if(this.grass) {
      const lod=this.lab?.lod??ReefModels.leafLod(this.grass.maxLeafArea,view.scale*zoom,this.grass.lod);
      const high=ReefModels.leaf.indices.length, low=ReefModels.shortLeaf.indices.length;
      if(this.lab?.legacy)this.grass.geometry.setDrawRange(0,Infinity);
      else this.grass.geometry.setDrawRange(lod ? high : 0,lod ? low : high);
      this.grass.lod=lod;
    }
    for(const mesh of [this.coral,this.kelp]){
      if(!mesh)continue;
      selectDetail(mesh,view.scale*zoom,this.lab?.legacy ? 0 : this.lab?.lod);
    }
    this.light.legacyDecor.value=!!this.lab?.legacy;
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
    if(needDepth && (!this.depthReady || moved || moving || changed)){
      this.light.encodeDepth.value=true;
      renderer.clear();
      renderer.render(this.scene,this.camera);
      renderer.readRenderTargetPixels(this.target,0,0,this.target.width,this.target.height,this.depthBytes);
      this.light.encodeDepth.value=false;
      this.depthReady=true;
      this.depthRocks=this.version;this.depthCorals=this.coralVersion;
      this.depthGrass=this.grassVersion;this.depthKelp=this.kelpVersion;
    }else if(!needDepth)this.depthReady=false;
    const hasDecor = !!(this.outcrops || this.grass || this.coral || this.kelp || this.colonyBatches.entries.size);
    // All four brush families share the opaque surface pass with the sand.
    // The character comparison in the lab retains its separate receiver.
    const combined=fine;
    this.screenUniforms.combined.value=combined;
    if (hasDecor) {
      this.light.sandMask.value=!combined;
      renderer.clear();
      renderer.render(this.scene, this.camera);
      this.light.sandMask.value=false;
    }
    this.screenUniforms.hasDecor.value = hasDecor;
    this.screenUniforms.sandOpacity.value = document.documentElement.dataset.water === 'color' ? .78 : 1;
    if(!combined){
      setFrustum(this.sandTarget.width*BedField.pixelSize,this.sandTarget.height*BedField.pixelSize);
      cam.layers.set(1);
      renderer.setRenderTarget(this.sandTarget);
      renderer.clear();
      renderer.render(this.scene,cam);
      cam.layers.set(0);
    }
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(this.screen, this.camera);
  }

  depthAt(x,y){
    if(!this.depthReady)return Infinity;
    const w=this.target.width,h=this.target.height;
    const col=this.gridMode ? Math.floor((x*this.zoom+this.panX)/BedField.pixelSize) : Math.floor(x*w/this.view.w);
    const row=this.gridMode ? Math.floor((y*this.zoom+this.panY)/BedField.pixelSize) : Math.floor(y*h/this.view.h);
    if(col<0 || row<0 || col>=w || row>=h)return Infinity;
    const i=4*((h-1-row)*w+col);
    if(!this.depthBytes[i+3])return Infinity;
    return this.eyeOffset+(this.depthBytes[i]*256+this.depthBytes[i+1])*(this.camera.far-this.camera.near)/65535;
  }
}
