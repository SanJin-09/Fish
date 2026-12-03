import * as THREE from '../../vendor/three-r180/three.module.min.js';
import { surfaceVertex, surfaceFragment, screenVertex, asciiFragment } from './shaders.js';

const glyphs = BedField.glyphs;
function glyphAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = glyphs.length * 24;
  canvas.height = 72;
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#fff';
  pen.font = 'bold 30px "Courier New", monospace';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  // CanvasTexture flips Y on upload; the base ramp occupies the bottom row.
  [BedField.variants,glyphs].forEach((row,j) => {
    [...row].forEach((char,i) => pen.fillText(char,(i+.5)*24,18+j*36));
  });
  const atlas = new THREE.CanvasTexture(canvas);
  atlas.generateMipmaps = false;
  atlas.minFilter = THREE.LinearFilter;
  return atlas;
}

function rockMesh(rocks, material) {
  const geometry = new THREE.IcosahedronGeometry(1, 1);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    const fracture = 1 + .17*Math.sin(3*x + 4*z)*Math.cos(5*y - z);
    positions.setXYZ(i, x*fracture, Math.sign(y)*Math.abs(y)**.72*fracture, z*fracture);
  }
  geometry.computeVertexNormals();
  const mesh = new THREE.InstancedMesh(geometry, material, rocks.length);
  const transform = new THREE.Object3D(), color = new THREE.Color();
  rocks.forEach((rock, i) => {
    transform.position.set(rock.x, rock.y, rock.z);
    transform.scale.set(rock.sx, rock.sy, rock.sz);
    transform.rotation.set(rock.tiltX, rock.angle, rock.tiltZ);
    transform.updateMatrix();
    mesh.setMatrixAt(i, transform.matrix);
    mesh.setColorAt(i, color.setRGB(.78+.44*rock.warmth,.90+.20*rock.warmth,1.05-.10*rock.warmth));
  });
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
    this.light = {
      sunlight: {value: 1}, time: {value: 0},
      rockTint: {value: new THREE.Vector3(...BedField.rockTint)},
      depthRange: {value: new THREE.Vector2()}, heights: {value: null},
      fieldUV: {value: new THREE.Vector4()}, heightScale: {value: new THREE.Vector2()},
      sunDir: {value: new THREE.Vector3(...BedField.sun)}, fogStrength: {value: BedField.fog},
      nightAmbient: {value: BedField.nightAmbient}, detailStrength: {value: TankView.detailStrength},
    };
    const surface = {
      uniforms: this.light, vertexShader: surfaceVertex, fragmentShader: surfaceFragment,
    };
    this.floor = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial(surface));
    this.scene.add(this.floor);
    this.rockMaterial = new THREE.ShaderMaterial({...surface, defines: {ROCK: 1}});
    this.screenUniforms = {
      field: {value: this.target.texture}, time: this.light.time, sunlight: this.light.sunlight,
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
      this.outcrops.geometry.dispose();
      this.outcrops.dispose();
    }
    this.outcrops = rocks.length ? rockMesh(rocks,this.rockMaterial) : null;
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
    else if (now < this.due && this.light.sunlight.value === sunlight) return;
    if (this.version !== this.bed.version) {
      this.field.setRocks(this.bed.rocks);
      this.syncRocks();
    }
    this.due = now + 100;
    this.light.sunlight.value = sunlight;
    this.light.time.value = now*.001;
    const renderer = this.renderer;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(this.screen, this.camera);
  }
}
