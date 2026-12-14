import * as T from '../static/vendor/three/three.module.js';
import {fragmentsForOwner} from '../static/portrait-fragments.mjs';
import { V, room, unpack, material } from './common.mjs';

const vertex=`
attribute vec4 pivot;
attribute vec4 pigment;
varying vec3 p,normalAtRest,n;
varying vec4 tile;
varying float isolate,split;
mat3 hinge(vec3 a,float x){
  float c=cos(x),s=sin(x);vec3 t=(1.-c)*a;
  return mat3(c+t.x*a.x, t.x*a.y+s*a.z,t.x*a.z-s*a.y,
    t.y*a.x-s*a.z,c+t.y*a.y,t.y*a.z+s*a.x,
    t.z*a.x+s*a.y,t.z*a.y-s*a.x,c+t.z*a.z);
}
void main(){
  float i=floor(pigment.x*255.+.5);
  tile=vec4(i,pigment.yzw);
  float h=salt(i*.537+4.1);
  vec3 seed=vec3(h,salt(i*1.33+3.7),salt(i*1.714));
  float lift=length(pivot.xy);
  float strut=(i==1.||i==6.||i==10.)?0.:1.;
  float now=second-noteTime;
  isolate=(1.-step(.1,abs(pivot.w-piece)))*smoothstep(.0,.36,now)*(1.-smoothstep(1.62,3.83,now));
  float k=smoothstep(.04+.34*seed.y,.84+.14*seed.z,open)*strut;
  split=k;
  float leaf=step(.73,lift)*strut*motion;
  float loose=.6+.4*sin(second*.45+h*31.);
  vec3 ax=normalize(seed-vec3(.493,.498,.437));
  vec3 dir=normalize(pivot.xyz*vec3(1.,.41,.6)+.48*(seed-.50));
  vec3 drift=vec3(1.02*dir.x,.54*dir.y,.98*(seed.z-.57))*(.53+.6*h);
  drift.y=clamp(drift.y,-.94-pivot.y,1.64-pivot.y);
  float angle=k*(.84+1.57*seed.x)+leaf*.046*loose+.074*strut*isolate;
  mat3 r=hinge(ax,angle);
  vec3 offset=dir*(isolate*.087*strut+.012*loose*leaf)+k*drift;
  offset.y+=motion*k*sin(h*17.+second*1.37)*.039;
  vec3 at=pivot.xyz+offset+r*(position-pivot.xyz);
  vec4 wp=modelMatrix*vec4(at,1.);
  n=normalize(mat3(modelMatrix)*r*normal);
  normalAtRest=normal;
  p=position;
  gl_Position=projectionMatrix*viewMatrix*wp;
}`;
const fragment=`
varying vec3 p,normalAtRest,n;
varying vec4 tile;
varying float isolate,split;
void main(){
  vec3 N=normalize(n);
  bool frontFace=gl_FrontFacing;
  if(!frontFace)N=-N;
  float id=tile.x;
  vec2 uv=p.xy+vec2(.47,.328)*p.z;
  vec3 pulp=texture2D(paperMap,uv*1.69).rgb-.5;
  vec3 stripe=texture2D(paperMap,uv*.617+.134).rgb-.5;
  float edge=tile.y;
  float wear=smoothstep(.485,.99,edge);
  float a=salt(id*3.14+14.5);
  vec3 paper=vec3(.923,.894,.858)+.083*(a-.5);
  if(id==21.||id==22.||id==33.||id==34.||id==11.||id==109.||id==120.||id==121.)paper=vec3(.82,.682,.597)+.045*(a-.5);
  if(id==85.||id==94.||id==95.||id==83.||id==132.||id==25.||id==14.)paper=vec3(.772,.752,.732)+.043*(a-.5);
  float shadow=tile.z;
  float diffuse=tile.w;
  float light=.247+.314*shadow+.524*diffuse;
  light+=.066*N.y+.055*dot(N,key);
  light-=.029*smoothstep(.175,.62,p.x);
  light+=.04*clamp1(.21-p.x);
  light-=.047*exp(-sq((p.y-.362)*11.4)-sq((abs(p.x)-.33)*3.54));
  light-=.15*exp(-sq((abs(p.x)-.112)*27.)-sq((p.y+.212)*29.));
  light-=.153*exp(-sq((p.y+.561-.027*exp(-sq((abs(p.x)-.076)*19.)))*65.)-sq(p.x*4.33));
  light-=.088*exp(-sq((abs(p.x)-.312)*6.1)-sq((p.y-.173)*7.7));
  light-=.082*exp(-sq(p.x*5.)-sq((p.y+.223)*14.));
  light-=.032*exp(-sq(p.x*4.)-sq((p.y+.55)*12.));
  light=mix(light,.85+.138*dot(N,key)+.049*N.y,split*.93);
  if(!frontFace){
    paper=vec3(.83,.81,.785);
    float facing=dot(N,normalize(vec3(-.6,.7,-.51)));
    light=.727+.213*facing+.047*N.y;
    light-=.137*(1.-smoothstep(.036,.45,length(p.xy)));
  }
  float flakes=pulp.g*.239+pulp.b*.122+.242*stripe.g;
  float ridge=clamp1(.54+(pulp.g+stripe.g)*1.44);
  float up=clamp1(dot(normalize(N+vec3(pulp.b,pulp.r,0.)*.36),key));
  light+=.08*(up-.38);
  light+=wear*(.077-.166*ridge+.265*pulp.r)+flakes;
  float fiber=texture2D(paperMap,(uv+.011*pulp.rg)*4.7).r-.5;
  light+=.111*fiber+.104*pulp.r-.16*smoothstep(.188,.366,-stripe.r);
  float rim=pow(clamp1((1.-abs(normalAtRest.z))),3.);
  light+=.027*rim;
  if(light>1.)light=1.+.053*(1.-exp(-18.*(light-1.)));vec3 col=paper*light;
  col=mix(col,vec3(.89,.678,.503)*(.755+.31*light),isolate*.835);
  gl_FragColor=vec4(dust(col),1.);
}`;

// Each group is attached to the same six physically separated cells as the interactive portrait.
// A new rim is built at each boundary; the empty eye openings remain real holes.
export async function portrait(scene){
  const g=await unpack('paper'),p=g.attributes.position,n=g.attributes.normal,tag=g.attributes.pigment.array;
  const byTile=new Uint8Array(192),places=new Uint8Array(192);
  for(let s=0;s<32;s++)fragmentsForOwner(s).forEach((id,i)=>{byTile[id]=s;places[id]=i});
  const center=Array.from({length:192},()=>V()),count=new Uint16Array(192);
  for(let i=0;i<p.count;i++){
    const id=tag[i*4];center[id].add(V().fromBufferAttribute(p,i));count[id]++;
  }
  center.forEach((v,i)=>v.multiplyScalar(1/count[i]));
  const sizes=new Float32Array(p.count*8),xyz=new Float32Array(p.count*6),dir=new Float32Array(xyz.length);
  const attributes=new Uint8Array(tag.length*2);
  for(let i=0;i<p.count;i++){
    const id=tag[i*4],c=center[id],thickness=.0053+.0028*(id%8)/7;
    for(let side=0;side<2;side++){
      const j=i+side*p.count;
      sizes.set([c.x,c.y,c.z,byTile[id]],j*4);
      for(let k=0;k<3;k++){
        xyz[j*3+k]=p.array[i*3+k]-side*n.array[i*3+k]*thickness;
        dir[j*3+k]=n.array[i*3+k];
      }
      attributes.set(tag.subarray(i*4,i*4+4),j*4);
    }
  }
  const ids=g.index.array,length=p.count;
  const border=new Set(),ix=Array.from(ids);
  for(let i=0;i<ids.length;i+=3){
    for(let k=0;k<3;k++){
      const a=ids[i+k], b=ids[i+(k+1)%3];
      if(!(tag[a*4+1]&&tag[b*4+1]))continue;
      if(!border.delete(a+b*length))border.add(b+a*length);
    }
  }
  // The reverse is a single sheet lit from the back. Close the side edges without a second shell.
  for(const key of border){
    const a=Math.floor(key/length),b=key%length;
    ix.push(b,a,a+length,b,a+length,b+length);
  }
  const model=new T.BufferGeometry();
  model.setAttribute('position',new T.BufferAttribute(xyz,3));
  model.setAttribute('normal',new T.BufferAttribute(dir,3));
  model.setAttribute('pivot',new T.BufferAttribute(sizes,4));
  model.setAttribute('pigment',new T.BufferAttribute(attributes,4,true));
  model.setIndex(ix);
  const mask=new T.Mesh(model,material(fragment,vertex));
  mask.position.copy(room.face);
  mask.frustumCulled=false;
  scene.add(mask);
  return {mask,byTile,places,center};
}
