import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import * as T from '../static/vendor/three/three.module.js';
import {V,room} from '../gallery/common.mjs';
import {stations} from '../gallery/stations.mjs';
import {bookmarks,inset,route,closest} from '../gallery/navigation.mjs';
import {sight} from '../gallery/targets.mjs';
import {reverseHit} from '../gallery/reverse.mjs';

const asset=path=>readFile(new URL('../gallery/assets/'+path,import.meta.url));
test('the entrance frames all three artworks and each can be reached by tapping',()=>{
  for(const [width,height] of [[393,852],[320,589],[768,1024],[1024,768],[1672,941],[1920,800]]){
    const {eye,aim,fov}=bookmarks(width/height)[0];
    const cam=new T.PerspectiveCamera(fov,width/height,.025,48);
    cam.position.copy(eye);cam.lookAt(aim);cam.updateMatrixWorld();
    const canvas={getBoundingClientRect:()=>({width,height,left:0,top:0})};
    const works=[room.face,room.ring,room.stand.clone().add(V(0,.195,0))];
    for(const [i,p] of works.entries()){
      const q=p.clone().project(cam);
      assert.ok(Math.abs(q.x)<.99&&Math.abs(q.y)<.98);
      const hit=sight(canvas,cam,null,width*(q.x+1)/2,height*(1-q.y)/2);
      assert.equal(hit.picked,i+1);
    }
  }
});

test('paths around both sides of the portrait use the right-hand opening to reach the rear wall',()=>{
  const spots=[...stations.map(s=>s.eye),closest(V(-.45,1.55,-7.7)),closest(room.stand.clone())];
  assert.equal(inset(room.stand.x,room.stand.z),false);
  assert.equal(inset(0,-4.25),false);
  assert.equal(inset(5.2,-4.25),true);
  for(const a of spots){
    assert.ok(inset(a.x,a.z));
    for(const b of spots){
      const path=route(a,b);
      assert.ok(path.length>=2);
      assert.equal(path.at(-1),b);
      for(let j=1;j<path.length;j++){
        const n=Math.ceil(path[j-1].distanceTo(path[j])/.015);
        for(let i=0;i<n;i++){
          const p=V().lerpVectors(path[j-1],path[j],i/n);
          assert.ok(inset(p.x,p.z));
        }
      }
    }
  }
});

test('each of the six reliefs maps back to the same 32 contributions',()=>{
  for(let i=0;i<6;i++){
    for(let j=0;j<32;j++){
      const x=-.395+(2.5-i)*.684+(1.5-(j%4))*.141;
      const y=1.594+(3.5-Math.floor(j/4))*.176;
      assert.deepEqual(reverseHit(V(x,y,room.wallBack)),{picked:5,voice:i,owner:j});
    }
  }
});

test('every alternative viewpoint contains six complete WebP faces',async()=>{
  for(let i=0;i<stations.length;i++){
    const view=await asset('views/'+i+'.cube');
    let offset=24;
    for(let j=0;j<6;j++){
      const size=view.readUInt32LE(j*4);
      assert.equal(view.toString('ascii',offset+8,offset+12),'WEBP');
      assert.equal(size,view.readUInt32LE(offset+4)+8);
      offset+=size;
    }
    assert.equal(offset,view.length);
  }
});

test('recordings contain only the two instrumental layers and exactly match the bank manifest',async()=>{
  const buf=await asset('ensemble.bank');
  let offset=4+buf.readUInt32LE(0);
  const items=JSON.parse(buf.toString('utf8',4,offset));
  assert.equal(items.length,38);
  for(const item of items){
    assert.ok(['strings','brass'].includes(item.layer));
    assert.ok(item.loopStart>=0&&item.loopEnd>item.loopStart);
    assert.ok(item.bytes>1000);
    offset+=item.bytes;
  }
  assert.equal(buf.length,offset);
});
