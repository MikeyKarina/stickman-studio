'use strict';
/* =====================================================================
   Stick Studio — UI: tabs, cast editor, presets, expressions, director,
   timeline, transport, pointer rigging, undo/redo, uploads, export.
===================================================================== */

/* ---------------- undo / redo ---------------- */
const undoStack=[], redoStack=[];
function snapshotState(){
  return JSON.stringify({
    duration:project.duration, scene:project.scene, weather:project.weather, cam:project.cam,
    chars:chars.map(c=>({ id:c.id, type:c.type, kind:c.kind, rig:c.rig, name:c.name, visible:c.visible,
      color:c.color, skin:c.skin, hair:c.hair, hairColor:c.hairColor, accent:c.accent,
      skirt:c.skirt, skirtColor:c.skirtColor, tracks:c.tracks })),
  });
}
function restoreState(s){
  const o=JSON.parse(s);
  project.duration=o.duration; $('durInput').value=o.duration;
  project.scene=o.scene; $('sceneSelect').value=o.scene;
  project.weather=o.weather; $('weatherSelect').value=o.weather;
  project.cam=o.cam; syncCamUI();
  chars.length=0;
  let maxSeq=0;
  for(const c of o.chars){
    const nc=Object.assign(makeChar(c.type, c.name), c);
    chars.push(nc);
    const m=/c(\d+)/.exec(c.id); if(m) maxSeq=Math.max(maxSeq, parseInt(m[1],10));
  }
  charSeq=Math.max(charSeq, maxSeq);
  if(!charById(selectedCharId)) selectedCharId=chars[0]?chars[0].id:null;
  livePose=null;
  syncCharList(); buildSliders(); refreshSliders(); renderAudioList(); renderActions(); renderDialogues(); renderShots(); renderSfxList(); drawTimeline();
}
function pushUndo(){
  undoStack.push(snapshotState());
  if(undoStack.length>60) undoStack.shift();
  redoStack.length=0;
}
function undo(){
  if(!undoStack.length){ toast('Nothing to undo'); return; }
  redoStack.push(snapshotState());
  restoreState(undoStack.pop());
  toast('↩️ Undone');
}
function redo(){
  if(!redoStack.length){ toast('Nothing to redo'); return; }
  undoStack.push(snapshotState());
  restoreState(redoStack.pop());
  toast('↪️ Redone');
}
$('undoBtn').addEventListener('click', undo);
$('redoBtn').addEventListener('click', redo);

/* ---------------- stage & preview ---------------- */
let stageDpr = 1;
function sizeStage(){
  const box=$('center').getBoundingClientRect();
  const ar = project.aspect==='16:9'?16/9:9/16;
  const pad=30;
  let w=box.width-pad, h=w/ar;
  if(h>box.height-pad){ h=box.height-pad; w=h*ar; }
  const wrap=$('stageWrap');
  wrap.style.width=Math.max(200,w)+'px'; wrap.style.height=Math.max(150,h)+'px';
  stageDpr=window.devicePixelRatio||1;
  const cv=$('stage');
  cv.width=Math.round(w*stageDpr); cv.height=Math.round(h*stageDpr);
}
function renderPreview(){
  const cv=$('stage'), ctx=cv.getContext('2d');
  ctx.setTransform(stageDpr,0,0,stageDpr,0,0);
  const W=cv.width/stageDpr, H=cv.height/stageDpr;
  renderFrame(ctx, W, H, project.t);
  /* rig handles overlay */
  if($('rigToggle').checked && selChar() && selChar().visible){
    const ch=selChar();
    const pose=evalPose(ch, project.t);
    const gy=H*SCENES[project.scene].g;
    let J=null;
    if(ch.rig==='human') J=computeHuman(ch,pose,W,H,gy);
    else if(ch.rig==='quad') J=computeQuad(ch,pose,W,H,gy,project.t);
    ctx.save();
    ctx.strokeStyle='#7c5cff'; ctx.fillStyle='rgba(124,92,255,0.3)'; ctx.lineWidth=2;
    const dot=(x,y,r)=>{ ctx.beginPath(); ctx.arc(x,y,r,0,TAU); ctx.fill(); ctx.stroke(); };
    if(J && J.wrL){
      dot(J.wrL.x,J.wrL.y,9); dot(J.wrR.x,J.wrR.y,9);
      dot(J.anL.x,J.anL.y,9); dot(J.anR.x,J.anR.y,9);
      ctx.setLineDash([4,4]); dot(J.hc.x,J.hc.y,J.hr*1.15); ctx.setLineDash([]);
      dot(lerp(J.px,J.neck.x,0.45), lerp(J.py,J.neck.y,0.45), 10);
    } else if(J && J.hc){
      ctx.setLineDash([4,4]); dot(J.hc.x,J.hc.y,20*J.u+6); ctx.setLineDash([]);
      dot(J.px,J.by,10);
    } else {
      dot(W/2+pose.x*(W/1200), gy+pose.y*0+ (H*0.34/302)*pose.scale*0, 0);
      const u=(H*0.34/302)*pose.scale;
      dot(W/2+pose.x*(W/1200), gy - 40*u + pose.y*u, 12);
    }
    ctx.restore();
  }
}

/* ---------------- transport ---------------- */
function play(){
  if(project.exporting) return;
  if(project.t>=project.duration-0.02) project.t=0;
  project.playing=true;
  $('playBtn').textContent='⏸';
  const hint=$('stageHint'); if(hint) hint.remove();
  getAudioCtx();
  startAudioAt(project.t);
}
function pause(){
  project.playing=false;
  $('playBtn').textContent='▶';
  stopAudio();
}
function stopAll(){ pause(); project.t=0; livePose=null; refreshSliders(); }
function updateTimeLabel(){
  $('timeLabel').textContent=`${project.t.toFixed(2)} / ${project.duration.toFixed(2)} s`;
  if(document.activeElement!==$('timeInput')) $('timeInput').value=project.t.toFixed(2);
}

/* ---------------- pose sliders (per rig) ---------------- */
const GRP_ORDER={ human:['Body','Arms','Legs','Face'], quad:['Body','Legs','Face'], car:['Body'], prop:['Body'] };
function buildSliders(){
  const ch=selChar(); if(!ch) return;
  const box=$('sliders'); box.innerHTML='';
  const reg=RIG_PARAMS[ch.rig];
  for(const g of GRP_ORDER[ch.rig]){
    const gd=document.createElement('div'); gd.className='grp';
    gd.innerHTML=`<h4>${g}</h4>`;
    for(const p in reg){
      if(reg[p].grp!==g) continue;
      const c=reg[p];
      const row=document.createElement('div'); row.className='sld';
      row.innerHTML=`<label title="${c.label}">${c.label}</label>
        <input type="range" min="${c.min}" max="${c.max}" step="${c.step}" value="${c.def}" data-p="${p}">
        <span class="val" id="v_${p}">${c.def}</span>`;
      gd.appendChild(row);
    }
    box.appendChild(gd);
  }
  box.oninput = e=>{
    const p=e.target.dataset && e.target.dataset.p;
    if(p) onParam(p, parseFloat(e.target.value));
  };
}
function setParam(ch, p, v){
  if(project.autoKey) upsertKey(ch, p, project.t, v);
  else { if(!livePose) livePose={}; livePose[p]=v; }
}
function onParam(p, v){
  if(project.exporting) return;
  if(project.playing) pause();
  const ch=selChar(); if(!ch) return;
  const el=$('v_'+p); if(el) el.textContent=Math.round(v*100)/100;
  setParam(ch,p,v);
  drawTimeline();
}
function refreshSliders(){
  const ch=selChar(); if(!ch) return;
  try{ if(window._teFill) window._teFill(); }catch(e){}
  $('poseCharName').textContent=`${ch.name} (${KINDS[ch.type].label})`;
  /* details line: audio + mocap status */
  const auds=project.audios.filter(a=>a.charId===ch.id);
  const nKeys=keyTimes(ch).length;
  $('charDetails').innerHTML=
    (auds.length? `🎵 ${auds.map(a=>a.name).join(', ').slice(0,42)} · ` : '')+
    (nKeys>40? `🕺 mocap (${nKeys} keys) · ` : nKeys? `🔑 ${nKeys} keys · ` : '')+
    `${ch.rig==='human'?ch.skin:'accent'} `;
  const pose=evalPose(ch, project.t);
  if(livePose && ch.id===selectedCharId) Object.assign(pose, livePose);
  for(const p in pose){
    const inp=$('sliders').querySelector(`input[data-p="${p}"]`);
    if(inp) inp.value=pose[p];
    const vv=$('v_'+p); if(vv) vv.textContent=Math.round(pose[p]*100)/100;
  }
}

/* ---------------- characters ---------------- */
function syncCharList(){
  const box=$('charList'); box.innerHTML='';
  for(const ch of chars){
    const card=document.createElement('div');
    card.className='char-card'+(ch.id===selectedCharId?' sel':'');
    const emoji=KINDS[ch.type].emoji;
    const nAud=project.audios.filter(a=>a.charId===ch.id).length;
    const nKeys=keyTimes(ch).length;
    const badges=`${nAud?'<span title="has lip-sync audio">🎵</span>':''}${nKeys>40?'<span title="motion-captured">🕺</span>':''}`;
    card.innerHTML=`
      <div class="cc-top"><span class="cc-emoji">${emoji}</span><span class="cc-name">${ch.name}</span><span>${badges}</span>
        <span class="cc-act">
          <button data-act="vis" title="Show / hide">${ch.visible?'👁':'🚫'}</button>
          <button data-act="ren" title="Rename">✏️</button>
          <button data-act="del" title="Remove">🗑</button>
        </span></div>
      <div class="cc-opts">
        <span title="Outline / body color">🎨</span><input type="color" value="${ch.color}" data-o="color">
        ${ch.rig==='human'?`<span data-swlbl>Skin</span>`:''}
        ${ch.type==='girl'?`
          <label class="chk" style="font-size:11.5px"><input type="checkbox" ${ch.skirt?'checked':''} data-o="skirt">Skirt</label>
          <input type="color" value="${ch.skirtColor}" data-o="skirtColor" title="Skirt color">
        `:''}
        ${ch.rig!=='human'?`<span title="Accent (roof / blanket / stripe / collar / bow)">✨</span><input type="color" value="${ch.accent}" data-o="accent">`:''}
      </div>
      ${ch.rig==='human'?`
      <div class="swatches" data-skins>
        ${SKINS.map(s=>`<button class="sw ${ch.skin===s?'on':''}" data-skin="${s}" style="background:${s}" title="Skin tone"></button>`).join('')}
      </div>
      <div class="cc-opts">
        <span>Hair</span>
        <select data-o="hair">${HAIRSTYLES.map(h=>`<option value="${h}" ${ch.hair===h?'selected':''}>${h[0].toUpperCase()+h.slice(1)}</option>`).join('')}</select>
        ${ch.hair!=='none'?`<input type="color" value="${ch.hairColor}" data-o="hairColor" title="Hair color">`:''}
      </div>
      <div class="cc-opts">
        <span title="Profession outfit">🥼</span>
        <select data-o="outfit">${OUTFITS.map(o=>`<option value="${o}" ${ch.outfit===o?'selected':''}>${o[0].toUpperCase()+o.slice(1)}</option>`).join('')}</select>
        <span title="Body size">🧍</span>
        <select data-o="bodyType">${BODYTYPES.map(b=>`<option value="${b}" ${ch.bodyType===b?'selected':''}>${b[0].toUpperCase()+b.slice(1)}</option>`).join('')}</select>
      </div>
      <div class="cc-opts">
        <span title="Held prop (also keyframable: Arms → Held prop)">✋</span>
        <select data-o="propAt">${PROPS_HELD.map((p,i)=>`<option value="${i}" ${(trackVal(ch,'prop',project.t,0)|0)===i?'selected':''}>${HELD_EMOJI[i]} ${p}</option>`).join('')}</select>
        <span title="Outline thickness">✒️</span>
        <select data-o="lwMul"><option value="0.8" ${ch.lwMul===0.8?'selected':''}>Thin</option><option value="1" ${ch.lwMul===1?'selected':''}>Normal</option><option value="1.35" ${ch.lwMul===1.35?'selected':''}>Bold</option></select>
      </div>`:''}`;
    card.addEventListener('click', ()=>{
      selectedCharId=ch.id; livePose=null;
      buildSliders(); refreshSliders(); syncCharList(); renderActions(); drawTimeline();
    });
    card.querySelector('[data-act=vis]').addEventListener('click', e=>{
      e.stopPropagation(); ch.visible=!ch.visible; syncCharList();
    });
    card.querySelector('[data-act=ren]').addEventListener('click', e=>{
      e.stopPropagation();
      const n=prompt('Character name:', ch.name);
      if(n){ ch.name=n.trim()||ch.name; syncCharList(); refreshSliders(); renderAudioList(); }
    });
    card.querySelector('[data-act=del]').addEventListener('click', e=>{
      e.stopPropagation();
      if(chars.length<=1){ toast('Keep at least one character'); return; }
      pushUndo();
      const i=chars.indexOf(ch); chars.splice(i,1);
      project.audios.forEach(a=>{ if(a.charId===ch.id) a.charId=null; });
      if(selectedCharId===ch.id) selectedCharId=chars[0].id;
      buildSliders(); refreshSliders(); syncCharList(); renderAudioList(); renderActions(); drawTimeline();
    });
    card.querySelectorAll('[data-o]').forEach(inp=>{
      inp.addEventListener('click', e=>e.stopPropagation());
      inp.addEventListener('change', e=>{
        e.stopPropagation();
        const o=inp.dataset.o;
        if(o==='color') ch.color=inp.value;
        else if(o==='accent') ch.accent=inp.value;
        else if(o==='skirt') ch.skirt=inp.checked;
        else if(o==='skirtColor') ch.skirtColor=inp.value;
        else if(o==='hair'){ ch.hair=inp.value; syncCharList(); }
        else if(o==='hairColor') ch.hairColor=inp.value;
        else if(o==='outfit'){ ch.outfit=inp.value; }
        else if(o==='bodyType'){ ch.bodyType=inp.value; refreshSliders(); }
        else if(o==='propAt'){ upsertKey(ch,'prop',project.t,parseInt(inp.value,10)); refreshSliders(); }
        else if(o==='lwMul'){ ch.lwMul=parseFloat(inp.value); }
      });
      if(inp.type==='color') inp.addEventListener('input', ()=>{
        const o=inp.dataset.o;
        if(o==='color') ch.color=inp.value;
        else if(o==='accent') ch.accent=inp.value;
        else if(o==='skirtColor') ch.skirtColor=inp.value;
        else if(o==='hairColor') ch.hairColor=inp.value;
      });
    });
    card.querySelectorAll('[data-skin]').forEach(sw=>{
      sw.addEventListener('click', e=>{
        e.stopPropagation();
        ch.skin=sw.dataset.skin; syncCharList();
      });
    });
    box.appendChild(card);
  }
}
$('addCharBtn').addEventListener('click', ()=>{
  pushUndo();
  const kind=$('newType').value;
  const n=chars.filter(c=>c.type===kind).length+1;
  const ch=makeChar(kind, n>1?`${KINDS[kind].label} ${n}`:KINDS[kind].label);
  chars.push(ch);
  selectedCharId=ch.id;
  buildSliders(); refreshSliders(); syncCharList(); renderAudioList(); renderActions(); drawTimeline();
  toast(`${ch.name} added`);
});

/* ---------------- presets ---------------- */
function pv(t, pts){
  if(t<=pts[0][0]) return pts[0][1];
  for(let i=0;i<pts.length-1;i++){
    const a=pts[i], b=pts[i+1];
    if(t<=b[0]) return mixV(a[1], b[1], (t-a[0])/(b[0]-a[0]));
  }
  return pts[pts.length-1][1];
}
const PRESETS = {
  /* ---- human ---- */
  idle:{ n:'🧘 Idle', rig:'human', dur:4, pose:t=>{ const w=TAU*t/4; return {
    y:-2+2*Math.cos(w), shL:8+2*Math.sin(w+1), shR:8-2*Math.sin(w+1),
    head:2*Math.sin(w*0.5), torso:0.6*Math.sin(w), smile:0.6 };}},
  walk:{ n:'🚶 Walk', rig:'human', dur:2.4, pose:t=>{ const ph=TAU*t/1.2;
    const sL=Math.max(0,Math.sin(ph)), sR=Math.max(0,-Math.sin(ph)); return {
    hipL:6+27*sL, kneeL:48*sL, hipR:6+27*sR, kneeR:48*sR,
    shL:10+15*Math.sin(ph), shR:10-15*Math.sin(ph), elL:14, elR:14,
    y:-4-4*Math.cos(2*ph), head:3*Math.sin(ph), torso:2*Math.sin(ph+0.8), smile:0.6 };}},
  walkX:{ n:'🚶➡ Walk across', rig:'human', dur:4, pose:(t,f)=>{ const ph=TAU*t/1.2;
    const sL=Math.max(0,Math.sin(ph)), sR=Math.max(0,-Math.sin(ph)); return {
    x:-470+940*f,
    hipL:6+27*sL, kneeL:48*sL, hipR:6+27*sR, kneeR:48*sR,
    shL:10+15*Math.sin(ph), shR:10-15*Math.sin(ph), elL:14, elR:14,
    y:-4-4*Math.cos(2*ph), head:3*Math.sin(ph), torso:2*Math.sin(ph+0.8), smile:0.6 };}},
  run:{ n:'🏃 Run', rig:'human', dur:2.1, pose:t=>{ const ph=TAU*t/0.7;
    const sL=Math.max(0,Math.sin(ph)), sR=Math.max(0,-Math.sin(ph)); return {
    hipL:6+36*sL, kneeL:74*sL, hipR:6+36*sR, kneeR:74*sR,
    shL:14+26*Math.sin(ph), shR:14-26*Math.sin(ph), elL:55, elR:55,
    y:-9-9*Math.cos(2*ph), torso:12, head:2, smile:0.7 };}},
  jump:{ n:'⬆ Jump', rig:'human', dur:1.2, pose:t=>({
    y: pv(t,[[0,0],[0.2,0],[0.32,-26],[0.52,-74],[0.72,-26],[0.85,0],[1.2,0]]),
    kneeL: pv(t,[[0,0],[0.32,52],[0.52,4],[0.72,52],[0.85,0]]),
    kneeR: pv(t,[[0,0],[0.32,52],[0.52,4],[0.72,52],[0.85,0]]),
    hipL:  pv(t,[[0,4],[0.32,20],[0.52,4],[0.72,20],[0.85,4]]),
    hipR:  pv(t,[[0,4],[0.32,20],[0.52,4],[0.72,20],[0.85,4]]),
    shL:   pv(t,[[0,8],[0.32,30],[0.52,165],[0.72,30],[0.85,8]]),
    shR:   pv(t,[[0,8],[0.32,30],[0.52,165],[0.72,30],[0.85,8]]),
    elL:8, elR:8, smile:0.8 }),},
  wave:{ n:'👋 Wave', rig:'human', dur:2.4, pose:t=>({
    shR:150, elR:42+22*Math.sin(TAU*2.2*t), shL:8, elL:8,
    head:6*Math.sin(TAU*t/2.4), smile:0.85 }),},
  dance:{ n:'💃 Dance', rig:'human', dur:4, pose:t=>{ const ph=TAU*t/2; return {
    hipL:10+20*Math.sin(ph), kneeL:14+12*Math.max(0,Math.sin(ph)),
    hipR:10-20*Math.sin(ph), kneeR:14+12*Math.max(0,-Math.sin(ph)),
    shL:110+45*Math.sin(ph), shR:110+45*Math.sin(ph+Math.PI),
    elL:50+30*Math.sin(ph+Math.PI/2), elR:50+30*Math.sin(ph-Math.PI/2),
    y:-8+8*Math.sin(2*ph), head:9*Math.sin(ph), torso:3*Math.sin(ph+1), smile:0.9 };}},
  clap:{ n:'👏 Clap', rig:'human', dur:1.6, pose:t=>({
    shL:82, shR:82, elL:26+34*(0.5+0.5*Math.sin(TAU*1.7*t)), elR:26+34*(0.5+0.5*Math.sin(TAU*1.7*t+Math.PI*0.2)),
    head:2*Math.sin(TAU*1.7*t), smile:0.85 }),},
  cheer:{ n:'🙌 Cheer', rig:'human', dur:1.6, pose:t=>({
    shL:150+12*Math.sin(TAU*1.4*t), shR:150+12*Math.sin(TAU*1.4*t+Math.PI),
    elL:14, elR:14, y:-12+12*Math.abs(Math.sin(TAU*0.7*t)),
    head:4*Math.sin(TAU*1.4*t), smile:1 }),},
  point:{ n:'👉 Point', rig:'human', dur:1.2, pose:t=>({
    shR:88, elR:6, shL:8, elL:8, head:-4, torso:-2, smile:0.5 }),},
  think:{ n:'🤔 Think', rig:'human', dur:1.6, pose:t=>({
    shR:30, elR:168, shL:8, elL:10, head:9, torso:2, y:-2, smile:0.15,
    browY:0.25, eyeShape:0.1 }),},
  nod:{ n:'🙂 Nod', rig:'human', dur:2, pose:t=>({
    head:12*Math.sin(TAU*1.4*t), smile:0.6 }),},
  sit:{ n:'🧎 Sit', rig:'human', dur:1, pose:t=>({
    y:-58, hipL:82, kneeL:96, hipR:64, kneeR:84, torso:4,
    shL:18, elL:25, shR:18, elR:25, smile:0.55 }),},
  sleepnap:{ n:'😴 Nap', rig:'human', dur:3, pose:t=>({
    y:-56+1.2*Math.sin(TAU*0.35*t), hipL:82, kneeL:96, hipR:64, kneeR:84, torso:6,
    shL:35, elL:85, shR:35, elR:85, head:6+2*Math.sin(TAU*0.35*t),
    eyeShape:-0.95, browY:-0.2, smile:0.25 }),},
  laugh:{ n:'😂 Laugh', rig:'human', dur:1.8, pose:t=>({
    y:-6+6*Math.abs(Math.sin(TAU*1.3*t)),
    mouth:clamp(0.55+0.4*Math.sin(TAU*2.6*t),0,1), smile:1, mouthW:1.2,
    eyeShape:1, browY:0.35, head:-6+4*Math.sin(TAU*1.3*t+1),
    torso:-4+3*Math.sin(TAU*1.3*t), shL:20+8*Math.sin(TAU*1.3*t), shR:20-8*Math.sin(TAU*1.3*t),
    elL:40, elR:40 }),},
  cry:{ n:'😢 Cry', rig:'human', dur:2.6, pose:t=>({
    tears:1, smile:-0.75, browTilt:-0.8, eyeShape:-0.5, blush:0.3,
    mouth:0.12+0.06*Math.sin(TAU*2*t),
    head:8+2*Math.sin(TAU*1.6*t), torso:3, y:-1+1.5*Math.sin(TAU*3*t),
    shL:12, shR:12, elL:16, elR:16 }),},
  sneeze:{ n:'🤧 Sneeze', rig:'human', dur:1.4, pose:t=>({
    head: pv(t,[[0,0],[0.3,-10],[0.5,18],[0.7,4],[1.4,0]]),
    torso:pv(t,[[0,0],[0.3,-6],[0.5,14],[0.7,2],[1.4,0]]),
    mouth:pv(t,[[0,0],[0.3,0.3],[0.5,1],[0.7,0.1],[1.4,0]]),
    browY:pv(t,[[0,0],[0.3,0.6],[0.5,0.2],[0.7,0],[1.4,0]]),
    eyeShape:pv(t,[[0,0],[0.45,0],[0.55,-0.5],[0.8,0],[1.4,0]]),
    y:pv(t,[[0,0],[0.5,-6],[0.7,0],[1.4,0]]),
    shL:10, shR:10, elL:30, elR:30, smile:0.3 }),},
  shrug:{ n:'🤷 Shrug', rig:'human', dur:1.4, pose:t=>({
    shL:35, shR:35, elL:120, elR:120,
    browY:0.6, head:6, smile:0.3, y:-3+2*Math.sin(TAU*t/1.4*2) }),},
  facepalm:{ n:'🤦 Facepalm', rig:'human', dur:1.6, pose:t=>({
    shR:155, elR:128, shL:8, elL:8, head:10, torso:4,
    smile:-0.3, browY:-0.3, browTilt:0.5, eyeShape:-0.3 }),},
  bow:{ n:'🙇 Bow', rig:'human', dur:1.6, pose:t=>({
    torso:pv(t,[[0,0],[0.35,22],[0.75,22],[1,0]]),
    head:pv(t,[[0,0],[0.35,12],[0.75,12],[1,0]]),
    shL:70, shR:70, elL:12, elR:12, smile:0.4 }),},
  jack:{ n:'🤸 Jumping jacks', rig:'human', dur:2.4, pose:t=>{ const ph=TAU*t/0.8, c=Math.sin(ph); return {
    shL:90+80*c, shR:90+80*c, elL:6, elR:6,
    hipL:4+14*c, hipR:4+14*c, kneeL:8+8*Math.max(0,c), kneeR:8+8*Math.max(0,c),
    y:-10-8*Math.abs(Math.sin(ph)), smile:0.8 };}},
  talk:{ n:'🗣 Talk (gesture)', rig:'human', dur:3, pose:t=>({
    mouth:clamp(0.25+0.5*Math.abs(Math.sin(TAU*2.2*t))*(0.5+0.5*Math.sin(TAU*0.7*t)),0,1),
    shR:40+12*Math.sin(TAU*0.9*t), elR:60+25*Math.sin(TAU*1.3*t),
    shL:8+6*Math.sin(TAU*0.8*t+1), elL:12,
    head:3*Math.sin(TAU*0.6*t), browY:0.2+0.15*Math.sin(TAU*1.1*t), torso:1.5*Math.sin(TAU*0.8*t) }),},
  knock:{ n:'🚪 Knock', rig:'human', dur:1.6, pose:t=>({
    shR:60, elR:70+35*(0.5+0.5*Math.sin(TAU*3*t)),
    shL:8, elL:8, torso:2, head:4, smile:0.4 }),},
  eat:{ n:'🍽 Eat', rig:'human', dur:3.2, pose:t=>{ const c=TAU*t/1.6; const grab=(Math.sin(c)+1)/2; /* chew+swallow cycles */
    const chew = Math.max(0, Math.sin(c*2-0.6)); /* after bite: chewing */
    return {
    prop: grab>0.5? 6:0, /* spatula/hand to mouth */
    shR:35+28*grab, elR:150-45*grab,
    shL:10, elL:14, head:3+4*grab,
    mouth: grab>0.55? clamp(0.3*grab,0,1) : clamp(0.05+0.16*Math.abs(chew),0,1),
    mouthW: 1.05, smile:0.45,
    teeth: chew>0.7?1:0,
    y:-1.5 };}},
  drink:{ n:'🥤 Drink', rig:'human', dur:2.6, pose:t=>{ const c=TAU*t/1.3; const lift=(Math.sin(c-Math.PI/2)+1)/2; /* cup up, tilt, gulp */
    return {
    prop: lift>0.25? 1:0,
    shR:64+26*lift, elR:128-40*lift,
    shL:10, elL:14, head:-3-9*lift,
    mouth: lift>0.75? clamp(0.12+0.1*Math.abs(Math.sin(c*3)),0,1) : 0.04,
    smile:0.5, y:-1 };}},
  smoke:{ n:'🚬 Smoke', rig:'human', dur:3.4, pose:t=>{ const c=TAU*t/1.7; const p=(Math.sin(c)+1)/2; /* cigarette to lips + puff */
    return {
    prop:1, /* (overridden below visually as cigarette) */
    shR:40+30*p, elR:150-52*p,
    shL:10, elL:14, head:-2-7*p,
    mouth: p>0.7? 0.16 : 0.05, smile:0.15,
    eyeShape:-0.25, torso:1.5*p };}},
  phone:{ n:'📱 Phone', rig:'human', dur:4, pose:t=>({
    prop:2, /* phone in hand */
    shR:56+4*Math.sin(TAU*0.6*t), elR:120+6*Math.sin(TAU*0.6*t),
    shL:20+4*Math.sin(TAU*1.1*t), elL:86+8*Math.sin(TAU*1.1*t),
    head:6, torso:2, eyeShape:-0.3,
    mouth:clamp(0.1+0.2*Math.abs(Math.sin(TAU*1.4*t))*(0.4+0.6*Math.sin(TAU*0.5*t+1)),0,1),
    smile:0.3 }),},
  cook:{ n:'🍳 Cook', rig:'human', dur:4, pose:t=>{ const c=TAU*t/0.9; /* spatula stirring + flip */
    const flip=(Math.sin(TAU*t/2)+1)/2; return {
    prop:6, /* spatula */
    shL:46+8*Math.sin(c), shR:60-20*flip+10*Math.sin(c),
    elL:56+16*Math.sin(c), elR:70-30*flip,
    torso:7, head:7, mouth:0.12, smile:0.55, y:-1 };}},
  headshake:{ n:'🙅 Shake head', rig:'human', dur:1.8, pose:t=>({
    head:14*Math.sin(TAU*1.6*t), browTilt:-0.35, smile:-0.1,
    shL:10, shR:10, elL:12, elR:12 }),},
  walkLoop:{ n:'🔁 Walk loop', rig:'human', dur:7.2, pose:(t,f)=>{ const k=(2*f)%1, ph=TAU*k*3;
    const sL=Math.max(0,Math.sin(ph)), sR=Math.max(0,-Math.sin(ph)); return {
    x:-470+940*k,
    hipL:6+27*sL, kneeL:48*sL, hipR:6+27*sR, kneeR:48*sR,
    shL:10+15*Math.sin(ph), shR:10-15*Math.sin(ph), elL:14, elR:14,
    y:-4-4*Math.cos(2*ph), head:3*Math.sin(ph), torso:2*Math.sin(ph+0.8), smile:0.6 };}},
  twirl:{ n:'💃 Twirl', rig:'human', types:['girl'], dur:2.4, pose:t=>{ const ph=TAU*t/1.2; return {
    shL:-92+8*Math.sin(ph), shR:92-8*Math.sin(ph), elL:6, elR:6,
    y:-6-6*Math.abs(Math.sin(ph)), head:9*Math.sin(ph),
    torso:5*Math.sin(ph*2), smile:0.9 };}},
  floss:{ n:'🕺 Floss', rig:'human', types:['boy'], dur:2.4, pose:t=>{ const ph=TAU*t/1.2; return {
    shL:38+52*Math.sin(ph), shR:38+52*Math.sin(ph),
    elL:16, elR:16,
    hipL:8+15*Math.sin(ph), hipR:8-15*Math.sin(ph),
    kneeL:10+8*Math.max(0,Math.sin(ph)), kneeR:10+8*Math.max(0,-Math.sin(ph)),
    y:-3-3*Math.abs(Math.sin(ph)), head:5*Math.sin(ph*0.5), smile:0.85 };}},
  groom:{ n:'🧼 Groom', rig:'quad', types:['cat'], dur:2.8, pose:t=>({
    head:16+3*Math.sin(TAU*1.4*t), mouth:0.25+0.2*Math.abs(Math.sin(TAU*2.8*t)),
    bodyTilt:4, tail:10*Math.sin(TAU*0.7*t) }),},
  dig:{ n:'🐾 Dig', rig:'quad', types:['dog'], dur:2.6, pose:t=>{ const c=TAU*t/0.5; return {
    legFL:22*Math.sin(c), legFR:22*Math.sin(c+Math.PI),
    bodyTilt:9, y:-2-1.5*Math.abs(Math.sin(c*0.5)), tail:14 };}},
  /* ---- quadruped ---- */
  qIdle:{ n:'🐱 Idle', rig:'quad', dur:4, pose:t=>({
    tail:6*Math.sin(TAU*0.5*t), head:4*Math.sin(TAU*0.5*t+1),
    y:-0.6+0.6*Math.sin(TAU*0.8*t) }),},
  qWalk:{ n:'🚶 Walk', rig:'quad', dur:2.4, pose:t=>{ const ph=TAU*t/1.2; return {
    legFL:18*Math.sin(ph), legBR:18*Math.sin(ph),
    legFR:18*Math.sin(ph+Math.PI), legBL:18*Math.sin(ph+Math.PI),
    y:-3-2*Math.abs(Math.sin(2*ph)), head:2*Math.sin(ph), tail:8*Math.sin(ph*0.5) };}},
  qRun:{ n:'🏃 Run', rig:'quad', dur:2.1, pose:t=>{ const ph=TAU*t/0.7; return {
    legFL:28*Math.sin(ph), legBR:28*Math.sin(ph),
    legFR:28*Math.sin(ph+Math.PI), legBL:28*Math.sin(ph+Math.PI),
    y:-6-5*Math.abs(Math.sin(2*ph)), bodyTilt:6, head:-4, tail:-20 };}},
  qWag:{ n:'🐕 Wag', rig:'quad', dur:2, pose:t=>({
    tail:20, y:-2-2*Math.abs(Math.sin(TAU*2*t)),
    head:5*Math.sin(TAU*2*t+1), mouth:0.25+0.15*Math.sin(TAU*4*t) }),},
  qTalk:{ n:'🗣 Meow / bark', rig:'quad', dur:1.4, pose:t=>({
    mouth:0.3+0.5*Math.abs(Math.sin(TAU*3*t)),
    head:4*Math.sin(TAU*2.4*t), tail:8*Math.sin(TAU*2*t) }),},
  /* ---- props / car ---- */
  carDrive:{ n:'🚗 Drive across', rig:'car', dur:4, pose:(t,f)=>({
    x:-480+960*f, y:-2-1.5*Math.abs(Math.sin(TAU*4*t)), tilt:1.5*Math.sin(TAU*2*t) }),},
  carIn:{ n:'🚗 Arrive (stop)', rig:'car', dur:2.2, pose:(t,f)=>({
    x:-560+560*(1-Math.pow(1-f,3)), y:-1.5-1.2*Math.abs(Math.sin(TAU*3*t))*(1-f), tilt:-1.2*(1-f) }),},
  carOut:{ n:'🚗 Drive away', rig:'car', dur:2, pose:(t,f)=>({
    x:560*f*f, y:-1.5-1.5*Math.abs(Math.sin(TAU*3*t))*f, tilt:1.6*f }),},
  ballBounce:{ n:'⚽ Bounce', rig:'prop', dur:2.2, pose:(t,f)=>({
    x:140*f, y:-60*Math.abs(Math.sin(TAU*1.6*t))*(1-f*0.75) }),},
  /* ---- v5: views, sleep, music, tv, narrator ---- */
  walkBack:{ n:'🚶🔙 Walk away (back view)', rig:'human', dur:3, pose:(t,f)=>{ const ph=TAU*t/1.5;
    const sL=Math.max(0,Math.sin(ph)), sR=Math.max(0,-Math.sin(ph)); return {
    view:2, x:-45+95*f,
    hipL:6+24*sL, kneeL:42*sL, hipR:6+24*sR, kneeR:42*sR,
    shL:8+10*Math.sin(ph), shR:8-10*Math.sin(ph), elL:10, elR:10,
    y:-3-3*Math.cos(2*ph), torso:1.5*Math.sin(ph+0.8) };}},
  walkSide:{ n:'🚶➡ Walk past (side view)', rig:'human', dur:3.2, pose:(t,f)=>{ const ph=TAU*t/1.3;
    const sL=Math.max(0,Math.sin(ph)), sR=Math.max(0,-Math.sin(ph)); return {
    view:1, x:-160+320*f, lookX:0.25,
    hipL:6+28*sL, kneeL:50*sL, hipR:6+28*sR, kneeR:50*sR,
    shL:10+14*Math.sin(ph), shR:10-14*Math.sin(ph), elL:14, elR:14,
    y:-4-4*Math.cos(2*ph), head:2*Math.sin(ph), torso:2*Math.sin(ph+0.8), smile:0.5 };}},
  sleep:{ n:'😴 Sleep (on bed)', rig:'human', dur:6, pose:t=>({
    lie:1, blink:1, mouth:0.04, smile:0.1,
    hipL:3, kneeL:4, hipR:5, kneeR:7,
    shL:4, elL:6, shR:6, elR:9,
    head:1.5*Math.cos(TAU*t/4), torso:1.4*Math.sin(TAU*t/4) }),
    postParams:['x','y'],
    post(ch, t0, dur){
      /* align hips to the mattress top (prop rigs draw at 0.34H/302, humans at 0.52H/302) */
      const bed=chars.find(c=>c.type==='bed');
      const m=bodyTypeMul(ch);
      const uH=(540*0.52/302)*(trackVal(ch,'scale',t0,1)||1);
      const y0=(RIG.thigh+RIG.shin)*m - 8; /* floor lie */
      if(bed){
        if(!bed.tracks.scale || !bed.tracks.scale.length) bed.tracks.scale=[{t:0,v:2.55}];
        const uP=(540*0.34/302)*(trackVal(bed,'scale',t0,1)||1);
        const hipPx=Math.max(10, 30*uP-5);
        const y=(RIG.thigh+RIG.shin)*m - hipPx/uH;
        const bx=trackVal(bed,'x',t0,0);
        upsertKey(ch,'y',t0,y); upsertKey(ch,'y',t0+dur,y);
        upsertKey(ch,'x',t0,bx+15); upsertKey(ch,'x',t0+dur,bx+15);
        toast('😴 Sleeping on the bed');
      } else {
        upsertKey(ch,'y',t0,y0); upsertKey(ch,'y',t0+dur,y0);
      }
      project.sfx.push({id:'s'+Date.now()+Math.random(), t:t0+0.5, type:'snore', vol:0.5});
      renderSfxList();
    }},
  music:{ n:'🎧 Listen to music', rig:'human', dur:4.8, pose:t=>{ const ph=TAU*t/0.65; return {
    prop:2, earphones:1,
    head:6*Math.sin(ph), nod:0,
    torso:3.5*Math.sin(ph*0.5+1),
    shL:14+12*Math.sin(ph), shR:14-12*Math.sin(ph),
    elL:26+10*Math.sin(ph+1), elR:30+10*Math.sin(ph+2),
    kneeL:6+6*Math.max(0,Math.sin(ph)), kneeR:6+6*Math.max(0,-Math.sin(ph)),
    y:-2-2*Math.abs(Math.sin(ph)),
    mouth:0.12+0.28*Math.max(0,Math.sin(ph*0.5+1)),
    smile:0.7, lookX:0.12 };}},
  hum:{ n:'🎵 Hum & groove', rig:'human', dur:4, pose:t=>{ const ph=TAU*t/1.1; return {
    mouth:0.07, mouthW:0.8, smile:0.45,
    head:5*Math.sin(ph*0.5), torso:3*Math.sin(ph),
    shL:12+10*Math.sin(ph), shR:12-10*Math.sin(ph),
    elL:18+8*Math.sin(ph+1), elR:18-8*Math.sin(ph+1),
    kneeL:6+6*Math.max(0,Math.sin(ph)), kneeR:6+6*Math.max(0,-Math.sin(ph)),
    y:-1-1.8*Math.abs(Math.sin(ph)) };}},
  watchTV:{ n:'📺 Watch TV (remote)', rig:'human', dur:5, pose:t=>{ const press=Math.max(0,Math.sin(TAU*t/1.6))>0.92?1:0; return {
    hipL:88, kneeL:84, hipR:92, kneeR:86,
    prop:9,
    shR:34+press*8, elR:28+press*20,
    shL:12+3*Math.sin(TAU*t), elL:16,
    head:2.5*Math.sin(TAU*t/2.5), torso:2,
    mouth:0.08+0.22*Math.max(0,Math.sin(TAU*t/2.3)),
    smile:0.5 };},
    postParams:['x','y','lookX'],
    post(ch, t0, dur){
      const chair=chars.find(c=>c.type==='chair'), tv=chars.find(c=>c.type==='tv');
      const uH=(540*0.52/302)*(trackVal(ch,'scale',t0,1)||1);
      const y=(RIG.thigh+RIG.shin)*bodyTypeMul(ch)-9.2; /* floor sit */
      upsertKey(ch,'y',t0,y); upsertKey(ch,'y',t0+dur,y);
      if(chair){
        if(!chair.tracks.scale || !chair.tracks.scale.length) chair.tracks.scale=[{t:0,v:2.2}];
        const uP=(540*0.34/302)*(trackVal(chair,'scale',t0,1)||1);
        const seatPx=10*uP-2;
        const cy=(RIG.thigh+RIG.shin)*bodyTypeMul(ch) - seatPx/uH;
        const cx=trackVal(chair,'x',t0,0);
        upsertKey(ch,'y',t0,cy); upsertKey(ch,'y',t0+dur,cy);
        upsertKey(ch,'x',t0,cx); upsertKey(ch,'x',t0+dur,cx);
      }
      if(tv){
        const me=trackVal(ch,'x',t0,0), tx=trackVal(tv,'x',t0,0);
        const lx=tx>me? 0.7 : -0.7;
        upsertKey(ch,'lookX',t0,lx); upsertKey(ch,'lookX',t0+dur,lx);
      }
      if(chair) toast('📺 Sitting on the chair, remote in hand');
    }},
  narrate:{ n:'📖 Story narrator (sits)', rig:'human', dur:6, pose:t=>{ const ph=TAU*t/1.4; return {
    hipL:88, kneeL:84, hipR:92, kneeR:86,
    shR:38+26*Math.sin(ph), elR:70+30*Math.sin(ph+1),
    shL:20+10*Math.sin(ph+0.6), elL:34+14*Math.sin(ph+2),
    head:6*Math.sin(ph*0.7), torso:3*Math.sin(ph*0.5),
    browY:0.25+0.2*Math.sin(ph*0.5+1),
    mouth:0.22+0.3*Math.abs(Math.sin(ph*1.3)),
    smile:0.45 };},
    postParams:['x','y'],
    post(ch, t0, dur){
      const chair=chars.find(c=>c.type==='chair');
      const uH=(540*0.52/302)*(trackVal(ch,'scale',t0,1)||1);
      const y=(RIG.thigh+RIG.shin)*bodyTypeMul(ch)-9.2;
      upsertKey(ch,'y',t0,y); upsertKey(ch,'y',t0+dur,y);
      if(chair){
        if(!chair.tracks.scale || !chair.tracks.scale.length) chair.tracks.scale=[{t:0,v:2.2}];
        const uP=(540*0.34/302)*(trackVal(chair,'scale',t0,1)||1);
        const seatPx=10*uP-2;
        const cy=(RIG.thigh+RIG.shin)*bodyTypeMul(ch) - seatPx/uH;
        const cx=trackVal(chair,'x',t0,0);
        upsertKey(ch,'y',t0,cy); upsertKey(ch,'y',t0+dur,cy);
        upsertKey(ch,'x',t0,cx); upsertKey(ch,'x',t0+dur,cx);
        toast('📖 Narrating from the chair');
      }
    }},
};
function bodyTypeMul(ch){ return ch.bodyType==='baby'?0.62 : ch.bodyType==='grandpa'?0.96 : 1; }
function bakePreset(ch, key, extra, silent, t0){
  if(!ch) return;
  const pr=PRESETS[key];
  if(pr.rig!==ch.rig){ toast(`${pr.n} doesn't fit a ${KINDS[ch.type].label}`); return; }
  if(t0===undefined) t0=project.t;
  const dur=pr.dur;
  if(t0+dur>project.duration){
    project.duration=Math.min(3000, Math.round((t0+dur)*10)/10);
    $('durInput').value=project.duration;
  }
  clearRegion(ch, t0-0.02, t0+dur+0.02);
  const base=defPose(ch.rig);
  if(extra) Object.assign(base, extra);
  const N=Math.max(24, Math.round(dur*30));
  for(let i=0;i<=N;i++){
    const pose=Object.assign({}, base, pr.pose(dur*i/N, i/N));
    snapshotKeys(ch, t0+dur*i/N, pose);
  }
  if(pr.post){
    for(const p of (pr.postParams||[])){
      ch.tracks[p]=(ch.tracks[p]||[]).filter(k=> k.t<t0-0.05 || k.t>t0+dur+0.05);
    }
    pr.post(ch, t0, dur);
  }
  livePose=null;
  refreshSliders(); drawTimeline();
  if(!silent) toast(`${pr.n} → ${ch.name} @ ${t0.toFixed(2)}s (${dur}s)`);
}
function bakeWalkTo(ch, targetX, t0, thenSit){
  if(!ch || ch.rig!=='human') return 0;
  const cur=trackVal(ch,'x',t0,0);
  const dist=Math.abs(targetX-cur);
  const dur=clamp(dist/280, 1.2, 6);
  if(t0+dur>project.duration){
    project.duration=Math.min(3000, Math.round((t0+dur)*10)/10);
    $('durInput').value=project.duration;
  }
  clearRegion(ch, t0-0.02, t0+dur+0.02);
  const base=defPose('human');
  const N=Math.max(24, Math.round(dur*30));
  for(let i=0;i<=N;i++){
    const u=i/N, tt=t0+dur*u;
    const ph=TAU*tt/1.2;
    const sL=Math.max(0,Math.sin(ph)), sR=Math.max(0,-Math.sin(ph));
    const pose=Object.assign({}, base, {
      x: cur+(targetX-cur)*smooth(u),
      view:1, lookX:0.2,
      hipL:6+27*sL, kneeL:48*sL, hipR:6+27*sR, kneeR:48*sR,
      shL:10+15*Math.sin(ph), shR:10-15*Math.sin(ph), elL:14, elR:14,
      y:-4-4*Math.cos(2*ph), head:3*Math.sin(ph), torso:2*Math.sin(ph+0.8), smile:0.6,
    });
    snapshotKeys(ch, tt, pose);
  }
  if(thenSit){
    project.t=t0+dur;
    bakePreset(ch,'sit',{x:targetX}, true, t0+dur);
  }
  project.t=t0;
  refreshSliders(); drawTimeline();
  return dur;
}
function renderActions(){
  const ch=selChar();
  const grid=$('presetGrid'); grid.innerHTML='';
  if(!ch) return;
  refreshPartnerSelect();
  let any=false;
  for(const key in PRESETS){
    const pr=PRESETS[key];
    if(pr.rig!==ch.rig) continue;
    if(pr.types && !pr.types.includes(ch.type)) continue;
    if(ch.rig==='prop' && ch.type!=='ball') continue;
    any=true;
    const b=document.createElement('button');
    b.className='btn small'; b.textContent=pr.n;
    b.addEventListener('click', ()=>{ pushUndo(); bakePreset(selChar(), key); });
    grid.appendChild(b);
  }
  if(!any) grid.innerHTML='<p class="note">This prop is static — drag it with ✋ Rig or animate Move X / Lift with auto-key.</p>';
}

/* ---------------- pair scenes (greet / look / converse / follow / wake) ---------------- */
function refreshPartnerSelect(){
  const sel=$('partnerSel'); if(!sel) return;
  const cur=selChar();
  const others=chars.filter(c=>c!==cur && c.rig==='human');
  const prevVal=sel.value;
  sel.innerHTML = others.length
    ? others.map(c=>`<option value="${c.id}">${c.name}</option>`).join('')
    : '<option value="">— add another human —</option>';
  if(others.some(c=>c.id===prevVal)) sel.value=prevVal;
}
function pairChars(){
  const a=selChar();
  const b=charById($('partnerSel').value);
  if(!a || !b || a===b || a.rig!=='human' || b.rig!=='human') return null;
  return [a,b];
}
/* generic walk bake between two x positions in a fixed window */
function bakeHumanWalk(ch, x1, t0, dur, faceDir){
  const x0=trackVal(ch,'x',t0,0);
  clearRegion(ch, t0-0.02, t0+dur+0.02);
  const base=defPose('human');
  const N=Math.max(24, Math.round(dur*30));
  for(let i=0;i<=N;i++){
    const u=i/N, tt=t0+dur*u;
    const ph=TAU*tt/1.2;
    const sL=Math.max(0,Math.sin(ph)), sR=Math.max(0,-Math.sin(ph));
    const pose=Object.assign({}, base, {
      x: x0+(x1-x0)*smooth(u),
      hipL:6+27*sL, kneeL:48*sL, hipR:6+27*sR, kneeR:48*sR,
      shL:10+15*Math.sin(ph), shR:10-15*Math.sin(ph), elL:14, elR:14,
      y:-4-4*Math.cos(2*ph), head:3*Math.sin(ph), torso:2*Math.sin(ph+0.8), smile:0.6,
      lookX: faceDir||0,
    });
    snapshotKeys(ch, tt, pose);
  }
  livePose=null;
}
function ensureDuration(end){
  if(end>project.duration){
    project.duration=Math.min(3000, Math.round((end)*10)/10);
    $('durInput').value=project.duration;
  }
}
function bakePair(kind, t0Override, pairOverride){
  const pr2=pairOverride || pairChars();
  if(!pr2){ toast('Pick a partner (two human characters needed)'); return; }
  const [a,b]=pr2;
  pushUndo();
  if(project.playing) pause();
  const t0=(t0Override!==undefined)?t0Override:project.t;
  const ax=trackVal(a,'x',t0,0), bx=trackVal(b,'x',t0,0);
  if(kind==='greet'){
    const mid=(ax+bx)/2;
    const d1=clamp(Math.abs(mid-70-ax)/280, 1.2, 6);
    const d2=clamp(Math.abs(mid+70-bx)/280, 1.2, 6);
    const dw=Math.max(d1,d2);
    ensureDuration(t0+dw+2.4);
    bakeHumanWalk(a, mid-70, t0, dw, 0.45);
    bakeHumanWalk(b, mid+70, t0, dw, -0.45);
    for(const [c,dir] of [[a,0.5],[b,-0.5]]){
      bakePreset(c,'wave',{x:mid+dir*70, lookX:dir}, true, t0+dw);
      upsertKey(c,'smile',t0+dw,0.85);
    }
    toast(`👋 ${a.name} & ${b.name} greet at ${t0.toFixed(1)}s`);
  } else if(kind==='look'){
    const dur=3;
    ensureDuration(t0+dur);
    const dir=(ax<=bx)?1:-1;
    for(const [c,d] of [[a,dir],[b,-dir]]){
      clearRegion(c,t0-0.02,t0+dur+0.02);
      for(let i=0;i<=12;i++){
        const u=i/12;
        snapshotKeys(c, t0+dur*u, {
          lookX:d, head:d*5, smile:0.65, torso:0, y:0,
        });
      }
    }
    toast(`👀 They look at each other @ ${t0.toFixed(1)}s`);
  } else if(kind==='converse'){
    const dur=6;
    ensureDuration(t0+dur);
    bakeConversation(a,b,t0,dur);
    toast(`💬 ${a.name} & ${b.name} talk @ ${t0.toFixed(1)}s (${dur}s)`);
  } else if(kind==='follow'){
    const dirTo=(bx>=ax)?1:-1;
    const x1=clamp(ax+dirTo*560, -500, 500);
    const d1=clamp(Math.abs(x1-ax)/280, 1.5, 10);
    ensureDuration(t0+d1+1.3);
    bakeHumanWalk(a, x1, t0, d1, 0);
    bakeHumanWalk(b, x1-dirTo*110, t0+1.1, d1, 0);
    toast(`🚶 ${b.name} follows ${a.name} @ ${t0.toFixed(1)}s`);
  } else if(kind==='wake'){
    const [sleeper,waker] = (a.tracks.head||[]).length>(b.tracks.head||[]).length ? [b,a] : [a,b];
    const dir = (trackVal(sleeper,'x',t0,0) >= trackVal(waker,'x',t0,0)) ? 1 : -1;
    const dur=4;
    ensureDuration(t0+dur);
    project.t=t0;
    bakePreset(sleeper,'sleepnap',{x:trackVal(sleeper,'x',t0,0)}, true, t0);
    const wx=trackVal(waker,'x',t0,0);
    clearRegion(waker, t0-0.02, t0+dur+0.02);
    const N=Math.round(dur*30);
    for(let i=0;i<=N;i++){
      const u=i/N, tt=t0+dur*u;
      const shake=Math.sin(TAU*1.8*tt);
      snapshotKeys(waker, tt, {
        x:wx, y:-2,
        torso:7*dir, head:6*dir,
        shR: dir>0? 105+10*shake : 15, elR: dir>0? 35+22*Math.abs(shake) : 12,
        shL: dir<0? 105-10*shake : 15, elL: dir<0? 35+22*Math.abs(shake) : 12,
        hipL:4, hipR:4, kneeL:6, kneeR:6,
        browY:0.4, mouth:0.25, smile:0.35,
        lookX: dir*0.6,
      });
    }
    toast(`⏰ ${waker.name} wakes ${sleeper.name} @ ${t0.toFixed(1)}s`);
  }
  project.t=t0;
  refreshSliders(); drawTimeline();
}
/* two people talking to each other with gestures, nods, looks */
function bakeConversation(a, b, t0, dur){
  const dirA = trackVal(a,'x',t0,0)<=trackVal(b,'x',t0,0) ? 1 : -1;
  for(const [c,dir,phase] of [[a,dirA,0],[b,-dirA,1]]){
    clearRegion(c, t0-0.02, t0+dur+0.02);
    const base=defPose('human');
    const N=Math.round(dur*30);
    for(let i=0;i<=N;i++){
      const u=i/N, tt=t0+dur*u;
      const speaking = (Math.floor(u*2)%2)===phase;
      const pose=Object.assign({}, base, {
        lookX:dir*0.55, head:dir*3+ (speaking? 2*Math.sin(TAU*0.9*tt) : 6*Math.sin(TAU*0.7*tt)),
        torso:1.5*dir, smile: speaking?0.55:0.4,
        mouth: speaking? clamp(0.25+0.45*Math.abs(Math.sin(TAU*2.4*tt))*(0.5+0.5*Math.sin(TAU*0.8*tt)),0,1)
                       : 0.06,
        browY: speaking? 0.2+0.12*Math.sin(TAU*1.2*tt) : 0.1,
        shL: speaking? 34+12*Math.sin(TAU*0.9*tt) : 12,
        elL: speaking? 62+26*Math.sin(TAU*1.3*tt) : 16,
        shR: speaking? 34+12*Math.sin(TAU*0.9*tt+2) : 12,
        elR: speaking? 62+26*Math.sin(TAU*1.3*tt+1) : 16,
        y:-1.5,
      });
      snapshotKeys(c, tt, pose);
    }
  }
  livePose=null;
}
document.querySelectorAll('#pairRow [data-pair]').forEach(btn=>{
  btn.addEventListener('click', ()=>bakePair(btn.dataset.pair));
});
$('walkToBtn').addEventListener('click', ()=>{
  const ch=selChar();
  if(!ch || ch.rig!=='human'){ toast('Pick a human character first'); return; }
  const prop=chars.find(c=>c.visible && ['house','bed','tree','ball','car'].includes(c.type));
  if(!prop){ toast('Add a house / bed / car / tree / ball prop first (Cast tab)'); return; }
  pushUndo();
  const propX=prop.tracks.x && prop.tracks.x.length ? trackVal(prop,'x',project.t,0) : 0;
  const targetX=propX-130;
  const dur=bakeWalkTo(ch, targetX, project.t, prop.type==='bed');
  if(dur) toast(`🚶 ${ch.name} walks to ${prop.name} (${dur.toFixed(1)}s)`);
});
$('clearCharAnim').addEventListener('click', ()=>{
  const ch=selChar(); if(!ch) return;
  pushUndo();
  clearCharTracks(ch); livePose=null;
  refreshSliders(); drawTimeline();
  toast(`Cleared ${ch.name}'s animation`);
});

/* ---------------- expressions ---------------- */
const EXPRS = {
  grin:      { n:'😀 Grin',      p:{smile:1, mouth:0.15, mouthW:1.15, browY:0.2} },
  cry:       { n:'😢 Cry',       p:{tears:1, smile:-0.75, browTilt:-0.8, eyeShape:-0.5, mouth:0.12, blush:0.3} },
  sad:       { n:'🥲 Sad',       p:{tears:0.3, smile:-0.55, browTilt:-0.6, eyeShape:-0.35} },
  angry:     { n:'😠 Angry',     p:{browTilt:0.9, browY:-0.35, smile:-0.35, mouthW:0.9} },
  surprised: { n:'😮 Surprised', p:{browY:0.85, mouth:0.5, mouthW:0.85, smile:0, eyeShape:0.1} },
  sleepy:    { n:'😴 Sleepy',    p:{eyeShape:-0.95, browY:-0.2, smile:0.2} },
  wink:      { n:'😉 Wink',      p:{blink:1, smile:0.6}, release:{blink:0, dt:0.45} },
  blush:     { n:'😊 Blush',     p:{blush:0.85, smile:0.7, browY:0.15} },
  tongue:    { n:'😜 Tongue',    p:{mouth:0.35, tongue:1, smile:0.5, browY:0.2} },
  meh:       { n:'😒 Meh',       p:{smile:-0.15, browY:-0.1, mouthW:1.15, eyeShape:-0.2} },
  determined:{ n:'😤 Determined',p:{browTilt:0.7, browY:-0.25, smile:0.25, mouthW:0.85} },
  scared:    { n:'😨 Scared',    p:{browY:0.75, browTilt:0.25, mouth:0.45, mouthW:0.9, smile:-0.35, eyeShape:0.15} },
};
function bakeExpression(ch, key){
  const ex=EXPRS[key];
  if(!ch || ch.rig!=='human'){ toast('Expressions work on human characters'); return; }
  pushUndo();
  if(project.playing) pause();
  for(const p in ex.p) upsertKey(ch, p, project.t, ex.p[p]);
  if(ex.release) for(const p in ex.release){
    if(p==='dt') continue;
    upsertKey(ch, p, project.t+ex.release.dt, ex.release[p]);
  }
  livePose=null;
  refreshSliders(); drawTimeline();
  toast(`${ex.n} → ${ch.name} @ ${project.t.toFixed(2)}s`);
}
(function buildFaceGrid(){
  const grid=$('faceGrid');
  for(const key in EXPRS){
    const b=document.createElement('button');
    b.className='btn small'; b.textContent=EXPRS[key].n;
    b.addEventListener('click', ()=>bakeExpression(selChar(), key));
    grid.appendChild(b);
  }
})();

/* ---------------- copy / paste / mirror pose ---------------- */
let copiedPose=null;
$('copyPoseBtn').addEventListener('click', ()=>{
  const ch=selChar(); if(!ch) return;
  copiedPose=evalPose(ch, project.t);
  if(livePose) Object.assign(copiedPose, livePose);
  toast('⧉ Pose copied');
});
$('pastePoseBtn').addEventListener('click', ()=>{
  const ch=selChar(); if(!ch) return;
  if(!copiedPose){ toast('Copy a pose first'); return; }
  pushUndo();
  snapshotKeys(ch, project.t, copiedPose);
  refreshSliders(); drawTimeline();
  toast('⤵ Pose pasted as keyframes');
});
$('mirrorPoseBtn').addEventListener('click', ()=>{
  const ch=selChar(); if(!ch || ch.rig!=='human') return;
  pushUndo();
  const pose=evalPose(ch, project.t);
  if(livePose) Object.assign(pose, livePose);
  const swap={shL:'shR', elL:'elR', hipL:'hipR', kneeL:'kneeR'};
  const out={};
  for(const a in swap){
    out[a]=pose[swap[a]];
    out[swap[a]]=pose[a];
  }
  snapshotKeys(ch, project.t, out);
  refreshSliders(); drawTimeline();
  toast('⇄ Limbs mirrored');
});

/* ---------------- right panel buttons ---------------- */
$('autoKey').addEventListener('change', e=>{ project.autoKey=e.target.checked; });
$('addKeyBtn').addEventListener('click', ()=>{
  const ch=selChar(); if(!ch) return;
  pushUndo();
  const pose=evalPose(ch, project.t);
  if(livePose) Object.assign(pose, livePose);
  snapshotKeys(ch, project.t, pose);
  livePose=null;
  toast(`🔑 Key @ ${project.t.toFixed(2)}s on ${ch.name}`);
  drawTimeline();
});
$('delKeyBtn').addEventListener('click', ()=>{
  const ch=selChar(); if(!ch) return;
  pushUndo();
  const n=deleteKeysAt(ch, project.t);
  toast(n?`Deleted ${n} keys @ ${project.t.toFixed(2)}s`:'No keys at the playhead');
  refreshSliders(); drawTimeline();
});
$('resetPoseBtn').addEventListener('click', ()=>{
  const ch=selChar(); if(!ch) return;
  pushUndo();
  if(project.autoKey) snapshotKeys(ch, project.t, defPose(ch.rig));
  else livePose=defPose(ch.rig);
  refreshSliders(); drawTimeline();
});

/* ---------------- footer / transport ---------------- */
$('playBtn').addEventListener('click', ()=>project.playing?pause():play());
$('stopBtn').addEventListener('click', stopAll);
$('loopChk').addEventListener('change', e=>{ project.loop=e.target.checked; });
$('durInput').addEventListener('change', e=>{
  project.duration=clamp(parseFloat(e.target.value)||6, 1, 3000);
  e.target.value=project.duration;
  if(project.t>project.duration) project.t=project.duration;
});
$('timeInput').addEventListener('change', e=>{
  project.t=clamp(parseFloat(e.target.value)||0, 0, project.duration);
  livePose=null;
  refreshSliders();
});
$('speedSelect').addEventListener('change', e=>{ project.speed=parseFloat(e.target.value); });
function jumpKey(dir){
  const ch=selChar(); if(!ch) return;
  const kt=keyTimes(ch);
  if(!kt.length){ toast('No keyframes on this character yet'); return; }
  let target=null;
  if(dir<0) target=[...kt].reverse().find(t=>t<project.t-0.02);
  else target=kt.find(t=>t>project.t+0.02);
  if(target===undefined){ toast(dir<0?'Already at first key':'Already at last key'); return; }
  project.t=target; livePose=null; refreshSliders();
}
$('keyPrevBtn').addEventListener('click', ()=>jumpKey(-1));
$('keyNextBtn').addEventListener('click', ()=>jumpKey(1));
window.addEventListener('keydown', e=>{
  const tag=e.target.tagName;
  if((e.ctrlKey||e.metaKey) && e.code==='KeyZ' && !/INPUT|TEXTAREA/.test(tag)){
    e.preventDefault(); e.shiftKey?redo():undo(); return;
  }
  if((e.ctrlKey||e.metaKey) && e.code==='KeyY' && !/INPUT|TEXTAREA/.test(tag)){
    e.preventDefault(); redo(); return;
  }
  if(e.code==='Space' && !/INPUT|SELECT|TEXTAREA|BUTTON/.test(tag)){
    e.preventDefault();
    if(project.playing) pause(); else play();
  }
});

/* ---------------- timeline ---------------- */
let tlDpr=1;
function sizeTimeline(){
  const wrap=$('tlWrap'), cv=$('tlCanvas');
  const r=wrap.getBoundingClientRect();
  tlDpr=window.devicePixelRatio||1;
  cv.width=Math.max(50,Math.round(r.width*tlDpr));
  cv.height=Math.round(128*tlDpr);
}
function diamond(ctx,x,y,s){
  ctx.beginPath();
  ctx.moveTo(x,y-s); ctx.lineTo(x+s,y); ctx.lineTo(x,y+s); ctx.lineTo(x-s,y);
  ctx.closePath(); ctx.fill();
}
function drawTimeline(){
  const cv=$('tlCanvas'), ctx=cv.getContext('2d');
  const W=cv.width/tlDpr, H=cv.height/tlDpr;
  ctx.setTransform(tlDpr,0,0,tlDpr,0,0);
  ctx.clearRect(0,0,W,H);
  const dur=project.duration;
  const X=t=>10+(W-20)*(t/dur);

  ctx.textAlign='center'; ctx.font='10px ui-monospace,Menlo,monospace';
  const step = dur>600?120 : dur>240?60 : dur>90?30 : dur>40?10 : dur>16?5 : dur>8?2 : 1;
  for(let s=0;s<=dur+0.001;s+=step){
    const xx=X(s);
    ctx.fillStyle='#8b93a7'; ctx.fillText(s+'s', xx, 12);
    ctx.strokeStyle='#242b3d'; ctx.lineWidth=1;
    ctx.beginPath(); ctx.moveTo(xx,15); ctx.lineTo(xx,H-4); ctx.stroke();
  }

  const rows=chars.slice(0,6);
  rows.forEach((ch,i)=>{
    const y=28+i*16;
    ctx.fillStyle= ch.id===selectedCharId ? '#2a2440' : '#1a1f2e';
    ctx.fillRect(6,y-8,W-12,15);
    ctx.fillStyle= ch.visible ? '#c6cbd9' : '#5b6478';
    ctx.textAlign='left'; ctx.font='10px sans-serif';
    ctx.fillText(KINDS[ch.type].emoji+' '+ch.name, 12, y+3);
    const kt=keyTimes(ch);
    const stride=Math.max(1,Math.ceil(kt.length/140));
    ctx.fillStyle= ch.id===selectedCharId ? '#9d85ff' : '#5b6478';
    for(let j=0;j<kt.length;j+=stride) diamond(ctx, X(kt[j]), y, 4);
  });

  project.audios.slice(0,3).forEach((au,i)=>{
    const y=28+rows.length*16+8+i*24;
    ctx.fillStyle='#c3effa'; ctx.textAlign='left'; ctx.font='10px sans-serif';
    ctx.fillText('🎵 '+au.name+(au.charId?' → '+((charById(au.charId)||{}).name||''):' → nobody'), 12, y-6);
    ctx.strokeStyle='#22d3ee'; ctx.lineWidth=1;
    ctx.beginPath();
    const ad=Math.min(au.buffer.duration, dur);
    for(let x0=0;x0<W-20;x0+=2){
      const t=ad*x0/(W-20);
      const v=envAt(au,t)*(0.5+au.sens*0.35);
      ctx.lineTo(10+x0, y+8-Math.min(8, v*9));
    }
    ctx.stroke();
    ctx.strokeStyle='#22d3ee55';
    ctx.beginPath(); ctx.moveTo(10,y+8); ctx.lineTo(W-10,y+8); ctx.stroke();
  });

  const px=X(project.t);
  ctx.strokeStyle='#ff5c7a'; ctx.lineWidth=2;
  ctx.beginPath(); ctx.moveTo(px,4); ctx.lineTo(px,H-4); ctx.stroke();
  ctx.fillStyle='#ff5c7a';
  ctx.beginPath(); ctx.moveTo(px-5,0); ctx.lineTo(px+5,0); ctx.lineTo(px,9); ctx.fill();
}
let scrub=null;
function scrubTo(e, snap){
  const cv=$('tlCanvas');
  const r=cv.getBoundingClientRect();
  const W=cv.width/tlDpr;
  const fx=clamp((e.clientX-r.left)*(W/r.width)-10, 0, W-20)/(W-20);
  let t=fx*project.duration;
  if(snap){
    const rows=chars.slice(0,6);
    const yLocal=(e.clientY-r.top)*(128/r.height);
    const idx=Math.floor((yLocal-20)/16);
    if(idx>=0 && idx<rows.length){
      const ch=rows[idx];
      let best=null, bestD=8/tlDpr;
      for(const kt of keyTimes(ch)){
        const d=Math.abs(X(kt)*(r.width/W)+10*(r.width/W)- (e.clientX-r.left));
        if(d<bestD){ bestD=d; best=kt; }
      }
      if(best!==null) t=best;
    }
  }
  project.t=clamp(t,0,project.duration);
  livePose=null;
  refreshSliders();
}
$('tlCanvas').addEventListener('pointerdown', e=>{
  if(project.exporting) return;
  scrub={was:project.playing};
  pause();
  $('tlCanvas').setPointerCapture(e.pointerId);
  scrubTo(e, true);
});
$('tlCanvas').addEventListener('pointermove', e=>{ if(scrub) scrubTo(e, false); });
$('tlCanvas').addEventListener('pointerup', ()=>{
  if(scrub){ if(scrub.was) play(); scrub=null; }
});

/* ---------------- audio UI (per-track editing) ---------------- */
function renderAudioList(){
  const box=$('audioList'); box.innerHTML='';
  if(!project.audios.length){
    box.innerHTML='<p class="note">No audio uploaded yet.</p>'; return;
  }
  for(const au of project.audios){
    const row=document.createElement('div'); row.className='audio-row';
    const opts=['<option value="">— nobody —</option>']
      .concat(chars.map(c=>`<option value="${c.id}" ${au.charId===c.id?'selected':''}>${c.name}</option>`)).join('');
    const rates=[0.5,0.75,1,1.25,1.5,2].map(r=>`<option value="${r}" ${au.rate===r?'selected':''}>${r}×</option>`).join('');
    row.innerHTML=`
      <button class="ar-del" title="Remove audio">✕</button>
      <div class="ar-name">🎵 ${au.name} <button class="btn small" data-aud title="Preview from trim start" style="padding:1px 7px;margin-left:6px">▶</button></div>
      <select>${opts}</select>
      <div class="kv" style="margin-top:7px">
        <span>Mouth sens</span><input type="range" class="a-sens" min="0.5" max="3" step="0.1" value="${au.sens}">
        <span>Volume</span><input type="range" class="a-vol" min="0" max="1.5" step="0.05" value="${au.volume!==undefined?au.volume:1}">
        <span>Start at</span><input type="number" class="a-off" min="0" max="3000" step="0.1" value="${au.offset||0}" style="width:100%">
        <span>Trim start</span><input type="number" class="a-ts" min="0" max="${Math.max(0,au.buffer.duration-0.2).toFixed(2)}" step="0.1" value="${au.trimStart||0}" style="width:100%">
        <span>Trim end</span><input type="number" class="a-te" min="0" max="${Math.max(0,au.buffer.duration-0.2).toFixed(2)}" step="0.1" value="${au.trimEnd||0}" style="width:100%">
        <span>Speed</span><select class="a-rate">${rates}</select>
      </div>
      <div class="note" style="margin-top:5px">${au.buffer.duration.toFixed(1)}s clip${au.charId?` → ${(charById(au.charId)||{}).name||'?'}`:''}</div>`;
    row.querySelector('select').addEventListener('change', e=>{
      au.charId=e.target.value||null;
      row.querySelector('.note').textContent=`${au.buffer.duration.toFixed(1)}s clip${au.charId?` → ${(charById(au.charId)||{}).name||'?'}`:''}`;
      syncCharList(); drawTimeline();
    });
    row.querySelector('[data-aud]').addEventListener('click', ()=>auditionAudio(au));
    row.querySelector('.a-sens').addEventListener('input', e=>{ au.sens=parseFloat(e.target.value); drawTimeline(); });
    row.querySelector('.a-vol').addEventListener('input', e=>{ au.volume=parseFloat(e.target.value); });
    row.querySelector('.a-off').addEventListener('change', e=>{ au.offset=clamp(parseFloat(e.target.value)||0,0,3000); drawTimeline(); });
    row.querySelector('.a-ts').addEventListener('change', e=>{ au.trimStart=clamp(parseFloat(e.target.value)||0,0,Math.max(0,au.buffer.duration-0.2)); drawTimeline(); });
    row.querySelector('.a-te').addEventListener('change', e=>{ au.trimEnd=clamp(parseFloat(e.target.value)||0,0,Math.max(0,au.buffer.duration-0.2)); drawTimeline(); });
    row.querySelector('.a-rate').addEventListener('change', e=>{ au.rate=parseFloat(e.target.value); drawTimeline(); });
    row.querySelector('.ar-del').addEventListener('click', ()=>{
      stopAudio();
      project.audios=project.audios.filter(a=>a!==au);
      renderAudioList(); drawTimeline(); syncCharList();
    });
    box.appendChild(row);
  }
}
$('audioUploadBtn').addEventListener('click', ()=>$('audioUpload').click());
$('audioUpload').addEventListener('change', async e=>{
  const f=e.target.files[0]; if(!f) return;
  try{
    toast('Decoding audio…');
    const au=await loadAudioFile(f);
    project.audios.push(au);
    renderAudioList(); drawTimeline();
    toast(`🎵 ${au.name} loaded — assign it to a character below`);
  }catch(err){ toast('Could not decode that audio file'); }
  e.target.value='';
});

/* ---------------- mocap UI ---------------- */
$('videoUploadBtn').addEventListener('click', ()=>$('videoUpload').click());
$('videoUpload').addEventListener('change', e=>{
  const f=e.target.files[0]; if(!f) return;
  toast(`Cloning motion from ${f.name}…`);
  openMocapWizard(f).catch(err=>{
    $('mpModal').classList.add('hidden');
    toast('❌ '+(err.message||'Could not read that video')+' — use mp4/webm with a person visible');
  });
  e.target.value='';
});
$('webCamBtn').addEventListener('click', ()=>{
  if(wcActive) stopWebcam(true);
  else startWebcam();
});
$('faceCamBtn').addEventListener('click', ()=>{
  if(fcActive){ fcActive=false; }
  else startFaceMocap();
});

/* ---------------- scene / weather / camera UI ---------------- */
$('sceneSelect').addEventListener('change', e=>{ project.scene=e.target.value; });
$('weatherSelect').addEventListener('change', e=>{ project.weather=e.target.value; });
$('bgUploadBtn').addEventListener('click', ()=>$('bgUpload').click());
$('bgUpload').addEventListener('change', e=>{
  const f=e.target.files[0]; if(!f) return;
  const img=new Image();
  img.onload=()=>{
    project.bgImage=img;
    project.scene='custom';
    $('sceneSelect').value='custom';
    toast('🖼️ Custom background set');
  };
  img.src=URL.createObjectURL(f);
  e.target.value='';
});
$('onionChk').addEventListener('change', e=>{ project.onion=e.target.checked; });

/* ---------------- header ---------------- */
$('aspectSeg').addEventListener('click', e=>{
  const b=e.target.closest('button'); if(!b) return;
  project.aspect=b.dataset.a;
  [...$('aspectSeg').children].forEach(x=>x.classList.toggle('on', x===b));
  sizeStage();
});
$('snapBtn').addEventListener('click', ()=>{
  const cv=$('stage');
  cv.toBlob(b=>{ downloadBlob(b, `stick-studio-${Date.now()}.png`); toast('📸 Snapshot saved'); }, 'image/png');
});

/* ---------------- pointer rig on the stage ---------------- */
let rigDrag=null;
function stagePt(e){
  const cv=$('stage');
  const r=cv.getBoundingClientRect();
  const W=cv.width/stageDpr, H=cv.height/stageDpr;
  return { x:(e.clientX-r.left)*W/r.width, y:(e.clientY-r.top)*H/r.height, W, H };
}
function sceneGy(H){ return H*(SCENES[project.scene]||SCENES.studio).g; }
function nearestChar(x,y){
  let best=null, bestD=1e9;
  for(const ch of chars){
    if(!ch.visible) continue;
    const W=stagePtCache.W, H=stagePtCache.H, gy=sceneGy(H);
    let ax, ay, rad2;
    if(ch.rig==='human'){
      const pose=evalPose(ch,project.t);
      const J=computeHuman(ch,pose,W,H,gy);
      ax=(J.px+J.hc.x)/2; ay=(J.py+J.hc.y)/2;
      rad2=Math.max(60, 120*J.u);
    } else if(ch.rig==='quad'){
      const pose=evalPose(ch,project.t);
      const J=computeQuad(ch,pose,W,H,gy,project.t);
      ax=J.px; ay=J.by; rad2=Math.max(60, 130*J.u);
    } else {
      const pose=evalPose(ch,project.t);
      ax=W/2+pose.x*(W/1200);
      const u=(H*0.34/302)*pose.scale;
      ay=gy-50*u+pose.y*u;
      rad2=Math.max(70, 160*u);
    }
    const d=Math.hypot(x-ax,y-ay);
    if(d<rad2 && d<bestD){ bestD=d; best=ch; }
  }
  return best;
}
let stagePtCache={W:960,H:540};
function rigHit(ch, x, y, W, H){
  const gy=sceneGy(H);
  if(ch.rig==='human'){
    const J=computeHuman(ch, evalPose(ch,project.t), W, H, gy);
    const r=Math.max(26, 40*J.u);
    const cands=[
      {x:J.wrL.x,y:J.wrL.y,type:'armL'},
      {x:J.wrR.x,y:J.wrR.y,type:'armR'},
      {x:J.anL.x,y:J.anL.y,type:'legL'},
      {x:J.anR.x,y:J.anR.y,type:'legR'},
      {x:J.hc.x,y:J.hc.y,type:'head',r:Math.max(r,J.hr*1.2)},
      {x:lerp(J.px,J.neck.x,0.45),y:lerp(J.py,J.neck.y,0.45),type:'move'},
      {x:J.px,y:J.py,type:'move'},
    ];
    let best=null, bd=1e9;
    for(const c of cands){
      const d=Math.hypot(x-c.x,y-c.y);
      if(d<(c.r||r) && d<bd){ bd=d; best=c; }
    }
    return best;
  }
  if(ch.rig==='quad'){
    const J=computeQuad(ch, evalPose(ch,project.t), W, H, gy, project.t);
    const r=Math.max(26, 46*J.u);
    const cands=[
      {x:J.hc.x,y:J.hc.y,type:'qhead',r:r},
      {x:J.px,y:J.by,type:'move'},
    ];
    let best=null, bd=1e9;
    for(const c of cands){
      const d=Math.hypot(x-c.x,y-c.y);
      if(d<(c.r||r) && d<bd){ bd=d; best=c; }
    }
    return best;
  }
  const pose=evalPose(ch,project.t);
  const u=(H*0.34/302)*pose.scale;
  return { type:'move', ax:W/2+pose.x*(W/1200), ay:gy-40*u+pose.y*u, u };
}
function applyRigDrag(ch, hit, x, y, W, H){
  const gy=sceneGy(H);
  if(ch.rig==='human'){
    const J=computeHuman(ch, evalPose(ch,project.t), W, H, gy);
    if(hit.type==='armL' || hit.type==='armR'){
      const S = hit.type==='armL'?J.shL:J.shR;
      const sgn = hit.type==='armL'?-1:1;
      const ik=solveIK(S.x,S.y, RIG.upperArm*J.u, RIG.foreArm*J.u, x, y, sgn, -1);
      setParam(ch, hit.type==='armL'?'shL':'shR', clamp(ik.sh,-170,170));
      setParam(ch, hit.type==='armL'?'elL':'elR', clamp(ik.el,-170,170));
    } else if(hit.type==='legL' || hit.type==='legR'){
      const Hp = hit.type==='legL'?J.hipL:J.hipR;
      const sgn = hit.type==='legL'?-1:1;
      const ik=solveIK(Hp.x,Hp.y, RIG.thigh*J.u, RIG.shin*J.u, x, y, sgn, -1);
      setParam(ch, hit.type==='legL'?'hipL':'hipR', clamp(ik.sh,-120,120));
      setParam(ch, hit.type==='legL'?'kneeL':'kneeR', clamp(ik.el,0,150));
    } else if(hit.type==='head'){
      const dx=x-J.neck.x, dy=y-J.neck.y;
      setParam(ch,'head', clamp(Math.atan2(dx,-dy)*180/Math.PI, -40, 40));
    } else { /* move */
      setParam(ch,'x', clamp((x-W/2)*(1200/W), -520, 520));
      const basePy=gy-(RIG.thigh+RIG.shin)*J.u;
      setParam(ch,'y', clamp((y-basePy)/J.u, RIG_PARAMS.human.y.min, RIG_PARAMS.human.y.max));
    }
  } else if(ch.rig==='quad'){
    const J=computeQuad(ch, evalPose(ch,project.t), W, H, gy, project.t);
    if(hit.type==='qhead'){
      const dx=x-J.front.x, dy=y-J.front.y;
      setParam(ch,'head', clamp(Math.atan2(dx,-dy)*180/Math.PI, -30, 30));
    } else {
      setParam(ch,'x', clamp((x-W/2)*(1200/W), -520, 520));
      setParam(ch,'y', clamp((y-(gy-50*J.u))/J.u, RIG_PARAMS.quad.y.min, RIG_PARAMS.quad.y.max));
    }
  } else {
    setParam(ch,'x', clamp((x-W/2)*(1200/W), RIG_PARAMS[ch.rig].x.min, RIG_PARAMS[ch.rig].x.max));
    const basePy=gy-40*hit.u;
    setParam(ch,'y', clamp((y-basePy)/hit.u, RIG_PARAMS[ch.rig].y.min, RIG_PARAMS[ch.rig].y.max));
  }
  refreshSliders();
}
$('stage').addEventListener('pointerdown', e=>{
  if(project.exporting) return;
  const pt=stagePt(e);
  stagePtCache={W:pt.W,H:pt.H};
  if($('drawToggle').checked){
    drawStroke={pts:[{x:pt.x/pt.W, y:pt.y/pt.H}]};
    project.drawStrokes.push(drawStroke);
    $('stage').setPointerCapture(e.pointerId);
    e.preventDefault();
    return;
  }
  const ch=nearestChar(pt.x,pt.y);
  if(!ch) return;
  if(selectedCharId!==ch.id){
    selectedCharId=ch.id; livePose=null;
    buildSliders(); refreshSliders(); syncCharList(); renderActions(); drawTimeline();
  }
  if(!$('rigToggle').checked) return;
  const hit=rigHit(ch, pt.x, pt.y, pt.W, pt.H);
  if(!hit) return;
  pushUndo();
  if(project.playing) pause();
  rigDrag={ch, hit};
  $('stage').setPointerCapture(e.pointerId);
  e.preventDefault();
});
$('stage').addEventListener('pointermove', e=>{
  if(drawStroke){
    const pt=stagePt(e);
    const last=drawStroke.pts[drawStroke.pts.length-1];
    const nx=pt.x/pt.W, ny=pt.y/pt.H;
    if(Math.hypot(nx-last.x, ny-last.y)>0.012) drawStroke.pts.push({x:nx,y:ny});
    return;
  }
  if(!rigDrag) return;
  const pt=stagePt(e);
  applyRigDrag(rigDrag.ch, rigDrag.hit, pt.x, pt.y, pt.W, pt.H);
});
$('stage').addEventListener('pointerup', ()=>{ rigDrag=null; drawStroke=null; });
$('rigToggle').addEventListener('change', ()=>{});

/* ---------------- tabs ---------------- */
$('tabbar').addEventListener('click', e=>{
  const b=e.target.closest('button[data-tab]'); if(!b) return;
  [...$('tabbar').children].forEach(x=>x.classList.toggle('on', x===b));
  document.querySelectorAll('.tabpane').forEach(p=>p.classList.toggle('on', p.id==='pane-'+b.dataset.tab));
});

/* ---------------- 🤖 Director ---------------- */
const DIR_VERBS = [
  [/jumping jacks|\bjacks\b/, 'jack'],
  [/shake (his|her|their|the)? ?head|headshake/, 'headshake'],
  [/eat|eating|snack|bite|lunch|dinner|breakfast/, 'eat'],
  [/drink|sipping|sip|juice|water break/, 'drink'],
  [/smoke|cigarette|cigar/, 'smoke'],
  [/phone|call|text|scroll|selfie/, 'phone'],
  [/cook|kitchen|stir|fry|bake (?!a)/, 'cook'],
  [/wake (him|her|them|up)/, 'WAKE'],
  [/greet|meet each other|say hi|hello each/, 'GREET'],
  [/follow/, 'FOLLOW'],
  [/look at each other|face each other|stare/, 'LOOK'],
  [/talk to each other|converse|chat/, 'CONVERSE'],
  [/walk/, 'walk'], [/run|sprint|dash/, 'run'], [/jump|hop|leap/, 'jump'],
  [/dance/, 'dance'], [/wave/, 'wave'], [/clap|applaud/, 'clap'],
  [/cheer|celebrat/, 'cheer'], [/point/, 'point'], [/think|ponder/, 'think'],
  [/nod/, 'nod'], [/sit/, 'sit'], [/sleep|nap/, 'sleepnap'],
  [/laugh|lol|haha/, 'laugh'], [/cry|sob|weep/, 'cry'], [/sneeze/, 'sneeze'],
  [/shrug/, 'shrug'], [/facepalm|smh/, 'facepalm'], [/bow/, 'bow'],
  [/talk|speak|say|tell|chat/, 'talk'], [/knock/, 'knock'],
  [/drive/, 'DRIVE'], [/wag/, 'qWag'], [/meow|bark|purr/, 'qTalk'],
];
const DIR_EMOTIONS = [
  [/happy|smile/, 'grin'], [/angry|mad|furious/, 'angry'], [/sad|upset/, 'sad'],
  [/surprised|shocked/, 'surprised'], [/sleepy|tired/, 'sleepy'],
  [/blush|shy|embarrass/, 'blush'], [/wink/, 'wink'], [/scared|afraid|frighten/, 'scared'],
  [/tongue/, 'tongue'], [/meh|bored/, 'meh'], [/determined|focused/, 'determined'],
];
const DIR_XLAT = { walk:'walk', walkX:'walkX', run:'run', jump:'jump', dance:'dance', wave:'wave',
  clap:'clap', cheer:'cheer', point:'point', think:'think', nod:'nod', sit:'sit',
  sleepnap:'sleepnap', laugh:'laugh', cry:'cry', sneeze:'sneeze', shrug:'shrug',
  facepalm:'facepalm', bow:'bow', jack:'jack', talk:'talk', knock:'knock',
  headshake:'headshake', eat:'eat', drink:'drink', smoke:'smoke', phone:'phone', cook:'cook' };
const Q_XLAT = { walk:'qWalk', run:'qRun', talk:'qTalk', jump:'qWag', laugh:'qWag', cry:'qTalk' };
function mapVerbForRig(key, rig){
  if(rig==='human') return DIR_XLAT[key]||null;
  if(rig==='quad') return Q_XLAT[key]||null;
  if(rig==='car') return (key==='walk')?'carDrive':null;
  return null;
}
function directorFindSubjects(step, lastSubs){
  const s=' '+step.toLowerCase()+' ';
  const found=[];
  if(/\b(both|everyone|all|they)\b/.test(s)){
    for(const c of chars) if(c.rig==='human') found.push(c);
  }
  for(const c of chars){
    if(!c.visible) continue;
    if(['house','bed','tree','ball'].includes(c.type)) continue;
    if(!found.includes(c) && s.includes(' '+c.name.toLowerCase()+' ')) found.push(c);
  }
  for(const tp of ['cat','dog','car']){
    if(new RegExp('\\b(the|a) '+tp+'\\b|\\b'+tp+'\\b').test(s)){
      const c=chars.find(x=>x.type===tp && x.visible);
      if(c && !found.includes(c)) found.push(c);
    }
  }
  return found.length?found:lastSubs;
}
function applyDirector(text){
  const log=[];
  pushUndo();
  const lower=' '+text.toLowerCase().replace(/[.!?]/g,' ').replace(/\s+/g,' ')+' ';
  /* scene */
  const SCENE_WORDS={park:'park',street:'street',city:'city',downtown:'city',night:'night',
    beach:'beach',stage:'stage',room:'room',bedroom:'bedroom',home:'bedroom',space:'space',studio:'studio',
    mountain:'mountains',mountains:'mountains',hill:'mountains',hills:'mountains',
    river:'river',creek:'river',lake:'river',plains:'plains',prairie:'plains',meadow:'plains',field:'plains',
    desert:'desert',dunes:'desert',sahara:'desert',
    winter:'winter',autumn:'autumn'};
  for(const w in SCENE_WORDS){
    if(new RegExp('\\b'+w+'\\b').test(lower)){
      project.scene=SCENE_WORDS[w]; $('sceneSelect').value=project.scene;
      log.push(`🌍 Scene → ${project.scene}`); break;
    }
  }
  /* weather (specific first: thunder beats rain) */
  const WX={thunder:'thunder',storm:'thunder',lightning:'thunder',
    snow:'snow',snowy:'snow',winter:'snow',wind:'wind',windy:'wind',
    leaves:'leaves',autumn:'leaves',fall:'leaves',rain:'rain',rainy:'rain',drizzle:'rain'};
  for(const w in WX){
    if(new RegExp('\\b'+w+'\\b').test(lower)){
      project.weather=WX[w]; $('weatherSelect').value=project.weather;
      log.push(`🌦 Weather → ${WX[w]}`); break;
    }
  }
  if(/\b(clear|sunny)\b/.test(lower)){ project.weather='none'; $('weatherSelect').value='none'; log.push('☀️ Weather cleared'); }

  let cursor=project.t;
  let lastSubs=chars.filter(c=>c.rig==='human'&&c.visible);
  const steps=text.split(/[,.!?;]|\bthen\b|\band then\b|\band\b/i).map(s=>s.trim()).filter(s=>s.length>1).slice(0,12);
  for(const rawStep of steps){
    const step=rawStep.toLowerCase();
    const subs=directorFindSubjects(step, lastSubs);
    if(subs && subs.length) lastSubs=subs;
    /* emotion words */
    let emoApplied=false;
    for(const [re,key] of DIR_EMOTIONS){
      if(re.test(step)){
        for(const c of (subs||[])){
          if(c.rig==='human'){
            for(const p in EXPRS[key].p) upsertKey(c,p,cursor,EXPRS[key].p[p]);
            emoApplied=true;
          }
        }
        if(emoApplied){ log.push(`${EXPRS[key].n} → ${(subs||[]).filter(c=>c.rig==='human').map(c=>c.name).join(', ')} @ ${cursor.toFixed(1)}s`); cursor+=0.25; }
        break;
      }
    }
    /* verbs */
    let verbKey=null;
    for(const [re,key] of DIR_VERBS){ if(re.test(step)){ verbKey=key; break; } }
    if(!verbKey){
      if(!emoApplied) log.push(`🤔 skipped "${rawStep.trim()}" — try: walk, run, dance, wave, laugh, cry, drive…`);
      continue;
    }
    if(verbKey==='WAKE' || verbKey==='GREET' || verbKey==='FOLLOW' || verbKey==='LOOK' || verbKey==='CONVERSE'){
      const pairKind={WAKE:'wake',GREET:'greet',FOLLOW:'follow',LOOK:'look',CONVERSE:'converse'}[verbKey];
      const actor=(subs&&subs[0]&&subs[0].rig==='human')?subs[0]:chars.find(c=>c.rig==='human'&&c.visible);
      const partner=(($('partnerSel').value)&&charById($('partnerSel').value)!==actor)
        ? charById($('partnerSel').value)
        : chars.find(c=>c!==actor && c.rig==='human' && c.visible);
      if(actor && partner){
        if(!chars.includes(actor)||!chars.includes(partner)){ log.push('🤔 pair scene failed'); continue; }
        const before=project.duration;
        project.t=cursor;
        bakePair(pairKind, cursor, [actor,partner]);
        /* bakePair extended duration if needed; advance cursor */
        const grown=project.duration-before;
        const used=pairKind==='converse'?6 : pairKind==='look'?3 : pairKind==='wake'||pairKind==='greet'?6.4 : 7;
        cursor+=Math.min(used, project.duration-cursor);
        log.push(`👥 pair scene (${pairKind}) → ${actor.name} + ${partner.name} @ ${cursor.toFixed(1)}s`);
      } else {
        log.push('🤔 need two human characters for that');
      }
      continue;
    }
    if(verbKey==='DRIVE'){
      let car=chars.find(c=>c.type==='car');
      if(!car){ car=makeChar('car','Car'); chars.push(car); log.push('🚗 Car added to the cast'); }
      car.visible=true;
      bakePreset(car,'carDrive',null,true,cursor);
      log.push(`🚗 ${car.name} drives across @ ${cursor.toFixed(1)}s (${PRESETS.carDrive.dur}s)`);
      for(const c of (subs||[])){
        if(c.rig!=='human') continue;
        const dur=PRESETS.carDrive.dur;
        clearRegion(c,cursor-0.02,cursor+dur+0.02);
        const base=defPose('human');
        Object.assign(base,{y:-34, hipL:82, kneeL:96, hipR:64, kneeR:84, torso:2,
          shL:30, elL:45, shR:30, elR:45, smile:0.7});
        snapshotKeys(c,cursor,base);
        const N=Math.round(dur*30);
        for(let i=0;i<=N;i++){
          const f=i/N;
          upsertKey(c,'x',cursor+dur*f,-480+960*f);
        }
        log.push(`🚙 ${c.name} rides the car`);
      }
      cursor+=PRESETS.carDrive.dur;
      continue;
    }
    /* destination walking */
    const destMatch=step.match(/\bto (?:the )?(house|bed|car|tree|ball)\b/);
    if(verbKey==='walk' && destMatch){
      const tp=destMatch[1];
      const prop=chars.find(c=>c.type===tp && c.visible);
      if(prop){
        const propX=(prop.tracks.x&&prop.tracks.x.length)?trackVal(prop,'x',project.t,0):0;
        for(const c of (subs||[])){
          if(c.rig!=='human') continue;
          const dur=bakeWalkTo(c, propX-130, cursor, tp==='bed');
          log.push(`🚶 ${c.name} walks to ${prop.name} @ ${cursor.toFixed(1)}s (${dur.toFixed(1)}s)`);
          if(tp==='bed') cursor+=dur+1;
        }
        continue;
      }
    }
    if(verbKey==='walk' && /\bloop|loops|around|street\b/.test(step)){
      for(const c of (subs||[])){
        if(c.rig!=='human') continue;
        bakePreset(c,'walkLoop',null,true,cursor);
        log.push(`🔁 ${c.name} walks on a loop @ ${cursor.toFixed(1)}s`);
      }
      cursor+=Math.min(PRESETS.walkLoop.dur, 8);
      continue;
    }
    if(verbKey==='walk' && /\bacross|cross|along|past\b/.test(step)){
      for(const c of (subs||[])){
        const k=mapVerbForRig('walkX', c.rig);
        if(k){ bakePreset(c,k,null,true,cursor); log.push(`🚶➡ ${c.name} walks across @ ${cursor.toFixed(1)}s`); }
      }
      cursor+=PRESETS.walkX.dur;
      continue;
    }
    if(verbKey==='walk' && /\bhome\b/.test(step)){
      const bed=chars.find(c=>c.type==='bed'&&c.visible);
      if(bed){
        const bedX=(bed.tracks.x&&bed.tracks.x.length)?trackVal(bed,'x',project.t,0):0;
        for(const c of (subs||[])){
          if(c.rig!=='human') continue;
          const dur=bakeWalkTo(c, bedX-130, cursor, true);
          log.push(`🛏 ${c.name} walks home to bed @ ${cursor.toFixed(1)}s`);
          cursor+=dur+1;
        }
        continue;
      }
    }
    /* plain verb */
    let did=false;
    for(const c of (subs||[])){
      const k=mapVerbForRig(verbKey, c.rig);
      if(k && PRESETS[k] && PRESETS[k].rig===c.rig){
        bakePreset(c,k,null,true,cursor);
        log.push(`${PRESETS[k].n} → ${c.name} @ ${cursor.toFixed(1)}s (${PRESETS[k].dur}s)`);
        did=true;
      }
    }
    if(did){
      const rig=(subs&&subs[0])?subs[0].rig:'human';
      const k=mapVerbForRig(verbKey, rig)||verbKey;
      cursor += (PRESETS[k]?PRESETS[k].dur:2);
    } else {
      log.push(`🤔 "${rawStep.trim()}" — that action doesn't fit the cast`);
    }
  }
  project.t=Math.min(cursor, project.duration);
  refreshSliders(); drawTimeline(); syncCharList();
  const out=log.length?log.join('\n'):'🤔 I could not find any actions — try: "Mia walks across then waves", "make it rain", "Steve dances in the city".';
  $('dirLog').textContent='🎬 '+out;
  if(log.length) toast('🎬 The Director staged your scene!');
}
$('dirApply').addEventListener('click', ()=>{
  const txt=$('dirInput').value.trim();
  if(!txt){ toast('Type an instruction first'); return; }
  applyDirector(txt);
});
$('dirClear').addEventListener('click', ()=>{ $('dirLog').textContent='🤖 Ready.'; });
document.querySelectorAll('.dirEx').forEach(b=>{
  b.addEventListener('click', ()=>{
    $('dirInput').value=b.dataset.q;
    applyDirector(b.dataset.q);
  });
});

/* ---------------- 💬 dialogue UI ---------------- */
function voiceOptions(sel){
  if(!('speechSynthesis' in window)) return '<option value="">(no TTS)</option>';
  const voices=speechSynthesis.getVoices();
  return ['<option value="">Default voice</option>']
    .concat(voices.slice(0,24).map(v=>`<option value="${v.voiceURI}" ${sel===v.voiceURI?'selected':''}>${v.name} (${v.lang})</option>`)).join('');
}
function renderDialogues(){
  const box=$('dlgList'); box.innerHTML='';
  if(!project.dialogues.length){ box.innerHTML='<p class="note">No lines yet — add one at the playhead.</p>'; return; }
  project.dialogues.sort((a,b)=>a.t0-b.t0).forEach(d=>{
    const ch=charById(d.charId);
    const row=document.createElement('div'); row.className='audio-row';
    const opts=chars.map(c=>`<option value="${c.id}" ${d.charId===c.id?'selected':''}>${c.name}</option>`).join('');
    row.innerHTML=`
      <button class="ar-del" title="Delete line">✕</button>
      <div class="ar-name">💬 ${ch?ch.name:'?'} <span class="note" style="margin:0">@ ${d.t0.toFixed(1)}s · ${(d.t1-d.t0).toFixed(1)}s</span></div>
      <textarea class="small d-txt" style="width:100%;min-height:34px;margin-top:5px">${d.text}</textarea>
      <div class="cc-opts" style="margin-top:5px">
        <select class="d-char" style="flex:1">${opts}</select>
        <select class="d-voice" style="flex:1">${voiceOptions(d.voiceURI)}</select>
      </div>
      <div class="cc-opts">
        <label class="chk" style="font-size:11.5px"><input type="checkbox" class="d-bubble" ${d.bubble?'checked':''}> 🗨 Bubble</label>
        <button class="btn small d-play" title="Preview this line">▶</button>
        <button class="btn small d-move" title="Move line start to the playhead">⤓ here</button>
      </div>`;
    row.querySelector('.d-txt').addEventListener('change', e=>{
      d.text=e.target.value;
      d.t1=d.t0+dlgDur(d.text);
      renderDialogues(); drawTimeline();
    });
    row.querySelector('.d-char').addEventListener('change', e=>{ d.charId=e.target.value; renderDialogues(); });
    row.querySelector('.d-voice').addEventListener('change', e=>{ d.voiceURI=e.target.value||null; });
    row.querySelector('.d-bubble').addEventListener('change', e=>{ d.bubble=e.target.checked; });
    row.querySelector('.d-play').addEventListener('click', ()=>speakLine(d));
    row.querySelector('.d-move').addEventListener('click', ()=>{
      const dt=project.t-d.t0;
      d.t0=project.t; d.t1+=dt; renderDialogues(); drawTimeline();
    });
    row.querySelector('.ar-del').addEventListener('click', ()=>{
      project.dialogues=project.dialogues.filter(x=>x!==d);
      renderDialogues(); drawTimeline();
    });
    box.appendChild(row);
  });
}
function dlgDur(text){ return clamp(0.9 + text.length*0.062, 1.2, 14); }
$('addDlgBtn').addEventListener('click', ()=>{
  const ch=selChar(); if(!ch) return;
  const t0=project.t;
  project.dialogues.push({ id:'d'+Date.now(), charId:ch.id, text:'Hello there!', t0, t1:t0+1.4, bubble:true, voiceURI:null });
  renderDialogues(); drawTimeline();
  toast('💬 Line added — edit the text');
});
$('ttsChk').addEventListener('change', e=>{ project.ttsOn=e.target.checked; });
$('srtBtn').addEventListener('click', ()=>{
  const fmt=t=>{ const ms=Math.round(t*1000);
    const h=String(Math.floor(ms/3600000)).padStart(2,'0');
    const m=String(Math.floor(ms%3600000/60000)).padStart(2,'0');
    const s=String(Math.floor(ms%60000/1000)).padStart(2,'0');
    const f=String(ms%1000).padStart(3,'0');
    return `${h}:${m}:${s},${f}`; };
  const lines=[...project.dialogues].sort((a,b)=>a.t0-b.t0)
    .map((d,i)=>`${i+1}\n${fmt(d.t0)} --> ${fmt(d.t1)}\n${(charById(d.charId)||{name:'?'}).name}: ${d.text}\n`).join('\n');
  downloadBlob(new Blob([lines],{type:'text/plain'}), 'stick-studio-subtitles.srt');
  toast('⬇️ Subtitles exported');
});
if('speechSynthesis' in window){ speechSynthesis.onvoiceschanged=()=>renderDialogues(); }

/* ---------------- 🔊 SFX UI ---------------- */
function renderSfxList(){
  const box=$('sfxList'); box.innerHTML='';
  if(!project.sfx.length){ box.innerHTML='<p class="note" style="margin-top:6px">No SFX yet.</p>'; return; }
  for(const m of project.sfx.sort((a,b)=>a.t-b.t)){
    const row=document.createElement('div'); row.className='audio-row';
    row.innerHTML=`<button class="ar-del">✕</button> ${SFX_TYPES[m.type].n} <span class="note" style="margin:0">@ ${m.t.toFixed(2)}s</span>
      <input type="range" min="0.1" max="1" step="0.05" value="${m.vol!==undefined?m.vol:0.8}" title="volume">`;
    row.querySelector('input').addEventListener('input', e=>{ m.vol=parseFloat(e.target.value); });
    row.querySelector('.ar-del').addEventListener('click', ()=>{
      project.sfx=project.sfx.filter(x=>x!==m);
      renderSfxList(); drawTimeline();
    });
    box.appendChild(row);
  }
}
(function buildSfxGrid(){
  const grid=$('sfxGrid');
  for(const key in SFX_TYPES){
    const b=document.createElement('button');
    b.className='btn small'; b.textContent=SFX_TYPES[key].n;
    b.addEventListener('click', ()=>{
      const ctx=getAudioCtx();
      playSfx(ctx, ctx.destination, key, ctx.currentTime+0.02, 0.8);
      project.sfx.push({ id:'s'+Date.now()+Math.random(), t:project.t, type:key, vol:0.8 });
      renderSfxList(); drawTimeline();
      toast(`${SFX_TYPES[key].n} @ ${project.t.toFixed(2)}s`);
    });
    grid.appendChild(b);
  }
})();

/* ---------------- ✂️ shots UI ---------------- */
function renderShots(){
  const box=$('shotList'); box.innerHTML='';
  if(!project.shots.length){
    box.innerHTML='<p class="note">No cuts — one shot for the whole timeline (scene/weather above).</p>'; return;
  }
  project.shots.sort((a,b)=>a.t-b.t).forEach((sh,i)=>{
    const row=document.createElement('div'); row.className='audio-row';
    const sceneOpts=Object.keys(SCENES).map(k=>`<option value="${k}" ${sh.scene===k?'selected':''}>${k}</option>`).join('');
    const wxOpts=['none','rain','thunder','snow','wind','leaves'].map(k=>`<option value="${k}" ${sh.weather===k?'selected':''}>${k}</option>`).join('');
    row.innerHTML=`<button class="ar-del">✕</button>
      <div class="ar-name">🎬 Shot ${i+1} <span class="note" style="margin:0">from ${sh.t.toFixed(1)}s</span></div>
      <div class="cc-opts" style="margin-top:5px">
        <select class="sh-scene" style="flex:1">${sceneOpts}</select>
        <select class="sh-wx" style="flex:1">${wxOpts}</select>
      </div>`;
    row.querySelector('.sh-scene').addEventListener('change', e=>{ sh.scene=e.target.value; });
    row.querySelector('.sh-wx').addEventListener('change', e=>{ sh.weather=e.target.value; });
    row.querySelector('.ar-del').addEventListener('click', ()=>{
      project.shots=project.shots.filter(x=>x!==sh);
      renderShots();
    });
    box.appendChild(row);
  });
}
$('addCutBtn').addEventListener('click', ()=>{
  if(project.shots.some(s=>Math.abs(s.t-project.t)<0.05)){ toast('There is already a cut here'); return; }
  project.shots.push({ t:project.t, scene:project.scene, weather:project.weather });
  project.shots.sort((a,b)=>a.t-b.t);
  renderShots();
  toast(`✂️ Cut at ${project.t.toFixed(2)}s`);
});

/* ---------------- scene extras (tod/filters/camera/letterbox) ---------------- */
$('todSlider').addEventListener('input', e=>{ project.tod=parseFloat(e.target.value); });
$('filterSelect').addEventListener('change', e=>{ project.filter=e.target.value; });
$('vignetteChk').addEventListener('change', e=>{ project.vignette=e.target.checked; });
$('grainChk').addEventListener('change', e=>{ project.grain=e.target.checked; });
$('letterboxChk').addEventListener('change', e=>{
  if(project.autoKey) upsertCamKey('letterbox', project.t, e.target.checked?1:0);
  else project.camT.letterbox=[{t:0,v:e.target.checked?1:0}];
});
$('camShake').addEventListener('input', e=>{
  const v=parseFloat(e.target.value);
  if(project.autoKey) upsertCamKey('shake', project.t, v);
  else project.camT.shake=[{t:0,v}];
});
function refreshFollowSelect(){
  const sel=$('camFollow');
  const cur=project.camFollow;
  sel.innerHTML='<option value="">— nobody —</option>'+
    chars.map(c=>`<option value="${c.id}" ${cur===c.id?'selected':''}>${c.name}</option>`).join('');
}
$('camFollow').addEventListener('change', e=>{ project.camFollow=e.target.value; });
/* camera sliders write keyframed tracks when auto-key is on */
function camSlider(id, key){
  $(id).addEventListener('input', e=>{
    const v=parseFloat(e.target.value);
    if(project.autoKey) upsertCamKey(key, project.t, v);
    else { project.cam[key]=v; project.camT[key]=[{t:0,v}]; }
  });
}
camSlider('camZoom','zoom'); camSlider('camPanX','panX'); camSlider('camPanY','panY');
function syncCamUI(){
  const t=project.t;
  $('camZoom').value=camTrackVal(project.camT.zoom, t, project.cam.zoom);
  $('camPanX').value=camTrackVal(project.camT.panX, t, project.cam.panX);
  $('camPanY').value=camTrackVal(project.camT.panY, t, project.cam.panY);
  $('camShake').value=camTrackVal(project.camT.shake, t, 0);
  $('todSlider').value=project.tod;
  $('letterboxChk').checked=camTrackVal(project.camT.letterbox, t, 0)>0.5;
  refreshFollowSelect();
}
$('camReset').addEventListener('click', ()=>{
  project.camT={zoom:[],panX:[],panY:[],shake:[],letterbox:[]};
  project.cam={zoom:1,panX:0,panY:0};
  project.camFollow='';
  syncCamUI();
});

/* ---------------- ✏️ scribble overlay ---------------- */
let drawStroke=null;
$('drawToggle').addEventListener('change', ()=>{});
$('drawClear').addEventListener('click', ()=>{ project.drawStrokes=[]; });

/* ---------------- 🛤 path animation ---------------- */
let pathMode=false, pathPts=[];
$('drawToggle').addEventListener('change', e=>{ pathMode=false; }); /* path uses stage while rig off */
const pathBtn=document.createElement('button');
(function(){
  pathBtn.className='btn small'; pathBtn.textContent='🛤 Draw walking path';
  pathBtn.addEventListener('click', ()=>{
    if(!pathMode){ pathMode=true; pathPts=[]; pathBtn.textContent='⏹ Finish path (draw on stage)';
      toast('Draw a path on the stage, then press ⏹'); }
    else finishPath();
  });
  $('walkToBtn').parentNode.appendChild(pathBtn);
})();
function finishPath(){
  pathMode=false; pathBtn.textContent='🛤 Draw walking path';
  const ch=selChar();
  if(!ch || ch.rig!=='human'){ toast('Select a human first'); return; }
  if(pathPts.length<3){ toast('Draw a few points first'); return; }
  pushUndo();
  const t0=project.t;
  const xs=pathPts.map(p=>clamp((p.x-480)*(1200/960), -500, 500));
  const total=xs.length-1;
  const dur=clamp(total*0.45, 1.5, 20);
  ensureDuration(t0+dur);
  clearRegion(ch, t0-0.02, t0+dur+0.02);
  const base=defPose('human');
  const N=Math.max(30, Math.round(dur*30));
  for(let i=0;i<=N;i++){
    const u=i/N, tt=t0+dur*u;
    const f=u*total;
    const i0=Math.min(total-1, Math.floor(f));
    const x=lerp(xs[i0], xs[i0+1], f-i0);
    const ph=TAU*tt/1.2;
    const sL=Math.max(0,Math.sin(ph)), sR=Math.max(0,-Math.sin(ph));
    snapshotKeys(ch, tt, Object.assign({}, base, {
      x, view:1,
      hipL:6+27*sL, kneeL:48*sL, hipR:6+27*sR, kneeR:48*sR,
      shL:10+15*Math.sin(ph), shR:10-15*Math.sin(ph), elL:14, elR:14,
      y:-4-4*Math.cos(2*ph), head:3*Math.sin(ph), torso:2*Math.sin(ph+0.8), smile:0.6,
      lookX: (xs[i0+1]>xs[i0])?0.35:-0.35,
    }));
  }
  project.drawStrokes=[];
  project.t=t0;
  refreshSliders(); drawTimeline();
  toast(`🛤 ${ch.name} walks the path (${dur.toFixed(1)}s)`);
}

/* ---------------- 🏀 throw ball interaction ---------------- */
const throwBtn=document.createElement('button');
(function(){
  throwBtn.className='btn small'; throwBtn.textContent='🏀 Throw ball';
  throwBtn.addEventListener('click', ()=>{
    const ch=selChar();
    if(!ch || ch.rig!=='human'){ toast('Select the thrower (a human) first'); return; }
    const ball=chars.find(c=>c.type==='ball');
    if(!ball){ toast('Add a ⚽ Ball prop first (Cast tab)'); return; }
    const partner=charById($('partnerSel').value) || chars.find(c=>c!==ch && c.rig==='human');
    pushUndo();
    const t0=project.t, dur=1.6;
    ensureDuration(t0+dur);
    const x1=trackVal(ch,'x',t0,0);
    const x2=partner? trackVal(partner,'x',t0,0) : x1+260;
    /* thrower arm */
    clearRegion(ch, t0-0.02, t0+dur+0.02);
    for(let i=0;i<=24;i++){
      const u=i/24;
      snapshotKeys(ch, t0+dur*u, {
        shR: u<0.4? pv(u,[[0,60],[0.4,-20]]) : pv(u,[[0.4,-20],[0.6,140],[1,60]]),
        elR: u<0.4? 40 : 15,
        torso: 3,
        lookX: x2>x1? 0.5 : -0.5,
      });
    }
    /* ball arc */
    clearRegion(ball, t0-0.02, t0+dur+0.02);
    for(let i=0;i<=32;i++){
      const u=i/32;
      const f=u<0.45? 0 : (u-0.45)/0.55;
      snapshotKeys(ball, t0+dur*u, {
        x: x1+(x2-x1)*f + (u<0.45?0:Math.sin(f*Math.PI)*40),
        y: u<0.45? -10 : -190*Math.sin(Math.PI*f) - 10,
        tilt: f*360,
      });
    }
    /* catch */
    if(partner && partner.rig==='human'){
      const dir=(x1>=x2)?1:-1;
      clearRegion(partner, t0-0.02, t0+dur+0.02);
      for(let i=0;i<=24;i++){
        const u=i/24;
        snapshotKeys(partner, t0+dur*u, {
          shR: u<0.45? 20 : pv(u,[[0.45,20],[0.75,140],[1,30]]),
          shL: u<0.45? 20 : pv(u,[[0.45,20],[0.75,140],[1,30]]),
          elR:10, elL:10, lookX: -dir*0.5, smile:0.8,
        });
      }
    }
    project.t=t0;
    refreshSliders(); drawTimeline();
    toast(`🏀 ${ch.name} throws the ball${partner?' to '+partner.name:''}!`);
  });
  $('pairRow').appendChild(throwBtn);
})();

/* ---------------- track editor (curve view + drag + easing) ---------------- */
let teParam='shL', teDrag=null, teSelKey=null;
const teCanvas=document.createElement('canvas');
(function(){
  const grp=document.createElement('div'); grp.className='grp';
  grp.innerHTML='<h4>Curve editor</h4>';
  const selRow=document.createElement('div'); selRow.className='row';
  const sel=document.createElement('select'); sel.className='small'; sel.style.flex='1';
  sel.id='teParamSel';
  const btns=document.createElement('div'); btns.className='btnrow';
  btns.innerHTML=`
    <select class="small" id="teEase">
      <option value="smooth">Smooth easing</option><option value="linear">Linear</option>
      <option value="bounce">Bounce</option><option value="elastic">Elastic</option>
    </select>
    <button class="btn small" id="teCopy">⧉ Copy region</button>
    <button class="btn small" id="tePaste">⤵ Paste region</button>`;
  selRow.appendChild(sel);
  grp.appendChild(selRow); grp.appendChild(teCanvas); grp.appendChild(btns);
  teCanvas.style.cssText='width:100%;height:110px;display:block;background:#10131c;border:1px solid var(--line);border-radius:9px;margin-top:6px;cursor:grab;touch-action:none';
  $('sliders').after(grp);
  $('sliders').parentNode.querySelector('#teParamSel');
  function fillSel(){
    const ch=selChar(); if(!ch) return;
    sel.innerHTML=Object.keys(RIG_PARAMS[ch.rig]).map(k=>`<option value="${k}" ${k===teParam?'selected':''}>${RIG_PARAMS[ch.rig][k].label}</option>`).join('');
  }
  window._teFill=fillSel;
  sel.addEventListener('change', ()=>{ teParam=sel.value; });
  $('teEase').addEventListener('change', e=>{
    const ch=selChar(); if(!ch || teSelKey===null) return;
    const tr=ch.tracks[teParam]; if(!tr || !tr[teSelKey]) return;
    pushUndo();
    tr[teSelKey].e=e.target.value;
    toast('Easing set (new keys default to smooth)');
  });
  let clipBuf=null;
  $('teCopy').addEventListener('click', ()=>{
    const ch=selChar(); if(!ch) return;
    const t0=Math.max(0,project.t-1), t1=project.t+1;
    clipBuf={};
    for(const p in ch.tracks){
      const ks=ch.tracks[p].filter(k=>k.t>=t0&&k.t<=t1).map(k=>({t:k.t-t0, v:k.v, e:k.e}));
      if(ks.length) clipBuf[p]=ks;
    }
    toast('⧉ Region copied (±1s around playhead)');
  });
  $('tePaste').addEventListener('click', ()=>{
    const ch=selChar(); if(!ch) return;
    if(!clipBuf){ toast('Copy a region first'); return; }
    pushUndo();
    for(const p in clipBuf){
      for(const k of clipBuf[p]) upsertKey(ch, p, project.t+k.t, k.v);
    }
    refreshSliders(); drawTimeline();
    toast('⤵ Region pasted at playhead');
  });
  function pos(e){
    const r=teCanvas.getBoundingClientRect();
    const ch=selChar(); if(!ch) return null;
    const reg=RIG_PARAMS[ch.rig][teParam]; if(!reg) return null;
    return { fx:clamp((e.clientX-r.left)/r.width,0,1),
             v:reg.max-(clamp((e.clientY-r.top)/r.height,0,1))*(reg.max-reg.min)+reg.min,
             w:r.width };
  }
  teCanvas.addEventListener('pointerdown', e=>{
    const ch=selChar(); if(!ch) return;
    const tr=ch.tracks[teParam]||[];
    const p=pos(e);
    /* pick nearest key */
    let best=-1, bd=18;
    tr.forEach((k,i)=>{
      const t0=keyTimes(ch)[0]||0;
      const dx=Math.abs((k.t/project.duration)*p.w - p.fx*p.w);
      if(dx<bd){ bd=dx; best=i; }
    });
    if(best>=0){ teSelKey=best; teDrag={i:best}; teCanvas.setPointerCapture(e.pointerId); }
    $('teEase').value=(tr[best]&&tr[best].e)||'smooth';
  });
  teCanvas.addEventListener('pointermove', e=>{
    if(!teDrag) return;
    const ch=selChar(); if(!ch) return;
    const tr=ch.tracks[teParam]; if(!tr) return;
    const k=tr[teDrag.i]; if(!k) return;
    const p=pos(e);
    pushUndoOnce();
    k.t=clamp(p.fx*project.duration, 0, project.duration);
    k.v=p.v;
    tr.sort((a,b)=>a.t-b.t);
    teDrag.i=tr.indexOf(k);
    refreshSliders(); 
  });
  teCanvas.addEventListener('pointerup', ()=>{ teDrag=null; drawTimeline(); });
  let _undoDone=false;
  function pushUndoOnce(){ if(!_undoDone){ pushUndo(); _undoDone=true; setTimeout(()=>_undoDone=false, 1200); } }
  /* draw loop integrated in drawTimeline call */
  window._teDraw=function(){
    const ch=selChar(); if(!ch) return;
    const dpr=window.devicePixelRatio||1;
    const r=teCanvas.getBoundingClientRect();
    if(r.width<10) return;
    teCanvas.width=Math.round(r.width*dpr); teCanvas.height=Math.round(110*dpr);
    const ctx=teCanvas.getContext('2d');
    ctx.setTransform(dpr,0,0,dpr,0,0);
    ctx.clearRect(0,0,r.width,110);
    const reg=RIG_PARAMS[ch.rig][teParam];
    const tr=ch.tracks[teParam]||[];
    const X=t=>(t/project.duration)*r.width;
    const Y=v=>110-((v-reg.min)/(reg.max-reg.min))*110;
    /* grid */
    ctx.strokeStyle='#1c2230'; ctx.lineWidth=1;
    for(let g=0;g<=4;g++){ ctx.beginPath(); ctx.moveTo(0,g*27.5); ctx.lineTo(r.width,g*27.5); ctx.stroke(); }
    /* curve */
    ctx.strokeStyle='#7c5cff'; ctx.lineWidth=2;
    ctx.beginPath();
    const N=90;
    for(let i=0;i<=N;i++){
      const t=i/N*project.duration;
      const v=trackVal(ch, teParam, t, reg.def);
      i? ctx.lineTo(X(t),Y(v)) : ctx.moveTo(X(t),Y(v));
    }
    ctx.stroke();
    /* playhead */
    ctx.strokeStyle='#ff5c7a';
    ctx.beginPath(); ctx.moveTo(X(project.t),0); ctx.lineTo(X(project.t),110); ctx.stroke();
    /* keys */
    tr.forEach((k,i)=>{
      ctx.fillStyle = i===teSelKey? '#ffd75c' : '#9d85ff';
      ctx.beginPath(); ctx.arc(X(k.t), Y(k.v), 5, 0, TAU); ctx.fill();
      ctx.strokeStyle='#10131c'; ctx.lineWidth=1.5; ctx.stroke();
    });
    ctx.fillStyle='#8b93a7'; ctx.font='10px sans-serif'; ctx.textAlign='left';
    ctx.fillText(reg.label, 6, 12);
  };
})();

/* ---------------- save / load / slots ---------------- */
$('saveBtn').addEventListener('click', ()=>downloadProject(true));
$('loadBtn').addEventListener('click', ()=>$('loadInput').click());
$('loadInput').addEventListener('change', async e=>{
  const f=e.target.files[0]; if(!f) return;
  try{ restoreProject(JSON.parse(await f.text())); }
  catch(err){ toast('Could not read that project file'); }
  e.target.value='';
});
$('slotSel').addEventListener('change', e=>{
  const v=e.target.value; e.target.value='';
  if(!v) return;
  const [act,n]=v.match(/(save|load)(\d)/).slice(1,3);
  if(act==='save') slotSave(n);
  else slotLoad(n);
});

/* ---------------- 🎬 Director script mode ---------------- */
const scriptWrap=document.createElement('div');
(function(){
  scriptWrap.innerHTML=`
    <div class="panehead" style="margin-top:12px">📜 Script mode — paste a whole scene</div>
    <textarea id="scriptInput" class="small" style="width:100%;min-height:90px;background:#10131c;color:var(--txt);border:1px solid var(--line);border-radius:10px;padding:9px;font:13px/1.5 inherit;resize:vertical" placeholder="STEVE: Hi Mia!\\n[cut to park]\\nMia: Hi! Nice weather.\\nThey high five. Make it sunny."></textarea>
    <div class="btnrow"><button class="btn primary" id="scriptRun">🎬 Stage the script</button></div>
    <p class="note" style="margin-top:6px">Lines like <b>NAME: text</b> become dialogue (bubble + TTS). <b>[cut to scene]</b> adds a shot cut. Any other line is interpreted as actions/weather, sequenced after the previous beat.</p>`;
  $('dirLog').before(scriptWrap);
})();
$('scriptRun').addEventListener('click', ()=>{
  const txt=$('scriptInput').value.trim();
  if(!txt){ toast('Paste a script first'); return; }
  pushUndo();
  let cursor=project.t;
  const log=[];
  const lines=txt.split(/\n+/).map(s=>s.trim()).filter(Boolean).slice(0,40);
  for(const line of lines){
    const cut=line.match(/^\[?cut to (?:the )?([a-z ]+)\]?$/i);
    if(cut){
      const word=cut[1].trim().toLowerCase();
      const SC={park:'park',street:'street',city:'city',night:'night',beach:'beach',stage:'stage',
        room:'room',bedroom:'bedroom',mountains:'mountains',mountain:'mountains',river:'river',
        plains:'plains',desert:'desert',winter:'winter',autumn:'autumn',space:'space',studio:'studio'};
      const sc=SC[word];
      if(sc){ project.shots.push({t:cursor, scene:sc, weather:project.weather}); project.shots.sort((a,b)=>a.t-b.t);
        log.push(`✂️ cut to ${sc} @ ${cursor.toFixed(1)}s`); }
      else log.push(`🤔 unknown scene "${word}"`);
      continue;
    }
    const dlg=line.match(/^([A-Za-z][A-Za-z0-9 _]{0,18}):\s*(.+)$/);
    if(dlg){
      let ch=chars.find(c=>c.name.toLowerCase()===dlg[1].trim().toLowerCase())
        || chars.find(c=>c.rig==='human' && c.visible && dlg[1].trim().toLowerCase().includes(c.name.toLowerCase()));
      if(!ch) ch=chars.find(c=>c.rig==='human'&&c.visible);
      if(ch){
        const dur=dlgDur(dlg[2]);
        project.dialogues.push({ id:'d'+Date.now()+Math.random(), charId:ch.id, text:dlg[2], t0:cursor, t1:cursor+dur, bubble:true, voiceURI:null });
        log.push(`💬 ${ch.name}: "${dlg[2].slice(0,30)}${dlg[2].length>30?'…':''}" @ ${cursor.toFixed(1)}s`);
        cursor+=dur+0.15;
        continue;
      }
    }
    /* action line */
    project.t=cursor;
    const before=project.duration;
    $('dirInput').value=line;
    applyDirector(line);
    if(project.t>cursor){ cursor=project.t; }
    else cursor+=0.5;
    log.push($('dirLog').textContent.split('\n').slice(1).join(' · ') || '');
  }
  renderShots(); renderDialogues(); renderActions();
  project.t=Math.min(cursor, project.duration);
  refreshSliders(); drawTimeline();
  $('dirLog').textContent='📜 Script staged:\n'+log.filter(Boolean).join('\n');
  if(log.length) toast('📜 Your script is on the timeline!');
});

/* ---------------- export modal (fps) ---------------- */
let expAspectSel='16:9';
$('exportBtn').addEventListener('click', ()=>{
  expAspectSel=project.aspect;
  [...$('expAspect').children].forEach(b=>b.classList.toggle('on', b.dataset.a===expAspectSel));
  const mime=pickMime();
  $('expFmt').textContent = mime ? 'Format: '+pickExt(mime).toUpperCase() : 'MediaRecorder unsupported';
  $('exportModal').classList.remove('hidden');
});
$('expAspect').addEventListener('click', e=>{
  const b=e.target.closest('button'); if(!b) return;
  expAspectSel=b.dataset.a;
  [...$('expAspect').children].forEach(x=>x.classList.toggle('on', x===b));
});
$('expClose').addEventListener('click', ()=>{ $('exportModal').classList.add('hidden'); });
$('gifBtn').addEventListener('click', async ()=>{
  const btn=$('gifBtn');
  btn.disabled=true; btn.textContent='🎞 Working…';
  try{
    const sz=await exportGif();
    toast(`🎞 GIF exported (${(sz/1024).toFixed(0)} KB)`);
  }catch(e){ toast('GIF export failed: '+e.message); }
  btn.disabled=false; btn.textContent='🎞 Export GIF';
});
$('expStart').addEventListener('click', async ()=>{
  const btn=$('expStart');
  const h=parseInt($('expRes').value,10);
  const ar=expAspectSel==='16:9'?16/9:9/16;
  const w=Math.round(h*ar/2)*2;
  pause();
  btn.disabled=true;
  $('expProgWrap').classList.remove('hidden');
  $('expPct').classList.remove('hidden');
  $('expResult').classList.add('hidden');
  $('expBar').style.width='0%';
  try{
    const {blob, ext} = await doExport({w, h, withAudio:$('expAudio').checked, fps:parseInt($('expFps').value,10)||30});
    const url=URL.createObjectURL(blob);
    $('expVid').src=url;
    const dl=$('expDownload');
    dl.href=url;
    dl.download=`stick-studio-${expAspectSel.replace(':','x')}-${h}p.${ext}`;
    $('expResult').classList.remove('hidden');
    toast(`✅ Export finished (${(blob.size/1048576).toFixed(1)} MB)`);
  }catch(err){
    console.error(err);
    toast('Export failed: '+err.message);
  }finally{
    btn.disabled=false;
    $('expProgWrap').classList.add('hidden');
    $('expPct').classList.add('hidden');
  }
});

/* ---------------- init ---------------- */
(function init(){
  const steve=makeChar('stick','Steve'); chars.push(steve);
  const mia=makeChar('girl','Mia'); chars.push(mia);
  selectedCharId=steve.id;
  buildSliders();
  renderActions();
  /* welcome demo */
  project.t=0;
  bakePreset(steve,'walk',{x:-150},true);
  project.t=0.4;
  bakePreset(mia,'wave',{x:180},true);
  project.t=0;
  syncCharList();
  renderAudioList();
  renderDialogues();
  renderShots();
  renderSfxList();
  refreshSliders();
  syncCamUI();
  try{
    if(tryRestoreAutosave()){ toast('🗂 Restored your last session'); }
    updateSlotLabels();
  }catch(e){}
  sizeStage(); sizeTimeline();
  window.addEventListener('resize', ()=>{ sizeStage(); sizeTimeline(); });
  requestAnimationFrame(tick);
  setTimeout(()=>toast('👋 Meet Steve & Mia! Try the 🤖 Director tab.'), 600);
})();
