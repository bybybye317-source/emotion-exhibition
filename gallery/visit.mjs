import * as T from '../static/vendor/three/three.module.js';
import {texture,uniforms as U,clamp,smooth,mix} from './common.mjs';
import {room} from './room.mjs';
import {portrait} from './paper.mjs';
import {instrument} from './scent.mjs';
import {strings} from './weave.mjs';
import {Walker} from './walk.mjs';
import {Sound} from './sound.mjs';

const canvas=document.getElementById('hall');
const sound=new Sound();
sound.listen(canvas);
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const compact=matchMedia('(pointer:coarse)');
const cam=new T.PerspectiveCamera(37.4,innerWidth/innerHeight,.025,48);
let mode='loading',animation=0,previous=0;

async function panorama(){
  if(mode==='panorama')return;
  mode='panorama';
  cancelAnimationFrame(animation);
  const {browse}=await import('./panorama.mjs');
  browse(canvas,cam,sound);
}

async function visit(){
  const context=canvas.getContext('webgl2',{alpha:false,antialias:true,powerPreference:'high-performance'});
  if(!context)return panorama();
  const r=new T.WebGLRenderer({canvas,context,antialias:true});
  const scene=new T.Scene();
  scene.background=new T.Color(0xeae8e5);
  const pending=Promise.all([texture(),portrait(scene),instrument(scene)]);
  room(scene);
  const bow=strings(scene);
  const [,work]=await pending;
  let loose=-40,duration=0,lastMist=-50,touchCount=0;
  const events={
    approach({picked}){
      if(picked===1){loose=U.second.value;duration=2.71;}
      if(picked===2)U.tremor.value=U.second.value;
      if(picked===3)lastMist=U.second.value;
    },
    touch({picked,owner,voice=2}){
      const t=U.second.value;
      const slot=(owner??(++touchCount)*3+picked)%32;
      if(picked===1){
        U.piece.value=slot;U.noteTime.value=t;
        if(t-loose>duration){loose=t;duration=3.73;}
      }
      if(picked===5){U.piece.value=slot;U.noteTime.value=t;}
      if(picked===2)U.tremor.value=t;
      if(picked===3)lastMist=t-.6*U.mist.value;
      sound.mix((slot*5+voice+3)%8);
      sound.accent(voice);
    },
    reset(){
      loose=-40;lastMist=-50;
      U.noteTime.value=-50;U.tremor.value=-50;
      sound.mix();
    }
  };
  const walk=new Walker(canvas,cam,work,events,reduced.matches);
  let scale=1,ticks=0,meanTime=0;
  function resize(){
    const w=canvas.clientWidth||innerWidth,h=canvas.clientHeight||innerHeight;
    const aspect=w/h,changed=Math.abs(cam.aspect-aspect)>.0001;
    cam.aspect=aspect;
    cam.updateProjectionMatrix();
    if(changed)walk.resize();
    const maxPixels=compact.matches?1510000:2640000;
    const ratio=Math.min(compact.matches?2.08:1.72,devicePixelRatio||1,Math.sqrt(maxPixels/(w*h)))*scale;
    r.setDrawingBufferSize(w,h,ratio);
  }
  function motionOptions(){
    walk.reduced=reduced.matches;
    U.motion.value=reduced.matches?0:1;
  }
  motionOptions();
  resize();
  window.addEventListener('resize',resize);
  reduced.addEventListener?.('change',motionOptions);
  U.second.value=3;
  function frame(now){
    if(mode==='panorama'||document.hidden)return;
    animation=requestAnimationFrame(frame);
    const elapsed=previous?now-previous:16.667;
    const moving=walk.tour||walk.points.size||walk.keys.size;
    const cap=reduced.matches&&!moving?20:(compact.matches&&!moving?36:62);
    if(previous&&elapsed<1000/cap-.55)return;
    previous=now;
    const dt=clamp(elapsed/1000,.001,.1);
    walk.update(dt);
    const t=U.second.value+=dt;
    const shift=(t-loose)/Math.max(.1,duration);
    const target=smooth(shift/.31)*(1-smooth((shift-.356)/.644))*(duration>3?.735:.874);
    U.open.value=reduced.matches?0:mix(U.open.value,target,1-Math.exp(-dt*8.4));
    const v=t-lastMist;
    U.mist.value=smooth(v/.6)*(1-smooth((v-2.6)/3.2));
    bow.value=sound.tick(cam,dt,t)*(reduced.matches?.13:1);
    r.render(scene,cam);
    if(mode==='loading'){
      mode='3d';document.body.dataset.ready='3d';
    }
    // Lower resolution rather than changing time or the route on slow GPUs.
    if(ticks<90&&elapsed<125){
      if(ticks>=20)meanTime+=elapsed;
      if(++ticks===90&&meanTime/70>41&&!reduced.matches){
        scale=.76;resize();
      }
    }
  }
  function resume(){
    cancelAnimationFrame(animation);previous=0;
    if(!document.hidden&&mode!=='panorama')animation=requestAnimationFrame(frame);
  }
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('pageshow',resume);
  canvas.addEventListener('webglcontextlost',e=>{
    e.preventDefault();
    // A restored context can use all existing geometries and decoded media.
    cancelAnimationFrame(animation);
    document.body.dataset.ready='recovering';
  });
  canvas.addEventListener('webglcontextrestored',()=>{
    mode='loading';resize();resume();
  });
  resume();
}

visit().catch(error=>{
  console.warn('Gallery renderer:',error.message);
  if(mode==='loading')panorama();
});
