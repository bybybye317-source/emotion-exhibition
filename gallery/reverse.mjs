// The reverse of the partition is the same portrait laid out flat.
// Six sheets, one per region. Each sheet contains the same 32 contributions.
import * as T from '../static/vendor/three/three.module.js';
import {material,room as C,rng} from './common.mjs';

const spacing=.684,width=.141,height=.176,mid=-.395,level=1.594;
const station=i=>mid+(2.5-i)*spacing;
const plane=C.wallBack;
export function reverseHit(hit){
  const voice=Math.floor(3-(hit.x-mid)/spacing);
  const col=Math.floor((station(voice)-hit.x)/width+2);
  const row=Math.floor((level-hit.y)/height+4);
  if(voice<0||voice>5||col<0||col>3||row<0||row>7)return;
  return {picked:5,voice,owner:row*4+col};
}

const vertex=`
attribute vec3 sampleInfo;
varying vec3 detail,n,p;
void main(){
  detail=sampleInfo;
  float age=second-noteTime;
  float shift=(1.-step(.1,abs(piece-detail.x)))*smoothstep(0.,.28,age)*(1.-smoothstep(1.61,3.83,age));
  vec4 world=instanceMatrix*vec4(position,1.);
  world.z-=.052*shift*motion;
  p=world.xyz;
  detail.z=shift;
  n=normalize(mat3(instanceMatrix)*normal);
  gl_Position=projectionMatrix*viewMatrix*world;
}`;
const fragment=`
varying vec3 detail,n,p;
void main(){
  vec3 paper=vec3(.936,.90,.855);
  float k=detail.y;
  paper=mix(paper,vec3(.64,.595,.525),smoothstep(.87,.99,k));
  paper=mix(paper,vec3(.897,.61,.393),detail.z);
  vec3 pulp=texture2D(paperMap,p.xy*2.27).rgb-.5;
  float relief=.758+.044*k+.176*dot(normalize(n),normalize(vec3(1.,.68,-.56)));
  relief+=.09*pulp.r+.215*pulp.g+.071*pulp.b+.028*sin(p.x*4.58+p.y);
  relief+=.048*detail.z;
  gl_FragColor=vec4(dust(paper*relief),1.);
}`;
export function reverse(scene){
  const random=rng(3213727),obj=new T.Object3D();
  const stock=new T.BoxGeometry(1,1,1);
  const attr=new Float32Array(192*3);
  const field=new T.InstancedMesh(stock,material(fragment,vertex),192);
  for(let i=0;i<192;i++){
    const col=i%4,row=(i>>2)%8,voice=i>>5;
    const x=station(voice)+(1.5-col)*width,y=level+(3.5-row)*height;
    const rise=.018+random()*.033;
    obj.position.set(x+(random()-.5)*.004,y+(random()-.5)*.004,plane-.5*rise);
    obj.rotation.set((random()-.5)*.102,(random()-.5)*.163,(random()-.5)*.061);
    obj.scale.set(width-.016-random()*.006,height-.019-random()*.008,rise+.005);
    obj.updateMatrix();
    field.setMatrixAt(i,obj.matrix);
    attr.set([i%32,random(),0],3*i);
  }
  stock.setAttribute('sampleInfo',new T.InstancedBufferAttribute(attr,3));
  scene.add(field);
}
