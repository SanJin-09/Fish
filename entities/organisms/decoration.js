class Decoration {
  constructor(x, className) {
    this.el = document.createElement('div');
    this.el.className = className;
    this.u = x / 100;
    Depth.set(this);
  }

  syncAnchor() {
    const view = TankView.forSize();
    this.root = view.ground(this.u, this.z / Depth.range);
    this.el.style.left = this.root.x + 'px';
    this.el.style.bottom = (view.h - this.root.y) + 'px';
    this.el.style.setProperty('--plant-scale', view.plantScale);
    Depth.sortAt(this, this.root.along);
    this.cachedBox = null;
  }

  mount(parent) {
    this.syncAnchor();
    parent.append(this.el);
  }

  unmount() { this.el.remove(); }

  dimensions() { return { width: this.el.offsetWidth, height: this.el.offsetHeight }; }

  box() {
    if (!this.cachedBox || this.width !== innerWidth || this.height !== innerHeight) {
      this.width = innerWidth; this.height = innerHeight;
      const size = this.dimensions();
      const view = TankView.forSize();
      const x = this.u * innerWidth;
      const width = size.width * view.plantScale / view.pixelsPerX;
      const height = size.height * view.plantScale / view.pixelsPerY;
      this.cachedBox = { left: x - width / 2, right: x + width / 2, width,
        top: innerHeight - height, bottom: innerHeight, height };
    }
    return this.cachedBox;
  }

  static particleCount(box) {
    return Math.max(3, Math.round(box.width * box.height / 450));
  }

  hits(other, gap = 8) {
    const a = this.box();
    const b = other.box();
    const dx = Math.abs(wrappedDelta((a.left + a.right - b.left - b.right) / 2)) - (a.width + b.width) / 2;
    const dy = Math.max(a.top - b.bottom, b.top - a.bottom);
    const dz = Math.abs(Depth.dz(this, other)) - Depth.halfThickness(a) - Depth.halfThickness(b);
    if (dx < 0 && dy < 0 && dz < 0) return true;
    return Math.hypot(Math.max(0, dx), Math.max(0, dy), Math.max(0, dz)) < gap;
  }
}
