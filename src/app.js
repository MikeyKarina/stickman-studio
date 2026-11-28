'use strict';
/* =====================================================================
   Stick Studio — core engine: multi-rig characters (human / quadruped /
   car / prop), expressions, IK solver, scenes, weather, camera, onion
   skin, keyframe evaluation, playback loop.
===================================================================== */
const $ = id => document.getElementById(id);
const clamp = (v,a,b)=> v<a?a : v>b?b : v;
const lerp = (a,b,u)=> a+(b-a)*u;
const smooth = u=> u*u*(3-2*u);
const rad = d=> d*Math.PI/180;
const mixV = (a,b,u)=> lerp(a,b,smooth(u));
const TAU = Math.PI*2;

function toast(msg, ms=2800){
  const d=document.createElement('div'); d.className='toast'; d.textContent=msg;
  $('toasts').appendChild(d);
  requestAnimationFrame(()=>d.classList.add('in'));
  setTimeout(()=>{ d.classList.remove('in'); setTimeout(()=>d.remove(),300); }, ms);
}

/* ---------------- character kinds & rigs ---------------- */
const KINDS = {
  stick:{ label:'Stickman', rig:'human', emoji:'🧍' },
  girl: { label:'Girl',     rig:'human', emoji:'👩' },
  boy:  { label:'Boy',      rig:'human', emoji:'👦' },
  baby: { label:'Baby',     rig:'human', emoji:'👶' },
  grandpa:{ label:'Grandpa',rig:'human', emoji:'👴' },
  robot:{ label:'Robot',    rig:'human', emoji:'🤖' },
  alien:{ label:'Alien',    rig:'human', emoji:'👽' },
  cat:  { label:'Cat',      rig:'quad',  emoji:'🐱' },
  dog:  { label:'Dog',      rig:'quad',  emoji:'🐶' },
  bird: { label:'Bird',     rig:'quad',  emoji:'🐦' },
  horse:{ label:'Horse',    rig:'quad',  emoji:'🐴' },
  cow:  { label:'Cow',      rig:'quad',  emoji:'🐮' },
  car:  { label:'Car',      rig:'car',   emoji:'🚗' },
  house:{ label:'House',    rig:'prop',  emoji:'🏠' },
  bed:  { label:'Bed',      rig:'prop',  emoji:'🛏️' },
  chair:{ label:'Chair',    rig:'prop',  emoji:'🪑' },
  table:{ label:'Table',    rig:'prop',  emoji:'🪵' },
  stove:{ label:'Stove',    rig:'prop',  emoji:'🍳' },
  tree: { label:'Tree',     rig:'prop',  emoji:'🌳' },
  ball: { label:'Ball',     rig:'prop',  emoji:'⚽' },
  tv:   { label:'TV',       rig:'prop',  emoji:'📺' },
};
const SKINS = ['#ffffff','#ffe3c1','#fbd3a6','#eab98d','#d19a6b','#a9714b','#7c4f2f','#55351d'];
const HAIRSTYLES = ['none','short','spiky','bob','long','ponytail','pigtails','buns','curly','afro','mohawk','braids','wavy','undercut','buzz'];
const OUTFITS = ['none','doctor','chef','police','teacher'];
const BODYTYPES = ['adult','baby','grandpa'];
const PROPS_HELD = ['none','cup','phone','umbrella','bag','sword','spatula','cigarette','broom','remote'];
const HELD_EMOJI = ['—','🥤','📱','☂️','👜','⚔️','🍳','🚬','🧹','🎛️'];

const RIG_PARAMS = {
  human: {
    x:     {min:-520,max:520, def:0,  step:1,   label:'Move X',      grp:'Body'},
    y:     {min:-110,max:160, def:0,  step:1,   label:'Jump / bob / sit', grp:'Body'},
    scale: {min:0.4, max:1.8, def:1,  step:0.01,label:'Size',        grp:'Body'},
    torso: {min:-35, max:35,  def:0,  step:0.5, label:'Torso lean',  grp:'Body'},
    head:  {min:-40, max:40,  def:0,  step:0.5, label:'Head tilt',   grp:'Body'},
    shL:   {min:-170,max:170, def:8,  step:1,   label:'Shoulder L',  grp:'Arms'},
    elL:   {min:-170,max:170, def:8,  step:1,   label:'Elbow L',     grp:'Arms'},
    shR:   {min:-170,max:170, def:8,  step:1,   label:'Shoulder R',  grp:'Arms'},
    elR:   {min:-170,max:170, def:8,  step:1,   label:'Elbow R',     grp:'Arms'},
    hipL:  {min:-120,max:120, def:4,  step:1,   label:'Hip L',       grp:'Legs'},
    kneeL: {min:0,   max:150, def:0,  step:1,   label:'Knee L',      grp:'Legs'},
    hipR:  {min:-120,max:120, def:4,  step:1,   label:'Hip R',       grp:'Legs'},
    kneeR: {min:0,   max:150, def:0,  step:1,   label:'Knee R',      grp:'Legs'},
    smile:    {min:-1,  max:1,   def:0.6, step:0.01,label:'Smile',       grp:'Face'},
    mouth:    {min:0,   max:1,   def:0,   step:0.01,label:'Mouth open',  grp:'Face'},
    mouthW:   {min:0.6, max:1.4, def:1,   step:0.01,label:'Mouth width', grp:'Face'},
    tongue:   {min:0,   max:1,   def:0,   step:1,   label:'Tongue',      grp:'Face'},
    blink:    {min:0,   max:1,   def:0,   step:1,   label:'Blink',       grp:'Face'},
    browY:    {min:-1,  max:1,   def:0,   step:0.01,label:'Brow raise',  grp:'Face'},
    browTilt: {min:-1,  max:1,   def:0,   step:0.01,label:'Brow tilt',   grp:'Face'},
    eyeShape: {min:-1,  max:1,   def:0,   step:0.01,label:'Eye shape',   grp:'Face'},
    tears:    {min:0,   max:1,   def:0,   step:0.01,label:'Tears',       grp:'Face'},
    blush:    {min:0,   max:1,   def:0,   step:0.01,label:'Blush',       grp:'Face'},
    lookX:    {min:-1,  max:1,   def:0,   step:0.01,label:'Look (L/R)',  grp:'Face'},
    eyeRed:   {min:0,   max:1,   def:0,   step:0.01,label:'Red eyes',    grp:'Face'},
    teeth:    {min:0,   max:1,   def:0,   step:1,   label:'Show teeth',  grp:'Face'},
    view:     {min:0,   max:2,   def:0,   step:1,   label:'Face dir',    grp:'Body'},
    lie:      {min:0,   max:1,   def:0,   step:1,   label:'Lie down',    grp:'Body'},
    prop:     {min:0,   max:9,   def:0,   step:1,   label:'Held prop',   grp:'Arms'},
    earphones:{min:0,   max:1,   def:0,   step:1,   label:'Earphones',   grp:'Face'},
  },
  quad: {
    x:        {min:-520,max:520, def:0, step:1,   label:'Move X',     grp:'Body'},
    y:        {min:-60, max:40,  def:0, step:1,   label:'Hop',        grp:'Body'},
    scale:    {min:0.4, max:1.8, def:1, step:0.01,label:'Size',       grp:'Body'},
    bodyTilt: {min:-20, max:20,  def:0, step:0.5, label:'Body tilt',  grp:'Body'},
    head:     {min:-30, max:30,  def:0, step:0.5, label:'Head tilt',  grp:'Body'},
    tail:     {min:-45, max:45,  def:0, step:1,   label:'Tail',       grp:'Body'},
    legFL:    {min:-50, max:50,  def:0, step:1,   label:'Leg F-L',    grp:'Legs'},
    legFR:    {min:-50, max:50,  def:0, step:1,   label:'Leg F-R',    grp:'Legs'},
    legBL:    {min:-50, max:50,  def:0, step:1,   label:'Leg B-L',    grp:'Legs'},
    legBR:    {min:-50, max:50,  def:0, step:1,   label:'Leg B-R',    grp:'Legs'},
    mouth:    {min:0, max:1, def:0, step:0.01, label:'Mouth', grp:'Face'},
    blink:    {min:0, max:1, def:0, step:1,   label:'Blink', grp:'Face'},
  },
  car: {
    x:     {min:-560,max:560, def:0, step:1,   label:'Drive X', grp:'Body'},
    y:     {min:-30, max:10,  def:0, step:0.5, label:'Bounce',  grp:'Body'},
    scale: {min:0.4, max:2,   def:1, step:0.01,label:'Size',    grp:'Body'},
    tilt:  {min:-8,  max:8,   def:0, step:0.2, label:'Tilt',    grp:'Body'},
  },
  prop: {
    x:     {min:-560,max:560, def:0, step:1,   label:'Move X', grp:'Body'},
    y:     {min:-80, max:20,  def:0, step:1,   label:'Lift',   grp:'Body'},
    scale: {min:0.4, max:2.2, def:1, step:0.01,label:'Size',   grp:'Body'},
    tilt:  {min:-15, max:15,  def:0, step:0.2, label:'Tilt',   grp:'Body'},
  },
};
function defPose(kind){ const o={}; const r=RIG_PARAMS[kind]; for(const p in r) o[p]=r[p].def; return o; }

/* ---------------- project & characters ---------------- */
const project = {
  duration: 6, t: 0, playing:false, speed:1, loop:true, autoKey:true,
  aspect:'16:9', scene:'park', weather:'none', bgImage:null, onion:false,
  cam:{ zoom:1, panX:0, panY:0 },
  camT:{ zoom:[], panX:[], panY:[], shake:[], letterbox:[] }, /* keyframed camera */
  camFollow:'',   /* char id the camera pans to keep centered */
  tod:0,          /* time of day 0..1 */
  filter:'none', vignette:false, grain:false,
  shots:[],       /* {t, scene, weather} cuts */
  dialogues:[],   /* {id, charId, text, t0, t1, bubble, voiceURI} */
  sfx:[],         /* {id, t, type, vol} */
  drawStrokes:[], /* scribble overlay: [{pts:[{x,y}...]}] normalized 0..1 */
  ttsOn:true,
  audios: [],
  exporting:false,
};
function shotAt(t){
  let s=null;
  for(const sh of project.shots){ if(t>=sh.t-0.0001) s=sh; else break; }
  return s;
}
/* camera track reader */
function camTrackVal(tr, t, def){
  if(!tr || !tr.length) return def;
  if(tr.length===1) return tr[0].v;
  if(t<=tr[0].t) return tr[0].v;
  if(t>=tr[tr.length-1].t) return tr[tr.length-1].v;
  let lo=0, hi=tr.length-1;
  while(hi-lo>1){ const m=(lo+hi)>>1; if(tr[m].t<=t) lo=m; else hi=m; }
  return mixV(tr[lo].v, tr[hi].v, (t-tr[lo].t)/Math.max(1e-6, tr[hi].t-tr[lo].t));
}
function upsertCamKey(p, t, v){
  let tr=project.camT[p]; if(!tr){ tr=project.camT[p]=[]; }
  const i=tr.findIndex(k=>Math.abs(k.t-t)<0.025);
  if(i>=0) tr[i].v=v; else { tr.push({t,v}); tr.sort((a,b)=>a.t-b.t); }
}
let charSeq = 0;
const chars = [];
let selectedCharId = null;

function makeChar(kind, name){
  const k = KINDS[kind] || KINDS.stick;
  const base = {
    id:'c'+(++charSeq), type:kind, kind, rig:k.rig, name: name || k.label,
    visible:true, tracks:{}, color:'#161616', skin:'#ffffff',
    hair:'none', hairColor:'#2b2b2b', accent:'#e75480',
    skirt:false, skirtColor:'#e75480',
    outfit:'none', bodyType: kind==='baby'?'baby': kind==='grandpa'?'grandpa':'adult',
    lwMul:1,
    _nextBlink: 1.5+Math.random()*3, _blinkUntil:0,
  };
  const d = {
    stick:{}, girl:{ skin:'#fbd3a6', hair:'ponytail', hairColor:'#4a2f23', skirt:true },
    boy:{ skin:'#fbd3a6', hair:'short' },
    baby:{ skin:'#ffe3c1', bodyType:'baby' },
    grandpa:{ skin:'#fbd3a6', hair:'none', bodyType:'grandpa', color:'#5a5a66' },
    robot:{ skin:'#b8c4d4', color:'#5a6478', accent:'#22d3ee' },
    alien:{ skin:'#9fd98a', color:'#4a7a3a' },
    cat:{ color:'#c97b2e', skin:'#ffffff' }, dog:{ color:'#8a5a2b', skin:'#ffffff' },
    bird:{ color:'#e15b5b', skin:'#ffffff', accent:'#f7d154' },
    horse:{ color:'#8a5a2b', skin:'#ffffff' },
    cow:{ color:'#f4f0e6', skin:'#ffffff' },
    car:{ color:'#d94f4f', accent:'#f7d154' }, house:{ color:'#e8dcc0', accent:'#b0524a' },
    bed:{ color:'#8a5a2b', accent:'#7c5cff' }, chair:{ color:'#8a5a2b' },
    table:{ color:'#a5703c' }, stove:{ color:'#5a6478', accent:'#ff6b6b' },
    tree:{ color:'#4e9b45' },
    ball:{ color:'#e8e8e8' },
  }[kind] || {};
  return Object.assign(base, d);
}
function charById(id){ return chars.find(c=>c.id===id); }
function selChar(){ return charById(selectedCharId); }

/* ---------------- keyframe tracks ---------------- */
function trackVal(ch, p, t, def){
  const tr = ch.tracks[p];
  if(!tr || !tr.length) return def;
  if(tr.length===1) return tr[0].v;
  if(t <= tr[0].t) return tr[0].v;
  if(t >= tr[tr.length-1].t) return tr[tr.length-1].v;
  let lo=0, hi=tr.length-1;
  while(hi-lo>1){ const m=(lo+hi)>>1; if(tr[m].t<=t) lo=m; else hi=m; }
  const a=tr[lo], b=tr[hi];
  return mixV(a.v, b.v, (t-a.t)/Math.max(1e-6, b.t-a.t));
}
function evalPose(ch, t){
  const r=RIG_PARAMS[ch.rig], o={};
  for(const p in r) o[p]=trackVal(ch,p,t,r[p].def);
  return o;
}
function upsertKey(ch, p, t, v){
  let tr = ch.tracks[p]; if(!tr){ tr = ch.tracks[p] = []; }
  const i = tr.findIndex(k=>Math.abs(k.t-t)<0.025);
  if(i>=0) tr[i].v=v;
  else { tr.push({t,v}); tr.sort((a,b)=>a.t-b.t); }
}
function snapshotKeys(ch, t, pose){
  for(const p in pose) upsertKey(ch,p,t,pose[p]);
}
function deleteKeysAt(ch, t){
  let n=0;
  for(const p in ch.tracks){
    const before=ch.tracks[p].length;
    ch.tracks[p]=ch.tracks[p].filter(k=>Math.abs(k.t-t)>0.05);
    n += before-ch.tracks[p].length;
    if(!ch.tracks[p].length) delete ch.tracks[p];
  }
  return n;
}
function clearRegion(ch, t0, t1){
  for(const p in ch.tracks){
    ch.tracks[p]=ch.tracks[p].filter(k=>k.t<t0-0.02 || k.t>t1+0.02);
    if(!ch.tracks[p].length) delete ch.tracks[p];
  }
}
function clearCharTracks(ch){ ch.tracks={}; }
function keyTimes(ch){
  const s=new Set();
  for(const p in ch.tracks) ch.tracks[p].forEach(k=>s.add(Math.round(k.t*20)/20));
  return [...s].sort((a,b)=>a-b);
}

/* ---------------- IK solver (pointer rig) ---------------- */
/* Angle convention matches D(): 0° = straight down; positive elbow param
   rotates the forearm one way, negative the other. bend=+1 keeps the
   joint bending "inward" (knees), bend=-1 gives the outward elbow. */
function solveIK(sx, sy, L1, L2, tx, ty, sideSign, bend){
  const dx=tx-sx, dy=ty-sy;
  let d=Math.hypot(dx,dy);
  d = clamp(d, Math.abs(L1-L2)+0.001, L1+L2-0.001);
  const phi = Math.atan2(sideSign*dx, dy);           /* direction S→T in D-space */
  const cosA = clamp((L1*L1 + d*d - L2*L2)/(2*L1*d), -1, 1);
  const a = Math.acos(cosA);                          /* interior angle at shoulder */
  const cosE = clamp((L1*L1 + L2*L2 - d*d)/(2*L1*L2), -1, 1);
  const e = Math.acos(cosE);                          /* interior angle at joint */
  const rel = 180 - e*180/Math.PI;                    /* bend param, positive */
  const b1 = bend>0 ? (phi - a) : (phi + a);
  const el = bend>0 ? rel : -rel;
  return { sh: b1*180/Math.PI, el };
}

/* ---------------- human rig ---------------- */
const RIG = { headR:30, neck:13, torso:92, shoulderHalf:20, hipHalf:11,
              upperArm:56, foreArm:52, thigh:72, shin:66, foot:17, lw:7 };

function computeHuman(ch, pose, W, H, groundY){
  const baby = ch.bodyType==='baby', gp = ch.bodyType==='grandpa';
  const R = {
    headR: RIG.headR*(baby?1.42:1),
    neck: RIG.neck*(baby?0.7:1),
    torso: RIG.torso*(baby?0.58: gp?0.94:1),
    shoulderHalf: RIG.shoulderHalf*(baby?0.75:1),
    hipHalf: RIG.hipHalf*(baby?0.9:1),
    upperArm: RIG.upperArm*(baby?0.72:1),
    foreArm: RIG.foreArm*(baby?0.72:1),
    thigh: RIG.thigh*(baby?0.62: gp?0.96:1),
    shin: RIG.shin*(baby?0.62: gp?0.96:1),
    foot: RIG.foot*(baby?0.85:1),
    lw: RIG.lw,
  };
  const u = (H*0.52/302)*pose.scale;
  const px = W/2 + pose.x*(W/1200);
  const py = groundY - (R.thigh+R.shin)*u + pose.y*u;
  const tor=rad(pose.torso + (gp?4:0)), ht=rad(pose.head);
  const neck = { x: px + Math.sin(tor)*R.torso*u, y: py - Math.cos(tor)*R.torso*u };
  const scy = lerp(py, neck.y, 0.93), scx = lerp(px, neck.x, 0.93);
  const ct=Math.cos(tor), st=Math.sin(tor);
  const shLj = { x: scx - R.shoulderHalf*u*ct, y: scy - R.shoulderHalf*u*st };
  const shRj = { x: scx + R.shoulderHalf*u*ct, y: scy + R.shoulderHalf*u*st };
  const hipLj = { x: px - R.hipHalf*u, y: py };
  const hipRj = { x: px + R.hipHalf*u, y: py };
  const D=(b,side)=>{ const r=rad(b), s=side==='L'?-1:1; return {x:s*Math.sin(r), y:Math.cos(r)}; };
  const add=(pt,d,l)=>({x:pt.x+d.x*l, y:pt.y+d.y*l});
  const elLj = add(shLj, D(pose.shL,'L'),  R.upperArm*u);
  const wrLj = add(elLj, D(pose.shL+pose.elL,'L'), R.foreArm*u);
  const elRj = add(shRj, D(pose.shR,'R'),  R.upperArm*u);
  const wrRj = add(elRj, D(pose.shR+pose.elR,'R'), R.foreArm*u);
  const knLj = add(hipLj, D(pose.hipL,'L'), R.thigh*u);
  const anLj = add(knLj, D(pose.hipL-pose.kneeL,'L'), R.shin*u);
  const knRj = add(hipRj, D(pose.hipR,'R'), R.thigh*u);
  const anRj = add(knRj, D(pose.hipR-pose.kneeR,'R'), R.shin*u);
  const hr = R.headR*u;
  const hc = { x: neck.x + Math.sin(ht)*(R.neck+R.headR)*u,
               y: neck.y - Math.cos(ht)*(R.neck+R.headR)*u };
  return { u,px,py,neck,shL:shLj,shR:shRj,elL:elLj,elR:elRj,wrL:wrLj,wrR:wrRj,
           hipL:hipLj,hipR:hipRj,knL:knLj,knR:knRj,anL:anLj,anR:anRj,hc,hr,ht,R };
}

function drawShadow(ctx, x, gy, w, h, poseY, baseAlpha){
  const GA = ctx.globalAlpha;
  const air = clamp(1 + poseY/130, 0.5, 1);
  ctx.save();
  ctx.globalAlpha = GA*baseAlpha*air; ctx.fillStyle='#000';
  ctx.beginPath(); ctx.ellipse(x, gy+3, w*air, h*air, 0, 0, TAU); ctx.fill();
  ctx.restore();
}

function drawHuman(ctx, ch, pose, W, H, groundY, t){
  const lk = pose.lookX||0;
  if(lk){ pose=Object.assign({},pose); pose.head=clamp(pose.head+lk*5, -40, 40); }
  const J = computeHuman(ch, pose, W, H, groundY);
  const { u,px,py,neck,hc,hr } = J;
  const R = J.R;
  const col = ch.color, girl = ch.type==='girl';
  const skin = ch.skin || '#ffffff';
  const classic = skin==='#ffffff';
  const GA = ctx.globalAlpha;
  const lwm = (ch.lwMul||1);

  drawShadow(ctx, px, groundY, 36*u, 7.5*u, pose.y, 0.16);

  /* lying down: rotate whole figure about the hip */
  const lieA = clamp(pose.lie||0, 0, 1);
  if(lieA>0.01){
    ctx.save();
    ctx.translate(px,py);
    ctx.rotate(-Math.PI/2*lieA); /* head to the left */
    ctx.translate(-px,-py);
  }

  ctx.lineCap='round'; ctx.lineJoin='round'; ctx.strokeStyle=col; ctx.fillStyle=col;
  ctx.lineWidth = RIG.lw*u*lwm;
  const limb=(a,b,c)=>{ ctx.beginPath(); ctx.moveTo(a.x,a.y); ctx.lineTo(b.x,b.y); ctx.lineTo(c.x,c.y); ctx.stroke(); };

  /* legs */
  limb(J.hipL,J.knL,J.anL); limb(J.hipR,J.knR,J.anR);
  ctx.beginPath(); ctx.moveTo(J.anL.x,J.anL.y); ctx.lineTo(J.anL.x-R.foot*u*0.95, J.anL.y+2.5*u); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(J.anR.x,J.anR.y); ctx.lineTo(J.anR.x+R.foot*u*0.95, J.anR.y+2.5*u); ctx.stroke();

  /* torso */
  ctx.beginPath(); ctx.moveTo(px,py); ctx.lineTo(neck.x,neck.y); ctx.stroke();

  /* outfit: coat / apron drawn over torso */
  const outfit = ch.outfit||'none';
  if(outfit==='doctor'){
    ctx.strokeStyle='#f4f6f8'; ctx.lineWidth=RIG.lw*u*2.1*lwm;
    ctx.beginPath(); ctx.moveTo(px,py); ctx.lineTo(neck.x,neck.y); ctx.stroke();
    ctx.strokeStyle=col; ctx.lineWidth=RIG.lw*u*0.6;
    ctx.beginPath(); ctx.arc(lerp(px,neck.x,0.8), lerp(py,neck.y,0.8), 6*u, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(lerp(px,neck.x,0.55), lerp(py,neck.y,0.4)); ctx.lineTo(lerp(px,neck.x,0.8), lerp(py,neck.y,0.8)); ctx.stroke();
  } else if(outfit==='chef'){
    ctx.strokeStyle='#f4f6f8'; ctx.lineWidth=RIG.lw*u*2.1*lwm;
    ctx.beginPath(); ctx.moveTo(px,py); ctx.lineTo(neck.x,neck.y); ctx.stroke();
    ctx.fillStyle='#f4f6f8';
    ctx.fillRect(px-11*u, py+RIG.thigh*u*0.05, 22*u, RIG.thigh*u*0.4);
  } else if(outfit==='police'){
    ctx.strokeStyle='#2e4a7a'; ctx.lineWidth=RIG.lw*u*2.2*lwm;
    ctx.beginPath(); ctx.moveTo(px,py); ctx.lineTo(neck.x,neck.y); ctx.stroke();
    ctx.fillStyle='#f7d154';
    ctx.beginPath(); ctx.arc(lerp(px,neck.x,0.35)+6*u, lerp(py,neck.y,0.35), 3.2*u, 0, TAU); ctx.fill();
  } else if(outfit==='teacher'){
    ctx.strokeStyle=col; ctx.lineWidth=RIG.lw*u*lwm;
    ctx.beginPath(); ctx.moveTo(px,py); ctx.lineTo(neck.x,neck.y); ctx.stroke();
    ctx.strokeStyle='#7c5cff'; ctx.lineWidth=3*u;
    ctx.beginPath(); ctx.moveTo(lerp(px,neck.x,0.85), lerp(py,neck.y,0.15)); ctx.lineTo(lerp(px,neck.x,0.55), lerp(py,neck.y,0.55)); ctx.stroke();
  }

  /* skirt */
  if(girl && ch.skirt){
    ctx.fillStyle = ch.skirtColor || ch.accent;
    const hemY = py + R.thigh*u*0.62, hw=30*u, tw=9.5*u;
    ctx.beginPath();
    ctx.moveTo(px-tw, py-5*u);
    ctx.quadraticCurveTo(px-hw*0.8, py+18*u, px-hw, hemY);
    ctx.quadraticCurveTo(px, hemY+7*u, px+hw, hemY);
    ctx.quadraticCurveTo(px+hw*0.8, py+18*u, px+tw, py-5*u);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle=col;
  }

  /* ---- head + face ---- */
  ctx.save();
  ctx.translate(hc.x, hc.y); ctx.rotate(J.ht);
  ctx.lineWidth = RIG.lw*u*0.9*lwm;
  const robot = ch.type==='robot', alien = ch.type==='alien';
  if(robot){
    /* square robot head */
    ctx.fillStyle=skin;
    ctx.beginPath(); ctx.roundRect(-hr*0.95,-hr*0.85,hr*1.9,hr*1.7,hr*0.28); ctx.fill();
    ctx.strokeStyle=col; ctx.stroke();
    /* antenna */
    ctx.strokeStyle=col; ctx.lineWidth=hr*0.1*lwm;
    ctx.beginPath(); ctx.moveTo(0,-hr*0.85); ctx.lineTo(0,-hr*1.35); ctx.stroke();
    ctx.fillStyle=ch.accent||'#22d3ee';
    ctx.beginPath(); ctx.arc(0,-hr*1.45,hr*0.14,0,TAU); ctx.fill();
  } else {
    ctx.beginPath(); ctx.arc(0,0,hr,0,TAU);
    ctx.fillStyle = skin; ctx.fill(); ctx.strokeStyle=col; ctx.stroke();
    if(alien){
      ctx.fillStyle=col;
      for(const s of [-1,1]){
        ctx.beginPath();
        ctx.moveTo(s*hr*0.35,-hr*0.8);
        ctx.quadraticCurveTo(s*hr*0.55,-hr*1.55, s*hr*0.85,-hr*1.2);
        ctx.quadraticCurveTo(s*hr*0.6,-hr*0.9, s*hr*0.5,-hr*0.75);
        ctx.closePath(); ctx.fill();
      }
    }
  }
  /* ears — visible in side / back views */
  const backView = (pose.view||0)>1.5, sideView = (pose.view||0)>0.5 && (pose.view||0)<=1.5;
  if(!robot && !alien && pose.view>0.5){
    ctx.fillStyle=skin;
    for(const s of [-1,1]){
      ctx.beginPath(); ctx.arc(s*hr*0.92, hr*0.06, hr*0.18, 0, TAU); ctx.fill();
      ctx.strokeStyle=col; ctx.lineWidth=hr*0.05; ctx.stroke();
    }
    ctx.fillStyle=col;
  }
  ctx.fillStyle = ch.hairColor || col;
  const hs = robot||alien ? 'none' : ch.hair;
  if(hs==='short'){
    ctx.beginPath(); ctx.arc(0,0,hr*1.02, Math.PI*1.02, Math.PI*1.98); ctx.arc(0,-hr*0.12,hr*0.86, Math.PI*1.98, Math.PI*1.02,true); ctx.closePath(); ctx.fill();
  } else if(hs==='spiky'){
    ctx.beginPath();
    for(let i=-3;i<=3;i++){
      const a=Math.PI*1.08+ (i+3)/6*Math.PI*0.84;
      ctx.moveTo(Math.cos(a)*hr*0.85, Math.sin(a)*hr*0.85);
      ctx.lineTo(Math.cos(a)*hr*1.3, Math.sin(a)*hr*1.3);
    }
    ctx.strokeStyle=ch.hairColor; ctx.lineWidth=hr*0.16; ctx.stroke();
    ctx.strokeStyle=col; ctx.lineWidth=RIG.lw*u*0.9;
  } else if(hs==='bob'){
    ctx.beginPath();
    ctx.arc(0,0,hr*1.08, Math.PI*0.98, Math.PI*2.02);
    ctx.arc(0,0,hr*0.62, Math.PI*2.02, Math.PI*0.98, true);
    ctx.closePath(); ctx.fill();
    ctx.fillRect(-hr*1.08, -hr*0.15, hr*0.28, hr*0.95);
    ctx.fillRect( hr*0.80, -hr*0.15, hr*0.28, hr*0.95);
  } else if(hs==='long'){
    ctx.beginPath();
    ctx.arc(0,0,hr*1.06, Math.PI*1.0, Math.PI*2.0);
    ctx.arc(0,0,hr*0.6,  Math.PI*2.0, Math.PI*1.0, true);
    ctx.closePath(); ctx.fill();
    ctx.lineWidth=hr*0.42; ctx.strokeStyle=ch.hairColor;
    ctx.beginPath(); ctx.moveTo(-hr*0.95,-hr*0.05); ctx.lineTo(-hr*1.04, hr*1.85); ctx.stroke();
    ctx.beginPath(); ctx.moveTo( hr*0.95,-hr*0.05); ctx.lineTo( hr*1.04, hr*1.85); ctx.stroke();
  } else if(hs==='ponytail'){
    ctx.beginPath();
    ctx.arc(0,0,hr*1.07, Math.PI*1.02, Math.PI*1.98);
    ctx.arc(0,0,hr*0.6,  Math.PI*1.98, Math.PI*1.02, true);
    ctx.closePath(); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(hr*0.5,-hr*0.85);
    ctx.quadraticCurveTo(hr*1.6,-hr*0.55, hr*1.02, hr*0.95);
    ctx.quadraticCurveTo(hr*0.72, hr*0.15, hr*0.26,-hr*0.74);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle=ch.accent;
    ctx.beginPath(); ctx.arc(hr*0.48,-hr*0.8, hr*0.16, 0, TAU); ctx.fill();
  } else if(hs==='pigtails'){
    ctx.beginPath();
    ctx.arc(0,0,hr*1.07, Math.PI*1.02, Math.PI*1.98);
    ctx.arc(0,0,hr*0.6,  Math.PI*1.98, Math.PI*1.02, true);
    ctx.closePath(); ctx.fill();
    for(const s of [-1,1]){
      ctx.beginPath();
      ctx.moveTo(s*hr*0.9,-hr*0.55);
      ctx.quadraticCurveTo(s*hr*1.75,-hr*0.2, s*hr*1.15, hr*1.0);
      ctx.quadraticCurveTo(s*hr*0.78, hr*0.3, s*hr*0.55,-hr*0.6);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle=ch.accent;
      ctx.beginPath(); ctx.arc(s*hr*0.95,-hr*0.5, hr*0.13, 0, TAU); ctx.fill();
      ctx.fillStyle=ch.hairColor;
    }
  } else if(hs==='buns'){
    ctx.beginPath();
    ctx.arc(0,0,hr*1.07, Math.PI*1.02, Math.PI*1.98);
    ctx.arc(0,0,hr*0.6,  Math.PI*1.98, Math.PI*1.02, true);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.arc(-hr*0.85,-hr*0.72, hr*0.3, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc( hr*0.85,-hr*0.72, hr*0.3, 0, TAU); ctx.fill();
  } else if(hs==='curly'){
    for(let i=0;i<7;i++){
      const a=Math.PI*1.05+ i/6*Math.PI*0.9;
      ctx.beginPath();
      ctx.arc(Math.cos(a)*hr*0.95, Math.sin(a)*hr*0.95, hr*0.28, 0, TAU);
      ctx.fill();
    }
  } else if(hs==='afro'){
    ctx.beginPath(); ctx.arc(0,-hr*0.18,hr*1.34,0,TAU); ctx.fill();
    ctx.fillStyle='rgba(0,0,0,0.12)';
    for(const [ox,oy,r] of [[-0.75,-0.7,0.3],[0.6,-0.85,0.26],[0.95,-0.2,0.24],[-0.95,-0.25,0.25]]){
      ctx.beginPath(); ctx.arc(ox*hr,oy*hr,r*hr,0,TAU); ctx.fill();
    }
  } else if(hs==='mohawk'){
    ctx.beginPath();
    for(let i=-3;i<=3;i++){
      const bx=i*hr*0.24;
      ctx.moveTo(bx-hr*0.14, -hr*0.5);
      ctx.lineTo(bx, -hr*(1.45-Math.abs(i)*0.14));
      ctx.lineTo(bx+hr*0.14, -hr*0.5);
    }
    ctx.closePath(); ctx.fill();
  } else if(hs==='braids'){
    ctx.beginPath();
    ctx.arc(0,0,hr*1.07, Math.PI*1.02, Math.PI*1.98);
    ctx.arc(0,0,hr*0.6,  Math.PI*1.98, Math.PI*1.02, true);
    ctx.closePath(); ctx.fill();
    for(const s of [-1,1]){
      ctx.strokeStyle=ch.hairColor; ctx.lineWidth=hr*0.24;
      ctx.beginPath();
      ctx.moveTo(s*hr*0.85,-hr*0.3);
      ctx.quadraticCurveTo(s*hr*1.15, hr*0.8, s*hr*0.75, hr*2.1);
      ctx.stroke();
      ctx.fillStyle=ch.hairColor;
      for(let i=1;i<4;i++){
        const yy=-hr*0.1+i*hr*0.55;
        ctx.beginPath(); ctx.arc(s*(hr*(0.85+0.12*Math.sin(i*2))), yy, hr*0.17, 0, TAU); ctx.fill();
      }
      ctx.fillStyle=ch.accent;
      ctx.beginPath(); ctx.arc(s*hr*0.75, hr*2.15, hr*0.12, 0, TAU); ctx.fill();
      ctx.fillStyle=ch.hairColor;
    }
  } else if(hs==='wavy'){
    ctx.beginPath();
    ctx.arc(0,0,hr*1.08, Math.PI*1.0, Math.PI*2.0);
    ctx.arc(0,0,hr*0.6,  Math.PI*2.0, Math.PI*1.0, true);
    ctx.closePath(); ctx.fill();
    ctx.lineWidth=hr*0.4; ctx.strokeStyle=ch.hairColor;
    for(const s of [-1,1]){
      ctx.beginPath();
      ctx.moveTo(s*hr*0.9,-hr*0.05);
      ctx.quadraticCurveTo(s*hr*1.35, hr*0.6, s*hr*0.95, hr*1.1);
      ctx.quadraticCurveTo(s*hr*0.7, hr*1.6, s*hr*1.0, hr*2.0);
      ctx.stroke();
    }
  } else if(hs==='undercut'){
    ctx.beginPath();
    ctx.arc(0,-hr*0.06,hr*1.02, Math.PI*1.12, Math.PI*1.88);
    ctx.arc(0,-hr*0.2,hr*0.8,  Math.PI*1.88, Math.PI*1.12, true);
    ctx.closePath(); ctx.fill();
    ctx.fillRect(-hr*0.5,-hr*1.02,hr*1.0,hr*0.24);
  } else if(hs==='buzz'){
    ctx.globalAlpha=GA*0.55;
    ctx.beginPath();
    ctx.arc(0,0,hr*1.01, Math.PI*1.04, Math.PI*1.96);
    ctx.arc(0,-hr*0.1,hr*0.86, Math.PI*1.96, Math.PI*1.04, true);
    ctx.closePath(); ctx.fill();
    ctx.globalAlpha=GA;
  }
  ctx.fillStyle=col;

  /* ---- eyes ---- */
  if(sideView) ctx.translate(hr*0.15, 0); /* face shifted toward profile */
  const ex=hr*0.36, ey=-hr*0.12;
  const lx = lk*hr*0.11; /* gaze offset */
  const blink = pose.blink>=0.5;
  const redT = clamp(pose.eyeRed||0,0,1);
  const happy = pose.eyeShape>0.35 && !blink;
  const sleepy = pose.eyeShape<-0.35 && !blink;
  const whites = !classic; /* stickman keeps classic dot eyes */
  for(const s of [-1,1]){
    if(sideView && s===-1) continue;
    if(robot){
      ctx.fillStyle = blink ? '#3a4152' : (ch.accent||'#22d3ee');
      ctx.beginPath(); ctx.roundRect(s*ex+lx-hr*0.13, ey-hr*0.13, hr*0.26, hr*0.26, hr*0.08); ctx.fill();
      continue;
    }
    if(alien && !blink){
      ctx.fillStyle='#101418';
      ctx.beginPath(); ctx.ellipse(s*ex+lx,ey,hr*0.17,hr*0.22,0,0,TAU); ctx.fill();
      ctx.fillStyle='#ffffffb0';
      ctx.beginPath(); ctx.arc(s*ex+lx+hr*0.05,ey-hr*0.07,hr*0.045,0,TAU); ctx.fill();
      continue;
    }
    if(blink){
      ctx.strokeStyle=col; ctx.lineWidth=hr*0.09;
      ctx.beginPath(); ctx.arc(s*ex+lx,ey,hr*0.14, rad(15), rad(165)); ctx.stroke();
    } else if(happy){
      ctx.strokeStyle=col; ctx.lineWidth=hr*0.09;
      ctx.beginPath(); ctx.arc(s*ex+lx,ey+hr*0.05,hr*0.15, rad(200), rad(340)); ctx.stroke();
    } else if(sleepy){
      if(whites){
        ctx.fillStyle='#fff';
        ctx.beginPath(); ctx.ellipse(s*ex+lx,ey,hr*0.15,hr*0.11,0,0,TAU); ctx.fill();
      }
      ctx.fillStyle=col;
      ctx.beginPath(); ctx.arc(s*ex+lx,ey+hr*0.04,hr*0.065,0,TAU); ctx.fill();
      ctx.strokeStyle=col; ctx.lineWidth=hr*0.07;
      ctx.beginPath(); ctx.moveTo(s*ex+lx-hr*0.15,ey-hr*0.05); ctx.lineTo(s*ex+lx+hr*0.15,ey-hr*0.05); ctx.stroke();
    } else if(whites){
      ctx.fillStyle = redT>0.05 ? `rgb(255,${Math.round(255-140*redT)},${Math.round(255-150*redT)})` : '#fff';
      ctx.beginPath(); ctx.ellipse(s*ex+lx,ey,hr*0.15,hr*0.12,0,0,TAU); ctx.fill();
      /* red veins when very red */
      if(redT>0.55){
        ctx.strokeStyle=`rgba(200,30,30,${(redT-0.55)*1.6})`; ctx.lineWidth=hr*0.025;
        for(const [q1,q2] of [[-1,0.2],[1,-0.15],[-0.7,0.45]]){
          ctx.beginPath();
          ctx.moveTo(s*ex+lx+q1*hr*0.14, ey+q2*hr*0.1);
          ctx.lineTo(s*ex+lx+q1*hr*0.05, ey+q2*hr*0.03);
          ctx.stroke();
        }
      }
      ctx.fillStyle=col;
      ctx.beginPath(); ctx.arc(s*ex+lx,ey,hr*0.075,0,TAU); ctx.fill();
    } else {
      ctx.fillStyle=col;
      ctx.beginPath(); ctx.arc(s*ex+lx,ey,hr*0.095,0,TAU); ctx.fill();
    }
    if(girl && !blink && !happy){
      ctx.strokeStyle=col; ctx.lineWidth=hr*0.05;
      for(const q of [0,1]){
        ctx.beginPath();
        ctx.moveTo(s*ex+(q?-1:1)*hr*0.07, ey-hr*0.1);
        ctx.lineTo(s*ex+(q?-1:1)*hr*0.15, ey-hr*0.2);
        ctx.stroke();
      }
    }
  }
  /* ---- brows ---- */
  const bt=pose.browTilt, by=pose.browY;
  if(!backView && (Math.abs(bt)>0.06 || Math.abs(by)>0.06)){
    ctx.strokeStyle=col; ctx.lineWidth=hr*0.08;
    for(const s of [-1,1]){
      const yb = -hr*0.36 - by*hr*0.14;
      const innerTilt = bt*hr*0.16; /* + → inner ends down (angry) */
      ctx.beginPath();
      ctx.moveTo(s*hr*0.16, yb + innerTilt);
      ctx.lineTo(s*hr*0.55, yb - innerTilt);
      ctx.stroke();
    }
  }
  /* ---- wrinkles ---- */
  ctx.strokeStyle=col;
  if(!backView && by>0.45){ /* forehead lines (surprised) */
    ctx.globalAlpha=GA*0.3; ctx.lineWidth=hr*0.045;
    ctx.beginPath(); ctx.moveTo(-hr*0.4,-hr*0.62); ctx.quadraticCurveTo(0,-hr*0.72,hr*0.4,-hr*0.62); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-hr*0.3,-hr*0.5); ctx.quadraticCurveTo(0,-hr*0.58,hr*0.3,-hr*0.5); ctx.stroke();
    ctx.globalAlpha=GA;
  }
  if(!backView && pose.smile>0.55){ /* nasolabial folds */
    ctx.globalAlpha=GA*0.3; ctx.lineWidth=hr*0.045;
    for(const s of [-1,1]){
      ctx.beginPath();
      ctx.moveTo(s*hr*0.4, hr*0.3);
      ctx.quadraticCurveTo(s*hr*0.64, hr*0.3, s*hr*0.62, hr*0.55);
      ctx.stroke();
    }
    ctx.globalAlpha=GA;
  }
  /* ---- mouth (realistic: lips, teeth, tongue, width) ---- */
  const m = clamp(pose.mouth,0,1), s2 = pose.smile, mw = pose.mouthW||1;
  const cy = hr*0.42;
  if(backView){ /* no face from behind */
  } else if(m>0.05){
    const rx = hr*0.22*mw*(1+0.15*m), ry = Math.max(hr*0.05, m*hr*0.36);
    ctx.beginPath(); ctx.ellipse(0, cy, rx, ry, 0, 0, TAU);
    ctx.fillStyle='#5a1e1e'; ctx.fill();
    ctx.save();
    ctx.beginPath(); ctx.ellipse(0, cy, rx*0.96, ry*0.96, 0, 0, TAU); ctx.clip();
    if(m>0.2){ /* upper teeth */
      ctx.fillStyle='#ffffff';
      ctx.fillRect(-rx, cy-ry, rx*2, ry*0.48);
    }
    if(m>0.5){ /* tongue */
      ctx.fillStyle='#d96a6a';
      ctx.beginPath(); ctx.ellipse(0, cy+ry*0.62, rx*0.62, ry*0.55, 0, 0, TAU); ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = girl ? ch.accent : col;
    ctx.lineWidth = hr*(girl?0.08:0.06);
    ctx.beginPath(); ctx.ellipse(0, cy, rx, ry, 0, 0, TAU); ctx.stroke();
    if(pose.tongue>0.5){ /* tongue sticking out */
      ctx.fillStyle='#e8798a';
      ctx.beginPath(); ctx.ellipse(mw*hr*0.12, cy+ry*1.02, hr*0.16, hr*0.2, 0.3, 0, TAU); ctx.fill();
    }
  } else {
    ctx.strokeStyle=girl?ch.accent:col;
    ctx.lineWidth=hr*(girl?0.11:0.09);
    ctx.beginPath();
    ctx.moveTo(-hr*0.34*mw, cy - s2*hr*0.02);
    ctx.quadraticCurveTo(0, cy + s2*hr*0.32, hr*0.34*mw, cy - s2*hr*0.02);
    ctx.stroke();
    if(pose.teeth>0.5 && s2>0.15){ /* teeth on a closed smile */
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-hr*0.30*mw, cy - s2*hr*0.02);
      ctx.quadraticCurveTo(0, cy + s2*hr*0.30, hr*0.30*mw, cy - s2*hr*0.02);
      ctx.quadraticCurveTo(0, cy + s2*hr*0.30 - hr*0.13, -hr*0.30*mw, cy - s2*hr*0.02);
      ctx.closePath(); ctx.clip();
      ctx.fillStyle='#ffffff';
      ctx.fillRect(-hr*0.4*mw, cy - hr*0.02, hr*0.8*mw, hr*0.2);
      ctx.strokeStyle='rgba(0,0,0,0.18)'; ctx.lineWidth=hr*0.02;
      for(const fx of [-0.15,0,0.15]){ ctx.beginPath(); ctx.moveTo(fx*hr*mw, cy); ctx.lineTo(fx*hr*mw, cy+hr*0.16); ctx.stroke(); }
      ctx.restore();
    }
    if(pose.tongue>0.5){
      ctx.fillStyle='#e8798a';
      ctx.beginPath(); ctx.ellipse(hr*0.1*mw, cy+hr*0.08, hr*0.15, hr*0.18, 0.35, 0, TAU); ctx.fill();
    }
  }
  /* profile nose */
  if(sideView){
    ctx.fillStyle=skin;
    ctx.beginPath();
    ctx.moveTo(hr*0.86, -hr*0.02);
    ctx.quadraticCurveTo(hr*1.18, hr*0.16, hr*0.88, hr*0.26);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle=col; ctx.lineWidth=hr*0.05; ctx.stroke();
  }
  /* ---- tears ---- */
  if(!backView && pose.tears>0.05){
    ctx.globalAlpha=GA;
    ctx.strokeStyle='#6db3f2'; ctx.fillStyle='#6db3f2';
    ctx.lineWidth=hr*0.06;
    const tk = clamp(pose.tears,0,1);
    for(const s of [-1,1]){
      ctx.globalAlpha=GA*0.75*tk;
      ctx.beginPath();
      ctx.moveTo(s*ex*0.9, ey+hr*0.12);
      ctx.quadraticCurveTo(s*ex*1.05, hr*0.25, s*ex*1.08, hr*0.62);
      ctx.stroke();
      for(let i=0;i<3;i++){
        const ph=((t*1.25)+i*0.37+ (s===1?0.19:0))%1;
        ctx.globalAlpha=GA*(1-ph)*tk;
        ctx.beginPath();
        ctx.arc(s*ex*1.05, hr*0.3+ph*hr*0.85, hr*0.055, 0, TAU);
        ctx.fill();
      }
    }
    ctx.globalAlpha=GA;
  }
  /* ---- blush ---- */
  if(!backView && pose.blush>0.03){
    ctx.globalAlpha=GA*0.35*pose.blush; ctx.fillStyle='#ff5c8a';
    ctx.beginPath(); ctx.arc(-hr*0.6,hr*0.28,hr*0.17,0,TAU); ctx.fill();
    ctx.beginPath(); ctx.arc( hr*0.6,hr*0.28,hr*0.17,0,TAU); ctx.fill();
    ctx.globalAlpha=GA;
  } else if(!backView && girl && classic===false){
    ctx.globalAlpha=GA*0.14; ctx.fillStyle='#ff5c8a';
    ctx.beginPath(); ctx.arc(-hr*0.62,hr*0.28,hr*0.15,0,TAU); ctx.fill();
    ctx.beginPath(); ctx.arc( hr*0.62,hr*0.28,hr*0.15,0,TAU); ctx.fill();
    ctx.globalAlpha=GA;
  }
  ctx.restore();

  /* arms on top; skin-colored hands */
  ctx.strokeStyle=col; ctx.fillStyle=col; ctx.lineWidth=RIG.lw*u*lwm;
  limb(J.shL,J.elL,J.wrL); limb(J.shR,J.elR,J.wrR);
  ctx.fillStyle = classic? col : skin;
  ctx.beginPath(); ctx.arc(J.wrL.x,J.wrL.y,(classic?4.6:5.2)*u,0,TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(J.wrR.x,J.wrR.y,(classic?4.6:5.2)*u,0,TAU); ctx.fill();

  /* ---- earphones (wire from right hand/phone to both ears) ---- */
  if(pose.earphones>0.5){
    const earP = s => ({ x: hc.x + (s*hr*0.92)*Math.cos(J.ht) - (hr*0.06)*Math.sin(J.ht),
                         y: hc.y + (s*hr*0.92)*Math.sin(J.ht) + (hr*0.06)*Math.cos(J.ht) });
    ctx.strokeStyle='#2a2e38'; ctx.lineWidth=1.7*u;
    const eL=earP(-1), eR=earP(1);
    /* cable: phone hand -> right ear (outside the face), then over the head to the left ear */
    ctx.beginPath();
    ctx.moveTo(J.wrR.x, J.wrR.y);
    ctx.quadraticCurveTo(J.wrR.x+16*u, J.wrR.y-30*u, eR.x+3*u, eR.y+3*u);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(eL.x, eL.y);
    ctx.quadraticCurveTo(hc.x, hc.y-hr*1.18, eR.x, eR.y);
    ctx.stroke();
    ctx.fillStyle='#2a2e38';
    ctx.beginPath(); ctx.arc(eL.x, eL.y, 2.6*u, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(eR.x, eR.y, 2.6*u, 0, TAU); ctx.fill();
    ctx.fillStyle = ch.accent||'#22d3ee';
    ctx.beginPath(); ctx.arc(eL.x, eL.y, 1.1*u, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(eR.x, eR.y, 1.1*u, 0, TAU); ctx.fill();
    ctx.fillStyle=col;
  }

  /* ---- held prop (right hand) ---- */
  const hp = PROPS_HELD[Math.round(clamp(pose.prop||0,0,PROPS_HELD.length-1))];
  if(hp && hp!=='none'){
    const fa = rad(pose.shR+pose.elR); /* forearm direction angle */
    const ang = Math.atan2(Math.sin(fa), Math.cos(fa));
    ctx.save();
    ctx.translate(J.wrR.x, J.wrR.y);
    ctx.rotate(-ang*0.35);
    const s3=u;
    if(hp==='cup'){
      ctx.fillStyle='#e15b5b';
      ctx.beginPath(); ctx.moveTo(-4*s3,-7*s3); ctx.lineTo(4*s3,-7*s3); ctx.lineTo(3*s3,3*s3); ctx.lineTo(-3*s3,3*s3); ctx.closePath(); ctx.fill();
      ctx.strokeStyle='#b03a3a'; ctx.lineWidth=1.4*s3;
      ctx.beginPath(); ctx.arc(5*s3,-2*s3,2.6*s3,-1.2,1.2); ctx.stroke();
      ctx.strokeStyle='#c9b4a0'; ctx.lineWidth=1.2*s3;
      ctx.beginPath(); ctx.moveTo(0,-9*s3); ctx.quadraticCurveTo(3*s3,-12*s3,1*s3,-14*s3); ctx.stroke();
    } else if(hp==='phone'){
      ctx.fillStyle='#23262d';
      ctx.beginPath(); ctx.roundRect(-3.4*s3,-8*s3,6.8*s3,12*s3,1.6*s3); ctx.fill();
      ctx.fillStyle=ch.accent||'#22d3ee';
      ctx.globalAlpha=0.7;
      ctx.beginPath(); ctx.roundRect(-2.6*s3,-7*s3,5.2*s3,9*s3,1*s3); ctx.fill();
      ctx.globalAlpha=GA;
    } else if(hp==='umbrella'){
      ctx.strokeStyle=col; ctx.lineWidth=2*s3;
      ctx.beginPath(); ctx.moveTo(0,4*s3); ctx.lineTo(0,-16*s3); ctx.stroke();
      ctx.fillStyle=ch.accent||'#7c5cff';
      ctx.beginPath(); ctx.arc(0,-16*s3,11*s3,Math.PI,0); ctx.closePath(); ctx.fill();
    } else if(hp==='bag'){
      ctx.strokeStyle=col; ctx.lineWidth=1.8*s3;
      ctx.fillStyle=ch.accent||'#a5703c';
      ctx.beginPath(); ctx.roundRect(-7*s3,-6*s3,14*s3,11*s3,2*s3); ctx.fill();
      ctx.beginPath(); ctx.arc(0,-6*s3,4*s3,Math.PI,0); ctx.stroke();
    } else if(hp==='sword'){
      ctx.strokeStyle='#9aa0ad'; ctx.lineWidth=2.6*s3;
      ctx.beginPath(); ctx.moveTo(0,2*s3); ctx.lineTo(0,-22*s3); ctx.stroke();
      ctx.strokeStyle='#8a5a34'; ctx.lineWidth=3*s3;
      ctx.beginPath(); ctx.moveTo(-4*s3,2*s3); ctx.lineTo(4*s3,2*s3); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0,3*s3); ctx.lineTo(0,8*s3); ctx.stroke();
    } else if(hp==='spatula'){
      ctx.strokeStyle='#8a5a34'; ctx.lineWidth=2.2*s3;
      ctx.beginPath(); ctx.moveTo(0,4*s3); ctx.lineTo(0,-9*s3); ctx.stroke();
      ctx.fillStyle='#9aa0ad';
      ctx.beginPath(); ctx.roundRect(-4*s3,-16*s3,8*s3,7.5*s3,1.6*s3); ctx.fill();
    } else if(hp==='remote'){
      ctx.fillStyle='#2a2e38';
      ctx.beginPath(); ctx.roundRect(-3*s3,-7*s3,6*s3,11*s3,1.6*s3); ctx.fill();
      ctx.fillStyle='#e15b5b';
      ctx.beginPath(); ctx.arc(0,-4.4*s3,1.1*s3,0,TAU); ctx.fill();
      ctx.fillStyle='#9aa0ad';
      ctx.beginPath(); ctx.arc(-1.4*s3,-1*s3,0.8*s3,0,TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(1.4*s3,-1*s3,0.8*s3,0,TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(0,1.6*s3,0.8*s3,0,TAU); ctx.fill();
    } else if(hp==='broom'){
      ctx.strokeStyle='#8a5a34'; ctx.lineWidth=2.2*s3;
      ctx.beginPath(); ctx.moveTo(0,6*s3); ctx.lineTo(0,-18*s3); ctx.stroke();
      ctx.fillStyle='#e0c078';
      ctx.beginPath(); ctx.moveTo(-5*s3,6*s3); ctx.lineTo(5*s3,6*s3); ctx.lineTo(3.4*s3,15*s3); ctx.lineTo(-3.4*s3,15*s3); ctx.closePath(); ctx.fill();
    } else if(hp==='cigarette'){
      ctx.restore(); /* draw at mouth instead */
      const mLocal={x:0, y:hr*0.45};
      const ca=Math.cos(J.ht), sa=Math.sin(J.ht);
      const mx=hc.x+mLocal.x*ca-mLocal.y*sa, my=hc.y+mLocal.x*sa+mLocal.y*ca;
      ctx.save();
      ctx.strokeStyle='#f4f0e6'; ctx.lineWidth=1.8*u;
      ctx.beginPath(); ctx.moveTo(mx,my); ctx.lineTo(mx+hr*0.42,my+hr*0.12); ctx.stroke();
      ctx.fillStyle='#e07830';
      ctx.beginPath(); ctx.arc(mx+hr*0.44,my+hr*0.13,hr*0.05,0,TAU); ctx.fill();
      /* smoke puffs */
      for(let i=0;i<4;i++){
        const ph=((t*0.35)+i/4)%1;
        ctx.globalAlpha=(1-ph)*0.35;
        ctx.fillStyle='#d9d9e2';
        ctx.beginPath();
        ctx.arc(mx+hr*0.5+Math.sin(ph*5+i)*hr*0.2, my+hr*0.05-ph*hr*1.15, (1.4+ph*3.4)*u, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha=GA;
      ctx.restore();
    }
    ctx.restore();
  }
  /* grandpa cane (left hand) */
  if(ch.bodyType==='grandpa'){
    ctx.strokeStyle='#8a5a34'; ctx.lineWidth=2.6*u;
    ctx.beginPath();
    ctx.moveTo(J.wrL.x, J.wrL.y-2*u);
    ctx.lineTo(J.wrL.x+2*u, J.wrL.y+26*u);
    ctx.stroke();
    ctx.beginPath(); ctx.arc(J.wrL.x-1.5*u, J.wrL.y-3.5*u, 3*u, Math.PI*0.9, Math.PI*2.1); ctx.stroke();
  }
  if(lieA>0.01) ctx.restore();

  /* sleeping Zzz */
  if(lieA>0.5){
    ctx.fillStyle=col;
    ctx.textAlign='left'; ctx.textBaseline='alphabetic';
    for(let i=0;i<3;i++){
      const ph=((t*0.42)+i/3)%1;
      ctx.globalAlpha=(1-ph)*0.55*lieA;
      ctx.font=`${Math.round(hr*(0.55+ph*0.5))}px sans-serif`;
      ctx.fillText('Z', hc.x+hr*(0.7+ph*1.0), hc.y-hr*(0.4+ph*1.2));
    }
    ctx.globalAlpha=GA;
  }
}

/* ---------------- quadruped rig (cat / dog) ---------------- */
function computeQuad(ch, pose, W, H, gy, t){
  const kind=ch.type;
  const sizeMul = kind==='horse'?1.55 : kind==='cow'?1.5 : kind==='bird'?0.55 : 1;
  const u=(H*0.36/302)*pose.scale*sizeMul;
  const px=W/2 + pose.x*(W/1200);
  const by= gy - 50*u + pose.y*u;
  const tr=rad(pose.bodyTilt||0);
  const rot=(x,y)=>({x:px + x*Math.cos(tr) - y*Math.sin(tr), y:by + x*Math.sin(tr) + y*Math.cos(tr)});
  const back=rot(-46,0), front=rot(46,0);
  const leg=(att,ang)=>{ const d={x:Math.sin(rad(ang)), y:Math.cos(rad(ang))}; return {a:att, b:{x:att.x+d.x*48*u, y:att.y+d.y*48*u}}; };
  const fAt1=rot(36,-4), fAt2=rot(56,-4), bAt1=rot(-56,-4), bAt2=rot(-36,-4);
  const ht=rad(pose.head||0);
  const hc={ x: front.x + Math.sin(ht)*30*u, y: front.y - Math.cos(ht)*30*u };
  const tailA = rad((pose.tail||0) + 14*Math.sin(t*5));
  const tail={ x: back.x - Math.cos(tailA)*40*u, y: back.y - 22*u - Math.sin(tailA)*22*u };
  return { u,px,by,back,front,fAt1,fAt2,bAt1,bAt2,hc,tail,tr,
           legF1:leg(fAt1,pose.legFL||0), legF2:leg(fAt2,pose.legFR||0),
           legB1:leg(bAt1,pose.legBL||0), legB2:leg(bAt2,pose.legBR||0) };
}
function drawQuad(ctx, ch, pose, W, H, gy, t){
  const J=computeQuad(ch,pose,W,H,gy,t);
  const { u } = J;
  const col=ch.color;
  const cat = ch.type==='cat', bird = ch.type==='bird',
        horse = ch.type==='horse', cow = ch.type==='cow';
  /* bird: wings instead of legs, flies with bob */
  if(bird){
    drawShadow(ctx, J.px, gy, 30*u, 6*u, pose.y||0, 0.12);
    const flap=Math.sin(t*9+pose.x*0.01);
    const wingY = (pose.legFL||0)/50; /* wing param reuses leg sliders */
    ctx.lineCap='round'; ctx.lineJoin='round';
    /* wings */
    for(const s of [-1,1]){
      const wob = flap*0.5*s*(1-Math.abs(wingY)) + wingY*0.9*s;
      ctx.strokeStyle=col; ctx.lineWidth=7*u;
      ctx.beginPath();
      ctx.moveTo(J.px, J.by-6*u);
      ctx.quadraticCurveTo(J.px+s*30*u, J.by-24*u - 16*u*wob, J.px+s*46*u, J.by-10*u - 26*u*wob);
      ctx.stroke();
    }
    /* tail feathers */
    ctx.strokeStyle=col; ctx.lineWidth=4.5*u;
    ctx.beginPath(); ctx.moveTo(J.px-16*u, J.by); ctx.lineTo(J.px-30*u, J.by+7*u); ctx.stroke();
    /* body */
    ctx.lineWidth=17*u;
    ctx.beginPath(); ctx.moveTo(J.px-8*u,J.by); ctx.lineTo(J.px+14*u,J.by-2*u); ctx.stroke();
    /* head */
    const hr=10.5*u;
    ctx.save();
    ctx.translate(J.front.x, J.front.y-6*u); ctx.rotate(rad(pose.head||0));
    ctx.fillStyle=col;
    ctx.beginPath(); ctx.arc(0,0,hr,0,TAU); ctx.fill();
    if(pose.blink<0.5){
      ctx.fillStyle='#fff';
      ctx.beginPath(); ctx.arc(hr*0.32,-hr*0.18,hr*0.24,0,TAU); ctx.fill();
      ctx.fillStyle='#161616';
      ctx.beginPath(); ctx.arc(hr*0.38,-hr*0.18,hr*0.11,0,TAU); ctx.fill();
    } else {
      ctx.strokeStyle='#161616'; ctx.lineWidth=hr*0.14;
      ctx.beginPath(); ctx.arc(hr*0.32,-hr*0.18,hr*0.2, rad(10), rad(170)); ctx.stroke();
    }
    /* beak */
    ctx.fillStyle=ch.accent||'#f7d154';
    ctx.beginPath();
    ctx.moveTo(hr*0.7,-hr*0.02); ctx.lineTo(hr*1.45,hr*0.16); ctx.lineTo(hr*0.7,hr*0.3);
    ctx.closePath(); ctx.fill();
    /* crest */
    ctx.strokeStyle=col; ctx.lineWidth=2.2*u;
    ctx.beginPath(); ctx.moveTo(0,-hr*0.9); ctx.quadraticCurveTo(hr*0.2,-hr*1.5, hr*0.5,-hr*1.35); ctx.stroke();
    ctx.restore();
    return;
  }
  drawShadow(ctx, J.px, gy, 52*u, 7*u, pose.y||0, 0.15);
  ctx.lineCap='round'; ctx.lineJoin='round';
  /* legs */
  ctx.strokeStyle=col; ctx.lineWidth=(horse||cow?6.5:5.5)*u;
  for(const L of [J.legB2,J.legF2,J.legB1,J.legF1]){
    ctx.beginPath(); ctx.moveTo(L.a.x,L.a.y); ctx.lineTo(L.b.x,L.b.y); ctx.stroke();
    ctx.fillStyle=col;
    ctx.beginPath(); ctx.arc(L.b.x,L.b.y,(horse||cow?4.2:3.6)*u,0,TAU); ctx.fill();
  }
  /* tail */
  ctx.lineWidth=(horse?7:5)*u;
  ctx.beginPath(); ctx.moveTo(J.back.x,J.back.y);
  ctx.quadraticCurveTo(J.back.x-20*u, J.back.y-26*u, J.tail.x, J.tail.y);
  ctx.stroke();
  /* body */
  ctx.lineWidth=(horse||cow?30:26)*u; ctx.strokeStyle=col;
  ctx.beginPath(); ctx.moveTo(J.back.x,J.back.y); ctx.lineTo(J.front.x,J.front.y); ctx.stroke();
  /* cow spots */
  if(cow){
    ctx.fillStyle='#2b2b2b';
    for(const [ox,oy,r] of [[-24,-4,7],[2,5,8],[20,-6,6],[-6,-10,5]]){
      ctx.beginPath(); ctx.ellipse(J.px+ox*u, J.by+oy*u, r*u, r*0.7*u, 0.3, 0, TAU); ctx.fill();
    }
  }
  /* horse mane */
  if(horse){
    ctx.strokeStyle='#4a2f1d'; ctx.lineWidth=4.5*u;
    ctx.beginPath();
    ctx.moveTo(J.front.x-2*u, J.front.y-14*u);
    ctx.quadraticCurveTo(J.front.x-14*u, J.front.y-20*u, J.back.x+6*u, J.back.y-18*u);
    ctx.stroke();
  }
  /* head */
  const hr=20*u;
  ctx.save();
  ctx.translate(J.hc.x,J.hc.y); ctx.rotate(rad(pose.head||0));
  /* ears behind head */
  ctx.fillStyle=col;
  if(cat){
    for(const s of [-1,1]){
      ctx.beginPath();
      ctx.moveTo(s*hr*0.35,-hr*0.72);
      ctx.lineTo(s*hr*0.95,-hr*1.45);
      ctx.lineTo(s*hr*0.95,-hr*0.55);
      ctx.closePath(); ctx.fill();
    }
  } else if(horse||cow){
    for(const s of [-1,1]){
      ctx.beginPath();
      ctx.moveTo(s*hr*0.3,-hr*0.75);
      ctx.quadraticCurveTo(s*hr*0.7,-hr*1.5, s*hr*1.0,-hr*0.9);
      ctx.quadraticCurveTo(s*hr*0.75,-hr*0.6, s*hr*0.45,-hr*0.55);
      ctx.closePath(); ctx.fill();
    }
    if(cow){ /* horns */
      ctx.strokeStyle='#e8e0d0'; ctx.lineWidth=3.4*u;
      for(const s of [-1,1]){
        ctx.beginPath();
        ctx.moveTo(s*hr*0.5,-hr*0.75);
        ctx.quadraticCurveTo(s*hr*0.85,-hr*1.3, s*hr*1.1,-hr*1.1);
        ctx.stroke();
      }
    }
  } else {
    for(const s of [-1,1]){
      ctx.beginPath();
      ctx.ellipse(s*hr*0.92, -hr*0.25, hr*0.32, hr*0.52, s*0.5, 0, TAU);
      ctx.fill();
    }
  }
  ctx.beginPath(); ctx.arc(0,0,hr,0,TAU);
  ctx.fillStyle='#fff'; ctx.fill(); ctx.strokeStyle=col; ctx.lineWidth=5*u; ctx.stroke();
  /* face */
  const blink=pose.blink>=0.5;
  for(const s of [-1,1]){
    if(blink){
      ctx.strokeStyle=col; ctx.lineWidth=hr*0.09;
      ctx.beginPath(); ctx.arc(s*hr*0.4,-hr*0.15,hr*0.13, rad(15), rad(165)); ctx.stroke();
    } else {
      ctx.fillStyle=col;
      ctx.beginPath(); ctx.arc(s*hr*0.4,-hr*0.15,hr*0.08,0,TAU); ctx.fill();
    }
  }
  ctx.fillStyle='#e78a8a';
  if(horse||cow){
    /* muzzle */
    ctx.fillStyle= horse? '#d9c4a8' : '#e8b8c0';
    ctx.beginPath(); ctx.ellipse(0, hr*0.45, hr*0.52, hr*0.36, 0, 0, TAU); ctx.fill();
    ctx.fillStyle='#8a5a5a';
    ctx.beginPath(); ctx.arc(-hr*0.16,hr*0.4,hr*0.055,0,TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(hr*0.16,hr*0.4,hr*0.055,0,TAU); ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(-hr*0.14,hr*0.22); ctx.lineTo(hr*0.14,hr*0.22); ctx.lineTo(0,hr*0.4);
    ctx.closePath(); ctx.fill();
  }
  /* mouth */
  const m=clamp(pose.mouth||0,0,1);
  if(m>0.06){
    ctx.fillStyle='#5a1e1e';
    ctx.beginPath(); ctx.ellipse(0, hr*0.62, hr*0.18, hr*0.1+hr*0.24*m, 0, 0, TAU); ctx.fill();
  } else {
    ctx.strokeStyle=col; ctx.lineWidth=hr*0.08;
    ctx.beginPath(); ctx.arc(0, hr*0.42, hr*0.22, rad(30), rad(150)); ctx.stroke();
  }
  if(cat){ /* whiskers */
    ctx.strokeStyle=col; ctx.lineWidth=hr*0.05;
    for(const s of [-1,1]) for(let i=0;i<3;i++){
      ctx.beginPath();
      ctx.moveTo(s*hr*0.5, hr*(0.28+i*0.12));
      ctx.lineTo(s*hr*1.5, hr*(0.18+i*0.16));
      ctx.stroke();
    }
  }
  ctx.restore();
  /* collar */
  ctx.strokeStyle=ch.accent||'#e75480'; ctx.lineWidth=3.5*u;
  ctx.beginPath();
  ctx.moveTo(J.front.x-6*u, J.front.y-12*u);
  ctx.quadraticCurveTo(J.front.x+6*u, J.front.y+2*u, J.front.x+14*u, J.front.y-6*u);
  ctx.stroke();
  ctx.fillStyle='#ffd76e';
  ctx.beginPath(); ctx.arc(J.front.x+4*u, J.front.y+4*u, 3.2*u, 0, TAU); ctx.fill();
}

/* ---------------- car ---------------- */
function drawCar(ctx, ch, pose, W, H, gy){
  const u=(H*0.30/302)*pose.scale;
  const px=W/2 + pose.x*(W/1200);
  const by=gy - 26*u + (pose.y||0)*u;
  drawShadow(ctx, px, gy, 62*u, 7*u, (pose.y||0), 0.15);
  ctx.save();
  ctx.translate(px,by); ctx.rotate(rad(pose.tilt||0));
  /* cabin */
  ctx.fillStyle=ch.color;
  ctx.beginPath();
  ctx.moveTo(-46,-14); ctx.lineTo(-34,-44); ctx.lineTo(26,-44); ctx.lineTo(40,-14);
  ctx.closePath(); ctx.fill();
  /* windows */
  ctx.fillStyle='#cfe8f7';
  ctx.fillRect(-30,-40,26,24); ctx.fillRect(0,-40,22,24);
  /* body */
  ctx.fillStyle=ch.color;
  const r=9;
  ctx.beginPath();
  ctx.moveTo(-78,-14+r); ctx.quadraticCurveTo(-78,-14,-78+r,-14);
  ctx.lineTo(78-r,-14); ctx.quadraticCurveTo(78,-14,78,-14+r);
  ctx.lineTo(78,10-r); ctx.quadraticCurveTo(78,10,78-r,10);
  ctx.lineTo(-78+r,10); ctx.quadraticCurveTo(-78,10,-78,10-r);
  ctx.closePath(); ctx.fill();
  /* stripe */
  ctx.fillStyle=ch.accent||'#f7d154';
  ctx.fillRect(-78,-6,156,4);
  /* lights */
  ctx.fillStyle='#ffe08a'; ctx.beginPath(); ctx.arc(74,-6,3.6,0,TAU); ctx.fill();
  ctx.fillStyle='#ff6b6b'; ctx.beginPath(); ctx.arc(-74,-6,3.2,0,TAU); ctx.fill();
  /* wheels (spin from x travel) */
  const spin=rad((pose.x||0)*3);
  for(const wx of [-46,46]){
    ctx.fillStyle='#23262d';
    ctx.beginPath(); ctx.arc(wx,12,15,0,TAU); ctx.fill();
    ctx.strokeStyle='#9aa0ad'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.arc(wx,12,15,0,TAU); ctx.stroke();
    for(let i=0;i<4;i++){
      const a=spin+i*Math.PI/2;
      ctx.beginPath();
      ctx.moveTo(wx+Math.cos(a)*4, 12+Math.sin(a)*4);
      ctx.lineTo(wx+Math.cos(a)*12, 12+Math.sin(a)*12);
      ctx.stroke();
    }
    ctx.fillStyle='#9aa0ad';
    ctx.beginPath(); ctx.arc(wx,12,3,0,TAU); ctx.fill();
  }
  ctx.restore();
}

/* ---------------- props ---------------- */
function drawProp(ctx, ch, pose, W, H, gy, t){
  const u=(H*0.34/302)*pose.scale;
  const px=W/2 + pose.x*(W/1200);
  const py=gy + (pose.y||0)*u;
  const tilt=rad(pose.tilt||0);
  ctx.save();
  ctx.translate(px,py); ctx.rotate(tilt);
  if(ch.type==='house'){
    ctx.fillStyle=ch.color;
    ctx.fillRect(-58*u,-88*u,116*u,88*u);
    ctx.strokeStyle='rgba(0,0,0,0.18)'; ctx.lineWidth=2; ctx.strokeRect(-58*u,-88*u,116*u,88*u);
    /* roof */
    ctx.fillStyle=ch.accent||'#b0524a';
    ctx.beginPath(); ctx.moveTo(-70*u,-88*u); ctx.lineTo(0,-132*u); ctx.lineTo(70*u,-88*u); ctx.closePath(); ctx.fill();
    /* chimney + smoke */
    ctx.fillStyle='#8a5a4a'; ctx.fillRect(24*u,-126*u,12*u,26*u);
    for(let i=0;i<3;i++){
      const ph=((t*0.28)+i/3)%1;
      ctx.globalAlpha=(1-ph)*0.4;
      ctx.fillStyle='#d9d9e2';
      ctx.beginPath();
      ctx.arc(30*u+Math.sin(ph*6+i)*7*u, -130*u-ph*34*u, (4+ph*8)*u, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha=1;
    /* door + windows */
    ctx.fillStyle='#7a4f2f'; ctx.fillRect(-16*u,-42*u,32*u,42*u);
    ctx.fillStyle='#bfe0f5';
    ctx.fillRect(-46*u,-72*u,22*u,20*u); ctx.fillRect(24*u,-72*u,22*u,20*u);
    ctx.strokeStyle='rgba(0,0,0,0.25)'; ctx.lineWidth=1.6;
    ctx.strokeRect(-46*u,-72*u,22*u,20*u); ctx.strokeRect(24*u,-72*u,22*u,20*u);
  } else if(ch.type==='bed'){
    const fw=ch.color, ac=ch.accent||'#7c5cff';
    ctx.fillStyle=fw;
    ctx.fillRect(-80*u,-56*u,12*u,56*u);          /* headboard */
    ctx.fillRect(-80*u,-14*u,164*u,14*u);         /* frame */
    ctx.fillStyle='#f4f0e6';
    ctx.fillRect(-68*u,-30*u,150*u,16*u);         /* mattress */
    ctx.beginPath(); ctx.roundRect(-64*u,-38*u,34*u,12*u,5*u); ctx.fill(); /* pillow */
    ctx.fillStyle=ac;
    ctx.fillRect(-30*u,-34*u,112*u,18*u);         /* blanket */
    ctx.strokeStyle='rgba(255,255,255,0.35)'; ctx.lineWidth=2;
    for(const fx of [4,34,64]){
      ctx.beginPath(); ctx.moveTo(fx*u,-34*u); ctx.lineTo(fx*u,-16*u); ctx.stroke();
    }
  } else if(ch.type==='tree'){
    const sway=(WINDK)*Math.sin(t*1.7+pose.x*0.01)*9;
    ctx.fillStyle='#7a5230';
    ctx.fillRect(-5*u,-52*u,10*u,52*u);
    ctx.fillStyle=ch.color||'#4e9b45';
    ctx.beginPath();
    ctx.arc(sway*u,-70*u,26*u,0,TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(-20*u+sway*0.7*u,-52*u,18*u,0,TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(20*u+sway*0.7*u,-52*u,18*u,0,TAU); ctx.fill();
    ctx.fillStyle='#5eb354';
    ctx.beginPath(); ctx.arc(-8*u+sway*u,-78*u,13*u,0,TAU); ctx.fill();
  } else if(ch.type==='chair'){
    ctx.fillStyle=ch.color;
    ctx.fillRect(-26*u,-46*u,9*u,46*u);            /* back */
    ctx.fillRect(-26*u,-14*u,52*u,8*u);            /* seat */
    ctx.fillRect(-24*u,-6*u,7*u,6*u+2*u);
    ctx.fillRect(-24*u,-6*u,7*u,6*u);
    ctx.fillRect(17*u,-6*u,7*u,6*u);
    ctx.fillStyle='rgba(0,0,0,0.12)';
    ctx.fillRect(-26*u,-14*u,52*u,2.4*u);
  } else if(ch.type==='table'){
    ctx.fillStyle=ch.color;
    ctx.fillRect(-56*u,-40*u,112*u,9*u);           /* top */
    ctx.fillRect(-50*u,-31*u,8*u,31*u);
    ctx.fillRect(42*u,-31*u,8*u,31*u);
    ctx.fillStyle='rgba(0,0,0,0.12)';
    ctx.fillRect(-56*u,-40*u,112*u,2.4*u);
  } else if(ch.type==='stove'){
    ctx.fillStyle=ch.color;
    ctx.beginPath(); ctx.roundRect(-40*u,-64*u,80*u,64*u,5*u); ctx.fill();
    /* oven window + handle */
    ctx.fillStyle='#23262d';
    ctx.beginPath(); ctx.roundRect(-28*u,-40*u,56*u,26*u,4*u); ctx.fill();
    ctx.strokeStyle='#cfd6e0'; ctx.lineWidth=3*u;
    ctx.beginPath(); ctx.moveTo(-30*u,-44*u); ctx.lineTo(30*u,-44*u); ctx.stroke();
    /* burners + pot with steam */
    ctx.fillStyle='#23262d';
    ctx.beginPath(); ctx.arc(-16*u,-68*u,7*u,0,TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(16*u,-68*u,7*u,0,TAU); ctx.fill();
    ctx.fillStyle='#7a4f2f';
    ctx.beginPath(); ctx.roundRect(2*u,-92*u,28*u,24*u,4*u); ctx.fill();
    ctx.fillStyle='#5a3a22';
    ctx.fillRect(4*u,-90*u,24*u,6*u);
    ctx.strokeStyle='#c9c9d2'; ctx.lineWidth=2.4*u;
    ctx.beginPath(); ctx.moveTo(16*u,-92*u); ctx.quadraticCurveTo(8*u,-96*u,16*u,-100*u); ctx.stroke();
    for(let i=0;i<3;i++){
      const ph=((t*0.4)+i/3)%1;
      ctx.globalAlpha=(1-ph)*0.4;
      ctx.fillStyle='#d9d9e2';
      ctx.beginPath(); ctx.arc(16*u+Math.sin(ph*6+i)*5*u, -104*u-ph*22*u, (3+ph*6)*u, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha=1;
  } else if(ch.type==='tv'){
    /* stand */
    ctx.fillStyle='#3a3f4c';
    ctx.fillRect(-6*u,-14*u,12*u,14*u);
    ctx.beginPath(); ctx.ellipse(0,-2*u,34*u,6*u,0,0,TAU); ctx.fill();
    /* frame */
    ctx.fillStyle='#14161c';
    ctx.beginPath(); ctx.roundRect(-62*u,-122*u,124*u,76*u,7*u); ctx.fill();
    /* animated screen */
    ctx.save();
    ctx.beginPath(); ctx.roundRect(-54*u,-114*u,108*u,58*u,4*u); ctx.clip();
    const hue=(t*47)%360;
    const sg=ctx.createLinearGradient(-54*u,-114*u,54*u,-56*u);
    sg.addColorStop(0,`hsl(${hue},62%,58%)`);
    sg.addColorStop(1,`hsl(${(hue+70)%360},58%,44%)`);
    ctx.fillStyle=sg; ctx.fillRect(-54*u,-114*u,108*u,58*u);
    for(let i=0;i<3;i++){
      const bx=-54*u+(((t*(34+i*16))%156)-24)*u;
      ctx.fillStyle=`rgba(255,255,255,${0.28-i*0.07})`;
      ctx.fillRect(bx,-114*u+i*19*u,26*u,15*u);
    }
    ctx.fillStyle='rgba(255,255,255,0.85)';
    ctx.fillRect(-54*u,-58*u+((t*46)%58)*u,108*u,1.6*u);
    ctx.restore();
    /* power LED */
    ctx.fillStyle='#4ade80';
    ctx.globalAlpha=0.6+0.4*Math.sin(t*3);
    ctx.beginPath(); ctx.arc(56*u,-52*u,2.2*u,0,TAU); ctx.fill();
    ctx.globalAlpha=1;
  } else if(ch.type==='ball'){
    const r=30*u, spin=rad((pose.x||0)*2);
    ctx.save();
    ctx.translate(0,-r+2);
    ctx.rotate(spin);
    ctx.fillStyle=ch.color||'#e8e8e8';
    ctx.beginPath(); ctx.arc(0,0,r,0,TAU); ctx.fill();
    ctx.strokeStyle='rgba(0,0,0,0.15)'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.arc(0,0,r,0,TAU); ctx.stroke();
    ctx.strokeStyle=ch.accent||'#e75480'; ctx.lineWidth=r*0.28;
    ctx.beginPath(); ctx.ellipse(0,0,r*0.35,r,0,0,TAU); ctx.stroke();
    ctx.fillStyle=ch.accent||'#e75480';
    ctx.beginPath(); ctx.arc(0,0,r*0.18,0,TAU); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

const DRAW = { human:drawHuman, quad:drawQuad, car:drawCar, prop:drawProp };

/* ---------------- scenes ---------------- */
function hash(n){ const x=Math.sin(n*127.1+311.7)*43758.5453; return x-Math.floor(x); }
let WINDK = 0; /* set each frame from weather */
const WEATHER_WIND = { rain:0.25, thunder:0.4, wind:1, snow:0.15, leaves:0.45, none:0 };

function tree(ctx,x,gy,s,sway){
  sway=sway||0;
  ctx.fillStyle='#7a5230'; ctx.fillRect(x-4*s, gy-46*s, 8*s, 46*s);
  ctx.fillStyle='#4e9b45';
  ctx.beginPath(); ctx.arc(x+sway*s, gy-62*s, 26*s, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(x-20*s+sway*0.6*s, gy-48*s, 18*s, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.arc(x+20*s+sway*0.6*s, gy-48*s, 18*s, 0, TAU); ctx.fill();
  ctx.fillStyle='#5eb354';
  ctx.beginPath(); ctx.arc(x-8*s+sway*s, gy-66*s, 14*s, 0, TAU); ctx.fill();
}
function cloud(ctx,cx,cy){
  ctx.beginPath(); ctx.arc(cx,cy,20,0,TAU); ctx.arc(cx+24,cy+6,15,0,TAU); ctx.arc(cx-24,cy+7,14,0,TAU); ctx.fill();
}
function littleHouse(ctx,x,gy,s,ci){
  const cols=['#e8dcc0','#d9c9a8','#e3b7a0','#cbd6c2','#d8c7e0'];
  const roof=['#b0524a','#8a6a48','#7c5c50','#5f7a8a','#9a5a7a'];
  const w=64*s, h=44*s;
  ctx.fillStyle=cols[ci%5];
  ctx.fillRect(x-w/2, gy-h, w, h);
  ctx.fillStyle=roof[ci%5];
  ctx.beginPath(); ctx.moveTo(x-w/2-6*s, gy-h); ctx.lineTo(x, gy-h-24*s); ctx.lineTo(x+w/2+6*s, gy-h); ctx.closePath(); ctx.fill();
  ctx.fillStyle='#7a4f2f'; ctx.fillRect(x-8*s, gy-20*s, 16*s, 20*s);
  ctx.fillStyle='#bfe0f5'; ctx.fillRect(x+w*0.16, gy-h+10*s, 14*s, 12*s);
  ctx.fillRect(x-w*0.34, gy-h+10*s, 14*s, 12*s);
}

const SCENES = {
  studio:{ g:0.85, draw(ctx,W,H,t,sc,gy){
    let g=ctx.createLinearGradient(0,0,0,H); g.addColorStop(0,'#343a46'); g.addColorStop(1,'#222732');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,H);
    const sg=ctx.createRadialGradient(W/2,gy-H*0.25,10, W/2,gy-H*0.25,H*0.75);
    sg.addColorStop(0,'rgba(255,255,255,0.10)'); sg.addColorStop(1,'rgba(255,255,255,0)');
    ctx.fillStyle=sg; ctx.fillRect(0,0,W,H);
    ctx.fillStyle='#1d2129'; ctx.fillRect(0,gy,W,H-gy);
    ctx.strokeStyle='#3a4152'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(0,gy); ctx.lineTo(W,gy); ctx.stroke();
  }},
  park:{ g:0.82, draw(ctx,W,H,t,sc,gy){
    let g=ctx.createLinearGradient(0,0,0,gy); g.addColorStop(0,'#8fd3ff'); g.addColorStop(1,'#eaf8ff');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,gy);
    ctx.fillStyle='#ffd76e'; ctx.beginPath(); ctx.arc(W*0.8, H*0.16, H*0.07,0,TAU); ctx.fill();
    ctx.fillStyle='rgba(255,215,110,0.35)'; ctx.beginPath(); ctx.arc(W*0.8,H*0.16,H*0.11,0,TAU); ctx.fill();
    ctx.fillStyle='#ffffffe0';
    for(let i=0;i<3;i++){
      const cx=(((0.16+i*0.3)*W + sc*0.4 + t*8) % (W+240))-120, cy=H*(0.12+0.09*i);
      cloud(ctx,cx,cy);
    }
    ctx.fillStyle='#a5d68d';
    ctx.beginPath(); ctx.moveTo(0,gy);
    ctx.quadraticCurveTo(W*(0.25)+sc*0.2, gy-H*0.16, W*0.5, gy);
    ctx.quadraticCurveTo(W*(0.75)+sc*0.2, gy-H*0.14, W, gy);
    ctx.lineTo(W,H); ctx.lineTo(0,H); ctx.fill();
    ctx.fillStyle='#6db054'; ctx.fillRect(0,gy,W,H-gy);
    ctx.strokeStyle='#5a9c47'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(0,gy+1); ctx.lineTo(W,gy+1); ctx.stroke();
    const swayA=WINDK*Math.sin(t*1.8)*8;
    tree(ctx, ((W*0.14+sc*0.5)%(W*1.2)+W*1.2)%(W*1.2)-W*0.1, gy, H/620, swayA);
    tree(ctx, ((W*0.62+sc*0.5)%(W*1.2)+W*1.2)%(W*1.2)-W*0.1, gy, H/700, -swayA);
    tree(ctx, ((W*0.9+sc*0.5)%(W*1.2)+W*1.2)%(W*1.2)-W*0.1, gy, H/680, swayA*0.6);
    ctx.fillStyle='#ff8fb0';
    for(let i=0;i<8;i++){ const fx=(hash(i)*W+sc*0.6)%W; ctx.beginPath(); ctx.arc(fx, gy+H*0.05+hash(i+9)*H*0.1, 3.4,0,TAU); ctx.fill(); }
  }},
  street:{ g:0.86, draw(ctx,W,H,t,sc,gy){
    let g=ctx.createLinearGradient(0,0,0,gy); g.addColorStop(0,'#8fd3ff'); g.addColorStop(1,'#eef8ff');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,gy);
    ctx.fillStyle='#ffd76e'; ctx.beginPath(); ctx.arc(W*0.85,H*0.13,H*0.055,0,TAU); ctx.fill();
    ctx.fillStyle='#ffffffe0';
    for(let i=0;i<3;i++){ const cx=(((0.2+i*0.32)*W + sc*0.35 + t*7)%(W+240))-120; cloud(ctx,cx,H*(0.11+0.08*i)); }
    /* houses row */
    for(let i=0;i<5;i++){
      const hx=((i*W/4.5) + sc*0.28)%(W+140)-70;
      littleHouse(ctx,hx,gy-H*0.02,H/560,i+1);
    }
    /* sidewalk */
    ctx.fillStyle='#cfc8b8'; ctx.fillRect(0,gy-H*0.03,W,H*0.03);
    ctx.strokeStyle='#b3ac9a'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(0,gy-H*0.03); ctx.lineTo(W,gy-H*0.03); ctx.stroke();
    /* road */
    ctx.fillStyle='#4a4f5a'; ctx.fillRect(0,gy,W,H-gy);
    ctx.fillStyle='#e8e8e8';
    const dashW=W/14;
    for(let i=0;i<14;i++){
      const dx=((i*dashW*2) - (sc*0.5)%(dashW*2));
      ctx.fillRect(dx, gy+(H-gy)*0.44, dashW, 4);
    }
    ctx.strokeStyle='#3a3f48'; ctx.beginPath(); ctx.moveTo(0,gy); ctx.lineTo(W,gy); ctx.stroke();
  }},
  city:{ g:0.85, draw(ctx,W,H,t,sc,gy){
    let g=ctx.createLinearGradient(0,0,0,gy); g.addColorStop(0,'#9ad4f0'); g.addColorStop(1,'#e8f4fb');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,gy);
    ctx.fillStyle='#ffffffe0';
    for(let i=0;i<2;i++){ const cx=(((0.25+i*0.4)*W + sc*0.3 + t*6)%(W+200))-100; cloud(ctx,cx,H*0.1); }
    /* far skyline */
    ctx.fillStyle='rgba(150,165,190,0.55)';
    for(let i=0;i<8;i++){
      const bw=W/8, bx=i*bw - (sc*0.3)%(bw*2);
      const bh=H*(0.12+hash(i*2.1)*0.16);
      ctx.fillRect(bx, gy-bh-H*0.05, bw*0.75, bh+H*0.05);
    }
    /* near buildings */
    const cols=['#8a93a8','#9aa3b5','#7e8aa0','#a3aec2'];
    for(let i=0;i<6;i++){
      const bw=W/6, bx=i*bw - (sc*0.55)%(bw*2);
      const bh=H*(0.24+hash(i*3.7)*0.2), byy=gy-bh;
      ctx.fillStyle=cols[i%4];
      ctx.fillRect(bx,byy,bw*0.86,bh);
      ctx.fillStyle='#ffd97a';
      for(let wx=0;wx<3;wx++) for(let wy=0;wy<Math.floor(bh/30);wy++){
        if(hash(i*17+wx*7+wy*3)>0.45)
          ctx.fillRect(bx+9+wx*((bw*0.86-24)/3), byy+12+wy*30, 10, 12);
      }
    }
    /* sidewalk + road + crosswalk */
    ctx.fillStyle='#c2beb2'; ctx.fillRect(0,gy-H*0.025,W,H*0.025);
    ctx.fillStyle='#4a4f5a'; ctx.fillRect(0,gy,W,H-gy);
    ctx.fillStyle='#e8e8e8';
    for(let i=0;i<8;i++) ctx.fillRect(W*0.06+i*W*0.11, gy+(H-gy)*0.4, W*0.06, (H-gy)*0.42);
    /* traffic light */
    const tlx=W*0.9 - sc*0.4;
    ctx.fillStyle='#2f3542'; ctx.fillRect(tlx-3, gy-H*0.3, 6, H*0.3);
    ctx.fillStyle='#2f3542'; ctx.fillRect(tlx-9, gy-H*0.38, 18, 30);
    const on=Math.floor(t/2)%3;
    ctx.fillStyle= on===0?'#ff5c5c':'#5a2a2a'; ctx.beginPath(); ctx.arc(tlx, gy-H*0.345,4.4,0,TAU); ctx.fill();
    ctx.fillStyle= on===1?'#ffd75c':'#5a4f2a'; ctx.beginPath(); ctx.arc(tlx, gy-H*0.345+10,4.4,0,TAU); ctx.fill();
    ctx.fillStyle= on===2?'#5cff7c':'#2a5a35'; ctx.beginPath(); ctx.arc(tlx, gy-H*0.345+20,4.4,0,TAU); ctx.fill();
  }},
  night:{ g:0.84, draw(ctx,W,H,t,sc,gy){
    let g=ctx.createLinearGradient(0,0,0,gy); g.addColorStop(0,'#0b1026'); g.addColorStop(1,'#232b58');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,gy);
    for(let i=0;i<70;i++){
      const sx=hash(i)*W, sy=hash(i+100)*gy*0.9, tw=0.4+0.6*Math.abs(Math.sin(t*1.5+i));
      ctx.fillStyle=`rgba(255,255,255,${0.55*tw})`;
      ctx.fillRect(sx,sy,2,2);
    }
    ctx.fillStyle='#f4f0dc'; ctx.beginPath(); ctx.arc(W*0.82,H*0.14,H*0.05,0,TAU); ctx.fill();
    ctx.fillStyle='#c9c4a8'; ctx.beginPath(); ctx.arc(W*0.8,H*0.125,H*0.012,0,TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(W*0.845,H*0.155,H*0.009,0,TAU); ctx.fill();
    const bw=W/9;
    for(let i=0;i<9;i++){
      const bh=H*(0.16+hash(i*3.3)*0.3), bx=i*bw - (sc*0.5)%(bw*2), byy=gy-bh;
      ctx.fillStyle='#12172e';
      ctx.fillRect(bx,byy,bw*0.82,bh);
      ctx.fillStyle='#ffd97a';
      for(let wx=0;wx<3;wx++) for(let wy=0;wy<Math.floor(bh/26);wy++){
        if(hash(i*17+wx*7+wy*3)>0.55)
          ctx.fillRect(bx+8+wx*(bw*0.82-18), byy+10+wy*24, 7, 9);
      }
    }
    ctx.fillStyle='#141824'; ctx.fillRect(0,gy,W,H-gy);
    ctx.strokeStyle='#232a45'; ctx.beginPath(); ctx.moveTo(0,gy); ctx.lineTo(W,gy); ctx.stroke();
  }},
  beach:{ g:0.86, draw(ctx,W,H,t,sc,gy){
    let g=ctx.createLinearGradient(0,0,0,H*0.6); g.addColorStop(0,'#9ad9ff'); g.addColorStop(1,'#e6f7ff');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,H*0.6);
    ctx.fillStyle='#ffd76e'; ctx.beginPath(); ctx.arc(W*0.24,H*0.14,H*0.06,0,TAU); ctx.fill();
    const seaTop=H*0.52;
    ctx.fillStyle='#2f8fcf'; ctx.fillRect(0,seaTop,W,gy-seaTop);
    ctx.strokeStyle='#bfe6ffcc'; ctx.lineWidth=2.4;
    for(let i=0;i<4;i++){
      const wy=seaTop+ (gy-seaTop)*(0.16+i*0.22);
      ctx.beginPath();
      for(let x=0;x<=W;x+=14) ctx.lineTo(x, wy+Math.sin(x*0.02+t*(2+i*0.4)+i*2)*3);
      ctx.stroke();
    }
    ctx.fillStyle='#eed7a4'; ctx.fillRect(0,gy,W,H-gy);
    ctx.fillStyle='#e3c48c';
    for(let i=0;i<12;i++){ ctx.beginPath(); ctx.arc(hash(i+40)*W, gy+H*0.03+hash(i+60)*H*0.1, 3,0,TAU); ctx.fill(); }
    const px2=W*0.1 - sc*0.3, py2=gy+2;
    ctx.strokeStyle='#8a5a34'; ctx.lineWidth=H*0.014; ctx.lineCap='round';
    ctx.beginPath(); ctx.moveTo(px2,py2); ctx.quadraticCurveTo(px2+W*0.02, gy-H*0.16, px2+W*0.045, gy-H*0.24); ctx.stroke();
    ctx.strokeStyle='#3fa15c'; ctx.lineWidth=H*0.011;
    for(let i=0;i<5;i++){ const a=-2.4+i*0.55;
      ctx.beginPath(); ctx.moveTo(px2+W*0.045, gy-H*0.24);
      ctx.quadraticCurveTo(px2+W*0.045+Math.cos(a)*W*0.06, gy-H*0.24+Math.sin(a)*W*0.06,
                           px2+W*0.045+Math.cos(a)*W*0.1,  gy-H*0.24+Math.sin(a)*W*0.1+W*0.02);
      ctx.stroke();
    }
  }},
  stage:{ g:0.85, draw(ctx,W,H,t,sc,gy){
    ctx.fillStyle='#17131c'; ctx.fillRect(0,0,W,H);
    const sg=ctx.createRadialGradient(W/2,gy-H*0.2,20,W/2,gy-H*0.2,H*0.9);
    sg.addColorStop(0,'rgba(255,240,200,0.16)'); sg.addColorStop(1,'rgba(255,240,200,0)');
    ctx.fillStyle=sg; ctx.fillRect(0,0,W,H);
    ctx.fillStyle='#8e1f2f';
    for(const s of [-1,1]){
      const bx = s===-1?0:W*0.86;
      ctx.beginPath(); ctx.moveTo(bx,0); ctx.lineTo(bx+W*0.14,0);
      for(let i=0;i<=4;i++) ctx.lineTo(bx+W*(s===-1?0.14:0)+(s===-1?1:-1)*W*0.035*Math.abs(Math.sin(i*2.2)), H*(0.25+i*0.15));
      ctx.lineTo(bx+W*(s===-1?0.10:0.04),H); ctx.lineTo(bx,H); ctx.closePath(); ctx.fill();
      ctx.fillStyle='#711725';
      for(let i=0;i<5;i++){ ctx.beginPath(); ctx.arc(bx+W*0.07, H*(0.1+i*0.17), W*0.012,0,TAU); ctx.fill(); }
      ctx.fillStyle='#8e1f2f';
    }
    ctx.fillStyle='#5e1521'; ctx.fillRect(0,0,W,H*0.07);
    ctx.fillStyle='#3a2b22'; ctx.fillRect(0,gy,W,H-gy);
    ctx.strokeStyle='#2c2019'; ctx.lineWidth=2;
    for(let i=0;i<6;i++){ ctx.beginPath(); ctx.moveTo(W*i/6, gy); ctx.lineTo(W*i/6-W*0.03, H); ctx.stroke(); }
    ctx.strokeStyle='#4a382d'; ctx.beginPath(); ctx.moveTo(0,gy); ctx.lineTo(W,gy); ctx.stroke();
  }},
  room:{ g:0.84, draw(ctx,W,H,t,sc,gy){
    ctx.fillStyle='#d9c9a8'; ctx.fillRect(0,0,W,gy);
    ctx.fillStyle='#c7b394'; ctx.fillRect(0,gy-H*0.09,W,H*0.09);
    const wx=W*0.14, wy=H*0.14, ww=W*0.17, wh=H*0.3;
    ctx.fillStyle='#9ad9ff'; ctx.fillRect(wx,wy,ww,wh);
    ctx.fillStyle='#ffd76e'; ctx.beginPath(); ctx.arc(wx+ww*0.7,wy+wh*0.25,ww*0.14,0,TAU); ctx.fill();
    ctx.fillStyle='#7fc86e'; ctx.fillRect(wx,wy+wh*0.72,ww,wh*0.28);
    ctx.strokeStyle='#8a6a48'; ctx.lineWidth=W*0.008; ctx.strokeRect(wx,wy,ww,wh);
    ctx.beginPath(); ctx.moveTo(wx+ww/2,wy); ctx.lineTo(wx+ww/2,wy+wh);
    ctx.moveTo(wx,wy+wh/2); ctx.lineTo(wx+ww,wy+wh/2); ctx.stroke();
    const fx=W*0.72, fy=H*0.16, fw=W*0.13, fh=H*0.22;
    ctx.fillStyle='#f4ead2'; ctx.fillRect(fx,fy,fw,fh);
    ctx.strokeStyle='#8a6a48'; ctx.lineWidth=W*0.007; ctx.strokeRect(fx,fy,fw,fh);
    ctx.strokeStyle='#d9825b'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(fx+fw*0.5,fy+fh*0.42,fh*0.16,0,TAU); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(fx+fw*0.16,fy+fh*0.78); ctx.lineTo(fx+fw*0.4,fy+fh*0.5);
    ctx.lineTo(fx+fw*0.6,fy+fh*0.72); ctx.lineTo(fx+fw*0.84,fy+fh*0.46); ctx.stroke();
    ctx.fillStyle='#a5825e'; ctx.fillRect(0,gy,W,H-gy);
    ctx.strokeStyle='#8f6f4c'; ctx.lineWidth=2;
    for(let i=0;i<7;i++){ ctx.beginPath(); ctx.moveTo(W*i/7, gy); ctx.lineTo(W*i/7-W*0.02, H); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(0,gy+1); ctx.lineTo(W,gy+1); ctx.stroke();
  }},
  bedroom:{ g:0.86, draw(ctx,W,H,t,sc,gy){
    ctx.fillStyle='#e2d3b6'; ctx.fillRect(0,0,W,gy);
    ctx.fillStyle='#d3c2a0'; ctx.fillRect(0,gy-H*0.1,W,H*0.1);
    /* window with night sky */
    const wx=W*0.16, wy=H*0.12, ww=W*0.16, wh=H*0.3;
    ctx.fillStyle='#1a2350'; ctx.fillRect(wx,wy,ww,wh);
    ctx.fillStyle='#f4f0dc'; ctx.beginPath(); ctx.arc(wx+ww*0.68,wy+wh*0.3,ww*0.13,0,TAU); ctx.fill();
    ctx.fillStyle='#ffffffcc';
    for(let i=0;i<6;i++) ctx.fillRect(wx+hash(i+2)*ww, wy+hash(i+8)*wh, 2,2);
    ctx.strokeStyle='#8a4f2f'; ctx.lineWidth=W*0.008; ctx.strokeRect(wx,wy,ww,wh);
    ctx.beginPath(); ctx.moveTo(wx+ww/2,wy); ctx.lineTo(wx+ww/2,wy+wh); ctx.stroke();
    /* curtains */
    ctx.fillStyle='#8a4f6d';
    ctx.fillRect(wx-ww*0.1,wy-4,ww*0.16,wh+8);
    ctx.fillRect(wx+ww*0.94,wy-4,ww*0.16,wh+8);
    /* bed */
    const bx=W*0.62, bw=W*0.3, bh=H*0.1;
    ctx.fillStyle='#8a5a2f'; ctx.fillRect(bx, gy-bh*2.4, bw*0.09, bh*2.4);
    ctx.fillStyle='#a5703c'; ctx.fillRect(bx, gy-bh, bw, bh);
    ctx.fillStyle='#f4f0e6'; ctx.fillRect(bx, gy-bh-bh*0.55, bw, bh*0.62);
    ctx.fillStyle='#ffffff';
    ctx.beginPath(); ctx.roundRect(bx+bw*0.03, gy-bh*1.85, bw*0.22, bh*0.5, 8); ctx.fill();
    ctx.fillStyle='#7c5cff';
    ctx.fillRect(bx+bw*0.3, gy-bh*1.6, bw*0.68, bh*0.75);
    ctx.strokeStyle='rgba(255,255,255,0.3)'; ctx.lineWidth=2;
    for(const fx of [0.45,0.6,0.75]){ ctx.beginPath(); ctx.moveTo(bx+bw*fx, gy-bh*1.6); ctx.lineTo(bx+bw*fx, gy-bh*0.85); ctx.stroke(); }
    /* lamp */
    const lx=W*0.06;
    ctx.fillStyle='#5a4636'; ctx.fillRect(lx, gy-H*0.22, 8, H*0.22);
    ctx.fillStyle='#ffb35c'; ctx.beginPath(); ctx.moveTo(lx-16,gy-H*0.22); ctx.lineTo(lx+24,gy-H*0.22); ctx.lineTo(lx+16,gy-H*0.3); ctx.lineTo(lx-8,gy-H*0.3); ctx.closePath(); ctx.fill();
    const lg=ctx.createRadialGradient(lx+4,gy-H*0.26,4,lx+4,gy-H*0.26,H*0.3);
    lg.addColorStop(0,'rgba(255,190,110,0.25)'); lg.addColorStop(1,'rgba(255,190,110,0)');
    ctx.fillStyle=lg; ctx.fillRect(lx-H*0.3,gy-H*0.6,H*0.65,H*0.62);
    /* rug */
    ctx.fillStyle='#b0524a';
    ctx.beginPath(); ctx.ellipse(W*0.38, gy+H*0.05, W*0.12, H*0.05, 0,0,TAU); ctx.fill();
    ctx.fillStyle='#c96a5c';
    ctx.beginPath(); ctx.ellipse(W*0.38, gy+H*0.05, W*0.08, H*0.033, 0,0,TAU); ctx.fill();
    /* floor */
    ctx.fillStyle='#a5825e'; ctx.fillRect(0,gy,W,H-gy);
    ctx.strokeStyle='#8f6f4c'; ctx.lineWidth=2;
    for(let i=0;i<7;i++){ ctx.beginPath(); ctx.moveTo(W*i/7, gy); ctx.lineTo(W*i/7-W*0.02, H); ctx.stroke(); }
    ctx.beginPath(); ctx.moveTo(0,gy+1); ctx.lineTo(W,gy+1); ctx.stroke();
    /* warm dim */
    ctx.fillStyle='rgba(60,40,90,0.13)'; ctx.fillRect(0,0,W,H);
  }},
  winter:{ g:0.82, draw(ctx,W,H,t,sc,gy){
    let g=ctx.createLinearGradient(0,0,0,gy); g.addColorStop(0,'#b8d4e8'); g.addColorStop(1,'#e9f2f8');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,gy);
    ctx.fillStyle='#ffffffd5';
    for(let i=0;i<3;i++){ const cx=(((0.16+i*0.3)*W + sc*0.4 + t*7)%(W+240))-120; cloud(ctx,cx,H*(0.12+0.08*i)); }
    /* snowy hills */
    ctx.fillStyle='#eef4f8';
    ctx.beginPath(); ctx.moveTo(0,gy);
    ctx.quadraticCurveTo(W*0.25+sc*0.2, gy-H*0.13, W*0.5, gy);
    ctx.quadraticCurveTo(W*0.75+sc*0.2, gy-H*0.11, W, gy);
    ctx.lineTo(W,H); ctx.lineTo(0,H); ctx.fill();
    ctx.fillStyle='#ffffff'; ctx.fillRect(0,gy,W,H-gy);
    ctx.fillStyle='#dfe9f0';
    for(let i=0;i<10;i++){ ctx.beginPath(); ctx.arc((hash(i)*W+sc*0.5)%W, gy+H*0.04+hash(i+4)*H*0.09, 5,0,TAU); ctx.fill(); }
    /* bare trees */
    const bx1=((W*0.18+sc*0.5)%(W*1.2)+W*1.2)%(W*1.2)-W*0.1;
    const bx2=((W*0.66+sc*0.5)%(W*1.2)+W*1.2)%(W*1.2)-W*0.1;
    for(const [bx,bs] of [[bx1,H/620],[bx2,H/680]]){
      const sway=WINDK*Math.sin(t*1.7)*6;
      ctx.strokeStyle='#6b4a2f'; ctx.lineWidth=7*bs; ctx.lineCap='round';
      ctx.beginPath(); ctx.moveTo(bx,gy); ctx.lineTo(bx,gy-52*bs);
      ctx.moveTo(bx,gy-30*bs); ctx.lineTo(bx-16*bs+sway, gy-48*bs);
      ctx.moveTo(bx,gy-38*bs); ctx.lineTo(bx+16*bs+sway, gy-58*bs);
      ctx.moveTo(bx,gy-46*bs); ctx.lineTo(bx-10*bs+sway, gy-64*bs);
      ctx.stroke();
      ctx.fillStyle='#ffffff88';
      ctx.beginPath(); ctx.arc(bx-16*bs+sway, gy-48*bs, 5*bs,0,TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(bx+16*bs+sway, gy-58*bs, 5*bs,0,TAU); ctx.fill();
    }
    /* snowman */
    const sxm=W*0.86 - sc*0.3;
    ctx.fillStyle='#fff';
    ctx.beginPath(); ctx.arc(sxm,gy-16*H/620,16*H/620,0,TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(sxm,gy-38*H/620,11*H/620,0,TAU); ctx.fill();
    ctx.fillStyle='#222'; ctx.beginPath(); ctx.arc(sxm-4*H/620,gy-42*H/620,1.6,0,TAU); ctx.arc(sxm+4*H/620,gy-42*H/620,1.6,0,TAU); ctx.fill();
    ctx.fillStyle='#e75480'; ctx.beginPath(); ctx.arc(sxm,gy-48*H/620,2.4,0,TAU); ctx.fill();
  }},
  autumn:{ g:0.82, draw(ctx,W,H,t,sc,gy){
    let g=ctx.createLinearGradient(0,0,0,gy); g.addColorStop(0,'#f0c98c'); g.addColorStop(1,'#fbe8cf');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,gy);
    ctx.fillStyle='#ffb761'; ctx.beginPath(); ctx.arc(W*0.78,H*0.15,H*0.06,0,TAU); ctx.fill();
    ctx.fillStyle='#ffffffc8';
    for(let i=0;i<2;i++){ const cx=(((0.2+i*0.4)*W + sc*0.35 + t*6)%(W+240))-120; cloud(ctx,cx,H*(0.12+0.09*i)); }
    ctx.fillStyle='#c9a25e';
    ctx.beginPath(); ctx.moveTo(0,gy);
    ctx.quadraticCurveTo(W*0.3+sc*0.2, gy-H*0.12, W*0.6, gy);
    ctx.quadraticCurveTo(W*0.8+sc*0.2, gy-H*0.1, W, gy);
    ctx.lineTo(W,H); ctx.lineTo(0,H); ctx.fill();
    ctx.fillStyle='#d9b171'; ctx.fillRect(0,gy,W,H-gy);
    /* autumn trees */
    const sway=WINDK*Math.sin(t*1.6)*8;
    for(const [ftx,fs,fc] of [[W*0.14,H/600,'#d9772f'],[W*0.58,H/660,'#c9663a'],[W*0.88,H/620,'#e0913a']]){
      const ax=((ftx+sc*0.5)%(W*1.2)+W*1.2)%(W*1.2)-W*0.1;
      ctx.fillStyle='#7a5230'; ctx.fillRect(ax-4*fs, gy-46*fs, 8*fs, 46*fs);
      ctx.fillStyle=fc;
      ctx.beginPath(); ctx.arc(ax+sway,gy-62*fs,26*fs,0,TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(ax-20*fs+sway*0.6,gy-48*fs,17*fs,0,TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(ax+20*fs+sway*0.6,gy-48*fs,17*fs,0,TAU); ctx.fill();
    }
    /* fallen leaves */
    const cols=['#d9772f','#c9663a','#e0a13a'];
    for(let i=0;i<26;i++){
      const fx=(hash(i)*W+sc*0.55)%W, fy=gy+H*0.03+hash(i+9)*H*0.09;
      ctx.save(); ctx.translate(fx,fy); ctx.rotate(hash(i+3)*3);
      ctx.fillStyle=cols[i%3]; ctx.globalAlpha=0.8;
      ctx.beginPath(); ctx.ellipse(0,0,4.4,2.6,0,0,TAU); ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha=1;
  }},
  mountains:{ g:0.84, draw(ctx,W,H,t,sc,gy){
    let g=ctx.createLinearGradient(0,0,0,gy); g.addColorStop(0,'#9fd0ef'); g.addColorStop(1,'#e8f4fb');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,gy);
    ctx.fillStyle='#ffffffd0';
    for(let i=0;i<2;i++){ const cx=(((0.25+i*0.45)*W + sc*0.3 + t*6)%(W+240))-120; cloud(ctx,cx,H*0.12); }
    /* far peaks */
    const peaks=[[0.1,0.34],[0.32,0.46],[0.55,0.38],[0.8,0.5],[0.98,0.36]];
    for(let i=0;i<peaks.length;i++){
      const [pxr,phr]=peaks[i], bx=pxr*W - sc*0.25, ph=H*phr;
      ctx.fillStyle= i%2? '#8d9db5':'#7e8fa8';
      ctx.beginPath(); ctx.moveTo(bx-W*0.14, gy); ctx.lineTo(bx, gy-ph); ctx.lineTo(bx+W*0.14, gy); ctx.closePath(); ctx.fill();
      ctx.fillStyle='#f4f8fc';
      ctx.beginPath();
      ctx.moveTo(bx, gy-ph);
      ctx.lineTo(bx+W*0.035, gy-ph*0.78);
      ctx.lineTo(bx+W*0.015, gy-ph*0.72);
      ctx.lineTo(bx-W*0.005, gy-ph*0.8);
      ctx.lineTo(bx-W*0.03, gy-ph*0.75);
      ctx.closePath(); ctx.fill();
    }
    /* foothills */
    ctx.fillStyle='#7ba86a';
    ctx.beginPath(); ctx.moveTo(0,gy);
    ctx.quadraticCurveTo(W*0.25+sc*0.15, gy-H*0.12, W*0.55, gy-H*0.02);
    ctx.quadraticCurveTo(W*0.8, gy-H*0.09, W, gy-H*0.01);
    ctx.lineTo(W,H); ctx.lineTo(0,H); ctx.fill();
    ctx.fillStyle='#699a58'; ctx.fillRect(0,gy,W,H-gy);
    const sway=WINDK*Math.sin(t*1.7)*7;
    tree(ctx, ((W*0.22+sc*0.4)%(W*1.2)+W*1.2)%(W*1.2)-W*0.1, gy, H/640, sway);
    tree(ctx, ((W*0.74+sc*0.4)%(W*1.2)+W*1.2)%(W*1.2)-W*0.1, gy, H/700, -sway*0.7);
  }},
  river:{ g:0.86, draw(ctx,W,H,t,sc,gy){
    let g=ctx.createLinearGradient(0,0,0,gy); g.addColorStop(0,'#a5d8f5'); g.addColorStop(1,'#eef8ff');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,gy);
    ctx.fillStyle='#ffd76e'; ctx.beginPath(); ctx.arc(W*0.82,H*0.13,H*0.055,0,TAU); ctx.fill();
    /* far bank */
    ctx.fillStyle='#7fb56d';
    ctx.beginPath(); ctx.moveTo(0,H*0.36);
    ctx.quadraticCurveTo(W*0.3, H*0.32, W*0.6, H*0.37);
    ctx.quadraticCurveTo(W*0.85, H*0.4, W, H*0.35);
    ctx.lineTo(W,H*0.5); ctx.lineTo(0,H*0.5); ctx.fill();
    tree(ctx, ((W*0.2+sc*0.4)%(W*1.2)+W*1.2)%(W*1.2)-W*0.1, H*0.47, H/760, WINDK*Math.sin(t*1.6)*5);
    tree(ctx, ((W*0.75+sc*0.4)%(W*1.2)+W*1.2)%(W*1.2)-W*0.1, H*0.48, H/700, -WINDK*Math.sin(t*1.6)*5);
    /* river */
    const rvT=H*0.47, rvB=gy-H*0.02;
    let rg=ctx.createLinearGradient(0,rvT,0,rvB); rg.addColorStop(0,'#5fa8d8'); rg.addColorStop(1,'#3f88c0');
    ctx.fillStyle=rg; ctx.fillRect(0,rvT,W,rvB-rvT);
    ctx.strokeStyle='#bfe6ffaa'; ctx.lineWidth=2.2;
    for(let i=0;i<5;i++){
      const wy=rvT+(rvB-rvT)*(0.15+i*0.2);
      ctx.beginPath();
      for(let x=0;x<=W;x+=14) ctx.lineTo(x, wy+Math.sin(x*0.018+t*(2.2+i*0.3)+i)*2.6);
      ctx.stroke();
    }
    /* little boat */
    const bx=((W*0.35 + t*16 + sc*0.3)%(W*1.3))-W*0.15;
    ctx.fillStyle='#8a5a34';
    ctx.beginPath(); ctx.moveTo(bx-22,rvT+18); ctx.quadraticCurveTo(bx,rvT+30,bx+22,rvT+18); ctx.lineTo(bx-22,rvT+18); ctx.fill();
    ctx.strokeStyle='#8a5a34'; ctx.lineWidth=2.4;
    ctx.beginPath(); ctx.moveTo(bx,rvT+18); ctx.lineTo(bx,rvT-2); ctx.stroke();
    ctx.fillStyle='#f4f0e6';
    ctx.beginPath(); ctx.moveTo(bx,rvT-2); ctx.lineTo(bx+14,rvT+8); ctx.lineTo(bx,rvT+8); ctx.closePath(); ctx.fill();
    /* near bank */
    ctx.fillStyle='#8fbd7a';
    ctx.beginPath(); ctx.moveTo(0,rvB-6);
    ctx.quadraticCurveTo(W*0.4, rvB-16, W, rvB-4);
    ctx.lineTo(W,H); ctx.lineTo(0,H); ctx.fill();
    ctx.fillStyle='#7fae6c'; ctx.fillRect(0,gy,W,H-gy);
    ctx.strokeStyle='#6a9a58'; ctx.lineWidth=2;
    ctx.beginPath(); ctx.moveTo(0,gy+1); ctx.lineTo(W,gy+1); ctx.stroke();
    /* rocks + reeds */
    ctx.fillStyle='#9aa0ad';
    ctx.beginPath(); ctx.arc(W*0.12 - sc*0.3, gy+H*0.04, H*0.02,0,TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(W*0.85 - sc*0.3, gy+H*0.06, H*0.016,0,TAU); ctx.fill();
    ctx.strokeStyle='#5e8f4a'; ctx.lineWidth=2.4;
    for(const rx of [0.3,0.33,0.62,0.65]){
      ctx.beginPath();
      ctx.moveTo(W*rx - sc*0.3, gy+3);
      ctx.quadraticCurveTo(W*rx - sc*0.3 + Math.sin(t*2+rx*9)*4, gy-H*0.03, W*rx - sc*0.3 + Math.sin(t*2+rx*9)*8, gy-H*0.05);
      ctx.stroke();
    }
  }},
  plains:{ g:0.85, draw(ctx,W,H,t,sc,gy){
    let g=ctx.createLinearGradient(0,0,0,gy); g.addColorStop(0,'#a8d5f2'); g.addColorStop(1,'#eef8ff');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,gy);
    ctx.fillStyle='#ffd76e'; ctx.beginPath(); ctx.arc(W*0.2,H*0.14,H*0.06,0,TAU); ctx.fill();
    ctx.fillStyle='#ffffffd5';
    for(let i=0;i<3;i++){ const cx=(((0.15+i*0.33)*W + sc*0.35 + t*8)%(W+240))-120; cloud(ctx,cx,H*(0.11+0.08*i)); }
    /* distant hills */
    ctx.fillStyle='#a4c98a';
    ctx.beginPath(); ctx.moveTo(0,gy-H*0.1);
    ctx.quadraticCurveTo(W*0.2+sc*0.2, gy-H*0.2, W*0.45, gy-H*0.08);
    ctx.quadraticCurveTo(W*0.7+sc*0.2, gy-H*0.19, W, gy-H*0.07);
    ctx.lineTo(W,gy); ctx.lineTo(0,gy); ctx.fill();
    /* golden grass */
    let gg=ctx.createLinearGradient(0,gy-H*0.08,0,H); gg.addColorStop(0,'#d8c46e'); gg.addColorStop(1,'#c2a94f');
    ctx.fillStyle=gg;
    ctx.beginPath(); ctx.moveTo(0,gy);
    ctx.quadraticCurveTo(W*0.3+sc*0.2, gy-H*0.05, W*0.6, gy);
    ctx.quadraticCurveTo(W*0.8+sc*0.2, gy-H*0.03, W, gy);
    ctx.lineTo(W,H); ctx.lineTo(0,H); ctx.fill();
    /* grass tufts */
    ctx.strokeStyle='#a8923e'; ctx.lineWidth=2;
    for(let i=0;i<26;i++){
      const tx=(hash(i)*W+sc*0.6)%W, ty=gy+hash(i+5)*H*0.1;
      const sw2=Math.sin(t*2+i)*2.4*(0.5+WINDK*2);
      ctx.beginPath(); ctx.moveTo(tx,ty); ctx.quadraticCurveTo(tx+sw2*0.5, ty-7, tx+sw2, ty-12); ctx.stroke();
    }
    /* windmill */
    const mx=W*0.82 - sc*0.3;
    ctx.fillStyle='#8a6a48';
    ctx.beginPath(); ctx.moveTo(mx-12,gy); ctx.lineTo(mx-5,gy-H*0.16); ctx.lineTo(mx+5,gy-H*0.16); ctx.lineTo(mx+12,gy); ctx.closePath(); ctx.fill();
    ctx.save();
    ctx.translate(mx,gy-H*0.16); ctx.rotate(t*0.9);
    ctx.strokeStyle='#6b4a2f'; ctx.lineWidth=3.4; ctx.lineCap='round';
    for(let i=0;i<4;i++){
      ctx.beginPath(); ctx.moveTo(0,0);
      ctx.lineTo(Math.cos(i*Math.PI/2)*26, Math.sin(i*Math.PI/2)*26);
      ctx.stroke();
    }
    ctx.restore();
  }},
  desert:{ g:0.86, draw(ctx,W,H,t,sc,gy){
    let g=ctx.createLinearGradient(0,0,0,gy); g.addColorStop(0,'#ffd894'); g.addColorStop(1,'#ffefd0');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,gy);
    ctx.fillStyle='#ff9c54'; ctx.beginPath(); ctx.arc(W*0.76,H*0.16,H*0.075,0,TAU); ctx.fill();
    ctx.fillStyle='rgba(255,156,84,0.25)'; ctx.beginPath(); ctx.arc(W*0.76,H*0.16,H*0.12,0,TAU); ctx.fill();
    /* dunes */
    ctx.fillStyle='#ecc078';
    ctx.beginPath(); ctx.moveTo(0,gy);
    ctx.quadraticCurveTo(W*0.25+sc*0.25, gy-H*0.14, W*0.5, gy-H*0.02);
    ctx.quadraticCurveTo(W*0.75+sc*0.25, gy-H*0.1, W, gy-H*0.03);
    ctx.lineTo(W,H); ctx.lineTo(0,H); ctx.fill();
    ctx.fillStyle='#e0ac58'; ctx.fillRect(0,gy,W,H-gy);
    ctx.fillStyle='rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.moveTo(0,gy+H*0.04);
    ctx.quadraticCurveTo(W*0.4+sc*0.3, gy-H*0.01, W*0.8, gy+H*0.05);
    ctx.lineTo(W,gy+H*0.07); ctx.lineTo(0,gy+H*0.08); ctx.fill();
    /* cacti */
    const sway=WINDK*Math.sin(t*1.4)*3;
    for(const [cx2,cs] of [[W*0.16,H/600],[W*0.6,H/660],[W*0.92,H/620]]){
      const ax=cx2 - sc*0.4;
      ctx.strokeStyle='#4e8f5c'; ctx.lineCap='round'; ctx.lineWidth=13*cs;
      ctx.beginPath(); ctx.moveTo(ax,gy); ctx.lineTo(ax+sway,gy-70*cs); ctx.stroke();
      ctx.lineWidth=9*cs;
      ctx.beginPath(); ctx.moveTo(ax+sway,gy-40*cs); ctx.lineTo(ax-16*cs+sway,gy-46*cs); ctx.lineTo(ax-16*cs+sway,gy-58*cs); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(ax+sway,gy-30*cs); ctx.lineTo(ax+16*cs+sway,gy-36*cs); ctx.lineTo(ax+16*cs+sway,gy-46*cs); ctx.stroke();
    }
    /* skull + tumbleweed hint */
    ctx.fillStyle='#f4f0e6';
    ctx.beginPath(); ctx.arc(W*0.36 - sc*0.4, gy+H*0.045, H*0.014,0,TAU); ctx.fill();
    const twx=((W*0.5 + t*36)%(W*1.2))-W*0.1, twy=gy+H*0.06;
    ctx.strokeStyle='#a8923e'; ctx.lineWidth=1.6;
    ctx.save(); ctx.translate(twx,twy); ctx.rotate(t*1.4);
    for(let i=0;i<5;i++){ ctx.beginPath(); ctx.arc(0,0,3+i*2.4, i, i+4.6); ctx.stroke(); }
    ctx.restore();
  }},
  space:{ g:0.85, draw(ctx,W,H,t,sc,gy){
    ctx.fillStyle='#05060f'; ctx.fillRect(0,0,W,H);
    for(let i=0;i<90;i++){
      const sx=hash(i+7)*W, sy=hash(i+71)*gy, tw=0.3+0.7*Math.abs(Math.sin(t*2+i*1.7));
      ctx.fillStyle=`rgba(255,255,255,${0.6*tw})`; ctx.fillRect(sx,sy,2,2);
    }
    const pcx=W*0.8+sc*0.15, pcy=H*0.2, pr=H*0.11;
    ctx.fillStyle='#b06cd4'; ctx.beginPath(); ctx.arc(pcx,pcy,pr,0,TAU); ctx.fill();
    ctx.fillStyle='#8e4fae';
    ctx.beginPath(); ctx.arc(pcx-pr*0.3,pcy-pr*0.2,pr*0.25,0,TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(pcx+pr*0.35,pcy+pr*0.3,pr*0.18,0,TAU); ctx.fill();
    ctx.strokeStyle='#d9a8ef'; ctx.lineWidth=pr*0.12;
    ctx.save(); ctx.translate(pcx,pcy); ctx.rotate(-0.3);
    ctx.beginPath(); ctx.ellipse(0,0,pr*1.7,pr*0.42,0,0,TAU); ctx.stroke(); ctx.restore();
    ctx.fillStyle='#3b7dd8'; ctx.beginPath(); ctx.arc(W*0.18+sc*0.2,H*0.16,H*0.035,0,TAU); ctx.fill();
    ctx.fillStyle='#6cb86c'; ctx.beginPath(); ctx.arc(W*0.175+sc*0.2,H*0.155,H*0.012,0,TAU); ctx.fill();
    ctx.fillStyle='#9aa0ad'; ctx.fillRect(0,gy,W,H-gy);
    ctx.fillStyle='#7e848f';
    for(let i=0;i<7;i++){ const mx=hash(i+3)*W+sc*0.35, my=gy+H*0.04+hash(i+8)*H*0.08, mr=H*(0.012+hash(i+5)*0.02);
      ctx.beginPath(); ctx.arc(mx%W,my,mr,0,TAU); ctx.fill(); }
    ctx.strokeStyle='#6f7580'; ctx.beginPath(); ctx.moveTo(0,gy); ctx.lineTo(W,gy); ctx.stroke();
  }},
  cafe:{ g:0.85, draw(ctx,W,H,t,sc,gy){
    let g=ctx.createLinearGradient(0,0,0,gy); g.addColorStop(0,'#f6e7d2'); g.addColorStop(1,'#efd9bb');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,gy);
    /* hanging lamps */
    for(const lx of [0.22,0.5,0.78]){
      ctx.strokeStyle='#6b5a45'; ctx.lineWidth=2;
      ctx.beginPath(); ctx.moveTo(W*lx,0); ctx.lineTo(W*lx,H*0.16); ctx.stroke();
      ctx.fillStyle='#f7d154';
      ctx.beginPath(); ctx.arc(W*lx,H*0.18,H*0.035,0,TAU); ctx.fill();
      ctx.fillStyle='rgba(247,209,84,0.18)';
      ctx.beginPath(); ctx.arc(W*lx,H*0.18,H*0.07,0,TAU); ctx.fill();
    }
    /* menu board */
    ctx.fillStyle='#3a3430';
    ctx.beginPath(); ctx.roundRect(W*0.68+sc*0.3, gy-H*0.34, W*0.2, H*0.24, 8); ctx.fill();
    ctx.strokeStyle='#e8dcc8'; ctx.lineWidth=2;
    for(let i=0;i<3;i++){
      ctx.beginPath();
      ctx.moveTo(W*0.71+sc*0.3, gy-H*0.28+i*H*0.055);
      ctx.lineTo(W*0.71+W*0.14*(0.6+hash(i)*0.4)+sc*0.3, gy-H*0.28+i*H*0.055);
      ctx.stroke();
    }
    /* counter */
    ctx.fillStyle='#8a5a34';
    ctx.fillRect(0, gy-H*0.13, W*0.62, H*0.035);
    ctx.fillStyle='#a9714b';
    ctx.fillRect(0, gy-H*0.095, W*0.62, H*0.095);
    /* cups on counter */
    for(const cx of [0.1,0.26,0.42]){
      ctx.fillStyle='#e15b5b';
      ctx.fillRect(W*cx+sc*0.2, gy-H*0.18, W*0.022, H*0.045);
    }
    ctx.fillStyle='#7a5230'; ctx.fillRect(0,gy,W,H-gy);
    ctx.fillStyle='rgba(0,0,0,0.08)'; ctx.fillRect(0,gy,W,4);
  }},
  classroom:{ g:0.84, draw(ctx,W,H,t,sc,gy){
    ctx.fillStyle='#e7eef6'; ctx.fillRect(0,0,W,gy);
    /* blackboard */
    ctx.fillStyle='#2f5d46';
    ctx.beginPath(); ctx.roundRect(W*0.08+sc*0.2, gy-H*0.42, W*0.42, H*0.3, 10); ctx.fill();
    ctx.strokeStyle='#8a5a34'; ctx.lineWidth=6;
    ctx.strokeRect(W*0.08+sc*0.2, gy-H*0.42, W*0.42, H*0.3);
    ctx.strokeStyle='rgba(255,255,255,0.75)'; ctx.lineWidth=2.4;
    ctx.font=`${Math.round(H*0.05)}px sans-serif`; ctx.fillStyle='rgba(255,255,255,0.85)';
    ctx.fillText('2 + 2 = 4', W*0.12+sc*0.2, gy-H*0.29);
    ctx.beginPath(); ctx.arc(W*0.34+sc*0.2, gy-H*0.2, H*0.045, 0, Math.PI*1.4); ctx.stroke();
    /* clock */
    ctx.fillStyle='#fff'; ctx.beginPath(); ctx.arc(W*0.85, gy-H*0.36, H*0.05,0,TAU); ctx.fill();
    ctx.strokeStyle='#3a4152'; ctx.lineWidth=2.4;
    ctx.beginPath(); ctx.moveTo(W*0.85, gy-H*0.36); ctx.lineTo(W*0.85, gy-H*0.39); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W*0.85, gy-H*0.36); ctx.lineTo(W*0.87, gy-H*0.35); ctx.stroke();
    /* desks */
    ctx.fillStyle='#c98d52';
    for(const dx of [0.12,0.44,0.72]){
      ctx.fillRect(W*dx+sc*0.25, gy-H*0.09, W*0.14, H*0.025);
      ctx.fillRect(W*(dx+0.01)+sc*0.25, gy-H*0.065, W*0.012, H*0.065);
      ctx.fillRect(W*(dx+0.115)+sc*0.25, gy-H*0.065, W*0.012, H*0.065);
    }
    ctx.fillStyle='#d9b585'; ctx.fillRect(0,gy,W,H-gy);
    ctx.strokeStyle='rgba(0,0,0,0.1)';
    for(let i=1;i<4;i++){ ctx.beginPath(); ctx.moveTo(0,gy+i*(H-gy)/4); ctx.lineTo(W,gy+i*(H-gy)/4); ctx.stroke(); }
  }},
  library:{ g:0.84, draw(ctx,W,H,t,sc,gy){
    ctx.fillStyle='#efe4cd'; ctx.fillRect(0,0,W,gy);
    /* tall shelves with book spines */
    for(const sx of [0.04,0.38,0.72]){
      const x0=W*sx+sc*0.15, sw=W*0.24;
      ctx.fillStyle='#8a6a45';
      ctx.fillRect(x0, gy-H*0.55, sw, H*0.5);
      const cols=['#c14d4d','#4d7ac1','#4dc17a','#c1a24d','#9a5cc1','#5cc1b5'];
      for(let r=0;r<4;r++){
        const ry=gy-H*0.5+r*H*0.115;
        ctx.fillStyle='#6e5136'; ctx.fillRect(x0+4, ry+H*0.1, sw-8, H*0.016);
        for(let b=0;b<9;b++){
          ctx.fillStyle=cols[(b+r+Math.floor(sx*10))%6];
          ctx.fillRect(x0+7+b*(sw-14)/9, ry, (sw-14)/9-3, H*0.1);
        }
      }
    }
    /* ladder */
    ctx.strokeStyle='#6e5136'; ctx.lineWidth=4;
    ctx.beginPath(); ctx.moveTo(W*0.63+sc*0.1, gy-H*0.55); ctx.lineTo(W*0.66+sc*0.1, gy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W*0.67+sc*0.1, gy-H*0.55); ctx.lineTo(W*0.70+sc*0.1, gy); ctx.stroke();
    ctx.lineWidth=3;
    for(let i=0;i<6;i++){
      const yy=gy-H*0.5+i*H*0.09;
      ctx.beginPath(); ctx.moveTo(W*0.635+i*0.004*W+sc*0.1, yy); ctx.lineTo(W*0.665+i*0.004*W+sc*0.1, yy); ctx.stroke();
    }
    ctx.fillStyle='#8a6a45'; ctx.fillRect(0,gy,W,H-gy);
  }},
  office:{ g:0.85, draw(ctx,W,H,t,sc,gy){
    ctx.fillStyle='#e5e9f0'; ctx.fillRect(0,0,W,gy);
    /* window grid */
    for(const wx of [0.08,0.36,0.64]){
      ctx.fillStyle='#bcd8ee';
      ctx.beginPath(); ctx.roundRect(W*wx+sc*0.2, gy-H*0.42, W*0.2, H*0.26, 6); ctx.fill();
      ctx.strokeStyle='#9fb2c4'; ctx.lineWidth=3;
      ctx.strokeRect(W*wx+sc*0.2, gy-H*0.42, W*0.2, H*0.26);
      ctx.beginPath(); ctx.moveTo(W*wx+0.1*W+sc*0.2, gy-H*0.42); ctx.lineTo(W*wx+0.1*W+sc*0.2, gy-H*0.16); ctx.stroke();
    }
    /* desks + monitors */
    for(const dx of [0.1,0.5]){
      ctx.fillStyle='#8f9aa8';
      ctx.fillRect(W*dx+sc*0.3, gy-H*0.14, W*0.3, H*0.024);
      ctx.fillStyle='#3a3f4c';
      ctx.fillRect(W*(dx+0.1)+sc*0.3, gy-H*0.23, W*0.09, H*0.075);
      ctx.fillStyle='#7fd4f0';
      ctx.fillRect(W*(dx+0.105)+sc*0.3, gy-H*0.222, W*0.08, H*0.058);
      ctx.fillStyle='#2a2e38';
      ctx.fillRect(W*(dx+0.14)+sc*0.3, gy-H*0.155, W*0.012, H*0.018);
    }
    /* plant */
    ctx.fillStyle='#b06a3a';
    ctx.fillRect(W*0.87+sc*0.1, gy-H*0.09, W*0.05, H*0.09);
    ctx.fillStyle='#4e9b45';
    for(const [ox,oy,r] of [[0,-0.12,0.05],[ -0.045,-0.08,0.04],[0.045,-0.08,0.04]]){
      ctx.beginPath(); ctx.arc(W*0.895+ox*W+sc*0.1, gy+oy*H, r*W*0.6, 0, TAU); ctx.fill();
    }
    ctx.fillStyle='#b9c2ce'; ctx.fillRect(0,gy,W,H-gy);
  }},
  rooftop:{ g:0.82, draw(ctx,W,H,t,sc,gy){
    const dk=project.tod>0.01? project.tod : 0.18;
    let g=ctx.createLinearGradient(0,0,0,gy);
    g.addColorStop(0, dk>0.5? '#1b2340' : '#8fb8e8'); g.addColorStop(1, dk>0.5? '#3d3a5c' : '#f4c7a1');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,gy);
    if(dk>0.5){ ctx.fillStyle='#fff';
      for(let i=0;i<26;i++){ ctx.globalAlpha=0.4+hash(i)*0.6; ctx.beginPath(); ctx.arc(hash(i*3)*W, hash(i*7)*gy*0.7, 1.4,0,TAU); ctx.fill(); }
      ctx.globalAlpha=1;
    }
    /* skyline below */
    ctx.fillStyle= dk>0.5? '#12172a' : '#7d8aa0';
    for(let i=0;i<9;i++){
      const bw=W*0.11, bx=i*W*0.108+sc*0.12, bh=H*(0.1+hash(i)*0.14);
      ctx.fillRect(bx, gy+bh*0.25-bh*0.0, bw, H);
      ctx.fillStyle= dk>0.5? '#f4d06f':'#c4d2e2';
      for(let w2=0;w2<5;w2++){ if(hash(i*9+w2)>0.4) ctx.fillRect(bx+6+w2*(bw-12)/5, gy+bh*0.25-bh+10, 6, 8); }
      ctx.fillStyle= dk>0.5? '#12172a' : '#7d8aa0';
    }
    /* railing */
    ctx.strokeStyle='#5b6577'; ctx.lineWidth=3;
    ctx.beginPath(); ctx.moveTo(0,gy-H*0.09); ctx.lineTo(W,gy-H*0.09); ctx.stroke();
    ctx.lineWidth=2;
    for(let i=0;i<14;i++){ const rx=i*W/13; ctx.beginPath(); ctx.moveTo(rx,gy-H*0.09); ctx.lineTo(rx,gy); ctx.stroke(); }
    /* water tower */
    ctx.fillStyle='#6e5136';
    ctx.fillRect(W*0.78+sc*0.2, gy-H*0.2, W*0.08, H*0.11);
    ctx.beginPath(); ctx.moveTo(W*0.77+sc*0.2, gy-H*0.2); ctx.quadraticCurveTo(W*0.82+sc*0.2, gy-H*0.28, W*0.87+sc*0.2, gy-H*0.2); ctx.fill();
    ctx.fillStyle='#8a94a6'; ctx.fillRect(0,gy,W,H-gy);
    ctx.fillStyle='rgba(0,0,0,0.12)';
    for(let i=0;i<6;i++) ctx.fillRect(i*W/6, gy, 3, H-gy);
  }},
  garden:{ g:0.84, draw(ctx,W,H,t,sc,gy){
    let g=ctx.createLinearGradient(0,0,0,gy); g.addColorStop(0,'#a7dcff'); g.addColorStop(1,'#eef9ff');
    ctx.fillStyle=g; ctx.fillRect(0,0,W,gy);
    ctx.fillStyle='#ffd76e'; ctx.beginPath(); ctx.arc(W*0.14,H*0.14,H*0.06,0,TAU); ctx.fill();
    /* trellis arch */
    ctx.strokeStyle='#8a6a45'; ctx.lineWidth=6;
    ctx.beginPath(); ctx.arc(W*0.5, gy, H*0.24, Math.PI, 0); ctx.stroke();
    ctx.lineWidth=3;
    for(let i=0;i<6;i++){
      const a=Math.PI+i/5*Math.PI;
      ctx.beginPath();
      ctx.moveTo(W*0.5+Math.cos(a)*H*0.24, gy+Math.sin(a)*H*0.24);
      ctx.lineTo(W*0.5+Math.cos(a)*H*0.24, gy+Math.sin(a)*H*0.24-H*0.05);
      ctx.stroke();
    }
    /* roses on the arch */
    ctx.fillStyle='#ff8fb0';
    for(let i=0;i<7;i++){
      const a=Math.PI+i/6*Math.PI;
      ctx.beginPath(); ctx.arc(W*0.5+Math.cos(a)*H*0.24, gy+Math.sin(a)*H*0.24, 6, 0, TAU); ctx.fill();
    }
    /* bushes + butterflies */
    ctx.fillStyle='#5eb354';
    for(const bx of [0.1,0.3,0.7,0.9]){
      ctx.beginPath(); ctx.ellipse(W*bx+sc*0.2, gy, W*0.07, H*0.07, 0, Math.PI, 0); ctx.fill();
    }
    for(let i=0;i<5;i++){
      const bx=(hash(i*3)*W + Math.sin(t*1.2+i)*20 + sc*0.3)%W, by=gy-H*(0.12+hash(i+4)*0.15)+Math.cos(t*1.4+i)*10;
      ctx.fillStyle=['#ffb3d1','#ffe08a','#a5d8ff'][i%3];
      ctx.beginPath(); ctx.ellipse(bx-3,by,4,6,0.6,0,TAU); ctx.fill();
      ctx.beginPath(); ctx.ellipse(bx+3,by,4,6,-0.6,0,TAU); ctx.fill();
    }
    ctx.fillStyle='#7cb85c'; ctx.fillRect(0,gy,W,H-gy);
    ctx.fillStyle='#e8d9a8';
    ctx.beginPath(); ctx.ellipse(W*0.5, gy+H*0.12, W*0.2, H*0.1, 0, 0, TAU); ctx.fill();
    ctx.fillStyle='#ff8fb0';
    for(let i=0;i<10;i++){ const fx=(hash(i*11)*W+sc*0.4)%W; ctx.beginPath(); ctx.arc(fx, gy+H*0.06+hash(i)*H*0.12, 4,0,TAU); ctx.fill(); }
  }},
  custom:{ g:0.85, draw(ctx,W,H,t,sc,gy){
    if(project.bgImage){
      const img=project.bgImage, ir=img.width/img.height, cr=W/H;
      let dw,dh; if(ir>cr){ dh=H; dw=H*ir; } else { dw=W; dh=W/ir; }
      ctx.drawImage(img,(W-dw)/2,(H-dh)/2,dw,dh);
      ctx.fillStyle='rgba(0,0,20,0.12)'; ctx.fillRect(0,0,W,H);
    } else { ctx.fillStyle='#20242e'; ctx.fillRect(0,0,W,H); }
  }},
};

/* ---------------- weather overlays (screen space, deterministic) ---------------- */
function drawWeather(ctx,W,H,t){
  const w=project.weather;
  if(!w || w==='none') return;
  if(w==='rain' || w==='thunder'){
    const windX = w==='thunder'?0.35:0.18;
    ctx.fillStyle='rgba(20,30,60,0.12)'; ctx.fillRect(0,0,W,H);
    ctx.strokeStyle='rgba(168,200,255,0.4)'; ctx.lineWidth=1.6;
    const n=Math.round(W/9);
    ctx.beginPath();
    for(let i=0;i<n;i++){
      const x=((hash(i)*1.3*W + t*150*(0.5+windX))% (W+90))-45;
      const y=(hash(i+99)*H + t*(560+hash(i+7)*180))%H;
      const len=15+hash(i+3)*8;
      ctx.moveTo(x,y); ctx.lineTo(x+windX*46, y+len);
    }
    ctx.stroke();
    if(w==='thunder'){
      const cycle=t%16;
      for(let k=0;k<6;k++){
        const ft=2.2*k + hash(k*13.7)*2.0;
        const d=cycle-ft;
        if(d>=0 && d<0.3){
          const a=(0.3-d)/0.3;
          ctx.fillStyle=`rgba(255,255,255,${0.42*a*(d<0.08?1:0.45)})`;
          ctx.fillRect(0,0,W,H);
          if(d<0.12){
            ctx.strokeStyle=`rgba(255,255,255,${a})`; ctx.lineWidth=3;
            ctx.beginPath();
            let bx=(0.15+0.7*hash(k*7.3))*W, by=0;
            ctx.moveTo(bx,by);
            for(let sgm=0;sgm<6;sgm++){
              bx+=hash(k*3+sgm)*60-30; by+=H*0.13;
              ctx.lineTo(bx,by);
            }
            ctx.stroke();
          }
        }
      }
    }
  } else if(w==='snow'){
    const n=Math.round(W/13);
    ctx.fillStyle='rgba(255,255,255,0.85)';
    for(let i=0;i<n;i++){
      const x=(((hash(i)*W + Math.sin(t*0.8+i*1.7)*28 + t*10*WINDK)%W)+W)%W;
      const y=(hash(i+50)*H + t*(42+hash(i+3)*46))%H;
      ctx.beginPath(); ctx.arc(x,y,1.4+hash(i+9)*2,0,TAU); ctx.fill();
    }
  } else if(w==='wind'){
    ctx.strokeStyle='rgba(255,255,255,0.16)'; ctx.lineWidth=1.6;
    const n=24;
    ctx.beginPath();
    for(let i=0;i<n;i++){
      const y=hash(i)*H;
      const x=((hash(i+4)*W + t*(320+hash(i+6)*180))%(W+160))-80;
      const len=50+hash(i+8)*70;
      ctx.moveTo(x,y); ctx.lineTo(x+len, y-6);
    }
    ctx.stroke();
  } else if(w==='leaves'){
    const cols=['#d9822b','#c9663a','#e0a13a'];
    for(let i=0;i<20;i++){
      const x=(((hash(i+2)*W - t*46 + Math.sin(t*0.9+i)*46)%W)+W)%W;
      const y=(hash(i+5)*H + t*64)%H;
      const rot=Math.sin(t*2+i)*0.9, sz=3.5+hash(i+11)*3;
      ctx.save(); ctx.translate(x,y); ctx.rotate(rot);
      ctx.fillStyle=cols[i%3]; ctx.globalAlpha=0.85;
      ctx.beginPath(); ctx.ellipse(0,0,sz,sz*0.55,0,0,TAU); ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha=1;
  }
}

/* ---------------- render one frame ---------------- */
function renderFrame(ctx, W, H, t, opts){
  opts=opts||{};
  const shot=shotAt(t);
  const sceneId = shot? shot.scene : project.scene;
  const weatherId = shot? shot.weather : project.weather;
  const scene = SCENES[sceneId] || SCENES.studio;
  const gy = H*scene.g;
  WINDK = WEATHER_WIND[weatherId] || 0;

  /* camera: keyframed tracks + follow + shake */
  const z = camTrackVal(project.camT.zoom, t, project.cam.zoom||1);
  let panX = camTrackVal(project.camT.panX, t, project.cam.panX||0);
  const panY = camTrackVal(project.camT.panY, t, project.cam.panY||0);
  const shake = camTrackVal(project.camT.shake, t, 0);
  const letterbox = camTrackVal(project.camT.letterbox, t, 0) > 0.5;
  if(project.camFollow){
    const fc=charById(project.camFollow);
    if(fc){
      const fx = W/2 + trackVal(fc,'x',t,0)*(W/1200);
      panX = clamp(((fx - W/2)/(W/2)) * (z>1? 1 : 0), -1, 1) * clamp((z-1),0,1);
    }
  }

  ctx.save();
  ctx.translate(W/2 + (shake? Math.sin(t*47)*shake*7 + Math.sin(t*31+2)*shake*4 : 0),
                gy + (shake? Math.cos(t*39)*shake*5 : 0));
  ctx.scale(z,z);
  ctx.translate(-W/2 - panX*(W/2), -gy + panY*(H*0.25));

  /* parallax scroll from average character x */
  let sc=0, n=0;
  for(const ch of chars){ if(!ch.visible) continue; sc += trackVal(ch,'x',t,0); n++; }
  sc = n? -(sc/n)*(W/1200)*0.45 : 0;

  scene.draw(ctx,W,H,t,sc,gy);

  /* time-of-day tint */
  if(project.tod>0.01 && sceneId!=='custom'){
    const td=project.tod;
    const dark=Math.sin(td*Math.PI);
    ctx.fillStyle=`rgba(20,24,70,${0.55*dark})`;
    ctx.fillRect(0,0,W,H);
    if(td>0.5){ /* dusk warm band */
      ctx.fillStyle=`rgba(255,120,60,${(td-0.5)*0.5})`;
      ctx.fillRect(0,0,W,H*0.4);
    }
  }

  for(const ch of chars){
    if(!ch.visible) continue;
    const pose = evalPose(ch,t);
    /* auto blink when not keyframed */
    const tr=ch.tracks.blink;
    if(!tr || !tr.length){
      if(t>=ch._nextBlink){ ch._blinkUntil=t+0.13; ch._nextBlink=t+1.8+Math.random()*3.4; }
      pose.blink = (t<ch._blinkUntil)?1:0;
    }
    /* lip-sync override: uploaded audio, then dialogue */
    const au = project.audios.find(a=>a.charId===ch.id);
    if(au && t<au.buffer.duration+0.1){
      const m = envAt(au, t)*au.sens;
      if(m>0.02) pose.mouth = clamp(m,0,1);
    }
    const dlg = activeDialogueFor(ch.id, t);
    if(dlg){
      const m=dialogueEnv(dlg, t);
      if(m>0.03) pose.mouth=clamp(m,0,1);
    }
    /* wind lean */
    if(WINDK>0){
      if(ch.rig==='human') pose.torso += Math.sin(t*1.3+pose.x*0.013)*2.4*WINDK;
      else if(ch.rig==='quad') pose.bodyTilt += Math.sin(t*1.1+pose.x*0.01)*3*WINDK;
      else if(ch.rig==='prop') pose.tilt += Math.sin(t*0.9+pose.x*0.01)*2*WINDK;
    }
    /* live (un-keyed) slider tweaks */
    if(livePose && ch.id===selectedCharId) Object.assign(pose, livePose);
    /* onion ghosts */
    if(opts.onion!==false && project.onion && !project.exporting){
      for(const dt of [-0.12, 0.12]){
        const gp=evalPose(ch, clamp(t+dt,0,project.duration));
        ctx.save(); ctx.globalAlpha=0.13;
        DRAW[ch.rig](ctx,ch,gp,W,H,gy,clamp(t+dt,0,1e9));
        ctx.restore();
      }
    }
    DRAW[ch.rig](ctx,ch,pose,W,H,gy,t);
  }
  ctx.restore();

  drawWeather(ctx,W,H,t);

  /* scribble overlay */
  if(project.drawStrokes.length){
    ctx.save();
    ctx.strokeStyle='#ffd75c'; ctx.lineWidth=3; ctx.lineCap='round'; ctx.lineJoin='round';
    for(const s of project.drawStrokes){
      if(s.pts.length<2) continue;
      ctx.beginPath();
      ctx.moveTo(s.pts[0].x*W, s.pts[0].y*H);
      for(let i=1;i<s.pts.length;i++) ctx.lineTo(s.pts[i].x*W, s.pts[i].y*H);
      ctx.stroke();
    }
    ctx.restore();
  }

  /* filters */
  if(project.filter==='warm'||project.filter==='cool'){
    ctx.save();
    ctx.globalCompositeOperation='overlay';
    ctx.fillStyle= project.filter==='warm'? 'rgba(255,140,40,0.22)' : 'rgba(60,130,255,0.22)';
    ctx.fillRect(0,0,W,H);
    ctx.restore();
  } else if(project.filter==='mono'){
    ctx.save();
    ctx.globalCompositeOperation='saturation';
    ctx.fillStyle='hsl(0,0%,50%,1)';
    ctx.fillRect(0,0,W,H);
    ctx.restore();
  }
  if(project.vignette){
    const vg=ctx.createRadialGradient(W/2,H/2,Math.min(W,H)*0.42, W/2,H/2, Math.hypot(W,H)*0.62);
    vg.addColorStop(0,'rgba(0,0,0,0)');
    vg.addColorStop(1,'rgba(0,0,0,0.4)');
    ctx.fillStyle=vg; ctx.fillRect(0,0,W,H);
  }
  if(project.grain){
    ctx.save();
    for(let i=0;i<160;i++){
      const gx=hash(i*3.7+Math.floor(t*24)*13.1)*W, gyy=hash(i*7.9+Math.floor(t*24)*7.7)*H;
      ctx.fillStyle=`rgba(255,255,255,${0.04+hash(i)*0.05})`;
      ctx.fillRect(gx,gyy,1.6,1.6);
    }
    ctx.restore();
  }

  /* speech bubbles + subtitles */
  const dts=activeDialogues(t);
  for(const d of dts){
    if(!d.bubble) continue;
    const ch=charById(d.charId); if(!ch) continue;
    const pose=evalPose(ch,t);
    const bx=W/2+pose.x*(W/1200)+ (ch.rig==='human'? pose.head*0.2 : 0);
    const headTop = gy - (ch.rig==='human'? (RIG.thigh+RIG.shin+RIG.torso+RIG.headR*2.4)*pose.scale*(H*0.52/302)*1 : (ch.rig==='quad'? 120*pose.scale*(H*0.36/302) : 90*pose.scale*(H*0.34/302)));
    drawBubble(ctx, bx, Math.max(30, headTop), d.text, W);
  }
  if(dts.length){
    ctx.save();
    ctx.font=`${Math.round(H*0.042)}px -apple-system,Segoe UI,Roboto,sans-serif`;
    ctx.textAlign='center';
    const txt=dts.map(d=>`${(charById(d.charId)||{}).name||'?'}: ${d.text}`).join('   ·   ');
    const y=H-(letterbox? H*0.14 : H*0.05);
    ctx.fillStyle='rgba(0,0,0,0.55)';
    const tw=ctx.measureText(txt).width;
    ctx.beginPath(); ctx.roundRect(W/2-tw/2-12, y-H*0.05, tw+24, H*0.066, 8); ctx.fill();
    ctx.fillStyle='#fff';
    ctx.fillText(txt, W/2, y);
    ctx.restore();
  }
  if(letterbox){
    const bh=H*0.11;
    ctx.fillStyle='#000';
    ctx.fillRect(0,0,W,bh); ctx.fillRect(0,H-bh,W,bh);
  }
}
/* speech bubble with wrapped text */
function drawBubble(ctx, cx, cy, text, W){
  ctx.save();
  const fs=15;
  ctx.font=`${fs}px -apple-system,Segoe UI,Roboto,sans-serif`;
  const maxW=Math.min(300, W*0.5);
  const words=text.split(/\s+/);
  const lines=[]; let cur='';
  for(const w of words){
    const test=cur? cur+' '+w : w;
    if(ctx.measureText(test).width>maxW && cur){ lines.push(cur); cur=w; }
    else cur=test;
  }
  if(cur) lines.push(cur);
  const tw=Math.max(...lines.map(l=>ctx.measureText(l).width));
  const bw=tw+24, bh=lines.length*(fs+5)+14;
  const x0=clamp(cx-bw/2, 6, W-bw-6), y0=Math.max(6, cy-bh-26);
  ctx.fillStyle='#ffffffee';
  ctx.strokeStyle='#2a3040'; ctx.lineWidth=1.6;
  ctx.beginPath(); ctx.roundRect(x0, y0, bw, bh, 12); ctx.fill(); ctx.stroke();
  /* tail */
  const tx=clamp(cx, x0+18, x0+bw-18);
  ctx.beginPath();
  ctx.moveTo(tx-8, y0+bh-1); ctx.lineTo(tx, y0+bh+13); ctx.lineTo(tx+8, y0+bh-1);
  ctx.closePath();
  ctx.fillStyle='#ffffffee'; ctx.fill(); ctx.stroke();
  ctx.fillStyle='#1a1e28'; ctx.textAlign='left'; ctx.textBaseline='top';
  lines.forEach((l,i)=>ctx.fillText(l, x0+12, y0+8+i*(fs+5)));
  ctx.restore();
}
function activeDialogues(t){
  return project.dialogues.filter(d=>t>=d.t0 && t<=d.t1);
}
function activeDialogueFor(charId, t){
  return project.dialogues.find(d=>d.charId===charId && t>=d.t0 && t<=d.t1);
}
/* deterministic pseudo lip-sync from the text itself */
function dialogueEnv(d, t){
  const cps=13;
  const idx=Math.floor((t-d.t0)*cps);
  const chch=d.text[idx%d.text.length]||' ';
  if(chch===' ') return 0.04;
  const base=0.28+0.5*Math.abs(Math.sin(idx*2.7+d.t0));
  const vowel='aeiouAEIOU'.includes(chch)? 1.15 : 0.8;
  return clamp(base*vowel,0,1);
}

/* ---------------- playback loop ---------------- */
let livePose = null;          // transient pose when auto-key is off
let lastNow = performance.now();
function tick(now){
  const dt = Math.min(0.05,(now-lastNow)/1000); lastNow=now;
  if(project.playing && !project.exporting){
    project.t += dt*project.speed;
    if(project.t>=project.duration){
      if(project.loop){ project.t-=project.duration; restartAudio(); }
      else { project.t=project.duration; pause(); }
    }
  }
  renderPreview();
  drawTimeline();
  updateTimeLabel();
  try{ if(window._teDraw) window._teDraw(); }catch(e){}
  requestAnimationFrame(tick);
}
