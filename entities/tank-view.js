// Orthographic camera looking from +X, +Y, +Z at the centre of the sand bed.
class TankView {
  static get pitch() { return 20; }
  static framingZoom = .3125;
  static yaw = 30;
  static width = 20;
  static depth = 10;
  static waterHeight = 4.5;

  static forSize(w = globalThis.innerWidth ?? window.innerWidth, h = globalThis.innerHeight ?? window.innerHeight) {
    const last = TankView.last;
    if (last && last.w === w && last.h === h) return last;
    return TankView.last = new TankView(w, h);
  }

  constructor(w, h) {
    this.w = w; this.h = h;
    this.pitch = TankView.pitch;
    const pitch = TankView.pitch * Math.PI / 180, yaw = TankView.yaw * Math.PI / 180;
    this.sinP = Math.sin(pitch); this.cosP = Math.cos(pitch);
    this.sinY = Math.sin(yaw); this.cosY = Math.cos(yaw);
    const spanX = TankView.width * this.cosY + TankView.depth * this.sinY;
    const spanY = (TankView.width * this.sinY + TankView.depth * this.cosY) * this.sinP;
    const freeboard = TankView.waterHeight * this.cosP;
    this.scale = TankView.framingZoom * Math.min(1.16 * w / spanX, 1.18 * h / (spanY + freeboard));
    this.cx = w / 2;
    this.cy = h * .48 + this.scale * freeboard * .38;
    this.pixelsPerX = this.scale * this.cosY * TankView.width / w;
    this.pixelsPerY = this.scale * this.cosP * TankView.waterHeight / h;
    this.plantScale = Math.min(1, this.scale / 74);
  }

  // Right and up are orthonormal in camera space. With zero roll,
  // world Y projects straight up; both horizontal axes affect both screen axes.
  projectWorld(x, height, z) {
    const along = x * this.sinY + z * this.cosY;
    return { x: this.cx + this.scale * (x * this.cosY - z * this.sinY),
      y: this.cy + this.scale * (along * this.sinP - height * this.cosP), along };
  }

  configureCamera(camera) {
    const reach = Math.hypot(this.w, this.h)/(this.scale*this.sinP) + 30;
    camera.position.set(this.sinY*this.cosP, this.sinP, this.cosY*this.cosP).multiplyScalar(reach);
    camera.lookAt(0, 0, 0);
    camera.left = -this.cx/this.scale;
    camera.right = (this.w-this.cx)/this.scale;
    camera.top = this.cy/this.scale;
    camera.bottom = (this.cy-this.h)/this.scale;
    camera.near = .1;
    camera.far = 2*reach;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  }

  // Seeded 2D gradient (Perlin) noise with quintic interpolation at tile edges.
  static gradients = [[1,0],[-1,0],[0,1],[0,-1],[.7071,.7071],[-.7071,.7071],[.7071,-.7071],[-.7071,-.7071]];
  static gradientDot(i,j,x,z) {
    let hash = Math.imul(i, 374761393) + Math.imul(j, 668265263);
    hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
    const g = TankView.gradients[(hash ^ (hash >>> 16)) & 7];
    return g[0]*x + g[1]*z;
  }

  static noise(x,z) {
    const i = Math.floor(x), j = Math.floor(z), u = x-i, v = z-j;
    const tx = u*u*u*(u*(6*u-15)+10), tz = v*v*v*(v*(6*v-15)+10);
    const a = TankView.gradientDot(i,j,u,v), b = TankView.gradientDot(i+1,j,u-1,v);
    const c = TankView.gradientDot(i,j+1,u,v-1), d = TankView.gradientDot(i+1,j+1,u-1,v-1);
    return (a+(b-a)*tx)*(1-tz) + (c+(d-c)*tx)*tz;
  }

  static detailStrength = .31;
  static reliefScale = .60;
  static duneAmplitude = 2.8;
  static ripplePhase(x,z) {
    return 2.9*z + .64*x + 2.6*TankView.noise(.15*x+5,.15*z-8);
  }

  static bedHeight(x,z) {
    const dunes = TankView.noise(.17*x+1.3,.17*z-.7);
    const smallerBanks = TankView.noise(.42*x-3.1,.42*z+5.4);
    const relief = TankView.duneAmplitude*(.85*dunes + .15*smallerBanks)
      + TankView.detailStrength*.16*Math.sin(TankView.ripplePhase(x,z));
    return TankView.reliefScale*relief;
  }

  // Cast an orthographic ray through a pixel and intersect the reference plane Y=0.
  flatAt(screenX, screenY) {
    const right = (screenX - this.cx) / this.scale;
    const along = (screenY - this.cy) / (this.scale * this.sinP);
    return { x: right*this.cosY + along*this.sinY, z: -right*this.sinY + along*this.cosY };
  }

  ground(u, v) {
    const x = (u - .5) * TankView.width, z = (v - .5) * TankView.depth;
    return this.projectWorld(x, TankView.bedHeight(x,z), z);
  }

  // Adapter for existing fish behaviour: x wraps, y runs down from the water
  // surface, and simulation z runs from zero to Depth.range.
  point(x, y, z) {
    const base = this.ground(x / this.w, z / Depth.range);
    base.y -= (this.h - y) * this.pixelsPerY;
    return base;
  }

  groundAtScreenX(screenX, z) {
    return this.ground(this.simulationX(screenX,z) / this.w, z / Depth.range);
  }

  simulationX(screenX, z) {
    const wz = (z / Depth.range - .5) * TankView.depth;
    return this.w * (.5 + ((screenX - this.cx) / this.scale + wz * this.sinY) / (this.cosY * TankView.width));
  }
}
