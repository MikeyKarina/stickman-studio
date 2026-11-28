'use strict';
/* =====================================================================
   Stick Studio — audio & lip-sync: decoding, envelope pre-computation,
   per-track editing (volume, offset, trim, speed), deterministic
   playback sync shared by preview + export.
===================================================================== */
let audioCtx = null;
function getAudioCtx(){
  if(!audioCtx || audioCtx.state==='closed') audioCtx = new (window.AudioContext||window.webkitAudioContext)();
  if(audioCtx.state==='suspended') audioCtx.resume();
  return audioCtx;
}

const ENV_HZ = 30; // lip-sync envelope resolution

async function buildAudioFromBuffer(buf, name){
  /* amplitude envelope */
  const ch = buf.getChannelData(0);
  const hop = Math.max(1, Math.floor(buf.sampleRate/ENV_HZ));
  const n = Math.max(1, Math.floor(ch.length/hop));
  const env = new Float32Array(n), zcr = new Float32Array(n);
  for(let i=0;i<n;i++){
    let peak=0, cross=0, prev=ch[i*hop];
    const end=Math.min(ch.length,(i+1)*hop);
    for(let j=i*hop+1;j<end;j++){
      const v=Math.abs(ch[j]); if(v>peak) peak=v;
      if((ch[j]>=0)!==(prev>=0)) cross++;
      prev=ch[j];
    }
    env[i]=peak; zcr[i]=cross/hop;
  }
  const sorted=[...env].sort((a,b)=>a-b);
  const p95=sorted[Math.floor(sorted.length*0.95)]||0.001;
  const norm=1/Math.max(0.02,p95);
  for(let i=0;i<n;i++) env[i]=Math.min(1, env[i]*norm);
  const sm=new Float32Array(n);
  for(let i=0;i<n;i++)
    sm[i]=env[Math.max(0,i-1)]*0.22+env[i]*0.56+env[Math.min(n-1,i+1)]*0.22;
  return { id:'a'+Date.now()+Math.floor(Math.random()*999),
           name, buffer:buf, env:sm, zcr,
           charId:selChar()?selChar().id:null, sens:1.4,
           volume:1, offset:0, trimStart:0, trimEnd:0, rate:1 };
}
async function loadAudioFile(file){
  const ctx = getAudioCtx();
  const buf = await ctx.decodeAudioData(await file.arrayBuffer());
  return buildAudioFromBuffer(buf, file.name);
}
/* buffer-time for a timeline position, honoring offset/trim/rate */
function bufTimeAt(au, t){
  return (t - (au.offset||0))*(au.rate||1) + (au.trimStart||0);
}
function bufEnd(au){
  return au.buffer.duration - (au.trimEnd||0);
}
function envAt(au, t){
  const bt = bufTimeAt(au, t);
  if(bt < (au.trimStart||0) || bt > bufEnd(au)) return 0;
  const i=bt*ENV_HZ, i0=Math.floor(i), i1=Math.min(au.env.length-1,i0+1);
  if(i0<0||i0>=au.env.length) return 0;
  return lerp(au.env[i0], au.env[i1], i-i0);
}

/* -------- shared source spawning (preview + export) -------- */
function spawnAudioSources(ctx, dest, timelineT){
  const out=[];
  for(const au of project.audios){
    const bt = bufTimeAt(au, timelineT);
    if(bt >= bufEnd(au)-0.01) continue;
    try{
      const src=ctx.createBufferSource();
      src.buffer=au.buffer;
      src.playbackRate.value=au.rate||1;
      const gain=ctx.createGain();
      gain.gain.value=(au.volume!==undefined)?au.volume:1;
      src.connect(gain); gain.connect(dest);
      if(bt < (au.trimStart||0)){
        /* track starts later on the timeline — schedule it */
        const delay=(au.offset||0)-timelineT;
        src.start(Math.max(0,delay), au.trimStart||0);
      } else {
        src.start(0, bt);
      }
      out.push(src);
    }catch(e){}
  }
  return out;
}

let activeSources = [];
function startAudioAt(t){
  stopAudio();
  const ctx=getAudioCtx();
  activeSources = spawnAudioSources(ctx, ctx.destination, t);
  scheduleSfx(ctx, ctx.destination, t, project.speed);
  scheduleTTS(t);
}
function stopAudio(){
  for(const s of activeSources){ try{s.stop();}catch(e){} }
  activeSources=[];
  clearTtsTimers();
  try{ speechSynthesis.cancel(); }catch(e){}
}
function restartAudio(){ if(project.playing) startAudioAt(project.t); }
/* audition one track from its trim start */
function auditionAudio(au){
  stopAudio();
  const ctx=getAudioCtx();
  try{
    const src=ctx.createBufferSource();
    src.buffer=au.buffer; src.playbackRate.value=au.rate||1;
    const gain=ctx.createGain(); gain.gain.value=au.volume!==undefined?au.volume:1;
    src.connect(gain); gain.connect(ctx.destination);
    src.start(0, au.trimStart||0);
    activeSources.push(src);
  }catch(e){}
}

/* ================= procedural SFX ================= */
const SFX_TYPES = {
  whoosh:  {n:'💨 Whoosh'},
  pop:     {n:'🫧 Pop'},
  step:    {n:'👣 Footstep'},
  applause:{n:'👏 Applause'},
  knock:   {n:'🚪 Knock'},
  chirp:   {n:'🐦 Chirp'},
  boom:    {n:'💥 Boom'},
  ding:    {n:'🔔 Ding'},
  hum:     {n:'🎵 Hum'},
  snore:   {n:'😴 Snore'},
  whistle: {n:'🤫 Whistle'},
  tick:    {n:'⏱ Tick'},
  shutter: {n:'📸 Shutter'},
  boing:   {n:'🪀 Boing'},
  siren:   {n:'🚨 Siren'},
  jingle:  {n:'🎶 Jingle'},
};
function noiseBuffer(ctx, seconds){
  const len=Math.floor(ctx.sampleRate*seconds);
  const b=ctx.createBuffer(1,len,ctx.sampleRate);
  const d=b.getChannelData(0);
  for(let i=0;i<len;i++) d[i]=Math.random()*2-1;
  return b;
}
function playSfx(ctx, dest, type, when, vol){
  const g=ctx.createGain();
  g.connect(dest);
  const V=(vol!==undefined)?vol:0.8;
  if(type==='whoosh'){
    const src=ctx.createBufferSource(); src.buffer=noiseBuffer(ctx,0.5);
    const f=ctx.createBiquadFilter(); f.type='bandpass'; f.Q.value=1.2;
    f.frequency.setValueAtTime(300,when); f.frequency.exponentialRampToValueAtTime(2400,when+0.22);
    f.frequency.exponentialRampToValueAtTime(200,when+0.45);
    src.connect(f); f.connect(g);
    g.gain.setValueAtTime(0.0001,when); g.gain.exponentialRampToValueAtTime(0.5*V,when+0.18);
    g.gain.exponentialRampToValueAtTime(0.0001,when+0.48);
    src.start(when); src.stop(when+0.5);
  } else if(type==='pop'){
    const o=ctx.createOscillator(); o.type='sine';
    o.frequency.setValueAtTime(600,when); o.frequency.exponentialRampToValueAtTime(120,when+0.12);
    o.connect(g);
    g.gain.setValueAtTime(0.6*V,when); g.gain.exponentialRampToValueAtTime(0.0001,when+0.15);
    o.start(when); o.stop(when+0.16);
  } else if(type==='step'){
    const src=ctx.createBufferSource(); src.buffer=noiseBuffer(ctx,0.09);
    const f=ctx.createBiquadFilter(); f.type='lowpass'; f.frequency.value=420;
    src.connect(f); f.connect(g);
    g.gain.setValueAtTime(0.5*V,when); g.gain.exponentialRampToValueAtTime(0.0001,when+0.09);
    src.start(when); src.stop(when+0.1);
  } else if(type==='applause'){
    const src=ctx.createBufferSource(); src.buffer=noiseBuffer(ctx,1.6);
    const f=ctx.createBiquadFilter(); f.type='highpass'; f.frequency.value=1400;
    src.connect(f); f.connect(g);
    g.gain.setValueAtTime(0.0001,when);
    g.gain.exponentialRampToValueAtTime(0.4*V,when+0.15);
    g.gain.setValueAtTime(0.4*V,when+1.1);
    g.gain.exponentialRampToValueAtTime(0.0001,when+1.6);
    src.start(when); src.stop(when+1.65);
  } else if(type==='knock'){
    for(let i=0;i<2;i++){
      const o=ctx.createOscillator(); o.type='sine';
      o.frequency.setValueAtTime(180,when+i*0.22); o.frequency.exponentialRampToValueAtTime(70,when+i*0.22+0.09);
      const g2=ctx.createGain(); g2.connect(dest);
      g2.gain.setValueAtTime(0.7*V,when+i*0.22); g2.gain.exponentialRampToValueAtTime(0.0001,when+i*0.22+0.12);
      o.connect(g2); o.start(when+i*0.22); o.stop(when+i*0.22+0.14);
    }
  } else if(type==='chirp'){
    for(let i=0;i<2;i++){
      const o=ctx.createOscillator(); o.type='sine';
      const w=when+i*0.16;
      o.frequency.setValueAtTime(2400,w); o.frequency.exponentialRampToValueAtTime(3400,w+0.06);
      o.frequency.exponentialRampToValueAtTime(2100,w+0.12);
      const g2=ctx.createGain(); g2.connect(dest);
      g2.gain.setValueAtTime(0.35*V,w); g2.gain.exponentialRampToValueAtTime(0.0001,w+0.13);
      o.connect(g2); o.start(w); o.stop(w+0.14);
    }
  } else if(type==='boom'){
    const o=ctx.createOscillator(); o.type='sine';
    o.frequency.setValueAtTime(90,when); o.frequency.exponentialRampToValueAtTime(32,when+0.6);
    o.connect(g);
    const src=ctx.createBufferSource(); src.buffer=noiseBuffer(ctx,0.5);
    const f=ctx.createBiquadFilter(); f.type='lowpass'; f.frequency.value=220;
    src.connect(f); f.connect(g);
    g.gain.setValueAtTime(0.9*V,when); g.gain.exponentialRampToValueAtTime(0.0001,when+0.85);
    o.start(when); o.stop(when+0.9); src.start(when); src.stop(when+0.5);
  } else if(type==='ding'){
    for(const [fr,vv] of [[1320,0.4],[1980,0.22]]){
      const o=ctx.createOscillator(); o.type='sine'; o.frequency.value=fr;
      const g2=ctx.createGain(); g2.connect(dest);
      g2.gain.setValueAtTime(vv*V,when); g2.gain.exponentialRampToValueAtTime(0.0001,when+0.8);
      o.connect(g2); o.start(when); o.stop(when+0.85);
    }
  } else if(type==='hum'){
    /* soft closed-mouth hum melody with vibrato */
    const notes=[196,220,196,165,196];
    notes.forEach((fr,i)=>{
      const w=when+i*0.46;
      const o=ctx.createOscillator(); o.type='sine'; o.frequency.value=fr;
      const vib=ctx.createOscillator(); vib.frequency.value=5.2;
      const vg=ctx.createGain(); vg.gain.value=3.5;
      vib.connect(vg); vg.connect(o.frequency);
      const g2=ctx.createGain(); g2.connect(dest);
      g2.gain.setValueAtTime(0.0001,w);
      g2.gain.linearRampToValueAtTime(0.26*V,w+0.08);
      g2.gain.setValueAtTime(0.26*V,w+0.34);
      g2.gain.exponentialRampToValueAtTime(0.0001,w+0.46);
      o.connect(g2); o.start(w); o.stop(w+0.48); vib.start(w); vib.stop(w+0.48);
    });
  } else if(type==='snore'){
    /* two-phase inhale/exhale */
    for(let ph=0;ph<2;ph++){
      const w=when+ph*0.8;
      const o=ctx.createOscillator(); o.type='sawtooth';
      o.frequency.setValueAtTime(ph? 70:88, w);
      o.frequency.linearRampToValueAtTime(ph? 58:64, w+0.5);
      const f=ctx.createBiquadFilter(); f.type='lowpass'; f.frequency.value=340;
      const g2=ctx.createGain(); g2.connect(dest);
      g2.gain.setValueAtTime(0.0001,w);
      g2.gain.linearRampToValueAtTime((ph?0.5:0.42)*V,w+0.22);
      g2.gain.exponentialRampToValueAtTime(0.0001,w+0.62);
      o.connect(f); f.connect(g2); o.start(w); o.stop(w+0.65);
    }
  } else if(type==='whistle'){
    const o=ctx.createOscillator(); o.type='sine';
    o.frequency.setValueAtTime(1600,when);
    o.frequency.linearRampToValueAtTime(2300,when+0.18);
    o.frequency.linearRampToValueAtTime(1900,when+0.42);
    o.frequency.linearRampToValueAtTime(2500,when+0.6);
    const g2=ctx.createGain(); g2.connect(dest);
    g2.gain.setValueAtTime(0.0001,when);
    g2.gain.linearRampToValueAtTime(0.3*V,when+0.06);
    g2.gain.setValueAtTime(0.3*V,when+0.62);
    g2.gain.exponentialRampToValueAtTime(0.0001,when+0.8);
    o.connect(g2); o.start(when); o.stop(when+0.82);
  } else if(type==='tick'){
    const o=ctx.createOscillator(); o.type='square'; o.frequency.value=2100;
    const g2=ctx.createGain(); g2.connect(dest);
    g2.gain.setValueAtTime(0.25*V,when); g2.gain.exponentialRampToValueAtTime(0.0001,when+0.045);
    o.connect(g2); o.start(when); o.stop(when+0.05);
  } else if(type==='shutter'){
    for(const [dt,v2] of [[0,0.35],[0.07,0.28]]){
      const o=ctx.createOscillator(); o.type='square'; o.frequency.value=1400;
      const g2=ctx.createGain(); g2.connect(dest);
      g2.gain.setValueAtTime(v2*V,when+dt); g2.gain.exponentialRampToValueAtTime(0.0001,when+dt+0.05);
      o.connect(g2); o.start(when+dt); o.stop(when+dt+0.06);
    }
  } else if(type==='boing'){
    const o=ctx.createOscillator(); o.type='sine';
    o.frequency.setValueAtTime(420,when);
    o.frequency.exponentialRampToValueAtTime(70,when+0.4);
    const vib=ctx.createOscillator(); vib.frequency.value=13;
    const vg=ctx.createGain(); vg.gain.value=28;
    vib.connect(vg); vg.connect(o.frequency);
    const g2=ctx.createGain(); g2.connect(dest);
    g2.gain.setValueAtTime(0.5*V,when); g2.gain.exponentialRampToValueAtTime(0.0001,when+0.45);
    o.connect(g2); o.start(when); o.stop(when+0.48); vib.start(when); vib.stop(when+0.48);
  } else if(type==='siren'){
    const o=ctx.createOscillator(); o.type='triangle';
    for(let c=0;c<3;c++){
      o.frequency.setValueAtTime(620,when+c*0.6);
      o.frequency.linearRampToValueAtTime(940,when+c*0.6+0.28);
      o.frequency.linearRampToValueAtTime(620,when+c*0.6+0.56);
    }
    const g2=ctx.createGain(); g2.connect(dest);
    g2.gain.setValueAtTime(0.0001,when);
    g2.gain.linearRampToValueAtTime(0.3*V,when+0.08);
    g2.gain.setValueAtTime(0.3*V,when+1.6);
    g2.gain.exponentialRampToValueAtTime(0.0001,when+1.85);
    o.connect(g2); o.start(when); o.stop(when+1.9);
  } else if(type==='jingle'){
    const notes=[523,659,784,1047,784];
    notes.forEach((fr,i)=>{
      const w=when+i*0.13;
      const o=ctx.createOscillator(); o.type='triangle'; o.frequency.value=fr;
      const g2=ctx.createGain(); g2.connect(dest);
      g2.gain.setValueAtTime(0.3*V,w); g2.gain.exponentialRampToValueAtTime(0.0001,w+0.16);
      o.connect(g2); o.start(w); o.stop(w+0.17);
    });
  }
}
function scheduleSfx(ctx, dest, fromT, speed){
  for(const m of project.sfx){
    if(m.t < fromT-0.01) continue;
    try{ playSfx(ctx, dest, m.type, ctx.currentTime + (m.t-fromT)/(speed||1), m.vol); }catch(e){}
  }
}

/* ================= TTS dialogue ================= */
let ttsTimers=[];
function clearTtsTimers(){ ttsTimers.forEach(t=>clearTimeout(t)); ttsTimers=[]; }
function scheduleTTS(fromT){
  clearTtsTimers();
  if(!project.ttsOn || project.exporting) return;
  if(!('speechSynthesis' in window)) return;
  for(const d of project.dialogues){
    if(d.t1<=fromT) continue;
    const delay=Math.max(0,(d.t0-fromT)/project.speed*1000);
    ttsTimers.push(setTimeout(()=>{ speakLine(d); }, delay));
  }
}
function speakLine(d){
  if(!('speechSynthesis' in window)) return;
  try{
    speechSynthesis.cancel();
    const u=new SpeechSynthesisUtterance(d.text);
    const voices=speechSynthesis.getVoices();
    const v=voices.find(v=>v.voiceURI===d.voiceURI) || voices.find(v=>v.lang.startsWith('en'));
    if(v) u.voice=v;
    u.rate=clamp(d.t1>d.t0? Math.max(0.7, Math.min(1.6, d.text.length/((d.t1-d.t0)*14))):1, 0.6, 1.8);
    speechSynthesis.speak(u);
  }catch(e){}
}
