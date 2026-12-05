import {load,query,instantiate} from './registry.mjs';
import {composition} from './compositions.mjs';

while(!seabed?.view)await new Promise(requestAnimationFrame);
cancelAnimationFrame(sceneryFrame);
FishWorld.stop();
const bed=decorationBed,reef=seabed,cam=FishWorld.camera;
const panel=document.createElement('section');
panel.style.cssText='position:fixed;left:12px;top:16px;box-sizing:border-box;width:204px;padding:12px;background:#101b23ef;color:white;z-index:210;display:grid;gap:6px;font:13px system-ui';
document.body.append(panel);
if(!reef.renderer){panel.textContent='珊瑚资产检查器需要 WebGL。';throw Error(panel.textContent);}
for(const id of ['lighting','toolbar','aquarium-clock','hint'])document.getElementById(id).style.display='none';
const title=document.createElement('strong');title.textContent='珊瑚模块资产库';panel.append(title);
const state={species:'staghorn',role:'standard',variant:1,size:'single',yaw:0,zoom:1,sun:1,mode:'scene',guides:false};
const controls={};
const labels={juvenile:'幼体',standard:'标准',core:'核心',transition:'过渡',edge:'边缘'};
function select(key,label,options) {
  const el=document.createElement('select'),row=document.createElement('label');
  row.style.cssText='display:flex;justify-content:space-between';row.append(label,el);panel.append(row);
  for(const [value,text] of options)el.add(new Option(text,value));
  el.value=state[key];controls[key]=el;
  el.onchange=()=>{state[key]=['yaw','zoom','sun','variant'].includes(key)?Number(el.value):el.value;render();};
}
select('species','形态',CoralColony.types.map(t=>[t.id,t.name]));
select('role','模块',Object.entries(labels));select('variant','变体',[]);
select('size','构图',[['single','单株'],...['S','M','L','XL'].map(k=>[k,k])]);
select('yaw','旋转',load('brain').allowedOrientations.map(k=>[k,k+'°']));
select('mode','预览',[['scene','岩面环境'],['source','原始网格']]);
select('sun','光照',[[1,'日间'],[0,'夜间']]);select('zoom','观察距离',[[.55,'远'],[1,'中'],[1.6,'近']]);
const check=document.createElement('input');check.type='checkbox';check.onchange=()=>{state.guides=check.checked;render();};
const row=document.createElement('label');row.append(check,' 附着点 / 根区 / 冠层');panel.append(row);
const output=document.createElement('output');panel.append(output);
const overlay=document.createElement('canvas');overlay.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:190';document.body.append(overlay);
let lastSun;
function render(){
  if(lastSun!==state.sun){
    // Use the aquarium clock's actual day/night palette in this isolated page.
    clockOffset=(state.sun?720:0)*realMsPerGameMinute-Date.now()%realMsPerGameDay;
    updateAquariumClock();clearTimeout(clockTimer);
    lastSun=state.sun;
  }
  controls.role.disabled=controls.variant.disabled=state.size!=='single';
  const v=TankView.forSize();if(v!==reef.view||devicePixelRatio!==reef.ratio)reef.fit(v,devicePixelRatio);
  const options=query({speciesId:state.species,role:state.role});
  controls.variant.replaceChildren(...options.map(a=>new Option(String(a.variantId),String(a.variantId))));
  if(!options.some(a=>a.variantId===state.variant))state.variant=options[0].variantId;
  for(const k in controls)controls[k].value=state[k];
  const asset=options.find(a=>a.variantId===state.variant);
  const placements=state.size==='single'?[{asset,x:0,z:0,yaw:0}]:composition(state.species,state.size);
  const radians=state.yaw*Math.PI/180,cs=Math.cos(radians),sn=Math.sin(radians);
  const extent=Math.max(...placements.map(p=>Math.hypot(p.x,p.z)+Math.max(p.asset.worldDepth,p.asset.worldWidth)*.6));
  bed.clear();
  const rock={x:0,y:TankView.bedHeight(0,0),z:0,sx:extent*1.45,sz:extent*1.45,sy:1.45,
    tiltX:0,tiltZ:0,angle:.17,warmth:.5,radius:extent*1.82};
  bed.rocks.push(rock);bed.version++;
  const hit=(x,z)=>bed.traceRock(rock,{x,y:rock.y+8,z},{x:0,y:-1,z:0});
  const bounds={left:Infinity,right:-Infinity,top:Infinity,bottom:-Infinity};
  for(const p of placements){
    const x=cs*p.x-sn*p.z,z=sn*p.x+cs*p.z,yaw=(p.yaw+state.yaw)%360;
    const angle=yaw*Math.PI/180;
    const heights=[];
    for(const f of p.asset.footprints)for(let i=0;i<=8;i++){
      const u=f.x+(i===8?0:f.rx*Math.cos(i*Math.PI/4));
      const v=f.z+(i===8?0:f.rz*Math.sin(i*Math.PI/4));
      heights.push(hit(x+Math.cos(angle)*u-Math.sin(angle)*v,z+Math.sin(angle)*u+Math.cos(angle)*v)?.y);
    }
    if(heights.some(h=>!Number.isFinite(h)))throw Error('Unsupported preview root '+p.asset.id);
    const instance=instantiate(p.asset,{x,y:Math.min(...heights),z},yaw);
    bed.corals.push(instance);
    for(const f of instance.faces)for(let j=0;j<3;j++){
      const s=v.projectWorld(f[j].x,f[j].y,f[j].z);
      bounds.left=Math.min(bounds.left,s.x);bounds.right=Math.max(bounds.right,s.x);
      bounds.top=Math.min(bounds.top,s.y);bounds.bottom=Math.max(bounds.bottom,s.y);
    }
  }
  bed.coralVersion++;
  const w=v.w,h=v.h,panelWidth=225;
  cam.scale=Math.min(11,(w-panelWidth)*.75/(bounds.right-bounds.left),h*.57/(bounds.bottom-bounds.top))*state.zoom;
  cam.x=(w+panelWidth)/2-cam.scale*(bounds.left+bounds.right)/2;
  cam.y=h*.47-cam.scale*(bounds.top+bounds.bottom)/2;
  const raw=state.mode==='source';
  reef.lab={lod:raw?0:null};reef.floor.visible=!raw;reef.screenUniforms.black.value=raw;
  reef.coralMaterial.wireframe=raw;
  reef.due=0;reef.draw(1000,state.sun);
  if(raw){reef.outcrops.visible=false;reef.due=0;reef.draw(1000,state.sun);}
  overlay.width=w;overlay.height=h;
  const ctx=overlay.getContext('2d');
  function line(points,color){
    ctx.strokeStyle=color;ctx.beginPath();
    points.forEach(({x,y,z},i)=>{const s=v.projectWorld(x,y,z);ctx[i?'lineTo':'moveTo'](cam.x+s.x*cam.scale,cam.y+s.y*cam.scale);});ctx.stroke();
  }
  if(state.guides)for(const o of bed.corals){
    const {min,max}=o.canopyBounds;
    for(const axis of ['x','y','z']){
      const [a,b]=['x','y','z'].filter(k=>k!==axis);
      for(const i of [min,max])for(const j of [min,max])line([min,max].map(end=>({[axis]:end[axis],[a]:i[a],[b]:j[b]})),'#83b7ff');
    }
    for(const f of o.footprints){
      const angle=f.yaw*Math.PI/180;
      line(Array.from({length:33},(_,i)=>{const u=f.rx*Math.cos(i*Math.PI/16),v=f.rz*Math.sin(i*Math.PI/16);
        return {x:f.x+u*Math.cos(angle)-v*Math.sin(angle),y:f.y,z:f.z+u*Math.sin(angle)+v*Math.cos(angle)};}),'#85ee96');
      line([f,{...f,y:f.y+.17}],'#ffcf64');
    }
  }
  output.textContent=state.size==='single'?asset.id+' · '+[asset.worldWidth,asset.worldHeight,asset.worldDepth].map(n=>n.toFixed(2)).join(' × ')+' 世界单位 · '+asset.faces.length+' / '+asset.coarseFaces.length+' 面':state.size+' · '+placements.length+' 个模块';
  return bed.corals.length;
}
window.coralLab={set(values){Object.assign(state,values);return render();},query,load,state,panel};
render();window.addEventListener('resize',render);
