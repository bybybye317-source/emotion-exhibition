import * as T from '../static/vendor/three/three.module.js';
import { V, room as R, material, TAU } from './common.mjs';
import {reverse} from './reverse.mjs';
import { coating } from './surfaces.mjs';

const finish = `
varying vec3 pos,norm;
varying vec2 st;
uniform vec3 pigment;
uniform float metal;
void main(){
  vec3 v=normalize(cameraPosition-pos), n=normalize(norm);
  float d=dot(n,v);
  vec3 r=reflect(-v,n);
  float sheen=pow(1.-abs(d),3.);
  float grain=texture2D(paperMap,(pos.xy+pos.zy)*2.).b-.5;
  float light=dot(n,key);
  float silver=pow(clamp1(-r.x),7.)*.43+pow(clamp1(r.y),7.)*.21;
  silver+=.15*exp(-sq((r.x-.62)*19.))+.21*pow(clamp1(dot(r,key)),32.);
  float level=.844+.157*light+.07*n.y+.059*n.z;
  vec3 c=pigment*(level+.086*grain)+.059*sheen+metal*(silver+.07*sheen);
  c*=.842+.158*smoothstep(.00,.042,pos.y);
  gl_FragColor=vec4(dust(c),1.);
}`;
export function finishMat(color,metal=0){
  return material(finish,undefined,{pigment:{value:V(...color)},metal:{value:metal}});
}

// Bake the transforms of fixed props into batches. No per-frame object or light allocation.
function build(scene) {
  const batches=new Map();
  function put(g,mat) {
    if(!batches.has(mat))batches.set(mat,[]);
    batches.get(mat).push(g);
  }
  function box(mat,x,y,z,w,h,d){
    put(new T.BoxGeometry(w,h,d).translate(x,y,z),mat)
  }
  function tube(mat,p,q,r,n=12) {
    const mid=p.clone().lerp(q,.5),delta=q.clone().sub(p);
    const transform=new T.Quaternion().setFromUnitVectors(V(0,1,0),delta.clone().normalize());
    put(new T.CylinderGeometry(r,r,delta.length(),n).applyQuaternion(transform).translate(...mid),mat);
  }
  function finish(){
    for(const [mat,batch] of batches){
      const g=new T.BufferGeometry();
      let vi=0,ii=0;for(const part of batch){vi+=part.attributes.position.count;ii+=part.index.count;}
      const ix=new Uint32Array(ii),p=new Float32Array(vi*3),n=new Float32Array(vi*3),t=new Float32Array(vi*2);
      let a=0,k=0;
      for(const part of batch){
        p.set(part.attributes.position.array,a*3);n.set(part.attributes.normal.array,a*3);t.set(part.attributes.uv.array,a*2);
        for(const i of part.index.array)ix[k++]=a+i;
        a+=part.attributes.position.count;
        part.dispose();
      }
      for(const [name,array,size] of [['position',p,3],['normal',n,3],['uv',t,2]])g.setAttribute(name,new T.BufferAttribute(array,size));
      g.setIndex(new T.BufferAttribute(ix,1));
      scene.add(new T.Mesh(g,mat));
    }
  }
  return {put,box,tube,finish};
}

export function room(scene) {
  const {put,box,tube,finish}=build(scene);
  const floor=coating(0),wall=coating(1),screen=coating(2),plinth=coating(3),glass=coating(4);
  const chrome=finishMat([.423,.399,.388],.87), graphite=finishMat([.169,.165,.157],.71);
  const lamp=finishMat([.80,.789,.76],.14), pearl=finishMat([.65,.639,.624],.08);
  const string=finishMat([.44,.422,.404],.38),thin=finishMat([.288,.27,.245],.45);
  const fire=new T.MeshBasicMaterial({color:0xfff9eb});
  const {left:L,right:H,front:F,back:B,height:Y}=R;
  const W=H-L,D=F-B,xc=(L+H)/2,zc=(B+F)/2;
  box(floor,xc,-.055,zc,W+.14,.11,D+.14);
  box(wall,xc,Y+.06,zc,W+.12,.12,D+.13);
  box(wall,xc,Y/2,F+.068,W,Y,.136);
  box(wall,xc,Y/2,B-.072,W,Y,.144);
  box(wall,H+.078,Y/2,zc,.156,Y,D);
  // High narrow windows in an existing room. Small returns at the reveals.
  const z0=-4.214,z1=9.026,y0=3.005,y1=3.974;
  box(wall,L-.07,y0/2,zc,.14,y0,D);
  box(wall,L-.07,(y1+Y)/2,zc,.14,Y-y1,D);
  for(const [a,b] of [[B,z0],[z1,F]])box(wall,L-.07,(y1+y0)/2,(a+b)/2,.14,y1-y0,b-a);
  box(glass,L-.098,(y1+y0)/2,(z0+z1)/2,.009,y1-y0+.02,z1-z0+.01);
  for(let z of [z0,z1])box(pearl,L-.055,(y1+y0)/2,z,.11,y1-y0,.038);
  for(let y of [y0,y1]){
    box(pearl,L-.044,y,(z0+z1)*.5,.115,.03,z1-z0);
    box(chrome,L-.082,y+.009,(z0+z1)*.5,.028,.019,z1-z0);
  }
  for(let j=1;j<13;j++){
    let z=z0+(z1-z0)*j/13;
    box(pearl,L-.068,(y1+y0)/2,z,.063,y1-y0,.034);
    box(chrome,L-.085,(y1+y0)/2,z-.018,.017,y1-y0,.016);
  }
  // A return at the right, open at head height. Visitors can walk behind the partition.
  box(screen,.2075,R.wallHeight*.5,-4.258,8.715,R.wallHeight,.116);
  box(wall,xc,3.837,-4.665,W,.546,.411);
  box(wall,6.216,1.8,-4.474,.078,3.62,.85);
  // Track heads are aimed individually; the central light grazes the broken edges.
  function track(z,heads,offset=0){
    box(pearl,.51,4.069,z,7.92,.029,.046);
    box(chrome,.51,4.054,z,7.89,.011,.021);
    for(const [x,dx,dz] of heads){
      box(pearl,x,4.031,z,.064,.056,.054);
      const a=V(x,4.012,z),v=V(dx,-1,dz).normalize(),b=a.clone().addScaledVector(v,.167);
      tube(lamp,a,b,.054,28);
      tube(chrome,b,b.clone().addScaledVector(v,.006),.052,24);
      tube(fire,b.clone().addScaledVector(v,.006),b.clone().addScaledVector(v,.0071),.043,24);
    }
  }
  track(-1.438,[[-2.51,.37,.335],[-.955,.214,.32],[1.20,-.379,.292],[3.085,-.292,.312]]);
  track(3.43,[[-2.64,.11,-.465],[-.26,.198,-.391],[2.81,-.332,-.37]]);
  track(10.05,[[-2.4,.52,.41],[.33,.36,-.53],[3.53,-.84,.44]]);
  track(-6.62,[[-2.68,.15,.35],[-.81,-.12,.21],[1.64,.19,.3],[3.70,-.11,.32]]);
  // The mask hangs from the same three fixed pieces as on the workbench.
  for(const [x,y,z] of [[-0.47905,1.08545,0.2633],[0.00433,1.07214,0.27624],[0.48804,0.99871,0.179]]){
    const p=V(x,y-.021,z).add(R.face);
    const at=h=>V(p.x,h,p.z);
    tube(thin,p,at(4.106),.0025,8);
    tube(chrome,at(p.y+.033),at(p.y+.113),.0068);
    tube(graphite,at(p.y+.012),at(p.y+.029),.0082);
    tube(chrome,at(4.094),at(4.108),.027);
  }
  const hoop=finishMat([.164,.169,.174],1.38);
  const placement=new T.Matrix4().makeRotationY(R.tilt).setPosition(R.ring);
  const axis=(a,b,c)=>V(a,b,c).applyMatrix4(placement);
  const ring=new T.TorusGeometry(R.radius,.0064,10,224);
  ring.scale(1,1,1.16).applyMatrix4(placement);put(ring,hoop);
  for(const x of [-.477,.427]){
    let p=axis(x,Math.sqrt(R.radius*R.radius-x*x),0);
    tube(string,p,V(p.x,Y,p.z),.00215,8);
    tube(chrome,p,p.clone().add(V(0,.034,0)),.0058);
  }
  const {x,y,z}=R.stand;
  box(plinth,x,y*.5,z,.421,y,.421);
  // The plug, the leads, the small things which give the installation its scale.
  const cable=finishMat([.791,.771,.746],.03);
  const line=[V(x-.03,1.137,z-.062),V(x+.11,1.137,z-.093),V(x+.20,1.128,z-.108),
              V(x+.224,1.096,z-.103),V(x+.238,.756,z-.103),V(x+.25,.347,z-.098),
              V(x+.275,.145,z-.102),V(x+.303,.056,z-.111),V(x+.374,.012,z-.123),
              V(x+.661,.008,z-.151),V(x+1.19,.008,z-.113),V(x+1.785,.008,z-.127),
              V(x+2.763,.008,z-.252),V(6.03,.008,.19),V(6.18,.031,.19),V(6.199,.145,.19)];
  put(new T.TubeGeometry(new T.CatmullRomCurve3(line),150,.005,8,false),cable);
  const lineShadow=line.slice(8,-2).map(p=>V(p.x+.007,.0001,p.z-.007));
  put(new T.TubeGeometry(new T.CatmullRomCurve3(lineShadow),64,.0075,6,false),finishMat([.58,.56,.53]));
  box(lamp,6.228,.17,.19,.019,.102,.09);
  box(chrome,6.195,.166,.19,.053,.046,.039);

  // Quiet resting spots behind the entrance and the return wall.
  function bench(x,z,flip){
    const wood=finishMat([.50,.451,.387],.02);
    const beam=(d,y,w,h,e,m)=>box(m,x+(flip?0:d),y,z+(flip?d:0),flip?e:w,h,flip?w:e);
    beam(0,.407,2.175,.052,.415,wood);
    beam(0,.37,2.016,.026,.314,thin);
    for(const sign of [-1,1])beam(sign*.805,.184,.069,.368,.338,wood);
  }
  bench(-2.89,6.16,true);bench(-.45,-7.7,false);
  // White timber doors on the entry wall, seen only when looking back.
  const door=finishMat([.854,.846,.825],.029);
  const doorX=.623,doorY=1.27;
  box(pearl,doorX,doorY,F-.03,2.634,doorY*2,.066);
  for(const hand of [-1,1]){
    const cx=doorX+hand*.609;
    box(door,cx,1.26,F-.074,1.209,2.45,.028);
    box(chrome,cx,.104,F-.092,1.19,.121,.008);
    for(const y of [.91,1.279])tube(pearl,V(doorX+hand*.119,y,F-.092),V(doorX+hand*.119,y,F-.14),.009);
    tube(chrome,V(doorX+hand*.119,.859,F-.14),V(doorX+hand*.119,1.33,F-.14),.013);
    box(door,doorX+hand*1.28,1.27,F-.064,.096,2.54,.129);
    for(const y of [.236,1.174,2.259])box(chrome,doorX+hand*1.217,y,F-.093,.018,.128,.016);
  }
  box(door,doorX,2.534,F-.071,2.67,.112,.14);
  box(lamp,doorX,2.481,F-.023,2.37,.012,.128);
  box(lamp,doorX-1.56,1.17,F-.022,.103,.103,.044);
  box(pearl,doorX-1.56,1.17,F-.052,.068,.059,.017);
  reverse(scene);
  finish();
}
