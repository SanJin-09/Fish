// Orthographic camera looking from +X, +Y, +Z at the centre of the sand bed.
class TankView {
  static get pitch() { return 20; }
  static framingZoom = .3125;
  static yaw = 30;
  static width = 20;
  static depth = 10;
  static waterHeight = 10;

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
    this.pixelsPerX = 1;
    this.pixelsPerY = this.scale * this.cosP * TankView.waterHeight / h;
    this.plantScale = Math.min(1, this.scale / 74);
    this.edgeColumns = Math.max(1,Math.ceil(w/8));
    this.swimEdges = new Array(this.edgeColumns+1);
  }

  // Right and up are orthonormal in camera space. With zero roll,
  // world Y projects straight up; both horizontal axes affect both screen axes.
  projectWorld(x, height, z) {
    const along = x * this.sinY + z * this.cosY;
    return { x: this.cx + this.scale * (x * this.cosY - z * this.sinY),
      y: this.cy + this.scale * (along * this.sinP - height * this.cosP), along };
  }

  get cameraReach() { return Math.hypot(this.w, this.h)/(this.scale*this.sinP) + 30; }
  configureCamera(camera) {
    const reach = this.cameraReach;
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

  // The swim volume spans the bed between the top and bottom camera rays.
  // Intersect the displaced bed so a near-bottom fish at the front edge is
  // still in frame. Cache the two boundaries, not a second terrain mesh.
  edgeAlong(column) {
    if (this.swimEdges[column]) return this.swimEdges[column];
    const sx = column*this.w/this.edgeColumns;
    const right = (sx-this.cx)/this.scale;
    const relief = Math.abs(TankView.reliefScale)*(Math.SQRT2*Math.abs(TankView.duneAmplitude)
      + .16*Math.abs(TankView.detailStrength));
    const intersect = sy => {
      const flat = (sy-this.cy)/(this.scale*this.sinP);
      let lo=flat-relief*this.cosP/this.sinP, hi=2*flat-lo;
      for (let i=0;i<16;i++) {
        const a=(lo+hi)/2;
        const bed=TankView.bedHeight(right*this.cosY+a*this.sinY,-right*this.sinY+a*this.cosY);
        if ((a-flat)*this.sinP < bed*this.cosP) lo=a;
        else hi=a;
      }
      return (lo+hi)/2;
    };
    return this.swimEdges[column]=[intersect(0),intersect(this.h)];
  }

  swimSpan(x) {
    const u=Math.max(0,Math.min(1,x/this.w))*this.edgeColumns;
    const i=Math.min(this.edgeColumns-1,Math.floor(u)), t=u-i;
    const [far,near]=this.edgeAlong(i), [nextFar,nextNear]=this.edgeAlong(i+1);
    return {far:far+(nextFar-far)*t, near:near+(nextNear-near)*t};
  }

  swimWorld(x,y,z) {
    const right=(x-this.cx)/this.scale, {far,near}=this.swimSpan(x);
    const along=far+(near-far)*z/Depth.range;
    const wx=right*this.cosY+along*this.sinY, wz=-right*this.sinY+along*this.cosY;
    return {x:wx, y:TankView.bedHeight(wx,wz)+(1-y/this.h)*TankView.waterHeight, z:wz};
  }

  simulationAt(wx,wy,wz) {
    const x=this.cx+this.scale*(wx*this.cosY-wz*this.sinY);
    const {far,near}=this.swimSpan(x), along=wx*this.sinY+wz*this.cosY;
    return {x,y:this.h*(1-(wy-TankView.bedHeight(wx,wz))/TankView.waterHeight),
      z:Depth.range*(along-far)/(near-far)};
  }

  ground(u, v) {
    return this.point(u*this.w,this.h,v*Depth.range);
  }

  // Adapter for existing fish behaviour: x wraps, y runs down from the water
  // surface, and simulation z runs from zero to Depth.range.
  point(x, y, z) {
    const p=this.swimWorld(x,y,z);
    return this.projectWorld(p.x,p.y,p.z);
  }

  groundAtScreenX(screenX, z) {
    return this.point(screenX,this.h,z);
  }

  // Drag along the swim layer at the animal's original height above the bed.
  // Beyond the near/far edge, use the remaining water column at that depth.
  swimAtScreen(screenX, screenY, swimY) {
    const x = Math.max(0, Math.min(this.w - .001, screenX));
    const y = Math.max(0, Math.min(this.h, swimY));
    let far = 0, near = Depth.range;
    for (let i=0; i<18; i++) {
      const mid = (far+near)/2;
      if (this.point(x,y,mid).y < screenY) far = mid;
      else near = mid;
    }
    const z = (far+near)/2;
    const height = y + (screenY-this.point(x,y,z).y)/this.pixelsPerY;
    return {x, y:Math.max(0,Math.min(this.h,height)), z};
  }
}
