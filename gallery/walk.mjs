import {room as C,uniforms as U,V,clamp,mix,smooth} from './common.mjs';
import {angles,route,bookmarks,closest,inset} from './navigation.mjs';
import {sight} from './targets.mjs';

const {sin,cos,hypot,PI}=Math;
const ease=t=>t*t*t*(10+t*(-15+t*6));
const turnTo=(a,b)=>a+Math.atan2(sin(b-a),cos(b-a));
const moves=new Set(['KeyW','KeyS','KeyA','KeyD','KeyE','KeyQ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight']);
const positions={Escape:0,Home:0,Digit1:0,Digit2:1,Digit3:2,Digit4:3};
const anchors=[null,C.face,C.ring,C.stand];

export class Walker {
  constructor(canvas,cam,work,events,reduced=false){
    this.cam=cam;this.cv=canvas;this.work=work;this.events=events;
    this.reduced=reduced;
    this.keys=new Set();this.points=new Map();
    this.place=0;this.tour=null;
    this.go(0,true);
    this.bind();
  }
  cancel(){this.tour=null;this.place=-1;}
  resize(){
    if(this.place>=0){
      const tour=this.tour;
      this.go(this.place,!tour,tour?.event);
    }
  }
  start(to,idx,instant=false,event){
    const [theta,phi]=to.aim?angles(to.eye,to.aim):[this.yaw,clamp(this.pitch,-.195,.222)];
    const p=this.cam.position;
    if(instant||this.reduced){
      this.tour=null;this.place=idx;
      p.copy(to.eye);this.yaw=theta;this.pitch=phi;this.fov=to.fov;this.paint();
      if(event)this.events.touch(event);
      return;
    }
    const path=route(p.clone(),to.eye);
    if(path.length<2)return;
    let sum=0;
    const dist=[0];
    for(let i=1;i<path.length;i++){
      sum+=hypot(path[i].x-path[i-1].x,path[i].z-path[i-1].z);
      dist.push(sum);
    }
    this.place=idx;
    const end=turnTo(this.yaw,theta),angle=Math.abs(end-this.yaw);
    const duration=clamp(.42+.553*Math.sqrt(sum)+.19*angle,.47,3.65);
    this.tour={path,dist,sum,duration,elapsed:0,startY:p.y,endY:to.eye.y,
      yaw:this.yaw,pitch:this.pitch,fov:this.fov,theta:end,phi,endF:to.fov,event};
  }
  go(idx,instant=false,event){
    this.keys.clear();
    this.start(bookmarks(this.cam.aspect)[idx],idx,instant,event);
  }
  activate(event){
    const id=event.picked;
    if(id===0){this.events.reset();this.go(0);return;}
    if(id===5){this.events.touch(event);return;}
    const p=this.cam.position;
    const near=anchors[id].distanceTo(p)<[0,3.91,2.45,1.29][id];
    if(!this.tour&&(this.place===id||near)){
      this.events.touch(event);
    }else{
      this.go(id,false,event);
      if(this.tour)this.events.approach(event);
    }
  }
  tap(x,y){
    const target=sight(this.cv,this.cam,this.work,x,y,true);
    const now=performance.now(),last=this.lastTap;
    if(last&&now-last.time<350&&hypot(x-last.x,y-last.y)<31){
      this.lastTap=null;this.activate({picked:0});return;
    }
    this.lastTap={time:now,x,y};
    if(target.picked){this.activate(target);return;}
    if(!target.spot){
      if(this.place>0)this.activate({picked:0});
      return;
    }
    const p=closest(target.spot);
    if(!p)return;
    p.y=1.567;
    U.tap.value.set(p.x,0,p.z);U.tapAt.value=U.second.value;
    const lens=clamp(bookmarks(this.cam.aspect)[0].fov,52,94);
    this.start({eye:p,fov:lens},-1);
  }
  paint(){
    const c=this.cam;
    c.rotation.set(this.pitch,this.yaw,0,'YXZ');
    if(Math.abs(c.fov-this.fov)>.001){c.fov=this.fov;c.updateProjectionMatrix();}
    c.updateMatrixWorld();
  }
  update(dt){
    const p=this.cam.position;
    if(this.keys.size){
      const key=k=>Number(this.keys.has(k));
      const forward=key('KeyW')+key('ArrowUp')-key('KeyS')-key('ArrowDown');
      const strafe=key('KeyD')-key('KeyA');
      const turn=key('ArrowLeft')-key('ArrowRight'),rise=key('KeyE')-key('KeyQ');
      if(forward||strafe||turn||rise){
        this.cancel();
        const speed=((key('ShiftLeft')||key('ShiftRight'))?3.67:1.985)*dt/Math.max(1,hypot(forward,strafe));
        const dx=(-sin(this.yaw)*forward+cos(this.yaw)*strafe)*speed;
        const dz=(-cos(this.yaw)*forward-sin(this.yaw)*strafe)*speed;
        if(inset(p.x+dx,p.z+dz)){p.x+=dx;p.z+=dz;}
        else if(inset(p.x+dx,p.z))p.x+=dx;
        else if(inset(p.x,p.z+dz))p.z+=dz;
        this.yaw+=turn*dt*1.38;
        p.y=clamp(p.y+rise*speed*.71,1.02,2.43);
      }
    }
    if(this.tour){
      const a=this.tour;
      a.elapsed+=dt;
      const j=clamp(a.elapsed/a.duration),s=ease(j),k=.42*s+.58*smooth(j);
      const d=k*a.sum;
      let i=1;
      while(i<a.dist.length-1&&d>a.dist[i])i++;
      const fraction=(d-a.dist[i-1])/Math.max(1e-6,a.dist[i]-a.dist[i-1]);
      p.lerpVectors(a.path[i-1],a.path[i],clamp(fraction));
      p.y=mix(a.startY,a.endY,s)+.027*sin(PI*s);
      this.pitch=mix(a.pitch,a.phi,s);
      this.yaw=mix(a.yaw,a.theta,k);
      this.fov=mix(a.fov,a.endF,s);
      if(j>=1){
        this.tour=null;
        if(a.event)this.events.touch(a.event);
      }
    }
    this.paint();
  }
  clear(){
    this.keys.clear();this.points.clear();this.lastTap=null;this.cv.style.cursor='grab';
  }
  zoom(factor){
    this.cancel();this.fov=clamp(this.fov*factor,19,111);this.paint();
  }
  bind(){
    const v=this.cv,points=this.points;
    const pinch=()=>{
      const [a,b]=points.values();
      return a&&b?hypot(a.x-b.x,a.y-b.y):0;
    };
    v.addEventListener('pointerdown',e=>{
      if(e.button>0)return;
      e.preventDefault();
      v.focus({preventScroll:true});
      v.setPointerCapture(e.pointerId);
      const x=e.clientX,y=e.clientY;
      points.set(e.pointerId,{x,y,x0:x,y0:y,move:0});
      if(points.size>1)for(const a of points.values())a.move=Infinity;
      this.prevDist=pinch();v.style.cursor='grabbing';
    });
    v.addEventListener('pointermove',e=>{
      const q=points.get(e.pointerId);
      if(!q){
        if(!this.hover&&e.pointerType==='mouse'){
          this.hover=requestAnimationFrame(()=>{
            this.hover=null;
            if(points.size)return;
            const {picked,spot}=sight(v,this.cam,this.work,e.clientX,e.clientY);
            v.style.cursor=picked?'pointer':spot?'crosshair':'grab';
          });
        }
        return;
      }
      const x=e.clientX,y=e.clientY,dx=x-q.x,dy=y-q.y;
      q.x=x;q.y=y;q.move+=hypot(dx,dy);
      if(points.size>1){
        const d=pinch();
        if(d&&this.prevDist)this.zoom(this.prevDist/d);
        this.prevDist=d;return;
      }
      if(q.move<6)return;
      this.cancel();
      const fac=this.fov*PI/180/v.clientHeight*(e.pointerType==='touch'?1.35:1.09);
      this.yaw+=dx*fac;
      this.pitch=clamp(this.pitch+dy*fac,-1.441,1.441);
      this.paint();
    });
    const done=e=>{
      const q=points.get(e.pointerId);
      if(!q)return;
      points.delete(e.pointerId);
      if(!points.size)v.style.cursor='grab';
      if(e.type==='pointerup'&&q.move<7&&hypot(e.clientX-q.x0,e.clientY-q.y0)<8)this.tap(e.clientX,e.clientY);
    };
    for(const name of ['pointerup','pointercancel','lostpointercapture'])v.addEventListener(name,done);
    v.addEventListener('wheel',e=>{
      e.preventDefault();
      this.zoom(Math.exp(clamp((e.deltaMode===1?15:1)*e.deltaY*(e.ctrlKey?.01:.00115),-.27,.27)));
    },{passive:false});
    window.addEventListener('keydown',e=>{
      if(e.metaKey||e.ctrlKey||e.altKey)return;
      if(moves.has(e.code)){e.preventDefault();this.keys.add(e.code);}
      if(e.repeat)return;
      if(e.code in positions){
        e.preventDefault();
        const id=positions[e.code];
        if(!id)this.activate({picked:0});
        else this.go(id,false,{picked:id,voice:[0,0,2,4][id],owner:17});
      }
    });
    window.addEventListener('keyup',e=>this.keys.delete(e.code));
    window.addEventListener('blur',()=>this.clear());
  }
}
