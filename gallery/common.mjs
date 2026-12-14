import * as T from '../static/vendor/three/three.module.js';
import { MeshoptDecoder } from '../static/vendor/three/addons/libs/meshopt_decoder.module.js';

export const V = (x=0,y=0,z=0) => new T.Vector3(x,y,z);
export const TAU = Math.PI*2;
export const clamp = (v,a=0,b=1) => Math.max(a,Math.min(b,v));
export function rng(seed) {
  return () => {seed=Math.imul(seed,1664525)+1013904223|0; return (seed>>>0)/4294967296;};
}
export const smooth = x => (x=clamp(x),x*x*(3-2*x));
export const mix = (a,b,t) => a+(b-a)*t;
// Metres. Three exhibits, a free-standing return wall, one passable opening to the right.
export const room = {
  face: V(.091,1.655,0), ring: V(-2.339,1.53,-.35), tilt:1.176, radius:.823,
  stand: V(2.11,1.131,.46), scale:.424,
  left:-4.304, right:6.235, back:-9.21, front:14.8, height:4.11,
  wallFront:-4.2, wallBack:-4.316, wallEnd:4.565, wallHeight:3.57
};
export const uniforms = Object.fromEntries(Object.entries({
  paperMap:null, second:0, air:0, motion:1, noteTime:-50, tremor:-50, mist:0,
  layers:new Float32Array(6), mix8:new Float32Array(8),
  piece:-1, open:0, tap:V(0,0,0), tapAt:-30,
}).map(([name,value])=>[name,{value}]));
export const shaderLib=`
uniform sampler2D paperMap;
uniform float second,air,motion,open,noteTime,tremor,mist,piece,tapAt;
uniform vec3 tap;
uniform float layers[6],mix8[8];
float clamp1(float n){return clamp(n,0.,1.);}
float sq(float x){return x*x;}
float hash(vec2 n) {
  vec3 a=fract(n.xyx*vec3(.1031,.11369,.13787));
  a+=dot(a,a.yzx+19.19);
  return fract((a.x+a.y)*a.z);
}
float salt(float x){return hash(vec2(x,x*2.247));}
float boxd(vec2 u,vec2 b){vec2 d=abs(u)-b;return length(max(d,0.))+min(max(d.x,d.y),0.);}
float spot(vec2 p,vec2 r){vec2 d=p/r;return exp(-dot(d,d));}
float care(float x,float a,float b){return smoothstep(a,b,x);}
const vec3 key=vec3(-.784,.483,.39);
`;
export const standardVert=`
varying vec3 pos,norm;
varying vec2 st;
void main(){
  vec4 world=modelMatrix*vec4(position,1.);
  pos=world.xyz;
  norm=normalize(mat3(modelMatrix)*normal);
  st=uv;
  gl_Position=projectionMatrix*viewMatrix*world;
}`;
export function material(fs,vs=standardVert,extra={},options={}){
  return new T.ShaderMaterial({
    uniforms:{...uniforms,...extra},
    vertexShader:shaderLib+vs, fragmentShader:shaderLib+`
      vec3 dust(vec3 c){
        return clamp(c+(hash(gl_FragCoord.xy)-.5)*.012,0.,1.);
      }`+fs,
    side:T.DoubleSide,...options
  });
}
export const file = name => new URL('./assets/'+name,import.meta.url);
export async function texture(){
  const tex=await new T.TextureLoader().loadAsync(file('chalk.webp').href);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;
  tex.anisotropy=4;
  uniforms.paperMap.value=tex;
}
// A 16-byte little-endian header, meshopt ATTRIBUTES and TRIANGLES.
// Each vertex has a fixed-point position, octahedral normal and four material bytes.
export async function unpack(name) {
  const [res]=await Promise.all([fetch(file(name+'.mesh')),MeshoptDecoder.ready]);
  if(!res.ok)throw new Error('Mesh '+name+' '+res.status);
  const buf=await res.arrayBuffer();
  const [count,ni,scale,off]=new Uint32Array(buf,0,4);
  if(count>200000 || !scale || ni>1200000 || 16+off>buf.byteLength)throw new Error('Mesh header');
  const raw=new Uint8Array(count*12),i=new Uint32Array(ni);
  MeshoptDecoder.decodeVertexBuffer(raw,count,12,new Uint8Array(buf,16,off));
  MeshoptDecoder.decodeIndexBuffer(new Uint8Array(i.buffer),ni,4,new Uint8Array(buf,16+off));
  const v=new Float32Array(count*3),n=new Float32Array(count*3),tag=new Uint8Array(count*4);
  const q=new Int16Array(raw.buffer),s=new Int8Array(raw.buffer);
  for(let j=0;j<count;j++){
    for(let k=0;k<3;k++)v[j*3+k]=q[j*6+k]/scale;
    let x=s[12*j+6]/127,y=s[12*j+7]/127,z=1-Math.abs(x)-Math.abs(y);
    if(z<0){x+=x>=0?z:-z; y+=y>=0?z:-z;}
    let r=1/Math.hypot(x,y,z);
    n[3*j]=x*r; n[3*j+1]=y*r; n[3*j+2]=z*r;
    tag.set(raw.subarray(j*12+8,j*12+12),j*4);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(v,3));
  g.setAttribute('normal',new T.BufferAttribute(n,3));
  g.setAttribute('pigment',new T.BufferAttribute(tag,4,true));
  g.setIndex(new T.BufferAttribute(i,1));
  return g;
}
