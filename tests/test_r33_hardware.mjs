import test from 'node:test';
import assert from 'node:assert/strict';
import {timePlan,validateRun,validFrame,outputsOff,R33Serial} from '../static/r33-hardware.mjs';
import {CHANNELS,EMOTIONS,recipeForScores} from '../static/scent-math.mjs';
const frame=(overrides={})=>({type:'status',protocol:'r33-v2',id:0,last_id:0,phase:'idle',pump:0,wet:true,stable:true,reason:null,mist_continuous:false,mist_duration_ms:0,outputs:{pumps:Array(8).fill(0),mist:0},elapsed_ms:0,...overrides});

test('light default scales all ingredients uniformly without a gardenia-specific cap',()=>{
  for(const emotion of EMOTIONS){const recipe=recipeForScores({[emotion]:1});const result=timePlan(recipe,CHANNELS,3000,5000);assert.deepEqual(result.durations,Object.values(recipe.percentages).map(n=>n*30));assert.equal(result.actualTotalMs,3000);assert.equal(result.mistMs,5000);}
  assert.deepEqual(timePlan(recipeForScores({happiness:1}),CHANNELS).durations,[1650,600,0,0,0,0,450,300]);
  const longer=timePlan(recipeForScores({happiness:1}),CHANNELS,10000);
  assert.deepEqual(longer.durations,[5500,2000,0,0,0,0,1500,1000]);assert.equal(longer.actualTotalMs,10000);
  const equal={percentages:Object.fromEntries(CHANNELS.map((c,i)=>[c.key,i===0||i===7?50:0]))};
  assert.deepEqual(timePlan(equal,CHANNELS).durations,[1500,0,0,0,0,0,0,1500]);
});
test('small mixed-emotion pulses are skipped without increasing any other ingredient',()=>{
  const mixed=timePlan(recipeForScores(Object.fromEntries(EMOTIONS.map(e=>[e,1]))),CHANNELS);
  assert.deepEqual(mixed.durations,[420,120,240,240,870,570,450,0]);assert.equal(mixed.actualTotalMs,2910);assert.deepEqual(mixed.skipped,[7]);
  const recipe=(a,b)=>({percentages:Object.fromEntries(CHANNELS.map((c,i)=>[c.key,i===0?a:i===1?b:0]))});
  assert.deepEqual(timePlan(recipe(90.1,9.9),CHANNELS,1000).durations,[901,0,0,0,0,0,0,0]);
  assert.deepEqual(timePlan(recipe(90,10),CHANNELS,1000).durations,[900,100,0,0,0,0,0,0]);
  assert.throws(()=>timePlan(null,CHANNELS));assert.throws(()=>timePlan({percentages:Object.fromEntries(CHANNELS.map(c=>[c.key,1]))},CHANNELS));
  for(const total of [0,10001,Infinity,NaN,1500.5])assert.throws(()=>timePlan(recipe(90,10),CHANNELS,total));
});
test('mist can be off, 5 seconds through 24 hours, or explicitly continuous',()=>{
  for(const mist of [0,5000,30000,86400000,null])assert.equal(validateRun(Array(8).fill(100),mist).mistMs,mist);
  assert.equal(validateRun(Array(8).fill(0),null).mistMs,null);
  for(const bad of [-1,99,10001,NaN,Infinity,100.5])assert.throws(()=>validateRun([bad,...Array(7).fill(0)]));
  assert.throws(()=>validateRun(Array(8).fill(0)));assert.throws(()=>validateRun(Array(7).fill(100)));
  for(const mist of [-1,1,4999,86400001,NaN,Infinity,5000.5,'CONT'])assert.throws(()=>validateRun(Array(8).fill(100),mist));
});
test('only protocol frames with all eight output values are accepted',()=>{
  assert.ok(validFrame(frame()));assert.ok(outputsOff(frame()));
  for(const bad of [null,{},frame({protocol:'old'}),frame({outputs:{pumps:[0],mist:0}}),frame({wet:1}),frame({last_id:-1})])assert.ok(!validFrame(bad));
  assert.ok(!outputsOff(frame({outputs:{pumps:[1,...Array(7).fill(0)],mist:0}})));
});

function fakeDevice({initial=frame(),accept=true}={}){
  let controller,current=initial,silent=false;const commands=[];const encoder=new TextEncoder();
  const emit=value=>{current=value;controller.enqueue(encoder.encode(JSON.stringify(value)+'\n'));};
  const port={opened:false,closed:false,
    async open(){this.opened=true;this.readable=new ReadableStream({start(c){controller=c;}});this.writable=new WritableStream({write(bytes){const cmd=new TextDecoder().decode(bytes).trim();commands.push(cmd);if(silent)return;
      if(cmd==='HELLO')emit({...current,type:'hello'});
      if(cmd==='STATUS')emit({...current,type:'status'});
      if(cmd==='STOP')emit({...current,type:'status',phase:'idle',pump:0,reason:'stop',outputs:{pumps:Array(8).fill(0),mist:0}});
      if(cmd.startsWith('RUN ')){const id=Number(cmd.split(' ')[1]);emit({...current,id,last_id:accept?id:current.last_id,type:accept?'start':'error',phase:accept?'pump':'idle',reason:accept?null:'dry'});}
    }});},async close(){this.closed=true;}};
  return {port,commands,emit,mute(){silent=true;},serial:{async requestPort(){return port;}}};
}
test('connecting to an already busy device sends STOP and never sends RUN or replays work',async()=>{
  const mock=fakeDevice({initial:frame({id:40,last_id:40,phase:'pump',pump:2,outputs:{pumps:[0,1,0,0,0,0,0,0],mist:0}})});const device=new R33Serial({serial:mock.serial});
  await device.connect();assert.equal(device.state.ready,true);assert.ok(outputsOff(device.state.frame));assert.deepEqual(mock.commands,['HELLO','STOP']);
  await device.disconnect();assert.equal(mock.port.closed,true);assert.ok(!mock.commands.some(x=>x.startsWith('RUN')));
});
test('RUN needs acknowledgement, uses monotonic IDs and rejects concurrent execution',async()=>{
  const mock=fakeDevice({initial:frame({last_id:1000})});const device=new R33Serial({serial:mock.serial,now:()=>500});await device.connect();
  const durations=[100,...Array(7).fill(0)];const pending=device.run(durations);await assert.rejects(device.run(durations),/上一轮/);const id=await pending;
  assert.equal(id,1001);assert.equal(device.state.busy,true);assert.match(mock.commands.find(x=>x.startsWith('RUN')),/^RUN 1001 100 0 0 0 0 0 0 0 0$/);
  durations[0]=9999;assert.equal(device.state.run.durations[0],100);await device.stop();assert.equal(device.state.busy,false);
  const second=await device.run([100,...Array(7).fill(0)]);assert.equal(second,1002);await device.disconnect();
});
test('dry or unstable levels never send RUN; a firmware rejection sends STOP',async()=>{
  for(const water of [{wet:false,stable:false},{wet:true,stable:false}]){const mock=fakeDevice({initial:frame(water)});const device=new R33Serial({serial:mock.serial});await device.connect();await assert.rejects(device.run(Array(8).fill(100)),/稳定有水/);assert.ok(!mock.commands.some(x=>x.startsWith('RUN')));await device.disconnect();}
  const mock=fakeDevice({accept:false});const device=new R33Serial({serial:mock.serial});await device.connect();await assert.rejects(device.run(Array(8).fill(100)),/拒绝/);assert.equal(mock.commands.filter(x=>x==='STOP').length,2);assert.equal(device.state.busy,false);await device.disconnect();
});
test('status alone cannot turn a pending unacknowledged request into accepted operation',()=>{
  const device=new R33Serial({serial:{}});device.activeId=12;device.state.pending=true;device.receive(frame({id:12,last_id:12}));assert.equal(device.state.pending,true);assert.equal(device.state.busy,false);
  device.receive(frame({type:'start',id:12,last_id:12}));assert.equal(device.state.pending,false);assert.equal(device.state.busy,true);
  device.receive(frame({type:'done',id:12,last_id:12,elapsed_ms:5000}));assert.equal(device.state.busy,false);
});
test('stalled browser heartbeat disconnects rather than catching up or replaying commands',async()=>{
  let now=1000;const mock=fakeDevice();const device=new R33Serial({serial:mock.serial,now:()=>now});await device.connect();now+=1300;device.tick();
  await new Promise(resolve=>setTimeout(resolve,10));assert.equal(device.state.connected,false);assert.equal(mock.commands.filter(x=>x==='STOP').length,2);assert.ok(!mock.commands.some(x=>x.startsWith('RUN')));
});
test('matching idle status recovers a lost DONE event without accepting an unacknowledged RUN',()=>{
  const device=new R33Serial({serial:{}});device.activeId=12;device.state.busy=true;device.state.pending=false;
  device.receive(frame({id:11,last_id:11}));assert.equal(device.state.busy,true);
  device.receive(frame({id:12,last_id:12,elapsed_ms:5000}));assert.equal(device.state.busy,false);assert.equal(device.activeId,null);
});
test('RUN timeout followed by unacknowledged STOP closes the port and stops heartbeat',async()=>{
  const mock=fakeDevice();const device=new R33Serial({serial:mock.serial});await device.connect();mock.mute();
  const originalWait=device.waitFor.bind(device);device.waitFor=predicate=>originalWait(predicate,15);
  await assert.rejects(device.run([100,...Array(7).fill(0)]),/超时/);
  assert.equal(device.state.connected,false);assert.equal(device.state.ready,false);assert.equal(mock.port.closed,true);
  const count=mock.commands.length;device.tick();assert.equal(mock.commands.length,count);assert.equal(mock.commands.filter(command=>command.startsWith('RUN')).length,1);
});
test('a permanently blocked serial write is bounded and cannot leave heartbeat running',async()=>{
  const mock=fakeDevice();const device=new R33Serial({serial:mock.serial,writeTimeoutMs:10});await device.connect();
  const realWriter=device.writer;device.writer={write(){return new Promise(()=>{});},releaseLock(){realWriter.releaseLock();}};
  const originalWait=device.waitFor.bind(device);device.waitFor=predicate=>originalWait(predicate,15);
  await assert.rejects(device.run([100,...Array(7).fill(0)]),/发送超时/);
  assert.equal(device.state.connected,false);assert.equal(device.state.ready,false);assert.equal(mock.port.closed,true);
});
test('STOP cancels a RUN that is still queued before any bytes are sent',async()=>{
  const mock=fakeDevice();const device=new R33Serial({serial:mock.serial});await device.connect();
  const pending=device.run([100,...Array(7).fill(0)]);const stopped=device.stop();
  await assert.rejects(pending,/取消/);await stopped;
  assert.ok(!mock.commands.some(command=>command.startsWith('RUN')));await device.disconnect();
});

test('continuous mist has an explicit CONT token and remains stoppable',async()=>{
  const mock=fakeDevice();const device=new R33Serial({serial:mock.serial});await device.connect();
  await device.run(Array(8).fill(0),null,'持续雾化');
  assert.match(mock.commands.find(x=>x.startsWith('RUN')),/ 0 0 0 0 0 0 0 0 CONT$/);
  assert.equal(device.state.run.mistMs,null);await device.stop();assert.equal(device.state.busy,false);await device.disconnect();
});
test('v2 rejects old firmware and inconsistent continuous status',()=>{
  assert.equal(validFrame(frame({protocol:'r33-v1'})),false);
  assert.equal(validFrame(frame({mist_continuous:true,mist_duration_ms:null})),true);
  assert.equal(validFrame(frame({mist_continuous:true,mist_duration_ms:5000})),false);
  assert.equal(validFrame(frame({mist_continuous:false,mist_duration_ms:null})),false);
});
