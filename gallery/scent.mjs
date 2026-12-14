import * as T from '../static/vendor/three/three.module.js';
import {room,unpack,material,V} from './common.mjs';
const atomVert=`
attribute vec4 pigment;
varying vec3 p,n,q;
varying vec4 coat;
void main(){
  vec4 world=modelMatrix*vec4(position,1.);
  q=position;p=world.xyz;n=normalize(mat3(modelMatrix)*normal);coat=pigment;
  gl_Position=projectionMatrix*viewMatrix*world;
}`;
const atomFrag=`
varying vec3 p,n,q;
varying vec4 coat;
uniform bool clearShell;
void main(){
  vec3 N=normalize(n),V=normalize(cameraPosition-p);
  if(dot(V,N)<0.)N=-N;
  vec3 R=reflect(-V,N);
  float angle=atan(q.x-.007,q.z-.058);
  int slot=int(mod(floor(angle*1.27323955+.5)+8.,8.));
  float weight=mix8[slot];
  float on=.14+.26*air+2.94*weight;
  float y=q.y,r=length(q.xz);
  float shine=sq(1.-clamp1(dot(N,V)));
  float window=exp(-sq((R.x+.791)*16.))+.65*exp(-sq((R.x-.586)*24.))+.88*exp(-sq((R.x-.09)*13.));
  float l=dot(N,key),sun=pow(clamp1(dot(R,key)),17.);
  vec3 c=coat.rgb;
  if(clearShell){
    float a=.036+.36*shine+.264*window+.06*sun;
    vec3 glass=vec3(.978,.972,.964);
    if(r>.223){
      float rim=pow(1.-abs(dot(N,V)),1.6);
      a+=.56*rim+.20*exp(-sq((N.x+.58)*24.));
      glass=mix(glass,vec3(.37,.35,.334),rim*.83);
    }else a*=.75;
    if(q.y>.701||q.y<.479)a+=.032;
    gl_FragColor=vec4(glass,min(.60,a));return;
  }
  if(c.r<.08){
    c=vec3(.094,.087,.083)+.049*l+.128*shine+.081*window+.043*N.y;
  }else if(c.g<.20){
    float filling=1.-smoothstep(.505+.059*weight,.509+.059*weight,y);
    float core=.38+.69*sq(dot(N,V));
    float caustic=.21*exp(-sq((y-.47)*95.));
    c=mix(vec3(.404,.177,.049),vec3(.277,.117,.039),filling)*(.74+.26*core+.143*l);
    c+=vec3(.99,.514,.067)*(caustic+.39*exp(-sq((y-.491)*23.))*(.65+on*.55)*core);
    c*=1.-.42*smoothstep(.523,.56,y);
    c+=vec3(1.,.93,.79)*((.135+.065*l)*window+.11*sun+.039*shine);
  }else if(c.r>.927&&c.b<.36) {
    c=vec3(1.,.785,.49)*(.785+on*.216);
    c*=1.-.32*exp(-sq((length(q.xz-vec2(.007,.058))-.146)*30.));
  }else{
    float top=smoothstep(.45,.72,y);
    float grain=texture2D(paperMap,vec2(atan(q.x,q.z),y*4.)).r-.5;
    if(c.b<.264)c=vec3(.61,.515,.396)*(.83+.18*l)+.084*window+.113*sun;
    else{
      c=vec3(.927,.906,.873)*(.79+.124*l+.072*N.y+.045*N.z);
      c+=.066*shine+.019*window+.024*sun+.056*grain;
      c*=.923+.077*smoothstep(.006,.067,y);
      c-=.189*exp(-sq((y-.733)*94.))*max(0.,-N.y);
      if(top>.94&&N.y>.6)c+=.024-.125*exp(-sq((distance(q.xz,vec2(-.0326,.0804))-.043)*103.));
    }
  }
  gl_FragColor=vec4(dust(c),1.);
}`;

const aerosol=`
varying vec3 pos;
uniform vec3 origin;
float field(vec3 p) {
  float z=floor(p.z),s=fract(p.z);
  vec2 a=(p.xy+z*vec2(13.23,28.211))*.0376;
  return mix(texture2D(paperMap,a).g,texture2D(paperMap,a+vec2(13.23,28.211)*.0376).g,s*s*(3.-2.*s));
}
float fog(vec3 point) {
  float y=point.y;
  if(y<0.||y>1.4||length(point.xz)>.062+y*.5)return .0;
  float t=second*.88;
  float stepTime=t-y*4.16;
  point.x+=y*(.062*sin(2.1*stepTime)+.156*sin(1.49*stepTime+.54)-.065*y);
  point.z+=y*(.091*cos(1.87*stepTime+.44*y)+.041*cos(3.46*stepTime));
  float width=.0063+.199*y;
  vec3 q=point;q.y-=second*.276;
  float a=field(q*vec3(11.,7.3,11.));
  float b=field(q*vec3(29.,18.,23.)+4.55);
  float c=field(q*vec3(62.,29.,53.)+9.48);
  point.xz+=(vec2(a,b)-.5)*width*(1.1+3.64*y);
  float density=exp(-dot(point.xz,point.xz)/sq(width)*1.36);
  float noise=clamp1((.47*a+.28*b+.25*c-.423)*8.);
  return (.061+noise*1.64)*density/width*(1.-smoothstep(.14,1.01+.32*mist,y))*smoothstep(.0,.012,y);
}
void main(){
  vec3 o=cameraPosition-origin,r=normalize(pos-cameraPosition);
  vec3 a=(vec3(-.422,0.,-.422)-o)/r,b=(vec3(.422,1.43,.422)-o)/r;
  vec3 l=min(a,b),h=max(a,b);
  float start=max(.0,max(l.x,max(l.y,l.z))),end=min(h.x,min(h.y,h.z));
  if(start>=end)discard;
  // Integrate a narrow stream through the centre, independent of the viewer's angle.
  float focus=clamp(-dot(o.xz,r.xz)/max(.000001,dot(r.xz,r.xz)),start,end);
  float radius=(.045+max(.0,o.y+r.y*focus)*.636)/max(.127,length(r.xz));
  start=max(start,focus-radius);end=min(end,focus+radius);
  float stepSize=(end-start)/24.,sum=0.,jitter=hash(gl_FragCoord.xy);
  for(int i=0;i<24;i++)sum+=fog(o+r*(start+stepSize*(float(i)+jitter)));
  gl_FragColor=vec4(.997,.993,.988,1.-exp(-sum*stepSize*(.352+.476*mist)));
}`;

export async function instrument(scene) {
  const [body,glass]=await Promise.all([unpack('case'),unpack('cover')]);
  const group=new T.Group();
  group.position.copy(room.stand);
  group.scale.setScalar(room.scale);
  const casework=new T.Mesh(body,material(atomFrag,atomVert,{clearShell:{value:false}},{side:T.FrontSide}));
  const screen=new T.Mesh(glass,material(atomFrag,atomVert,{clearShell:{value:true}},
    {side:T.FrontSide,transparent:true,depthWrite:false}));
  screen.renderOrder=2; group.add(casework,screen);scene.add(group);
  const origin=V(-.03263,.8428,.080405).multiplyScalar(room.scale).add(room.stand);
  const vapor=new T.Mesh(new T.BoxGeometry(.844,1.43,.844),
    material(aerosol,undefined,{origin:{value:origin}},{transparent:true,side:T.BackSide,depthWrite:false}));
  vapor.position.copy(origin);vapor.position.y+=.715;vapor.renderOrder=4;scene.add(vapor);
}
