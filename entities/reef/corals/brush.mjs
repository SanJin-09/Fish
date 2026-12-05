import {surface,distance,clamp} from './placement.mjs';
import {width} from './generator.mjs';

export function pick(system,view,field,x,y){
  const base=view.flatAt(x,y),top=Math.max(field.maxHeight+12,15);
  const d={x:-view.sinY*view.cosP,y:-view.sinP,z:-view.cosY*view.cosP};
  const origin={x:base.x+top*d.x/d.y,y:top,z:base.z+top*d.z/d.y};
  let best=null;
  const sand=Seabed.hit(view,field,x,y,field.ground);
  for(const rock of system.bed.rocks){
    const sp=view.projectWorld(rock.x,rock.y,rock.z);
    if(Math.hypot(sp.x-x,sp.y-y)>view.scale*(rock.radius+5))continue;
    const hit=system.bed.traceRock(rock,origin,d);
    if(hit&&hit.y>(best?.height??-Infinity)&&hit.y>(sand?.y??-Infinity)+.015)
      best={rock,p:surface(rock,hit.x,hit.z),height:hit.y,legal:hit.up>.46};
    // Sweep through the water above this rock; only project nearby crowns.
    const candidates=new Set();
    for(let h=rock.y-.2;h<=rock.y+rock.sy+4;h+=.8){
      for(const o of system.grid.near(base.x+h*d.x/d.y,base.z+h*d.z/d.y,1.4))if(o.rock===rock)candidates.add(o);
    }
    for(const o of candidates){
      const q=view.projectWorld(o.x,o.y,o.z);
      if(Math.hypot(x-q.x,y-q.y)>view.scale*(o.radius+o.asset.worldHeight*o.scale*1.5))continue;
      for(const [A,B,C] of o.faces){
        const a=view.projectWorld(A.x,A.y,A.z),b=view.projectWorld(B.x,B.y,B.z),c=view.projectWorld(C.x,C.y,C.z);
        const bx=b.x-a.x,by=b.y-a.y,cx=c.x-a.x,cy=c.y-a.y,det=bx*cy-by*cx;
        if(Math.abs(det)<1e-8)continue;
        const u=((x-a.x)*cy-(y-a.y)*cx)/det,v=(bx*(y-a.y)-by*(x-a.x))/det;
        if(u<0||v<0||u+v>1)continue;
        const h=A.y+u*(B.y-A.y)+v*(C.y-A.y);
        if(h>(best?.height??-Infinity)&&h>(sand?.y??-Infinity))best={rock,p:surface(rock,o.x,o.z),height:h,member:o,legal:true};
      }
    }
  }
  return best?.legal&&best.p?best:null;
}
export class CoralBrush{
  constructor(system,hit,status){this.system=system;this.hit=hit;this.status=status;this.mode='plant';this.species='staghorn';this.radiusFactor=1;}
  start(x,y,now){
    this.end();
    const h=this.hit(x,y);if(!h){this.status('需要裸露岩面');return;}
    this.system.begin();
    const unit=width(this.species);
    this.stroke={rock:h.rock,aim:h.p,point:h.p,waypoint:h.p,queue:[],unit,started:now,next:now+200,
      radius:unit*this.radiusFactor,fail:0,paused:false,member:h.member};
    this.apply(now,true);
  }
  move(x,y){
    const s=this.stroke;if(!s)return;
    const h=this.hit(x,y);
    if(h?.rock!==s.rock){s.paused=true;s.queue=[];this.status('已离开锁定岩面');return;}
    if(s.paused){s.queue=[];s.aim=s.waypoint=h.p;s.fail=0;}
    s.paused=false;s.member=h.member;
    if(distance(s.waypoint,h.p)>s.unit*.15){s.queue.push(h.p);s.waypoint=h.p;s.fail=0;if(s.queue.length>12)s.queue.shift();}
    s.point=h.p;
  }
  tick(now){
    const s=this.stroke;if(!s)return;
    if(!this.system.bed.rocks.includes(s.rock)){this.end();return;}
    if(s.paused||now<s.next)return;
    s.next=now+200;this.apply(now,false);
  }
  apply(now,first){
    const s=this.stroke,sys=this.system;
    const moving=s.queue.length>0;
    const radius=s.unit*Math.min(moving?Math.max(1.25,this.radiusFactor):7,this.radiusFactor+Math.max(0,now-s.started-200)*.001*1.45);
    if(s.queue.length){
      const end=s.queue[0],len=distance(s.aim,end),t=clamp(s.unit*.50/Math.max(.001,len));
      s.aim=surface(s.rock,s.aim.x+(end.x-s.aim.x)*t,s.aim.z+(end.z-s.aim.z)*t)||end;
      if(t===1)s.queue.shift();
    }else s.aim=s.point;
    s.radius=radius;
    if(this.mode==='group'){
      if(first&&s.member){this.selected=s.member;const f=sys.families.get(s.member.familyId);sys.setGroup(s.member,!f.enabled);this.status(f.enabled?'群落生长设置已更新':'群落生长已暂停');}return;
    }
    if(this.mode==='erase'){
      const targets=first&&s.member?[s.member]:sys.grid.near(s.aim.x,s.aim.z,s.unit*this.radiusFactor*.55).filter(o=>o.rock===s.rock);
      for(const o of targets)sys.erase(o);this.status('已修整 '+targets.length+' 株');return;
    }
    if(s.fail>=3&&s.revision===sys.bed.coralVersion&&radius-s.failedRadius<s.unit*.6&&s.failedFactor===this.radiusFactor)return;
    let near=s.member?.asset.speciesId===this.species?s.member:null;
    if(!near||!sys.items.has(near.id))near=sys.nearest(s.rock,s.aim,this.species,s.unit*.9);
    if(!near&&s.previous&&sys.items.has(s.previous.id)&&distance(s.previous,s.aim)<radius+s.unit)near=s.previous;
    const o=sys.plant(s.rock,s.aim,this.species,radius,'brush',near);
    if(o){s.previous=o;this.selected=o;s.fail=0;this.status('群落 '+o.groupId+' · '+sys.groups.get(o.groupId).members.size+' 株');}
    else{s.fail++;s.failedRadius=radius;s.failedFactor=this.radiusFactor;s.revision=sys.bed.coralVersion;
      this.status(s.fail>=3?'此范围暂缓，移动可继续':sys.reason||'寻找可用岩面');}
  }
  end(){if(this.stroke){this.system.end();this.stroke=null;}}
}
