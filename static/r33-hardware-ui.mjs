import {CHANNELS,recipeForScores} from './scent-math.mjs?v=20261204-r33';
import {R33Serial,timePlan} from './r33-hardware.mjs?v=20261204-r33-live-v2';

export function mountR33Hardware(root){
  if(!root)return {setInput(){},stop(){}};
  root.innerHTML=`<div class="r33-heading"><div><p class="scent-eyebrow">R3.3 / USB 实物控制</p><h3>让桌上的装置调配一次</h3></div><span class="r33-badge" data-r33="connection">未连接</span></div>
    <p>用已有的 Type-C 数据线把 ESP32 接到这台电脑，保留泵的独立电源。电脑 Chrome 可连接；手机页面只能看配方。</p>
    <div class="r33-actions"><button type="button" class="button primary" data-r33="connect">连接 ESP32</button><button type="button" class="button subtle" data-r33="disconnect" disabled>断开 USB</button><button type="button" class="button r33-stop" data-r33="stop" disabled>立即停泵和雾化</button></div>
    <p class="r33-status" data-r33="status" role="status" aria-live="polite">未连接主板。连接本身不会开泵。</p>
    <p data-r33="telemetry">水位、泵号和雾化状态将在连接后显示。</p>
    <details open><summary>八个瓶子怎么放 · 按泵号，不按绕圈位置</summary><div class="r33-table-wrap"><table><thead><tr><th>泵 / 瓶</th><th>放入的香气</th><th>配方参考占比</th><th>本次运行</th></tr></thead><tbody data-r33="bottles"></tbody></table></div><p>1 号泵只吸 1 号瓶，依次到 8 号。各泵以“本次运行”的秒数为准；参考占比用于计算初始时间，栀子花限时或短脉冲跳过后，实际占比会变化。</p></details>
    <label class="r33-check"><input type="checkbox" data-r33="mapping">我已按上表放好八个瓶子，管路有接液空间。</label>
    <p data-r33="source">等待网站情绪数据；也可点上方情绪预览。</p>
    <div class="r33-fields"><label>参考总泵时（秒）<input data-r33="seconds" type="number" min="1" max="10" step="1" value="3"></label><label>雾化时间<select data-r33="mist-choice"><option value="0">本次不雾化</option><option value="5" selected>5 秒</option><option value="10">10 秒</option><option value="30">30 秒</option><option value="60">1 分钟</option><option value="180">3 分钟</option><option value="300">5 分钟</option><option value="600">10 分钟</option><option value="CONT">永久（直到手动停止）</option><option value="custom">自己填写秒数</option></select></label><label data-r33="custom-mist-field" hidden>自定雾化时间（秒）<input data-r33="mist-seconds" type="number" min="5" max="86400" step="1" value="30"><span class="r33-small">5–86400 秒（最长 24 小时）</span></label></div>
    <p data-r33="plan-note" class="r33-small" role="status">选择情绪后显示实际泵送总时长。</p>
    <label class="r33-check"><input type="checkbox" data-r33="wick">需要雾化时：杯内用液适用于这块棉芯雾化片，棉芯已吸透并贴好，顶盖已扣上。</label>
    <div class="r33-actions"><button type="button" class="button primary" data-r33="blend" disabled>按当前情绪调配一次</button><button type="button" class="button subtle" data-r33="mist" disabled>按所选时长雾化</button></div>
    <p class="r33-small">默认参考总泵时为 3 秒，常见配方有 3–4 台泵参与，平均约 0.75–1 秒。栀子花最多 0.3 秒；不足 0.1 秒的分配会跳过，减少的时间不补给其他泵。各泵依次运行，不会自动重复调配。</p>
    <p class="r33-small">“永久”会持续雾化到你点停止。控制页须保持在前台；缺水、断连或离开页面仍会停止。实物状态看这里的主板回报。</p>
    <details><summary>清水排管 / 检查泵（会真实出液）</summary><p>八台依次各转 10 秒，共 80 秒。只用于清水检查；预留八个瓶子的全部接液空间。</p><label class="r33-check"><input type="checkbox" data-r33="water">当前用清水，出液管已对准接液容器，已留足空间。</label><div class="r33-actions"><label>单泵号 <select data-r33="pump">${CHANNELS.map((_,i)=>`<option value="${i+1}">${i+1} 号</option>`).join('')}</select></label><button type="button" class="button subtle" data-r33="single" disabled>这台泵 10 秒</button><button type="button" class="button subtle" data-r33="all" disabled>八台各 10 秒</button></div></details>
    <pre class="r33-run" data-r33="run">尚未发送运行指令。</pre><p class="r33-error" data-r33="error" role="alert" hidden></p>`;
  const $=name=>root.querySelector(`[data-r33="${name}"]`);
  let input={scores:null,label:'等待网站情绪数据',available:false};let locked=null;let frameState=null;let operation=false;
  const serial=new R33Serial({onChange:state=>{frameState=state;render();}});
  const tableRows=CHANNELS.map((channel,i)=>{const row=document.createElement('tr');for(const text of [`${i+1} 号`,channel.label,'—','—']){const cell=document.createElement('td');cell.textContent=text;row.append(cell);}$('bottles').append(row);return row;});
  const showError=error=>{$('error').textContent=error?.message||String(error);$('error').hidden=false;};
  function selectedMist(){
    const choice=$('mist-choice').value;
    if(choice==='CONT')return null;
    if(choice==='0')return 0;
    const seconds=Number(choice==='custom'?$('mist-seconds').value:choice);
    if(!Number.isInteger(seconds)||seconds<5||seconds>86400)throw new Error('雾化时间请填 5–86400 的整数秒数，或选择永久。');
    return seconds*1000;
  }
  function mistDescription(ms){return ms===null?'持续雾化（点停止结束）':ms===0?'不雾化':`雾化 ${(ms/1000).toFixed(0)} 秒`;}
  function plan(){return timePlan(recipeForScores(input.scores),CHANNELS,Number($('seconds').value)*1000,selectedMist());}
  function render(){
    const state=frameState||serial.snapshot(),frame=state.frame;const busy=state.busy||state.pending;
    $('connection').textContent=state.ready?'USB 已连接':state.connected?'正在连接':'未连接';$('status').textContent=state.message;
    $('connect').disabled=state.connected||operation;$('disconnect').disabled=!state.connected||operation;$('stop').disabled=!state.connected;
    const phases={idle:'全部停止',pump:`${frame?.pump} 号泵运行`,settling:'等候液体稳定',mist:frame?.mist_continuous?'持续雾化（点停止结束）':`雾化输出开启${Number.isFinite(frame?.mist_duration_ms)?`（定时 ${frame.mist_duration_ms/1000} 秒）`:''}`};
    $('telemetry').textContent=frame?`主板回报：${phases[frame.phase]} · 水位${frame.wet?(frame.stable?'稳定有水':'有水，正在稳定'):'低'} · 本轮已过 ${(frame.elapsed_ms/1000).toFixed(1)} 秒${frame.reason?' · '+frame.reason:''}。这表示电控输出，不能确认液体流量或实际出雾。`:'水位、泵号和雾化状态将在连接后显示。';
    let current=null,planError=null,mistMs=0,mistError=null;
    try{mistMs=selectedMist();}catch(error){mistError=error;}
    try{current=plan();}catch(error){planError=error;}
    const shown=busy&&locked?locked:current;
    tableRows.forEach((row,i)=>{row.cells[2].textContent=shown?`${shown.ratios[i]}%`:'—';row.cells[3].textContent=shown?`${(shown.durations[i]/1000).toFixed(2)} 秒`:'—';});
    $('source').textContent=(busy&&locked?`本轮已锁定：${locked.source}`:`当前输入：${input.label}`);
    $('custom-mist-field').hidden=$('mist-choice').value!=='custom';
    if(shown){
      const notes=[`实际累计泵时 ${(shown.actualTotalMs/1000).toFixed(2)} 秒；${mistDescription(shown.mistMs)}。`];
      if(shown.capped?.length)notes.push(`已限时：${shown.capped.map(i=>`${i+1} 号${CHANNELS[i].label}`).join('、')}。`);
      if(shown.skipped?.length)notes.push(`不足 0.1 秒，已跳过：${shown.skipped.map(i=>`${i+1} 号${CHANNELS[i].label}`).join('、')}。`);
      $('plan-note').textContent=notes.join(' ');
    }else $('plan-note').textContent=mistError?.message||(input.available?planError?.message:'选择情绪后显示实际泵送总时长。');
    const canStart=state.ready&&!busy&&!operation&&frame?.wet&&frame?.stable;
    $('blend').disabled=!canStart||!input.available||!current||!$('mapping').checked||(current.mistMs!==0&&!$('wick').checked);
    $('mist').disabled=!canStart||!$('wick').checked||!!mistError||mistMs===0;
    $('mist').textContent=mistMs===null?'持续雾化（点停止结束）':'按所选时长雾化';
    $('all').disabled=!canStart||!$('water').checked;$('single').disabled=!canStart||!$('water').checked;
    for(const name of ['seconds','mist-choice','mist-seconds','mapping','wick','water','pump'])$(name).disabled=busy;
    if(state.run)$('run').textContent=`最近指令 ${state.run.id}：${state.run.label}\n${state.run.durations.map((ms,i)=>`${i+1}号 ${(ms/1000).toFixed(2)}秒`).join(' · ')}\n${mistDescription(state.run.mistMs)}；${state.pending?'等待主板确认':state.busy?'本轮正在运行':'本轮已停止或结束'}。`;
  }
  async function action(fn){if(operation)return;operation=true;$('error').hidden=true;render();try{await fn();}catch(error){showError(error);}finally{operation=false;render();}}
  $('connect').addEventListener('click',()=>action(()=>serial.connect()));
  $('disconnect').addEventListener('click',()=>action(()=>serial.disconnect()));
  $('stop').addEventListener('click',()=>{void serial.stop().catch(error=>{showError(error);return serial.disconnect('未收到停机确认，已断开；主板心跳保护将关闭输出。');});});
  $('blend').addEventListener('click',()=>action(async()=>{
    if(!$('mapping').checked||!input.available)throw new Error('请先核对瓶号并选择有效情绪。');
    const next=plan();if(next.mistMs!==0&&!$('wick').checked)throw new Error('先确认适用液体、湿棉芯和顶盖，或选择本次不雾化。');
    locked={...next,source:input.label};await serial.run(next.durations,next.mistMs,`${input.label} · 时间配比`);
  }));
  $('mist').addEventListener('click',()=>action(()=>{
    if(!$('wick').checked)throw new Error('请先确认湿棉芯和用液。');
    const ms=selectedMist();if(ms===0)throw new Error('请选择至少 5 秒或永久雾化。');
    locked=null;return serial.run(Array(8).fill(0),ms,`单独${mistDescription(ms)}`);
  }));
  for(const mode of ['all','single'])$(mode).addEventListener('click',()=>action(()=>{if(!$('water').checked)throw new Error('请先确认清水和接液空间。');locked=null;const pump=Number($('pump').value);return serial.run(CHANNELS.map((_,i)=>mode==='all'||i===pump-1?10000:0),0,mode==='all'?'八泵清水检查':'单泵清水检查');}));
  root.addEventListener('change',render);root.addEventListener('input',render);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)void serial.disconnect('页面离开前台，已停止并断开；返回后请重新连接。');});
  window.addEventListener('pagehide',()=>{void serial.disconnect('页面已关闭，已请求停机。');});
  globalThis.navigator?.serial?.addEventListener('disconnect',()=>{void serial.disconnect('USB 线已拔出，主板心跳保护会停止所有输出。');});
  render();return {setInput(next){input={...next,scores:next.scores?{...next.scores}:null};render();},stop(reason){if(serial.state.connected)void serial.stop().catch(()=>serial.disconnect(reason));}};
}
