'use strict';
/* =====================================================================
   Stick Studio — motion capture: clone people's movement from an
   uploaded video OR live webcam (MediaPipe Pose). Multi-person wizard:
   asks how many people, their gender, who speaks, and maps each person
   to a studio character — including the video's own audio for lip-sync.
===================================================================== */
let poseLandmarker = null;
const landmarkerCache = {};
async function ensureLandmarker(statusFn, numPoses){
  numPoses = numPoses || 1;
  if(landmarkerCache[numPoses]) { poseLandmarker = landmarkerCache[numPoses]; return poseLandmarker; }
  const s = statusFn || (()=>{});
  s('Loading pose model…');
  let bundle, wasmPath, modelUrl;
  try{
    bundle = await import('./vendor/mediapipe/vision_bundle.mjs');
    wasmPath = './vendor/mediapipe/';
    modelUrl = './vendor/mediapipe/pose_landmarker_lite.task';
  }catch(e){
    s('Bundled model not found — loading from CDN…');
    bundle = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs');
    wasmPath = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
    modelUrl = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
  }
  const fileset = await bundle.FilesetResolver.forVisionTasks(wasmPath);
  const opts = delegate => ({
    baseOptions:{ modelAssetPath:modelUrl, delegate },
    runningMode:'VIDEO', numPoses,
  });
  let lm;
  try{ lm = await bundle.PoseLandmarker.createFromOptions(fileset, opts('GPU')); }
  catch(e){ lm = await bundle.PoseLandmarker.createFromOptions(fileset, opts('CPU')); }
  landmarkerCache[numPoses]=lm;
  poseLandmarker=lm;
  return lm;
}

/* landmark indices (MediaPipe: person's left/right) */
const LM = { NOSE:0, L_EAR:7, R_EAR:8, L_SH:11, R_SH:12, L_EL:13, R_EL:14,
             L_WR:15, R_WR:16, L_HIP:23, R_HIP:24, L_KN:25, R_KN:26,
             L_AN:27, R_AN:28 };
const MOCAP_PARAMS = ['x','y','torso','head','shL','elL','shR','elR','hipL','kneeL','hipR','kneeR'];

function segAngle(dx, dy, side){
  return Math.atan2(side*dx, dy)*180/Math.PI;
}

function mapPose(lm, mirror, prev){
  const pt = i => lm[i];
  const side = mirror ? { cL:[LM.R_SH,LM.R_EL,LM.R_WR,LM.R_HIP,LM.R_KN,LM.R_AN],
                          cR:[LM.L_SH,LM.L_EL,LM.L_WR,LM.L_HIP,LM.L_KN,LM.L_AN] }
                      : { cL:[LM.L_SH,LM.L_EL,LM.L_WR,LM.L_HIP,LM.L_KN,LM.L_AN],
                          cR:[LM.R_SH,LM.R_EL,LM.R_WR,LM.R_HIP,LM.R_KN,LM.R_AN] };
  const out = {};
  const arm = (shI,elI,wrI,sg) => {
    const sh=pt(shI), el=pt(elI), wr=pt(wrI);
    const bUp = segAngle(el.x-sh.x, el.y-sh.y, sg);
    const bFo = segAngle(wr.x-el.x, wr.y-el.y, sg);
    return { sh: clamp(bUp,-170,170), el: clamp(bFo-bUp, 0, 170) };
  };
  const leg = (hpI,knI,anI,sg) => {
    const hp=pt(hpI), kn=pt(knI), an=pt(anI);
    const bTh = segAngle(kn.x-hp.x, kn.y-hp.y, sg);
    const bSn = segAngle(an.x-kn.x, an.y-kn.y, sg);
    return { hip: clamp(bTh,-120,120), knee: clamp(bTh-bSn, 0, 150) };
  };
  const aL = arm(side.cL[0],side.cL[1],side.cL[2],-1);
  const aR = arm(side.cR[0],side.cR[1],side.cR[2], 1);
  const lL = leg(side.cL[3],side.cL[4],side.cL[5],-1);
  const lR = leg(side.cR[3],side.cR[4],side.cR[5], 1);
  out.shL=aL.sh; out.elL=aL.el; out.shR=aR.sh; out.elR=aR.el;
  out.hipL=lL.hip; out.kneeL=lL.knee; out.hipR=lR.hip; out.kneeR=lR.knee;

  const mSh={x:(pt(LM.L_SH).x+pt(LM.R_SH).x)/2, y:(pt(LM.L_SH).y+pt(LM.R_SH).y)/2};
  const mHp={x:(pt(LM.L_HIP).x+pt(LM.R_HIP).x)/2, y:(pt(LM.L_HIP).y+pt(LM.R_HIP).y)/2};
  out.torso = clamp(Math.atan2(mSh.x-mHp.x, -(mSh.y-mHp.y))*180/Math.PI, -35, 35);

  let e1=pt(LM.L_EAR), e2=pt(LM.R_EAR);
  if(e1.x>e2.x){ const tmp=e1; e1=e2; e2=tmp; }
  out.head = clamp(Math.atan2(e2.y-e1.y, e2.x-e1.x)*180/Math.PI, -40, 40);

  out.xRaw = mHp.x;
  out.yRaw = mHp.y;

  const vis = (i)=> (lm[i].visibility!==undefined? lm[i].visibility : 1);
  const ok = vis(LM.L_SH)>0.4 && vis(LM.R_SH)>0.4 && vis(LM.L_HIP)>0.3 && vis(LM.R_HIP)>0.3;
  if(!ok && prev){ for(const k of ['shL','elL','shR','elR','hipL','kneeL','hipR','kneeR','torso','head']) out[k]=prev[k]; out.xRaw=prev.xRaw; out.yRaw=prev.yRaw; }
  return out;
}

/* ---------------- shared bake ---------------- */
function bakeMotion(ch, raw, times, smoothing){
  const A = smoothing!==undefined ? smoothing : 0.45;
  const AX = A*0.55;
  const n = raw.length;
  const med = arr => { const s=[...arr].sort((a,b)=>a-b); return s[Math.floor(s.length/2)]||0; };
  const baseY = med(raw.map(r=>r.yRaw));
  const baseX = 0.5;
  const t0 = project.t;
  clearRegion(ch, t0-0.05, t0+times[n-1]+0.15);
  const frames={}; for(const p of MOCAP_PARAMS) frames[p]=new Array(n).fill(0);
  let px=0, py=0;
  for(let i=0;i<n;i++){
    const r=raw[i], pv=i>0?raw[i-1]:r;
    for(const k of ['torso','head','shL','elL','shR','elR','hipL','kneeL','hipR','kneeR'])
      frames[k][i] = (pv[k]!==undefined?pv[k]:r[k])*(1-A) + r[k]*A;
    const xr=(r.xRaw-baseX)*1150, yr=(r.yRaw-baseY)*1300;
    px=px*(1-AX)+xr*AX;
    py=py*(1-AX)+yr*AX;
    frames.x[i]=clamp(px,-520,520);
    frames.y[i]=clamp(py,RIG_PARAMS.human.y.min,RIG_PARAMS.human.y.max);
  }
  for(const p of MOCAP_PARAMS){
    const tr=[]; for(let i=0;i<n;i++) tr.push({t:t0+Math.max(0,times[i]), v:frames[p][i]});
    ch.tracks[p]=tr;
  }
  const end=t0+times[n-1];
  if(end>project.duration){
    project.duration=Math.min(3000, Math.round((end+0.3)*10)/10);
    $('durInput').value=project.duration;
  }
  livePose=null;
  refreshSliders(); syncCharList(); drawTimeline();
}

/* ---------------- multi-person wizard ---------------- */
let mpFile=null, mpVideo=null, mpProbeCount=1;
let mpTs=0; /* monotonic timestamp guard */
function mpDetect(video, tSec, lmk){
  mpTs = Math.max(mpTs+1, Math.round(tSec*1000)+1);
  try{ const r=lmk.detectForVideo(video, mpTs); return (r&&r.landmarks)||[]; }
  catch(e){ return []; }
}
async function openMocapWizard(file){
  const ch=selChar();
  if(!ch){ toast('Select a character first'); return; }
  mpFile=file;
  $('mpModalStatus').textContent='Loading pose model…';
  $('mpModal').classList.remove('hidden');
  $('mpRows').innerHTML='<p class="note">…</p>';
  const video=document.createElement('video');
  video.src=URL.createObjectURL(file);
  video.muted=true;
  await new Promise((res,rej)=>{ video.onloadedmetadata=res; video.onerror=()=>rej(new Error('Could not load video')); });
  mpVideo=video;
  const lmk=await ensureLandmarker(m=>{$('mpModalStatus').textContent=m;}, 4);
  /* probe 3 frames to suggest a people count */
  await video.play().catch(()=>{}); video.pause();
  let seen=0;
  for(const f of [0.15,0.5,0.85]){
    const ts=Math.min(video.duration-0.05, video.duration*f);
    await new Promise(res=>{ video.onseeked=res; video.currentTime=ts; setTimeout(res,400); });
    seen=Math.max(seen, mpDetect(video, ts, lmk).length);
    if(seen>=4) break;
  }
  mpProbeCount=Math.max(1,seen);
  $('mpProbe').textContent=`(detected ~${mpProbeCount})`;
  $('mpCount').value=String(mpProbeCount);
  buildMpRows();
  $('mpModalStatus').textContent='Tick speaking for the person whose lips should move — the video audio becomes their lip-sync track.';
}
function buildMpRows(){
  const n=parseInt($('mpCount').value,10)||1;
  const humans=chars.filter(c=>c.rig==='human');
  const box=$('mpRows'); box.innerHTML='';
  for(let i=0;i<n;i++){
    const row=document.createElement('div'); row.className='audio-row';
    const opts=['<option value="">— skip —</option>']
      .concat(humans.map(c=>`<option value="${c.id}" ${i===0&&c===selChar()?'selected':''}>${c.name}</option>`))
      .concat(['<option value="add:girl">➕ Add girl</option>','<option value="add:boy">➕ Add boy</option>','<option value="add:stick">➕ Add stickman</option>'])
      .join('');
    row.innerHTML=`
      <div class="ar-name">👤 Person ${i+1}</div>
      <div class="cc-opts" style="margin-top:6px">
        <span>Gender</span>
        <select class="mp-gender"><option>Any</option><option>Female</option><option>Male</option></select>
        <span>→ My character</span>
        <select class="mp-assign" style="flex:1">${opts}</select>
      </div>
      <label class="chk" style="margin-top:6px"><input type="checkbox" class="mp-speak"> 🗣 Speaking (gets the video audio for lip-sync)</label>`;
    box.appendChild(row);
  }
}
$('mpCount').addEventListener('change', buildMpRows);
$('mpCancelBtn').addEventListener('click', ()=>{ $('mpModal').classList.add('hidden'); });
$('mpGo').addEventListener('click', async ()=>{
  const btn=$('mpGo');
  btn.disabled=true;
  try{ await runMocapFromWizard(); }
  catch(e){ console.error(e); $('mpModalStatus').textContent='❌ '+e.message; }
  btn.disabled=false;
});
async function runMocapFromWizard(){
  const status=m=>{$('mpModalStatus').textContent=m;};
  const setBar=f=>{$('mpBar').style.width=(f*100).toFixed(1)+'%'; $('mpBarWrap').classList.remove('hidden');};
  const n=parseInt($('mpCount').value,10)||1;
  const rows=[...$('mpRows').querySelectorAll('.audio-row')];
  const plan=[]; /* {char, speak} */
  for(let i=0;i<n;i++){
    const row=rows[i];
    const assign=row.querySelector('.mp-assign').value;
    const speak=row.querySelector('.mp-speak').checked;
    const gender=row.querySelector('.mp-gender').value;
    let char=null;
    if(assign.startsWith('add:')){
      const kind=assign.slice(4);
      const cnt=chars.filter(c=>c.type===kind).length+1;
      char=makeChar(kind, cnt>1?`${KINDS[kind].label} ${cnt}`:KINDS[kind].label);
      chars.push(char);
    } else if(assign){ char=charById(assign); }
    if(char){
      char.visible=true;
      if(gender==='Female' && char.rig==='human' && char.hair==='none') char.hair='ponytail';
      plan.push({char, speak});
    }
  }
  if(!plan.length){ status('Assign at least one person to a character.'); return; }

  const video=mpVideo;
  const fps=parseInt($('mpFps').value,10)||15;
  const mirror=$('mpMirror').checked;
  const smoothing=parseFloat($('mpSmooth').value)||0.45;
  const dur=Math.min(video.duration,90);
  const nFrames=Math.max(2,Math.floor(dur*fps));
  status(`Processing ${nFrames} frames × ${plan.length} person(s)…`);
  const lmk=await ensureLandmarker(status, Math.max(1,plan.length));

  /* slot tracking */
  const slots=plan.map(()=>({cx:0.5,cy:0.5,raw:[],prev:null,seen:false}));
  const times=[];
  await video.play().catch(()=>{}); video.pause();
  for(let i=0;i<nFrames;i++){
    const ts=i/fps;
    await new Promise(res=>{
      if(Math.abs(video.currentTime-ts)<0.005) res();
      else { video.onseeked=res; video.currentTime=ts; setTimeout(res,400); }
    });
    const dets=mpDetect(video, ts, lmk);
    const free=new Set(dets.keys());
    /* greedy match to existing slots by centroid distance */
    for(const slot of slots){
      let best=-1, bd=0.14;
      for(const di of free){
        const lm=dets[di];
        const mSh=(lm[11].x+lm[12].x)/2, mHp=(lm[23].x+lm[24].x)/2;
        const cy=(lm[11].y+lm[12].y+lm[23].y+lm[24].y)/4;
        const cx=(mSh+mHp)/2;
        const d=Math.hypot(cx-slot.cx, cy-slot.cy);
        if(d<bd){ bd=d; best=di; }
      }
      if(best>=0){
        free.delete(best);
        const lm=dets[best];
        const pose=mapPose(lm, mirror, slot.prev);
        slot.prev=pose;
        slot.raw.push(pose);
        slot.cx=(lm[11].x+lm[12].x+lm[23].x+lm[24].x)/4;
        slot.cy=(lm[11].y+lm[12].y+lm[23].y+lm[24].y)/4;
        slot.seen=true;
      } else if(slot.seen && slot.prev){
        slot.raw.push(Object.assign({}, slot.prev)); /* hold */
      } else {
        slot.raw.push(Object.assign({xRaw:0.5,yRaw:0.6}, defPose('human')));
      }
    }
    /* unmatched new detections -> fill empty slots */
    for(const di of free){
      const empty=slots.findIndex(s=>!s.seen);
      if(empty<0) break;
      const slot=slots[empty];
      const lm=dets[di];
      const pose=mapPose(lm, mirror, null);
      slot.prev=pose; slot.raw[slot.raw.length-1]=pose;
      slot.cx=(lm[11].x+lm[12].x+lm[23].x+lm[24].x)/4;
      slot.cy=(lm[11].y+lm[12].y+lm[23].y+lm[24].y)/4;
      slot.seen=true;
    }
    times.push(ts);
    if(i%5===0) setBar(i/nFrames*0.85);
  }
  /* bake each person onto their character */
  for(let i=0;i<plan.length;i++){
    const slot=slots[i];
    const raw = slot.seen ? slot.raw : slots.find(s=>s.seen)?.raw;
    if(!raw) continue;
    /* pad/truncate to nFrames */
    const fixed=[];
    for(let k=0;k<nFrames;k++) fixed.push(raw[Math.min(raw.length-1,k)]);
    bakeMotion(plan[i].char, fixed, times, smoothing);
  }
  /* video audio -> lip-sync for speakers */
  let audioMsg='';
  const speakers=plan.filter(p=>p.speak);
  if(speakers.length){
    try{
      status('Extracting video audio for lip-sync…');
      const ctx=getAudioCtx();
      const buf=await ctx.decodeAudioData(await mpFile.arrayBuffer());
      for(const sp of speakers){
        const au=await buildAudioFromBuffer(buf, mpFile.name.replace(/\.[^.]+$/,'')+' (video)');
        au.charId=sp.char.id;
        project.audios.push(au);
      }
      audioMsg=` + 🎵 lip-sync for ${speakers.length} speaker(s)`;
      renderAudioList(); drawTimeline();
    }catch(e){ audioMsg=' (video audio could not be decoded)'; }
  }
  setBar(1);
  $('mpModal').classList.add('hidden');
  $('mpBarWrap').classList.add('hidden');
  syncCharList();
  const summary=plan.map(p=>`${p.char.name}`).join(', ');
  status(`✅ Motion cloned onto ${summary}${audioMsg}. Press ▶!`);
  toast(`🕺 Cloned ${plan.length} person(s)${audioMsg}!`);
}

let mpCancel = false;
/* legacy single-person fast path retained for API compat */
async function processVideo(file){
  await openMocapWizard(file);
}

/* ---------------- face mocap (webcam → blink/smile/brow/jaw) ---------------- */
let faceLandmarker=null;
async function ensureFaceLandmarker(statusFn){
  if(faceLandmarker) return faceLandmarker;
  const s=statusFn||(()=>{});
  s('Loading face model…');
  let bundle, wasmPath, modelUrl;
  try{
    bundle = await import('./vendor/mediapipe/vision_bundle.mjs');
    wasmPath='./vendor/mediapipe/';
    modelUrl='./vendor/mediapipe/face_landmarker.task';
  }catch(e){
    bundle = await import('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs');
    wasmPath='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm';
    modelUrl='https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
  }
  const fileset=await bundle.FilesetResolver.forVisionTasks(wasmPath);
  const opts=d=>({ baseOptions:{modelAssetPath:modelUrl, delegate:d},
    runningMode:'VIDEO', numFaces:1, outputFaceBlendshapes:true });
  try{ faceLandmarker=await bundle.FaceLandmarker.createFromOptions(fileset, opts('GPU')); }
  catch(e){ faceLandmarker=await bundle.FaceLandmarker.createFromOptions(fileset, opts('CPU')); }
  return faceLandmarker;
}
let fcStream=null, fcActive=false;
async function startFaceMocap(){
  const status=m=>{$('mpStatus').innerHTML=m;};
  const ch=selChar();
  if(!ch){ toast('Select a character first'); return; }
  if(ch.rig!=='human'){ toast('Face mocap works on human characters'); return; }
  try{ fcStream=await navigator.mediaDevices.getUserMedia({video:{width:640,height:480}}); }
  catch(e){ status('❌ Camera unavailable: '+e.message); return; }
  const video=document.createElement('video');
  video.srcObject=fcStream; video.muted=true;
  try{ await video.play(); }catch(e){}
  let fl;
  try{ fl=await ensureFaceLandmarker(status); }
  catch(e){ status('❌ Face model failed: '+e.message); fcStream.getTracks().forEach(t=>t.stop()); return; }
  fcActive=true;
  $('faceCamBtn').textContent='⏹ Stop face capture';
  const raw=[], times=[];
  const t0=performance.now();
  let lastCap=0;
  const bs=n=>{ const b=res&&res.faceBlendshapes&&res.faceBlendshapes[0]; return b? (b.categories.find(c=>c.categoryName===n)||{score:0}).score : 0; };
  let res=null;
  status('😐 Face capture — blink, smile, raise brows, open mouth (12 s)…');
  (function loop(){
    if(!fcActive) return;
    const now=performance.now();
    const t=(now-t0)/1000;
    if(t>12){ finishFace(ch, raw, times); return; }
    if(now-lastCap>=1000/24){
      lastCap=now;
      try{
        res=fl.detectForVideo(video, now);
        const bs2=n=>{ const b=res&&res.faceBlendshapes&&res.faceBlendshapes[0]; return b? (b.categories.find(c=>c.categoryName===n)||{score:0}).score : 0; };
        const blink=(bs2('eyeBlinkLeft')+bs2('eyeBlinkRight'))/2;
        const smile=(bs2('mouthSmileLeft')+bs2('mouthSmileRight'))/2;
        const jaw=bs2('jawOpen');
        const brow=bs2('browInnerUp');
        const cheek=(bs2('cheekSquintLeft')+bs2('cheekSquintRight'))/2;
        times.push(t);
        raw.push({ blink: blink>0.45?1:0, smile: clamp(-0.1+smile*1.5, -1, 1), mouth: clamp(jaw*1.25,0,1), browY: clamp((brow+cheek)*1.3-0.1, -1, 1) });
        $('mpBar').style.width=Math.min(100,t/12*100).toFixed(1)+'%';
        $('mpBarWrap').classList.remove('hidden');
        status(`😐 Capturing face ${t.toFixed(1)} s / 12 s — ${raw.length} frames…`);
      }catch(e){}
    }
    requestAnimationFrame(loop);
  })();
}
function finishFace(ch, raw, times){
  fcActive=false;
  $('faceCamBtn').textContent='😐 Face mocap';
  if(fcStream){ fcStream.getTracks().forEach(t=>t.stop()); fcStream=null; }
  $('mpBarWrap').classList.add('hidden');
  if(raw.length<6){ $('mpStatus').innerHTML='Not enough face frames — stay centered and try again.'; return; }
  if(typeof pushUndo==='function') pushUndo();
  const t0=project.t, end=t0+times[times.length-1];
  clearRegion(ch, t0-0.05, end+0.1);
  const A=0.4, sm={};
  for(let i=0;i<raw.length;i++){
    for(const k of ['blink','smile','mouth','browY']){
      sm[k]=(i>0?sm[k]:raw[0][k])*(1-A)+raw[i][k]*A;
      upsertKey(ch, k==='smile'?'smile':k, t0+times[i], sm[k]);
    }
  }
  if(end>project.duration){ project.duration=Math.min(3000, Math.round((end+0.3)*10)/10); $('durInput').value=project.duration; }
  $('mpStatus').innerHTML=`✅ Face cloned onto <b>${ch.name}</b> — ${raw.length} frames (blink, smile, brows, jaw).`;
  toast('😐 Face mocap baked!');
  refreshSliders(); drawTimeline();
}

/* ---------------- webcam capture (single person) ---------------- */
let wcStream=null, wcActive=false;
let wcRaw=[], wcTimes=[];
async function startWebcam(){
  const status = m => { $('mpStatus').innerHTML = m; };
  const ch=selChar();
  if(!ch){ toast('Select a character first'); return; }
  if(ch.rig!=='human'){ toast('Motion capture works on human characters'); return; }
  try{
    wcStream = await navigator.mediaDevices.getUserMedia({video:{width:640,height:480}});
  }catch(e){
    status('❌ Camera unavailable: '+e.message);
    return;
  }
  const video=document.createElement('video');
  video.srcObject=wcStream; video.muted=true;
  try{ await video.play(); }catch(e){}
  let landmarker;
  try{ landmarker=await ensureLandmarker(status, 1); }
  catch(e){ status('❌ Pose model failed to load: '+e.message); stopWebcam(false); return; }
  wcActive=true;
  $('webCamBtn').textContent='⏹ Stop capture';
  const fps=parseInt($('mpFps').value,10)||15;
  const mirror=$('mpMirror').checked;
  wcRaw=[]; wcTimes=[];
  const t0=performance.now();
  let lastCap=0;
  status('📹 Capturing — move! Press ⏹ (or wait 30 s) to bake the motion.');
  (function loop(){
    if(!wcActive) return;
    const now=performance.now();
    const t=(now-t0)/1000;
    if(t>30){ stopWebcam(true); return; }
    if(now-lastCap >= 1000/fps){
      lastCap=now;
      try{
        const res=landmarker.detectForVideo(video, now);
        const lms=res&&res.landmarks&&res.landmarks[0];
        wcTimes.push(t);
        wcRaw.push(lms?mapPose(lms,mirror,wcRaw[wcRaw.length-1]||null)
                     :Object.assign({xRaw:0.5,yRaw:0.6}, wcRaw[wcRaw.length-1]||defPose('human')));
        $('mpBar').style.width=Math.min(100, t/30*100).toFixed(1)+'%';
        $('mpBarWrap').classList.remove('hidden');
        status(`📹 Capturing ${t.toFixed(1)} s / 30 s — ${wcRaw.length} frames…`);
      }catch(e){}
    }
    requestAnimationFrame(loop);
  })();
}
function stopWebcam(bake){
  wcActive=false;
  $('webCamBtn').textContent='📹 Use webcam';
  if(wcStream){ wcStream.getTracks().forEach(t=>t.stop()); wcStream=null; }
  $('mpBarWrap').classList.add('hidden');
  if(bake){
    const ch=selChar();
    if(ch && ch.rig==='human' && wcTimes.length>6){
      if(typeof pushUndo==='function') pushUndo();
      bakeMotion(ch, wcRaw, wcTimes, parseFloat($('mpSmooth').value)||0.45);
      $('mpStatus').innerHTML=`✅ Webcam motion cloned onto <b>${ch.name}</b> — ${wcTimes.length} frames. Press ▶!`;
      toast('🕺 Webcam motion captured!');
    } else {
      $('mpStatus').innerHTML='Not enough frames captured — stand in frame and try again.';
    }
  }
}
