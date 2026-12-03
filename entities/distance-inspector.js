// Opt-in developer view (?distances=1). Reads the simulation, never its screen transforms.
(() => {
  const panel = document.createElement('aside');
  panel.id = 'distance-inspector';
  panel.innerHTML = '<strong>空间距离</strong><small>俯视图 · 下方为近景</small>' +
    '<p><label>A <select aria-label="实体 A"></select></label> <label>B <select aria-label="实体 B"></select></label></p>' +
    '<canvas width="360" height="104" aria-label="水族箱俯视图"></canvas><output></output>';
  document.body.append(panel);
  const markers = ['A', 'B'].map(letter => {
    const marker = document.createElement('span');
    marker.className = 'distance-marker';
    marker.textContent = letter;
    marker.hidden = true;
    document.body.append(marker);
    return marker;
  });
  const selects = [...panel.querySelectorAll('select')], canvas = panel.querySelector('canvas');
  const output = panel.querySelector('output'), pen = canvas.getContext('2d');
  const names = new Map(Object.entries({sardine: '沙丁鱼', trevally: '浪人鲹', cornetfish: '康氏马鞭鱼',
    grouper: '阿拉巴石斑鱼', 'mahi-mahi': '鲯鳅', sunfish: '翻车鱼', blacktip: '黑鳍礁鲨'}));
  for (const item of inventory) if (item.species) names.set(item.species.key, item.name);
  const ids = new WeakMap();
  let serial = 0, previous = [];
  function name(e) {
    return names.get(e.speciesKey) || e.speciesKey;
  }
  function center(e) {
    if (!e.box) return e;
    const b = e.box();
    return {x: (b.left+b.right)/2, y: (b.top+b.bottom)/2, z: e.z};
  }
  function update() {
    if (document.hidden) return;
    const entities = [...FishWorld.fish, ...decorations];
    if (entities.length !== previous.length || entities.some((e,i) => e !== previous[i])) {
      selects.forEach((select,index) => {
        const chosen = index === 1 && previous.length < 2 ? '' : select.value;
        select.replaceChildren(...entities.map(e => {
          if (!ids.has(e)) ids.set(e, ++serial);
          return new Option(name(e) + ' #' + ids.get(e), ids.get(e));
        }));
        select.value = chosen;
        if (select.selectedIndex < 0) select.selectedIndex = Math.min(index, entities.length-1);
      });
      previous = entities;
    }
    const [a,b] = selects.map(s => entities[s.selectedIndex]);
    const camera = FishWorld.camera;
    [a,b].forEach((entity, i) => {
      const marker = markers[i];
      marker.hidden = !entity || (i === 1 && a === b);
      if (marker.hidden) return;
      const point = center(entity);
      const projected = TankView.forSize().point(point.x, point.y, point.z);
      const x = (entity.screenX ?? projected.x) * camera.scale + camera.x;
      const y = (entity.screenY ?? projected.y) * camera.scale + camera.y;
      marker.style.left = x + 'px';
      marker.style.top = y + 'px';
    });
    const w = canvas.width, h = canvas.height;
    const px = e => wrapX(e.x,innerWidth)/innerWidth*w;
    const pz = e => e.z/Depth.range*h;
    pen.clearRect(0,0,w,h);
    pen.strokeStyle='#2c484b';pen.lineWidth=1;
    pen.strokeRect(.5, .5, w-1, h-1);
    if (a && b) {
      const p=center(a), q=center(b), dx=wrappedDelta(q.x-p.x), dy=p.y-q.y, dz=q.z-p.z;
      pen.strokeStyle='#87c8b3';
      for(const offset of [-w,0,w]){
        pen.beginPath();pen.moveTo(px(p)+offset,pz(p));pen.lineTo(px(p)+offset+dx/innerWidth*w,pz(q));pen.stroke();
      }
      output.textContent='中心距 '+Depth.distance(p,q).toFixed(1)+'　 ΔX '+dx.toFixed(1)+'　 ΔY '+dy.toFixed(1)+'　 ΔZ '+dz.toFixed(1);
      if (!!a.box !== !!b.box) {
        const plant=a.box?a:b, fish=a.box?b:a;
        output.textContent+='　至植被表面 '+Depth.boxDistance(fish,plant,plant.box()).toFixed(1);
      }
    } else output.textContent='投放两个实体以测量距离';
    for(const e of entities){
      const p=center(e);
      pen.fillStyle=e===a?'#ffcd80':e===b?'#b4fbe0':e.box?'#79914e':'#6aa6bb';
      const r=e===a||e===b?4:2;
      pen.beginPath();pen.arc(px(p),pz(p),r,0,2*Math.PI);pen.fill();
    }
  }
  update();
  setInterval(update,200);
})();
