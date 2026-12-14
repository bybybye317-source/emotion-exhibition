// Browsers without WebGL 2 can still look all the way around. These six-sided
// views are captures of the same geometry, never a second collection of photos.
import {Walker} from './walk.mjs';
import {sight} from './targets.mjs';
import {angles,bookmarks} from './navigation.mjs';
import {stations,sides} from './stations.mjs';
import {file,clamp} from './common.mjs';

async function capture(index){
  const response=await fetch(file('views/'+index+'.cube'));
  if(!response.ok)throw new Error('View '+index);
  const buffer=await response.arrayBuffer(),sizes=new DataView(buffer);
  const stage=document.createElement('div'),world=document.createElement('div');
  stage.className='space';stage.setAttribute('aria-hidden','true');
  stage.append(world);
  let cursor=24;
  const loaded=sides.map(async([yaw,pitch],i)=>{
    const size=sizes.getUint32(i*4,true);
    const tile=new Blob([buffer.slice(cursor,cursor+size)],{type:'image/webp'});
    cursor+=size;
    const url=URL.createObjectURL(tile);
    const img=new Image();
    img.style.transform='rotateY('+yaw+'deg) rotateX('+(-pitch)+'deg) translateZ(-512px)';
    img.alt='';img.src=url;world.append(img);
    try{await img.decode();}finally{URL.revokeObjectURL(url);}
  });
  await Promise.all(loaded);
  return {stage,world};
}
class Viewpoints extends Walker {
  constructor(canvas,cam,sound){
    super(canvas,cam,null,{},true);
    this.sound=sound;this.serial=0;
    this.go(0);
  }
  cancel(){this.tour=null;}
  go(idx){
    if(!this.sound)return;
    const serial=++this.serial;
    const index=(idx===0||idx===6)?(this.cam.aspect<.82?6:0):idx;
    const ready=view=>{
      if(serial!==this.serial)return;
      const {eye,aim}=stations[index];
      this.cam.position.copy(eye);
      [this.yaw,this.pitch]=angles(eye,aim);
      const lens=bookmarks(this.cam.aspect)[idx===6?0:idx];
      this.fov=lens?.fov??Math.max(stations[index].fov,Math.min(107,360/Math.PI*Math.atan(.667/this.cam.aspect)));
      const previous=this.view;
      this.place=index;this.view=view;
      this.paint();
      if(view!==previous){
        this.cv.before(view.stage);
        previous?.stage.remove();
      }
      document.body.dataset.ready='panorama';
    };
    if(this.view&&this.place===index)ready(this.view);
    else capture(index).then(ready).catch(()=>{if(!this.view)document.body.dataset.ready='still';});
  }
  paint(){
    if(!this.view)return;
    super.paint();
    const depth=this.cv.clientHeight*.5/Math.tan(this.fov*Math.PI/360);
    this.view.stage.style.perspective=depth+'px';
    this.view.world.style.transform='translateZ('+depth+'px) rotateX('+this.pitch+'rad) rotateY('+(-this.yaw)+'rad)';
  }
  activate(event){
    if(!event.picked){this.sound.mix();this.go(0);return;}
    this.sound.mix(((event.owner??event.picked)*5+(event.voice||0)+3)%8);
    this.sound.accent(event.voice??0);
    if(event.picked!==5)this.go(event.picked);
  }
  tap(x,y){
    if(!this.view){this.go(0);return;}
    const now=performance.now(),last=this.lastTap;
    if(last&&now-last.time<350&&Math.hypot(x-last.x,y-last.y)<31){
      this.lastTap=null;this.activate({picked:0});return;
    }
    this.lastTap={time:now,x,y};
    const {picked,voice,owner,spot}=sight(this.cv,this.cam,null,x,y);
    if(picked){this.activate({picked,voice,owner});return;}
    if(!spot){this.activate({picked:0});return;}
    let target=0;
    if(spot.z<-4.316||this.place===4&&spot.z<-3.2)target=5;
    else if(spot.x>4.1&&spot.z<2.2)target=4;
    else if(spot.z<-1.2)target=7;
    else if(spot.z<3.9)target=spot.x< -1.17?2:spot.x>1.43?3:1;
    this.go(target===this.place?0:target);
  }
  update(dt){
    if(!this.view)return;
    const k=c=>Number(this.keys.has(c));
    const dx=k('ArrowLeft')-k('ArrowRight')+k('KeyA')-k('KeyD');
    const dy=k('KeyQ')-k('KeyE');
    if(dx||dy){
      this.yaw+=dx*dt*1.15;
      this.pitch=clamp(this.pitch-dy*dt,-1.49,1.49);this.paint();
    }
    const dz=k('KeyW')-k('KeyS')+k('ArrowUp')-k('ArrowDown');
    if(dz){this.keys.clear();this.go(dz<0?0:((this.place%6)+1)%6);}
  }
}

export function browse(canvas,cam,sound){
  const walk=new Viewpoints(canvas,cam,sound);
  canvas.setAttribute('aria-label','全景展室。拖动环顾，点击作品切换位置，双击回到入口。M 或双指轻触静音。');
  window.addEventListener('resize',()=>{
    cam.aspect=canvas.clientWidth/canvas.clientHeight;
    cam.updateProjectionMatrix();walk.go(walk.place);
  });
  let last=0;
  const run=now=>{
    requestAnimationFrame(run);
    if(now-last<23)return;
    const dt=Math.min(.08,(now-last)/1000);last=now;
    walk.update(dt);
    if(sound.enabled)sound.tick(cam,dt,now/1000);
  };
  requestAnimationFrame(run);
}
