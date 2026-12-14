import {EmotionMusicEngine} from '../static/music-engine.mjs?v=white-room-1';
import {musicParameters,MUSIC_LAYERS} from '../static/music-math.mjs?v=20261027-emotions';
import {CHANNELS,EMOTIONS,recipeForScores} from '../static/scent-math.mjs';
import {clamp,file,room,uniforms as U,V} from './common.mjs';

// The installed score is a local mix. No live portraits, room state or camera feed.
const base=[.256,.302,.136,.102,.021,.065,.047,.071];
const gestures=[
  [62,69,'halo','violin',.23],[50,57,'halo','horn',.19],
  [62,64,'pulse',null,.218],[38,45,'pulse',null,.31],
  [78,81,'spark',null,.176],[38,50,'taiko',null,.328],
];

// 38 short, individually loopable VSCO 2 CE samples. Let the synthesizer play
// immediately while the recorded voices are fetched in a single request.
async function readBank(ctx,bank){
  const res=await fetch(file('ensemble.bank'));
  if(!res.ok)return;
  const buffer=await res.arrayBuffer();
  const bytes=new DataView(buffer).getUint32(0,true);
  let offset=4+bytes;
  const slices=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,bytes))).map(meta=>{
    const start=offset;offset+=meta.bytes;
    return {meta,start,end:offset};
  });
  if(offset!==buffer.byteLength)return;
  let next=0;
  const worker=async()=>{
    while(next<slices.length){
      const {meta,start,end}=slices[next++];
      try{
        const audio=await ctx.decodeAudioData(buffer.slice(start,end));
        if(audio.duration+.005>=meta.loopEnd)bank.samples.push({...meta,buffer:audio});
      }catch{/* Individual unsupported recordings leave the synth voices available. */}
    }
  };
  await Promise.all([worker(),worker(),worker()]);
}
async function samples(ctx){
  const bank={samples:[],license:'CC0-1.0',library:'VSCO 2 CE'};
  readBank(ctx,bank).catch(()=>{});
  return bank;
}

const towards=V(),right=V(),forward=V();
export class Sound {
  constructor(){
    this.engine=new EmotionMusicEngine({sampleLoader:samples});
    this.engine.setVolume(.39);
    this.enabled=false;this.muted=false;this.busy=false;
    this.lastMix=-2;this.lastCue=-3;this.time=0;
    this.mix();
  }
  mix(slot=-1){
    const weights=Object.fromEntries(EMOTIONS.map((id,i)=>[id,slot<0?base[i]:.67*base[i]+(slot===i?.33:0)]));
    const {percentages}=recipeForScores(weights);
    CHANNELS.forEach((c,i)=>U.mix8.value[i]=percentages[c.key]*.01);
    this.engine.setTarget(musicParameters(weights,{diversity:slot<0?.37:.31}));
  }
  async wake(){
    if(this.muted||this.busy||document.hidden)return;
    if(this.enabled&&this.engine.getStatus().playing)return;
    this.busy=true;
    try{
      const status=await this.engine.start();
      this.enabled=status.playing;
      if(this.enabled&&!this.muted){
        if(document.hidden){this.quiet();return;}
        this.accent(this.pending??4);
        this.pending=undefined;
      }
    }catch{this.enabled=false;}
    finally{this.busy=false;}
  }
  quiet(){
    this.enabled=false;this.busy=false;this.pending=undefined;
    this.engine.pause().catch(()=>{});
  }
  toggle(){
    this.muted=!this.muted;
    if(this.muted)this.quiet();else this.wake();
  }
  accent(i){
    if(this.muted)return;
    if(!this.enabled){this.pending=i;return;}
    const now=performance.now()/1000;
    if(now-this.lastCue<.142)return;
    this.lastCue=now;
    const [lo,hi,kind,instrument,velocity]=gestures[i];
    const event={layer:MUSIC_LAYERS[i],midi:lo,kind,instrument,duration:i===5?.56:1.61,velocity,pan:-.08,shade:.51};
    if(this.engine.playAccent(event)){
      this.engine.playAccent({...event,midi:hi,velocity:.71*velocity,pan:.12},i===4?.254:.47);
    }else{
      this.engine.playAccent({layer:'melody',midi:74,kind:'spark',duration:1.43,velocity:.14});
    }
  }
  listen(canvas){
    const unlock=()=>this.wake();
    canvas.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button===0)unlock();});
    canvas.addEventListener('pointerup',unlock);
    window.addEventListener('keydown',e=>{
      if(e.repeat||e.ctrlKey||e.altKey||e.metaKey)return;
      if(e.code==='KeyM'){e.preventDefault();this.toggle();}
      else if(/^(Arrow|Digit[1-4]|Key[WASDQE])/.test(e.code))unlock();
    });
    // A short two-finger tap is the touch equivalent of M. A pinch never toggles it.
    let pair=null;
    canvas.addEventListener('touchstart',e=>{
      if(e.touches.length===2){
        pair={points:[...e.touches].map(t=>[t.clientX,t.clientY]),time:performance.now()};
      }else pair=null;
    },{passive:true});
    canvas.addEventListener('touchmove',e=>{
      if(pair&&[...e.touches].some((t,i)=>Math.hypot(t.clientX-pair.points[i][0],t.clientY-pair.points[i][1])>7))pair=null;
    },{passive:true});
    canvas.addEventListener('touchend',()=>{
      if(pair&&performance.now()-pair.time<290)this.toggle();
      pair=null;
    },{passive:true});
    canvas.addEventListener('touchcancel',()=>{pair=null;});
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden)this.quiet();
    });
    window.addEventListener('pagehide',()=>this.quiet());
  }
  tick(cam,dt,clock){
    const a=this.enabled&&!this.muted?this.engine.getVisualAnalysis():null;
    const current=a?.playing;
    const amount=current?clamp(Math.sqrt(a.rms)*2.56+.14*a.flux):.065;
    const air=U.air;
    air.value+=(amount-air.value)*(1-Math.exp(-dt*(amount>air.value?12:3.33)));
    const levels=U.layers.value;
    for(let i=0;i<6;i++){
      const val=current?clamp(Math.sqrt(a.layers[MUSIC_LAYERS[i]])*2.84):.039+.024*Math.cos(clock*.51+i*.73);
      levels[i]+=(val-levels[i])*(1-Math.exp(-dt*(val>levels[i]?13:4.1)));
    }
    if(current&&clock-this.lastMix>.091){
      this.lastMix=clock;
      cam.getWorldDirection(forward);
      right.set(-forward.z,0,forward.x).normalize();
      towards.subVectors(room.ring,cam.position);
      const near=clamp((11.2-towards.length())/9.3);
      this.engine.setVolume(.265+.387*near);
      this.engine.setListenerPan(.674*right.dot(towards.normalize()));
    }
    this.time+=dt*(.72+air.value*1.19);
    return this.time;
  }
}
