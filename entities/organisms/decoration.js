class Decoration {
  constructor(x, className) {
    this.el = document.createElement('div');
    this.el.className = className;
    this.el.style.left = x + '%';
    Depth.set(this);
  }

  mount(parent) {
    this.cachedBox = null;
    parent.append(this.el);
  }

  unmount() {
    this.el.remove();
  }

  box() {
    if (!this.cachedBox || this.width !== innerWidth || this.height !== innerHeight) {
      this.width = innerWidth;
      this.height = innerHeight;
      this.cachedBox = this.el.getBoundingClientRect();
    }
    return this.cachedBox;
  }

  static particleCount(box) {
    return Math.max(3, Math.round(box.width * box.height / 450));
  }

  hits(other, gap = 8) {
    const a = this.box();
    const b = other.box();
    if (this.depth !== other.depth) {
      const width = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
      const height = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      return width * height > 0.3 * Math.min(a.width * a.height, b.width * b.height);
    }
    return a.left < b.right + gap && b.left < a.right + gap
        && a.top < b.bottom + gap && b.top < a.bottom + gap;
  }
}
