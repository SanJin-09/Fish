const lab = document.createElement('details');
lab.id = 'fish-lab';
lab.open = true;
lab.style.cssText =
  'position:fixed;bottom:8px;left:8px;z-index:10;color:#dbeaef;background:#12232af2;padding:10px;max-height:75vh;overflow:auto;font:13px monospace';
const requestedKey = new URLSearchParams(location.search).get('fishLab');
const labSpecies = inventory.find(item => item.key === requestedKey && fishL2.profiles.has(item.key))
  ?? inventory.find(item => item.key === 'sardine');
const labProfile = fishL2.profiles.get(labSpecies.key);
const labShape = labProfile.shape;
const summary = document.createElement('summary');
summary.textContent = labSpecies.name + '模型调试';
lab.append(summary);
for (const key of fishL2.profiles.keys()) {
  if (key === labShape.key) continue;
  const link = document.createElement('a');
  link.href = '?fishLab=' + key;
  link.textContent = inventory.find(item => item.key === key).name;
  link.style.cssText = 'color:inherit;margin-right:8px';
  lab.append(link);
}
document.body.append(lab);
for (const event of ['click', 'dblclick']) lab.addEventListener(event, (e) => e.stopPropagation());
const ctl = fishL2.controls;
function isolate() {
  resetScene();
  FishWorld.camera.restore();
  const f = labSpecies.create();
  ctl.fixed = { x: 0, y: 1.9, z: 0 };
  ctl.manual = { yaw: 0, pitch: 0, roll: 0 };
  return f;
}
function button(name, action) {
  const b = document.createElement('button');
  b.textContent = name;
  b.onclick = action;
  lab.append(b);
}
isolate();
button('单鱼', isolate);
button('固定 / 跟随', () => (ctl.fixed = ctl.fixed ? null : { x: 0, y: 1.9, z: 0 }));
button('暂停 / 播放', () => (ctl.paused = !ctl.paused));
button('动画单步', () => {
  ctl.paused = true;
  ctl.step = 1 / 30;
});
const legacy = document.createElement('div');
legacy.className = 'wrapped-sprite';
legacy.hidden = true;
legacy.style.cssText = 'position:fixed;pointer-events:none;transform-origin:0 0;z-index:1';
document.body.append(legacy);
let referenceAnimations = [];
button('2D / L2', () => {
  legacy.hidden = !legacy.hidden;
  const fish = Array.from(FishWorld.fish).find((f) => f.speciesKey === labShape.key);
  if (!legacy.hidden && fish) {
    legacy.replaceChildren(fish.el.firstElementChild.cloneNode(true));
    referenceAnimations = legacy.getAnimations({subtree:true}).filter(a=>a instanceof CSSAnimation);
    for (const animation of referenceAnimations) animation.pause();
  }
});
function alignLegacy() {
  const s = fishL2.instances.values().next().value;
  if (s) {
    s.canvas.style.visibility = legacy.hidden ? '' : 'hidden';
    if (!legacy.hidden) {
      const point = seabed.view.projectWorld(s.pose.x, s.worldY ?? s.pose.y, s.pose.z);
      const cam = FishWorld.camera;
      legacy.style.left = point.x * cam.scale + cam.x + 'px';
      legacy.style.top = point.y * cam.scale + cam.y + 'px';
      legacy.style.transform = 'scale(' + cam.scale * (ctl.magnify || 1) + ')';
      const v = seabed.view, p = s.pose, cp = Math.cos(p.pitch);
      const dx = cp*(Math.cos(p.yaw)*v.cosY-Math.sin(p.yaw)*v.sinY);
      const dy = cp*(Math.sin(p.yaw)*v.cosY+Math.cos(p.yaw)*v.sinY)*v.sinP-Math.sin(p.pitch)*v.cosP;
      legacy.style.setProperty('--fish-pose', 'translate(-50%,-50%) scaleX(' +
        (dx < 0 ? -1 : 1) + ') rotate(' + Math.atan2(dy,Math.abs(dx)) + 'rad) scaleX(' +
        (s.fish.species?.facesLeft || s.fish.tailPhase !== undefined ? -1 : 1) + ')');
      const swing=Math.sin(p.phase);
      legacy.style.setProperty('--tail-swing',swing);
      legacy.firstElementChild.style.setProperty('--fin-swing',swing);
      for (const animation of referenceAnimations) animation.currentTime=p.phase/(2*Math.PI)*2200;
      legacy.style.setProperty('--water-light',(s.fish.waterLight ?? 100)/100);
      legacy.style.setProperty('--proximity',s.fish.z/Depth.range);
    }
  } else legacy.hidden = true;
  requestAnimationFrame(alignLegacy);
}
alignLegacy();
button('自动姿态', () => (ctl.manual = null));
function slider(label, lo, hi, step, initial, apply) {
  const row = document.createElement('label'),
    s = document.createElement('input'),
    out = document.createElement('output');
  row.style.display = 'block';
  s.type = 'range';
  Object.assign(s, { min: lo, max: hi, step, value: initial });
  out.value = initial;
  s.oninput = () => {
    out.value = s.value;
    fishL2.lowViews.clear();
    apply(+s.value);
  };
  row.append(label, s, out);
  lab.append(row);
  return s;
}
for (const axis of ['yaw', 'pitch', 'roll'])
  slider(axis, -180, 180, 1, 0, (n) => {
    ctl.manual ??= {};
    ctl.manual[axis] = (n * Math.PI) / 180;
  });
for (const [key, name, lo, hi] of [
  ['magnify', '显示倍率', 1, 18],
  ['girth', '截面倍率', 0.5, 1.8],
  ['amplitude', '尾摆倍率', 0, 2],
  ['frequency', '频率倍率', 0, 3],
  ['tint', '材质亮度', 0.4, 1.5]
])
  slider(name, lo, hi, 0.05, ctl[key] ?? 1, (n) => (ctl[key] = n));
if (labShape.morphAmount) {
  slider('膨胀（-1 跟随行为）', -1, 1, .05, -1, n => {
    ctl.morphOverride=n<0 ? undefined : n;
    const state=fishL2.instances.values().next().value;
    if (state && n>=0) state.morph=n;
  });
}
slider('LOD（-1 自动）', -1, 4, 1, -1, (n) => (ctl.lod = n));
for (const [mode, label] of [
  ['', '像素'],
  ['ascii', '字符'],
  ['wire', '线框'],
  ['spine', '脊柱'],
  ['normals', '法线'],
  ['depth', '深度']
])
  button(label, () => (ctl.inspect = mode));
const info = document.createElement('div');
lab.append(info);
const section = document.createElement('select'),
  base = labShape.sections.map((r) => r.slice());
base.forEach(([position], i) => section.add(new Option('截面 ' + position, i)));
lab.append(section);
for (const [column, name] of [
  [1, '局部高度'],
  [2, '局部宽度']
]) {
  const control = slider(name, 0.5, 1.8, 0.05, 1, (value) => {
    const i = +section.value;
    labShape.sections[i][column] = base[i][column] * value;
    labProfile.models = labProfile.models.map((_, lod) => new ParametricFish(labShape, lod));
  });
  section.addEventListener('change', () => {
    const i = +section.value;
    control.value = labShape.sections[i][column] / base[i][column];
    control.nextElementSibling.value = control.value;
  });
}
for (const [region, label] of [
  ['side', '体侧'],
  ['back', '背部'],
  ['belly', '腹部'],
  ['fin', '鱼鳍'],
  ...(labShape.colors.band
    ? [
        ['band', '白带'],
        ['rim', '带缘']
      ]
    : []),
  ...Object.entries({cap:'黑色鳍尖',spine:'体刺',palette:'侧纹',tail:'尾鳍',blade:'尾柄刺',pectoral:'胸鳍',stripe:'条纹',mask:'眼带',line:'侧线',scute:'棱鳞',spot:'侧斑',filament:'尾丝',bar:'斑带',sail:'长背鳍',gold:'金色体侧',anal:'臀鳍',mottle:'皮肤云斑',clavus:'舵鳍',lip:'口缘'}).filter(([key])=>labShape.colors[key])
]) {
  const row = document.createElement('label'),
    picker = document.createElement('input');
  picker.type = 'color';
  picker.value = '#' + labShape.colors[region].map((v) => v.toString(16).padStart(2, '0')).join('');
  picker.oninput = () =>
    (labShape.colors[region] = picker.value
      .slice(1)
      .match(/../g)
      .map((n) => parseInt(n, 16)));
  row.append(label, picker);
  lab.append(row);
}
setInterval(
  () =>
    (info.textContent =
      '投影单元 ' +
      (fishL2.stats.cells ?? 0) +
      ' · LOD ' +
      (fishL2.instances.values().next().value?.lod ?? '—')),
  250
);
