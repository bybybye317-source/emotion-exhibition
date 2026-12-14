import * as T from '../static/vendor/three/three.module.js';
import {room as C,V,TAU as tau,clamp,mix,smooth} from './common.mjs';

const {sin,cos,atan2,hypot:hyp}=Math;
const obstacles=[
  [C.ring.x,C.ring.z,C.tilt,C.radius,.088],
  [C.stand.x,C.stand.z,0,.216,.216],
  [-2.89,6.16,0,.2075,1.0875],[-.45,-7.7,0,1.0875,.2075],
];

export function inset(x,z,margin=0){
  const r=.222+margin;
  if(x<C.left+r||x>C.right-r||z<C.back+r||z>C.front-r)return false;
  if(Math.max(x-C.wallEnd,0)**2+Math.max(0,C.wallBack-z,z-C.wallFront)**2<r*r)return false;
  if(hyp((x-C.face.x)/(1.213+margin),(z-.153)/(.944+margin))<1)return false;
  for(const [a,b,t,w,h] of obstacles){
    const dx=x-a,dz=z-b;
    const u=Math.abs(dx*cos(t)-dz*sin(t))-w,v=Math.abs(dx*sin(t)+dz*cos(t))-h;
    if(Math.max(0,u)**2+Math.max(0,v)**2<r*r)return false;
  }
  return true;
}
const valid=p=>inset(p.x,p.z),xz=(a,b)=>hyp(a.x-b.x,a.z-b.z);
function visible(a,b,k=.052){
 let n=Math.ceil(xz(a,b)/k);
 for(let i=1;i<n;i++)if(!inset(mix(a.x,b.x,i/n),mix(a.z,b.z,i/n),.00185))return false;
 return valid(b)
}
// A* routes around artwork and through the open end of the partition. Smooth the shortest path only where no object is crossed.
export function route(start,dest){
 if(visible(start,dest))return [start,dest];
 const step=.203,dim=54,ox=4.35,oz=9.25,N=dim*120;
 const nodes=new Map(),done=new Uint8Array(N),prev=new Int32Array(N).fill(-1),dist=new Float32Array(N).fill(1e8),valids=new Int8Array(N);
 function pos(i){return V((i%dim)*step-ox,1.64,Math.floor(i/dim)*step-oz)}
 const init=Math.round((start.z+oz)/step)*dim+Math.round((start.x+ox)/step);
 for(let m=-2;m<=2;m++)for(let n=-2;n<=2;n++){
   let i=init+m*dim+n;
   if(i<0||i>=N)continue;const q=pos(i);if(visible(start,q)){dist[i]=xz(start,q);nodes.set(i,dist[i]+xz(q,dest))}
 }
 const offsets=[-1,1,-dim,dim,-dim-1,-dim+1,dim-1,dim+1];let u=-1;
 while(nodes.size){
   let best=Infinity,i=-1;for(let [n,j] of nodes)if(j<best){best=j;i=n}
   nodes.delete(i);done[i]=1;
   let q=pos(i);
   if(xz(q,dest)<.48&&visible(q,dest)){u=i;break}
   for(let j=0;j<8;j++){
    let v=i+offsets[j];
    if(v<0||v>=N||done[v]||valids[v]===-1)continue;
    let nd=dist[i]+step*(j>=4?1.414214:1);if(nd>=dist[v])continue;
    let next=pos(v);
    if(!valid(next)){valids[v]=-1;continue}
    if(!visible(q,next))continue;
    dist[v]=nd;prev[v]=i;nodes.set(v,nd+xz(next,dest));
   }
 }
 if(u<0)return [start];
 let path=[dest];while(u>=0){path.push(pos(u));u=prev[u]}path.push(start);path.reverse();
 let out=[start],i=0;
 while(i<path.length-1){let j=path.length-1;while(j>i+1&&!visible(path[i],path[j],.052))j--;out.push(path[j]);i=j}
 let curve=[out[0]];
 for(let j=1;j<out.length-1;j++){
    const here=out[j],before=out[j-1],after=out[j+1];
    let a=here.clone().lerp(before,Math.min(.31,.47/xz(before,here))),
        b=here.clone().lerp(after,Math.min(.31,.47/xz(after,here)));
    let pts=new T.QuadraticBezierCurve3(a,here,b).getPoints(8);
    if(pts.every((pt,k)=>valid(pt)&&(!k||visible(pts[k-1],pt,.01))))curve.push(...pts);else curve.push(here)
 }
 curve.push(dest);return curve
}

export function closest(p){
  p.x=clamp(p.x,C.left+.26,C.right-.26);
  p.z=clamp(p.z,C.back+.26,C.front-.26);
  if(valid(p))return p;
  for(let j=1;j<=36;j++){
    for(let i=0;i<36;i++){
      const a=i*tau/36,x=p.x+.068*j*cos(a),z=p.z+.068*j*sin(a);
      if(inset(x,z,.024))return V(x,p.y,z);
    }
  }
  return null;
}

// Use an off-axis view down the length of the room for tall phone screens.
// These are camera positions in the same room, never flat, cropped substitutes.
export function bookmarks(aspect){
  const t=smooth((1.208-aspect)/.747);
  const lens=(vertical,horizontal)=>Math.min(111,360/Math.PI*Math.atan(Math.max(vertical,horizontal/aspect)));
  return [
    {eye:V(2.91*t,1.5+.22*t,6.6-1.66*t),aim:V(.265*t,1.5-.07*t,0),fov:lens(.33848,mix(.506,.473,t))},
    {eye:V(.167,1.618,3.689),aim:C.face,fov:lens(.421,.356)},
    {eye:V(-.734,1.623,1.02),aim:C.ring,fov:lens(.496,.482)},
    {eye:V(2.033,1.557,1.49),aim:V(2.11,1.378,.46),fov:lens(.381,.244)}
  ];
}
export function angles(a,b) {
  const x=b.x-a.x,z=b.z-a.z;
  return [atan2(-x,-z),atan2(b.y-a.y,hyp(x,z))];
}
