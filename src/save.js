'use strict';
/* =====================================================================
   Stick Studio — project save/load: .json file download (with optional
   audio baked as WAV base64), autosave to localStorage, 3 named slots.
===================================================================== */
function encodeWavBase64(buffer){
  const nCh=1, sr=buffer.sampleRate;
  const data=buffer.getChannelData(0);
  const len=data.length;
  const ab=new ArrayBuffer(44+len*2);
  const v=new DataView(ab);
  const ws=(o,s)=>{ for(let i=0;i<s.length;i++) v.setUint8(o+i, s.charCodeAt(i)); };
  ws(0,'RIFF'); v.setUint32(4,36+len*2,true); ws(8,'WAVE');
  ws(12,'fmt '); v.setUint32(16,16,true); v.setUint16(20,1,true); v.setUint16(22,nCh,true);
  v.setUint32(24,sr,true); v.setUint32(28,sr*2,true); v.setUint16(32,2,true); v.setUint16(34,16,true);
  ws(36,'data'); v.setUint32(40,len*2,true);
  for(let i=0;i<len;i++){
    const s=Math.max(-1,Math.min(1,data[i]));
    v.setInt16(44+i*2, s<0? s*0x8000 : s*0x7FFF, true);
  }
  let bin='';
  const bytes=new Uint8Array(ab);
  const chunk=0x8000;
  for(let i=0;i<bytes.length;i+=chunk)
    bin+=String.fromCharCode.apply(null, bytes.subarray(i,i+chunk));
  return btoa(bin);
}
function decodeWavBase64(b64){
  const bin=atob(b64);
  const bytes=new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) bytes[i]=bin.charCodeAt(i);
  const v=new DataView(bytes.buffer);
  const sr=v.getUint32(24,true);
  const len=v.getUint32(40,true);
  const buf=getAudioCtx().createBuffer(1,len,sr);
  const d=buf.getChannelData(0);
  for(let i=0;i<len;i++){ const s=v.getInt16(44+i*2,true); d[i]=s<0? s/0x8000 : s/0x7FFF; }
  return buf;
}
function serializeProject(includeAudio){
  const out={
    v:3, app:'stick-studio',
    project:{
      duration:project.duration, scene:project.scene, weather:project.weather,
      cam:project.cam, camT:project.camT, camFollow:project.camFollow,
      tod:project.tod, filter:project.filter, vignette:project.vignette, grain:project.grain,
      shots:project.shots, dialogues:project.dialogues, sfx:project.sfx,
      drawStrokes:project.drawStrokes, ttsOn:project.ttsOn, aspect:project.aspect,
    },
    chars: chars.map(c=>({ type:c.type, name:c.name, visible:c.visible, color:c.color,
      skin:c.skin, hair:c.hair, hairColor:c.hairColor, accent:c.accent,
      skirt:c.skirt, skirtColor:c.skirtColor, outfit:c.outfit, bodyType:c.bodyType,
      lwMul:c.lwMul, tracks:c.tracks, selected:c.id===selectedCharId })),
    audioMeta: project.audios.map(a=>({ name:a.name, charId:null, sens:a.sens, volume:a.volume,
      offset:a.offset, trimStart:a.trimStart, trimEnd:a.trimEnd, rate:a.rate })),
    audioData: null,
  };
  /* remap audio charIds by character order (ids are regenerated) */
  out.audioMeta=project.audios.map(a=>({
    charIndex: chars.indexOf(charById(a.charId)),
    name:a.name, sens:a.sens, volume:a.volume, offset:a.offset,
    trimStart:a.trimStart, trimEnd:a.trimEnd, rate:a.rate,
  }));
  if(includeAudio && project.audios.length){
    try{
      out.audioData=project.audios.map(a=>({ b64:encodeWavBase64(a.buffer) }));
    }catch(e){ out.audioData=null; }
  }
  return out;
}
function restoreProject(o){
  pushUndo();
  pause();
  chars.length=0; charSeq=0;
  const p=o.project||{};
  project.duration=p.duration||6;
  project.scene=p.scene||'park'; $('sceneSelect').value=project.scene;
  project.weather=p.weather||'none'; $('weatherSelect').value=project.weather;
  project.cam=p.cam||{zoom:1,panX:0,panY:0};
  project.camT=p.camT||{zoom:[],panX:[],panY:[],shake:[],letterbox:[]};
  project.camFollow=p.camFollow||'';
  project.tod=p.tod||0;
  project.filter=p.filter||'none'; $('filterSelect').value=project.filter;
  project.vignette=!!p.vignette; $('vignetteChk').checked=project.vignette;
  project.grain=!!p.grain; $('grainChk').checked=project.grain;
  project.shots=p.shots||[];
  project.dialogues=p.dialogues||[];
  project.sfx=p.sfx||[];
  project.drawStrokes=p.drawStrokes||[];
  project.ttsOn=p.ttsOn!==false; $('ttsChk').checked=project.ttsOn;
  project.audios=[];
  for(const c of o.chars||[]){
    const nc=makeChar(c.type, c.name);
    Object.assign(nc, c);
    delete nc.selected;
    chars.push(nc);
  }
  if(!chars.length) chars.push(makeChar('stick','Steve'));
  selectedCharId=(o.chars||[]).findIndex(c=>c.selected);
  if(selectedCharId<0) selectedCharId=0;
  selectedCharId=chars[selectedCharId].id;
  /* audio */
  const metas=o.audioMeta||[];
  if(o.audioData && o.audioData.length===metas.length){
    metas.forEach((m,i)=>{
      try{
        const buf=decodeWavBase64(o.audioData[i].b64);
        const au=Object.assign({ env:new Float32Array(1), zcr:new Float32Array(1),
          buffer:buf, id:'a'+Date.now()+i, charId:null }, m);
        delete au.charIndex;
        project.audios.push(au);
      }catch(e){}
    });
  } else if(metas.length){
    toast('⚠️ '+(o.audioMeta.length||'')+' audio track(s) not in this save — re-upload in the Audio tab');
  }
  livePose=null;
  buildSliders(); refreshSliders(); syncCharList(); renderAudioList();
  renderDialogues(); renderShots(); renderSfxList(); renderActions();
  syncCamUI(); refreshFollowSelect();
  $('durInput').value=project.duration;
  project.t=0;
  drawTimeline();
  toast('📂 Project loaded');
}
function downloadProject(includeAudio){
  const data=serializeProject(includeAudio);
  const blob=new Blob([JSON.stringify(data)], {type:'application/json'});
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download=`stick-studio-project-${Date.now()}.json`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href), 20000);
  toast('💾 Project saved to file');
}
/* -------- localStorage slots & autosave (no audio data) -------- */
function slotSave(n){
  try{
    localStorage.setItem('ss_slot_'+n, JSON.stringify(serializeProject(false)));
    localStorage.setItem('ss_slot_'+n+'_at', new Date().toLocaleString());
    toast(`💾 Saved to slot ${n}`);
  }catch(e){ toast('Slot save failed (storage full)'); }
}
function slotLoad(n){
  const s=localStorage.getItem('ss_slot_'+n);
  if(!s){ toast('Slot '+n+' is empty'); return; }
  try{ restoreProject(JSON.parse(s)); }
  catch(e){ toast('Slot data corrupted'); }
}
function slotPeek(n){ return localStorage.getItem('ss_slot_'+n+'_at'); }
function autosaveNow(){
  try{ localStorage.setItem('ss_autosave', JSON.stringify(serializeProject(false))); }catch(e){}
}
function tryRestoreAutosave(){
  const s=localStorage.getItem('ss_autosave');
  if(!s) return false;
  try{
    const o=JSON.parse(s);
    if(!o.chars || !o.chars.length) return false;
    restoreProject(o);
    return true;
  }catch(e){ return false; }
}
setInterval(()=>{ if(!project.exporting) autosaveNow(); }, 30000);
function updateSlotLabels(){
  const sel=$('slotSel');
  if(!sel) return;
  for(const n of [1,2,3]){
    const at=slotPeek(String(n));
    for(const o of sel.options){
      if(o.value==='save'+n) o.textContent='Save slot '+n+(at?` (${at})`:'');
      if(o.value==='load'+n) o.textContent='Load slot '+n+(at?` (${at})`:' (empty)');
    }
  }
}
