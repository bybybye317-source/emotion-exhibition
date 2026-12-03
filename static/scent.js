import {EMOTION_LABELS} from './scent-math.mjs?v=20261204-r33';
import {mountR33Hardware} from './r33-hardware-ui.mjs?v=20261204-r33-proportional-v2';

const $=id=>document.getElementById(id);
const hardware=mountR33Hardware($('r33-hardware'));
const previewSelect=$('artwork-preview');
let preview=previewSelect.value||'group';
let session=null,connected=false,sawConnection=false,disposed=false;
let previousCount=0,participantSignature='',lastParticipation=0;

function updateTarget(){
  if(disposed)return;
  const count=session?.participant_count||0;
  let source;
  if(preview!=='group'){
    source=`已选情绪 · ${EMOTION_LABELS[preview]} · 不写入观众记录`;
    hardware.setInput({scores:{[preview]:1},label:`情绪选择 · ${EMOTION_LABELS[preview]}`,available:true});
  }else{
    const inactive=count>0&&Date.now()-lastParticipation>=120_000;
    const available=Boolean(connected&&count&&!inactive);
    source=!connected?'数据连接暂不可用 · 可手动选择情绪':inactive?'两分钟无人新增 · 等待下一位':count?`群体情绪 · ${count} 位观众`:'等待观众 · 也可手动选择情绪';
    hardware.setInput({scores:available?session.group_scores:null,label:source,available});
  }
  $('scent-source').textContent=source;
  $('scent-panel').dataset.source=preview==='group'?'group':'preview';
  for(const button of document.querySelectorAll('[data-scent-preview]'))button.setAttribute('aria-pressed',String(button.dataset.scentPreview===preview));
}
function acceptState(event){
  const detail=event.detail;
  if(!detail?.state?.session)return;
  const nextConnected=Boolean(detail.connected);
  if(sawConnection&&connected&&!nextConnected)hardware.stop('网站数据连接中断');
  connected=nextConnected;if(connected)sawConnection=true;
  session=detail.state.session;
  const count=session.participant_count||0,participants=session.participants||[];
  const signature=participants.map(person=>person.id).join('|');
  if(signature!==participantSignature){
    participantSignature=signature;
    const latest=Math.max(...participants.map(person=>Date.parse(person.time)).filter(Number.isFinite),0);
    lastParticipation=latest>0?Math.min(Date.now(),latest):Date.now();
  }
  if(previousCount>0&&count===0)hardware.stop('本轮数据已清空');
  previousCount=count;updateTarget();
}
function acceptPreview(event){
  const value=event.detail?.value;
  if(value!=='group'&&!Object.hasOwn(EMOTION_LABELS,value))return;
  preview=value;updateTarget();
}
for(const button of document.querySelectorAll('[data-scent-preview]'))button.addEventListener('click',()=>{
  // Reuse the shared preview event so visual and music choices stay in sync.
  previewSelect.value=button.dataset.scentPreview;
  previewSelect.dispatchEvent(new Event('change',{bubbles:true}));
});
window.addEventListener('emotion:state',acceptState);
window.addEventListener('emotion:preview',acceptPreview);
window.addEventListener('pagehide',event=>{
  if(event.persisted)return;
  disposed=true;clearInterval(timer);
  window.removeEventListener('emotion:state',acceptState);
  window.removeEventListener('emotion:preview',acceptPreview);
});
// Only expire stale group data. Pump and mist timing is handled by the physical controller.
const timer=setInterval(updateTarget,1000);
window.dispatchEvent(new Event('emotion:state-request'));
updateTarget();
