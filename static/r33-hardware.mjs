// Physical R3.3 controller. Percentages here mean pump ON time, never measured volume.
export const PROTOCOL = 'r33-v2';
export const LIMITS = Object.freeze({minPulseMs:100,maxPumpMs:10000,maxTotalMs:80000,minMistMs:5000,maxMistMs:86400000});

export function validateRun(durations, mistMs = 0) {
  if (!Array.isArray(durations) || durations.length !== 8 || durations.some(ms => !Number.isInteger(ms) || (ms !== 0 && (ms < LIMITS.minPulseMs || ms > LIMITS.maxPumpMs)))) throw new Error('每台泵只能关闭或运行 0.1–10 秒。');
  if (durations.reduce((a,b)=>a+b,0) > LIMITS.maxTotalMs) throw new Error('八台泵合计不能超过 80 秒。');
  if (mistMs !== null && (!Number.isInteger(mistMs) || (mistMs !== 0 && (mistMs < LIMITS.minMistMs || mistMs > LIMITS.maxMistMs)))) throw new Error('雾化可关闭、定时 5 秒至 24 小时，或持续到手动停止。');
  if (!durations.some(Boolean) && mistMs === 0) throw new Error('本次没有要运行的泵或雾化片。');
  return {durations:[...durations],mistMs};
}

export function timePlan(recipe, channels, totalMs = 3000, mistMs = 0) {
  if (!Number.isInteger(totalMs) || totalMs < 1000 || totalMs > 10000) throw new Error('调配总泵送时间须为 1–10 秒。');
  const ratios = channels.map(({key})=>recipe?.percentages?.[key]);
  if (ratios.length !== 8 || ratios.some(value=>!Number.isFinite(value) || value < 0) || Math.abs(ratios.reduce((a,b)=>a+b,0)-100)>0.000001) throw new Error('需要八种香气比例合计为 100% 的有效配方。');
  const exact = ratios.map(value=>value*totalMs/100);
  const durations = exact.map(Math.floor);
  const remainder = totalMs-durations.reduce((a,b)=>a+b,0);
  const order = exact.map((value,index)=>({index,fraction:value-durations[index]})).sort((a,b)=>b.fraction-a.fraction || a.index-b.index);
  for(let i=0;i<remainder;i++) durations[order[i].index]++;
  const skipped=[],capped=[];
  durations.forEach((ms,index)=>{
    if(channels[index].key==='gardenia' && ms>300){durations[index]=300;capped.push(index);}
    if(ratios[index]>0 && durations[index]<LIMITS.minPulseMs){durations[index]=0;skipped.push(index);}
  });
  const actualTotalMs=durations.reduce((sum,ms)=>sum+ms,0);
  return {...validateRun(durations,mistMs),ratios:[...ratios],code:recipe.code || '',totalMs,actualTotalMs,skipped,capped};
}

export function validFrame(frame) {
  return frame && frame.protocol===PROTOCOL && typeof frame.type==='string' && ['idle','pump','settling','mist'].includes(frame.phase)
    && Number.isInteger(frame.id) && frame.id>=0 && Number.isInteger(frame.last_id) && frame.last_id>=0
    && typeof frame.wet==='boolean' && typeof frame.stable==='boolean' && Number.isInteger(frame.pump) && frame.pump>=0 && frame.pump<=8
    && typeof frame.mist_continuous==='boolean' && (frame.mist_continuous ? frame.mist_duration_ms===null : Number.isInteger(frame.mist_duration_ms) && (frame.mist_duration_ms===0 || (frame.mist_duration_ms>=LIMITS.minMistMs && frame.mist_duration_ms<=LIMITS.maxMistMs)))
    && Number.isFinite(frame.elapsed_ms) && frame.elapsed_ms>=0 && Array.isArray(frame.outputs?.pumps) && frame.outputs.pumps.length===8
    && frame.outputs.pumps.every(value=>value===0 || value===1) && (frame.outputs.mist===0 || frame.outputs.mist===1);
}
export const outputsOff = frame => validFrame(frame) && frame.outputs.mist===0 && frame.outputs.pumps.every(value=>value===0);
function bounded(promise,ms,message){
  let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(new Error(message)),ms);})]).finally(()=>clearTimeout(timer));
}

export class R33Serial {
  constructor({serial=globalThis.navigator?.serial,onChange=()=>{},now=()=>Date.now(),writeTimeoutMs=600}={}) {
    this.serial=serial;this.onChange=onChange;this.now=now;this.port=null;this.writer=null;this.reader=null;
    this.state={connected:false,ready:false,busy:false,pending:false,frame:null,message:'未连接主板',run:null};
    this.waiters=new Set();this.queue=Promise.resolve();this.closing=false;this.activeId=null;this.sequence=0;
    this.generation=0;this.writeTimeoutMs=writeTimeoutMs;
  }
  snapshot(){return structuredClone(this.state);}
  emit(){this.onChange(this.snapshot());}
  waitFor(predicate,timeout=2000){
    let waiter;
    const promise=new Promise((resolve,reject)=>{waiter={predicate,resolve,reject,timer:setTimeout(()=>{this.waiters.delete(waiter);reject(new Error('主板响应超时；不会重发运行指令。'));},timeout)};this.waiters.add(waiter);});
    // A command write can fail before callers await this; preattach rejection handling.
    promise.catch(()=>{});return promise;
  }
  receive(frame){
    if(!validFrame(frame)) return;
    this.lastReply=this.now();this.state.frame=frame;
    if(this.state.ready && frame.type==='hello' && frame.last_id<this.sequence){void this.disconnect('主板已重启，请重新连接。');return;}
    if(frame.type==='start' && frame.id===this.activeId){this.state.pending=false;this.state.busy=true;}
    if((frame.type==='done'||frame.type==='abort') && frame.id===this.activeId){this.state.pending=false;this.state.busy=false;this.activeId=null;}
    // Status is the authoritative recovery path when a final event was lost to serial backpressure.
    // It can finish an acknowledged run, but cannot accept a pending command in place of START.
    if(frame.type==='status' && this.state.busy && !this.state.pending && frame.last_id===this.activeId && frame.id===this.activeId && frame.phase==='idle' && outputsOff(frame)){this.state.busy=false;this.activeId=null;}
    if(frame.type==='error' && frame.id===this.activeId){this.state.pending=false;this.state.busy=false;this.activeId=null;this.state.message=`主板拒绝：${frame.reason || '未知原因'}`;}
    for(const waiter of [...this.waiters]) if(waiter.predicate(frame)){clearTimeout(waiter.timer);this.waiters.delete(waiter);waiter.resolve(frame);}
    this.emit();
  }
  send(command){
    const generation=this.generation;
    const operation=this.queue.then(()=>{
      if(!this.writer)throw new Error('串口未连接。');
      if(command!=='STOP' && (generation!==this.generation || this.closing)){
        if(command==='HB'||command==='STATUS')return;
        throw new Error('已取消排队的串口指令。');
      }
      return bounded(this.writer.write(new TextEncoder().encode(command+'\n')),this.writeTimeoutMs,'串口发送超时，停止本次操作。');
    });
    this.queue=operation.catch(()=>{});return operation;
  }
  async readLoop(reader=this.reader,port=this.port){
    const decoder=new TextDecoder();let buffer='';
    try{
      while(reader){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});if(buffer.length>16384)throw new Error('串口数据格式异常');
        let newline;while((newline=buffer.indexOf('\n'))>=0){const line=buffer.slice(0,newline).trim();buffer=buffer.slice(newline+1);try{this.receive(JSON.parse(line));}catch{/* ESP boot text is not a protocol frame. */}}
      }
    }catch(error){if(!this.closing)this.state.message=error.message;}
    finally{if(!this.closing && this.port===port)void this.disconnect('USB 连接中断，主板将自动停止。');}
  }
  async connect(){
    if(this.port)throw new Error('请先断开现有主板。');
    if(!this.serial)throw new Error('请用电脑 Chrome 打开 HTTPS 网站或 localhost，再连接 USB。');
    this.state.message='请选择 ESP32 的 USB 串口';this.emit();
    try{
      this.port=await this.serial.requestPort();await this.port.open({baudRate:115200});
      this.writer=this.port.writable.getWriter();this.reader=this.port.readable.getReader();this.closing=false;this.readTask=this.readLoop();
      this.state.connected=true;this.state.message='正在核对 R3.3 固件并停止所有输出';this.emit();
      const hello=this.waitFor(frame=>frame.type==='hello',4500);
      await this.send('HELLO');const retry=setInterval(()=>{void this.send('HELLO').catch(()=>{});},400);
      try{await hello;}finally{clearInterval(retry);}
      const stopped=this.waitFor(frame=>frame.reason==='stop' && outputsOff(frame));await this.send('STOP');await stopped;
      this.sequence=this.state.frame.last_id;this.state.ready=true;this.state.message='主板已连接；所有输出关闭';this.lastTick=this.now();this.lastReply=this.now();this.pollAt=0;
      this.timer=setInterval(()=>this.tick(),250);this.emit();
    }catch(error){await this.disconnect(`连接失败：${error.message}`);throw error;}
  }
  tick(){
    const now=this.now();if(!this.state.ready||this.closing)return;
    if(now<this.lastTick || now-this.lastTick>1250 || now-this.lastReply>1750){void this.disconnect('网页或串口计时中断，已停止；重新连接后不会续跑。');return;}
    this.lastTick=now;void this.send('HB').catch(()=>this.disconnect('心跳发送失败'));
    if(now-this.pollAt>=500){this.pollAt=now;void this.send('STATUS').catch(()=>this.disconnect('状态读取失败'));}
  }
  async run(durations,mistMs=0,label='单次运行'){
    const plan=validateRun(durations,mistMs);
    if(!this.state.ready||this.closing)throw new Error('请先连接主板。');
    if(this.state.busy||this.state.pending||this.state.frame?.phase!=='idle')throw new Error('上一轮还没结束，请等待或立即停止。');
    if(!this.state.frame.wet||!this.state.frame.stable)throw new Error('主板尚未检测到稳定有水，不能启动。');
    const id=Math.max((this.now()%2147483647),this.sequence+1,this.state.frame.last_id+1);
    if(!Number.isSafeInteger(id)||id>2147483647)throw new Error('指令编号已用尽，请重启主板后重新连接。');
    this.sequence=id;this.activeId=id;this.state.pending=true;this.state.run={id,label,...plan};this.state.message='等待主板确认本次指令';this.emit();
    const ack=this.waitFor(frame=>frame.id===id && (frame.type==='start'||frame.type==='error'));
    try{await this.send(`RUN ${id} ${plan.durations.join(' ')} ${mistMs === null ? 'CONT' : mistMs}`);const frame=await ack;if(frame.type==='error')throw new Error(`主板拒绝运行：${frame.reason}`);this.state.message='主板已接受；按下方实际回报运行';this.emit();return id;}
    catch(error){try{await this.stop();}catch{await this.disconnect('运行确认失败且未收到停机确认，已断开并停止心跳。');}throw error;}
  }
  async stop(){
    if(!this.writer)return;
    this.generation++;
    const stopped=this.waitFor(frame=>frame.reason==='stop'&&outputsOff(frame),1200);
    await this.send('STOP');await stopped;this.activeId=null;this.state.busy=false;this.state.pending=false;this.state.message='主板已确认所有输出关闭';this.emit();
  }
  async disconnect(message='已断开，重新连接不会续跑'){
    if(this.closing)return;this.closing=true;this.generation++;clearInterval(this.timer);this.state.ready=false;
    // STOP is best effort on cable loss; firmware independently enforces the heartbeat deadline.
    if(this.writer){try{await this.stop();}catch{}}
    for(const waiter of this.waiters){clearTimeout(waiter.timer);waiter.reject(new Error('串口已断开'));}this.waiters.clear();
    try{await bounded(this.reader?.cancel(),400,'取消读取超时');await bounded(this.readTask,400,'读取结束超时');}catch{}try{this.reader?.releaseLock();}catch{}this.reader=null;
    try{this.writer?.releaseLock();}catch{}this.writer=null;try{await bounded(this.port?.close(),400,'串口关闭超时');}catch{}this.port=null;
    this.queue=Promise.resolve();this.activeId=null;this.state={...this.state,connected:false,ready:false,busy:false,pending:false,frame:null,message};this.closing=false;this.emit();
  }
}
