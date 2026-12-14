import * as T from '../static/vendor/three/three.module.js';
import {room as C,V,clamp} from './common.mjs';

import {reverseHit} from './reverse.mjs';

const floor=new T.Plane(V(0,1,0),0);
const partition=new T.Box3(V(C.left,0,C.wallBack),V(C.wallEnd,C.wallHeight,C.wallFront));
const pedestal=new T.Box3(V(C.stand.x-.22,0,C.stand.z-.22),V(C.stand.x+.22,C.stand.y,C.stand.z+.22));
const scent=new T.Box3(V(C.stand.x-.192,C.stand.y,C.stand.z-.186),V(C.stand.x+.192,1.69,C.stand.z+.186));
const hoopFrame=new T.Matrix4().makeRotationY(C.tilt).setPosition(C.ring).invert();
const pointer=new T.Vector2(),picker=new T.Raycaster(),hit=V();
const axis=V(.996,1.112,.556),portraitOrigin=C.face.clone().add(V(0,0,.187));

// Use broad, silent touch targets, including the holes between torn pieces.
// Trace against the actual triangles only on a tap, never on pointer hover.
export function sight(canvas,cam,work,x,y,detail=false){
  const b=canvas.getBoundingClientRect();
  pointer.set(2*(x-b.left)/b.width-1,1-2*(y-b.top)/b.height);
  picker.setFromCamera(pointer,cam);
  const ray=picker.ray;
  let picked=0,best=Infinity,voice=0;
  const step=(k,t)=>{
    if(t>0&&t<best){picked=k;best=t;return true;}
    return false;
  };
  if(ray.intersectBox(partition,hit)){
    if(ray.origin.z<C.wallBack&&Math.abs(hit.z-C.wallBack)<.001){
      const leaf=reverseHit(hit);
      if(leaf)return leaf;
    }
    step(0,hit.distanceTo(ray.origin));
  }
  for(const box of [scent,pedestal]){
    if(ray.intersectBox(box,hit)&&step(3,hit.distanceTo(ray.origin)))voice=4;
  }
  const local=ray.clone().applyMatrix4(hoopFrame),t=-local.origin.z/local.direction.z;
  if(t>0&&t<best&&local.at(t,hit).length()<C.radius+.039){
    step(2,t);
    voice=Math.floor(clamp(.5-.5*hit.y/C.radius,0,.999)*6);
  }
  const v=ray.direction.clone().divide(axis),q=ray.origin.clone().sub(portraitOrigin).divide(axis);
  const a=v.lengthSq(),l=q.dot(v),delta=l*l-a*(q.lengthSq()-1);
  if(delta>=0)step(1,(-l-Math.sqrt(delta))/a);
  const spot=ray.intersectPlane(floor,V());
  if(spot&&spot.distanceTo(ray.origin)<best&&spot.x>C.left&&spot.x<C.right&&spot.z>C.back&&spot.z<C.front)return {spot};
  if(!picked)return {};
  if(!detail||picked!==1)return {picked,voice};
  const [match]=picker.intersectObject(work.mask,false);
  let id=-1;
  if(match)id=work.mask.geometry.attributes.pigment.array[match.face.a*4];
  else{
    // The ray fell in a gap. Use the closest contributor on this side of the sheet.
    let d=Infinity;
    const p=V();
    for(let i=0;i<work.center.length;i++){
      p.copy(work.center[i]).add(C.face);
      const dist=ray.distanceSqToPoint(p);
      if(dist<d){d=dist;id=i;}
    }
  }
  return {picked,voice:work.places[id],owner:work.byTile[id]};
}
