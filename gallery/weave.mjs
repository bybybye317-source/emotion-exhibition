import * as T from '../static/vendor/three/three.module.js';
import {room,material,rng} from './common.mjs';

// Six independently tensioned bands. Each end remains tied to the steel hoop.
const vertex=`
uniform float bow,strike;
varying vec4 ink;
void main(){
  float u=position.x,v=position.y,i=position.z;
  float energy=layers[int(i)];
  float j=mod(i,3.);
  float k=step(2.9,i);
  float f=v-.5;
  float band=step(.9,j)-step(1.9,j);
  float arch=step(j,.5);
  float path=step(1.9,j);
  float a=.01+(.74+v*.269)*arch-(.78+.293*(1.-v))*band+.478*f*path;
  float b=.018-(.548+.404*v)*arch+(.68+.301*(1.-v))*band+.413*f*path;
  a=mix(a,(.474+v*.385)*arch+(-.52+.385*v)*band+.29*f*path,k);
  b=mix(b,(-.06+.424*v)*arch+(.93-.87*v)*band+.61*f*path,k);
  float s=sin(3.14159265*u);
  float t=bow*.368;
  float dt=max(0.,second-tremor);
  float ripple=exp(-dt*1.25)*sin(14.1*dt-u*11.+v*1.6);
  float dy=(.088+.066*energy)*sin(t*1.48+u*5.56+v*.83+i*.61);
  dy+=.27*(1.-k)*cos(2.33*u+2.47-.31*sin(t));
  dy+=.176*sin(u*6.29+2.89+f*1.14+sin(t)*.89)*(.75+path*.6);
  dy+=.081*cos(t+5.51*u+i*.92+f*3.1);
  dy+=.25*f*cos(u*5.08+.57*sin(t)+i*3.)+.14*ripple;
  float pull=.48+.43*k;
  float x=mix(-cos(a),cos(b),u);
  float y=mix(sin(a),sin(b),u)+s*pull*dy;
  float z=s*(.219*sin(5.*u+t+i*.946+v*.67)+.138*cos(7.55*u-.38*t+i*2.12+f*1.9)+.13*f+.085*ripple);
  float hue=.6*(.5+.5*sin(v*4.14+t*.36+i*.72))+.4*k;
  vec3 thread=mix(vec3(.043,.094,.28),vec3(.266,.338,.554),hue);
  float glint=pow(.5+.5*sin(9.3*u-t*2.62-1.3*v+i*3.172),12.);
  thread+=glint*vec3(.32,.301,.26)*(.4+energy);
  float strength=.184+.068*k+.10*path+.082*energy;
  ink=vec4(thread,strength);
  gl_Position=projectionMatrix*modelViewMatrix*vec4(x,y,z,1.);
}`;
const fragment=`
varying vec4 ink;
void main(){
  gl_FragColor=ink;
}`;
export function strings(scene) {
  const rand=rng(626),pos=[],index=[];
  const threads=46,steps=62;
  for(let l=0;l<6;l++){
    for(let i=0;i<threads;i++){
      const v=(i+.17*rand())/threads;
      for(let t=0;t<=steps;t++){
        if(t>0)index.push(pos.length/3-1,pos.length/3);
        pos.push(t/steps,v,l);
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));g.setIndex(index);
  const bow={value:0};
  const net=new T.LineSegments(g,material(fragment,vertex,{bow},{transparent:true,depthWrite:false}));
  net.position.copy(room.ring);net.rotation.y=room.tilt;
  net.scale.setScalar(room.radius);
  net.renderOrder=3;net.frustumCulled=false;scene.add(net);
  return bow;
}
