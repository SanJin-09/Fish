import {CoralSystem} from './system.mjs';
import {CoralBrush,pick} from './brush.mjs';
import {saveReef,restoreReef} from './storage.mjs';
import {field} from './generator.mjs';
import {surface} from './placement.mjs';

export function install(){
  const $=id=>document.getElementById('coral-'+id);
  const debug=new URLSearchParams(location.search).has('coralDebug');
  const seed=Number(new URLSearchParams(location.search).get('coralSeed'))||crypto.getRandomValues(new Uint32Array(1))[0];
  const sys=new CoralSystem(decorationBed,(x,z)=>seabed?.field?.sample(x,z,seabed.field.ground)??TankView.bedHeight(x,z),seed);
  decorationBed.colonySystem=sys;
  const hit=(x,y)=>{
    if(!seabed?.field)return null;
    const p=FishWorld.camera.worldPoint(x,y);return pick(sys,TankView.forSize(),seabed.field,p.x,p.y);
  };
  const status=text=>{if(brushStatus.textContent!==text)brushStatus.textContent=text;};
  const brush=new CoralBrush(sys,hit,status);
  const select=$('species');for(const t of CoralColony.types)select.add(new Option(t.name,t.id));
  function stop(){brush.end();if(stroke){if(paintSurface.hasPointerCapture(stroke.id))paintSurface.releasePointerCapture(stroke.id);stroke=null;}}
  select.onchange=()=>{stop();brush.species=select.value;};
  $('tool').onchange=()=>{stop();brush.mode=$('tool').value;};
  brushSize.addEventListener('input',()=>brush.radiusFactor=brushSize.valueAsNumber/64);
  const history=redo=>{stop();status(sys.history(redo)?'编辑已恢复':'没有可恢复的操作或空间已被占用');};
  $('undo').onclick=()=>history(false);$('redo').onclick=()=>history(true);
  document.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&brushKind==='coral'&&!paintSurface.hidden&&['z','y'].includes(e.key.toLowerCase())){
      e.preventDefault();history(e.shiftKey||e.key.toLowerCase()==='y');
    }
  });
  let last=performance.now();
  function clock(now){const dt=Math.max(0,now-last)/realMsPerGameMinute;last=now;if(!document.hidden)sys.advance(dt);}
  $('enabled').onchange=()=>{clock(performance.now());sys.enabled=$('enabled').checked;};
  $('speed').onchange=()=>{clock(performance.now());sys.speed=Number($('speed').value);};
  $('cooldown').onchange=()=>sys.cooldown=Math.min(1440,Math.max(0,Number($('cooldown').value)||0));
  document.addEventListener('visibilitychange',()=>{stop();last=performance.now();});
  $('save').onclick=()=>{
    stop();const url=URL.createObjectURL(new Blob([JSON.stringify(saveReef(sys))],{type:'application/json'}));
    const link=document.createElement('a');link.href=url;link.download='aquarium-corals.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  $('load').onchange=async()=>{
    stop();const file=$('load').files[0];if(!file)return;
    try{const snapshot=JSON.parse(await file.text());stop();restoreReef(sys,snapshot);brush.selected=null;last=performance.now();$('speed').value=sys.speed;
      $('enabled').checked=sys.enabled;$('cooldown').value=sys.cooldown;status('已恢复珊瑚群落');}
    catch(e){status('载入失败 · '+e.message);}finally{$('load').value='';}
  };
  const inspector=debug?debugOverlay(sys,brush):null;
  let rockVersion=decorationBed.version;
  setInterval(()=>{
    if(rockVersion!==decorationBed.version){
      rockVersion=decorationBed.version;
      for(const f of sys.families.values())if(!decorationBed.rocks.includes(f.rock)){stop();sys.removeRock(f.rock);}
    }
    const now=performance.now();clock(now);if(!document.hidden){brush.tick(now);inspector?.();}},50);
  window.coralEditor={system:sys,brush,hit,save:()=>saveReef(sys),restore:data=>{stop();restoreReef(sys,data);last=performance.now();}};
}
function debugOverlay(sys,brush){
  const box=document.createElement('details');
  box.style.cssText='position:fixed;top:60px;left:10px;z-index:12;background:#12212de8;color:white;padding:8px;font:12px system-ui;max-width:300px;';
  const title=document.createElement('summary');title.textContent='珊瑚群落检查器';box.append(title);
  const force=document.createElement('button');force.textContent='触发一次生长';force.onclick=()=>{
    const o=brush.selected;if(o&&sys.items.has(o.id))sys.event(sys.families.get(o.familyId),true);
  };
  const fast=document.createElement('button');fast.textContent='生长 120× / 1×';fast.onclick=()=>sys.speed=sys.speed===120?1:120;
  const report=document.createElement('div');box.append(force,fast,report);document.body.append(box);
  const canvas=document.createElement('canvas');canvas.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:3';document.body.append(canvas);
  let last=0;
  return ()=>{
    if(!box.open){canvas.hidden=true;sys.debug=null;return;}
    sys.debug??=[];if(performance.now()-last<200)return;last=performance.now();
    canvas.hidden=false;const v=TankView.forSize(),cam=FishWorld.camera;
    canvas.width=v.w;canvas.height=v.h;const ctx=canvas.getContext('2d');
    const at=p=>{const s=v.projectWorld(p.x,p.y,p.z);return [s.x*cam.scale+cam.x,s.y*cam.scale+cam.y];};
    const dot=(p,color,n)=>{ctx.fillStyle=color;const [x,y]=at(p);ctx.fillRect(x-n,y-n,2*n,2*n);};
    const line=(pts,color)=>{ctx.strokeStyle=color;ctx.beginPath();pts.forEach((p,i)=>ctx[i?'lineTo':'moveTo'](...at(p)));ctx.stroke();};
    const ring=(p,rx,rz,deg,color)=>{const a=deg*Math.PI/180;line(Array.from({length:25},(_,i)=>{
      const u=rx*Math.cos(i*Math.PI/12),v=rz*Math.sin(i*Math.PI/12);
      return {x:p.x+u*Math.cos(a)-v*Math.sin(a),y:p.y,z:p.z+u*Math.sin(a)+v*Math.cos(a)};
    }),color);};
    const host=brush.stroke?.rock||brush.selected?.rock;
    const family=sys.families.get(brush.selected?.familyId);
    if(host)for(let i=-9;i<=9;i++)for(let j=-9;j<=9;j++){
      const p=surface(host,host.x+i*host.sx/9,host.z+j*host.sz/9);
      if(p&&p.up>.46&&p.y>sys.ground(p.x,p.z)+.04)dot(p,family?'hsl('+Math.round(150-110*field(family,p))+' 85% 55%)':'#6d9',1.5);
    }
    const use={};
    for(const o of sys.items.values()){
      use[o.moduleId]=(use[o.moduleId]||0)+1;if(host&&o.rock!==host)continue;
      for(const f of o.footprints)ring(f,f.rx,f.rz,f.yaw,'#82e2b2');
      for(let i=0;i<8;i++)for(const step of [1,2,4])if(!(i&step))line([o.corners[i],o.corners[i+step]],'#7196bf');
      ctx.fillStyle='white';ctx.fillText(o.groupId+' · '+o.maturity.toFixed(2),...at(o));
      for(const k of o.frontier){const a=k*Math.PI/4;dot({x:o.x+o.radius*Math.cos(a),y:o.y,z:o.z+o.radius*Math.sin(a)},'#f6b966',1.5);}
      for(const id of o.links)if(id>o.id)line([o,sys.items.get(id)],'#be93ce');
    }
    if(family)for(const c of family.centers){const p=surface(family.rock,c.x,c.z);if(p)dot(p,'#ffeb63',4);}
    for(const p of sys.debug)dot(p,p.why==='合法候选'?'#62ead6':'#e37062',2);
    if(brush.stroke)ring(brush.stroke.aim,brush.stroke.radius,brush.stroke.radius,0,'white');
    report.textContent='种子 '+sys.seed+' · '+sys.groups.size+' 群 / '+sys.items.size+' 株 · 生长 '+sys.speed+'× · '+(sys.reason||'就绪')+' · '+
      Object.entries(use).map(([k,n])=>k+' '+Math.round(n*100/sys.items.size)+'%').join(' / ');
  };
}
