// Pointer positions are in CSS pixels. Keep the original grab offset through
// the observation camera and move a single animal in simulation coordinates.
class FishDrag {
  static holdMs = 350;
  static escapeMs = 5000;
  static controls = '#toolbar, .item-catalog, #lighting, #distance-inspector, #fish-lab, #paint-surface, #brush-tools';

  constructor(camera) {
    this.camera = camera;
    this.surface = document.documentElement;
    document.addEventListener('pointerdown', event => this.press(event));
    window.addEventListener('pointermove', event => {
      if (event.pointerId !== this.pending?.id) return;
      this.move(event);
      if (!(event.buttons & 1)) this.finish(true);
    });
    window.addEventListener('pointerup', event => {
      if (event.pointerId !== this.pending?.id || event.button !== 0) return;
      this.move(event);
      this.finish(true);
    });
    const cancel = event => {
      if (event.pointerId === this.pending?.id) this.finish();
    };
    window.addEventListener('pointercancel', cancel);
    this.surface.addEventListener('lostpointercapture', event => {
      if (event.target === this.surface) cancel(event);
    });
    window.addEventListener('blur', () => this.finish());
    document.addEventListener('contextmenu', () => this.finish());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.finish(); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') this.finish(); });
    for (const type of ['click','dblclick']) {
      document.addEventListener(type, event => {
        if (this.suppressClick && event.detail > 0) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
      }, true);
    }
  }

  press(event) {
    if (!event.isPrimary || event.button !== 0 || this.pending) return;
    this.suppressClick = false;
    if (this.camera.target || event.target.closest(FishDrag.controls)) return;
    const fish = this.camera.fishAt(event.clientX,event.clientY);
    if (!fish) return;
    const point = this.camera.worldPoint(event.clientX,event.clientY);
    this.pending = {id:event.pointerId, fish, x:event.clientX, y:event.clientY,
      offsetX:fish.screenX-point.x, offsetY:this.camera.displayY(fish)-point.y,
      swimY:fish.drawY ?? fish.y, heading:fish.heading ?? fish.direction ?? (fish.facing < 0 ? Math.PI : 0)};
    this.timer = setTimeout(() => this.grab(), FishDrag.holdMs);
  }

  grab() {
    const grip = this.pending;
    if (!grip || this.camera.target || !FishWorld.fish.has(grip.fish)) return this.finish();
    // The button may already have been released outside the window.
    try {
      this.surface.setPointerCapture(grip.id);
    } catch (error) {
      if (error.name !== 'NotFoundError') throw error;
      return this.finish();
    }
    if (!this.surface.hasPointerCapture(grip.id)) return this.finish();
    const fish = FishWorld.heldFish = grip.fish;
    this.suppressClick = true;
    FishCanvas.release(fish);
    drawFishPose(fish);
    fish.el.classList.add('held-fish');
    this.surface.classList.add('dragging-fish');
    this.place();
  }

  move(event) {
    const grip = this.pending;
    if (event.pointerId !== grip?.id) return;
    const dx = event.clientX-grip.x, dy = event.clientY-grip.y;
    if (Math.hypot(dx,dy) >= 1) {
      // Give a vertical release a horizontal way out of shallow swim bands.
      const side = Math.sign(dx) || (Math.cos(grip.heading)<0 ? -1 : 1);
      grip.heading = Math.atan2(dy, side*Math.max(Math.abs(dx),Math.abs(dy)));
    }
    grip.x = event.clientX;
    grip.y = event.clientY;
    if (FishWorld.heldFish) this.place();
  }

  place() {
    const grip = this.pending, fish = grip.fish;
    const point = this.camera.worldPoint(grip.x,grip.y);
    const p = TankView.forSize().swimAtScreen(point.x+grip.offsetX,point.y+grip.offsetY,grip.swimY);
    fish.x = p.x;
    fish.y = p.y;
    fish.crossing = null;
    fish.fromX = undefined;
    Depth.place(fish,p.z);
    renderFishPosition(fish,innerWidth);
    FishWorld.index(fish);
  }

  finish(released = false) {
    clearTimeout(this.timer);
    const grip = this.pending;
    this.pending = null;
    if (grip && !released) this.suppressClick = true;
    const fish = FishWorld.heldFish;
    if (!fish) return;
    const state=window.fishL2?.instances.get(fish);
    if (state?.gripAlong>0) {
      const v=TankView.forSize(), p=v.swimWorld(fish.x,fish.y,fish.z);
      const wx=p.x+state.gripAlong*v.sinY, wz=p.z+state.gripAlong*v.cosY;
      const wy=p.y+state.lift;
      const position=v.simulationAt(wx,wy,wz);
      fish.y=Math.max(0,Math.min(v.h,position.y));
      Depth.place(fish,position.z);
      fish.fromX=undefined;
      state.lift=Math.max(0,wy-v.swimWorld(fish.x,fish.y,fish.z).y);
      state.gripAlong=0;
      state.liftPixels=state.lift*v.cosP*v.scale;
      drawFishAt(fish,fish.x,fish.y,fish.z);
      FishWorld.index(fish);
    }
    FishWorld.heldFish = null;
    fish.el.classList.remove('held-fish');
    this.surface.classList.remove('dragging-fish');
    if (this.surface.hasPointerCapture(grip.id)) this.surface.releasePointerCapture(grip.id);
    const now = performance.now();
    fish.last = fish.nextTick = now;
    if (released) {
      const angle = grip.heading, seconds = FishDrag.escapeMs / 1000;
      fish.pushX = fish.pushY = fish.pushZ = 0;
      fish.escapeHeadingUntil = 0;
      fish.dragFleeUntil = now + FishDrag.escapeMs;
      fish.frightHeading = angle;
      fish.frightZ = fish.z;
      fish.turnAway(angle,now,seconds);
      fish.scatter?.(Math.cos(angle),Math.sin(angle),0,seconds);
    }
  }
}
