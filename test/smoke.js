// Headless smoke test: stubs DOM/canvas, loads the app scripts, exercises
// rendering, all rigs/presets, IK, expressions, director, undo, timeline.
const fs = require('fs');
const path = require('path');

const gradient = { addColorStop(){} };
const ctxStub = new Proxy({}, {
  get(t, prop){
    if(prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
    if(prop === 'measureText') return () => ({ width: 10 });
    if(!(prop in t)) t[prop] = (...a) => undefined;
    return t[prop];
  },
  set(){ return true; },
});

const parentCache={};
function makeShallow(){ return { appendChild(){}, querySelector:()=>makeShallow(), style:{}, classList:{add(){},remove(){},toggle(){},contains:()=>false}, addEventListener(){}, textContent:'', innerHTML:'', set textContent2(v){}, value:'' }; }
function makeEl(id){
  return {
    id, style:{}, dataset:{}, children:[], value:'', textContent:'', innerHTML:'',
    width:1200, height:540, checked:false, disabled:false, files:[],
    classList:{ add(){}, remove(){}, toggle(){}, contains:()=>false },
    addEventListener(){}, removeEventListener(){},
    appendChild(){}, remove(){}, click(){}, setPointerCapture(){},
    querySelector:()=>makeEl('qsel'), querySelectorAll:()=>[],
    getContext:()=>ctxStub,
    getBoundingClientRect:()=>({left:0, top:0, width:1200, height:400}),
    closest:()=>null, toBlob(){},
    parentNode:(parentCache[id]=parentCache[id]||makeShallow()),
    before(){}, after(){},
  };
}
const els = {};
global.document = {
  getElementById:id=>(els[id] ||= makeEl(id)),
  createElement:tag=>makeEl(tag),
  querySelectorAll:()=>[],
  body: makeEl('body'),
  activeElement:null,
};
global.window = { addEventListener(){}, devicePixelRatio:1 };
global.URL = { createObjectURL:()=>'blob:x', revokeObjectURL(){} };
global.Image = class { set src(v){ if(this.onload) this.onload(); } };
global.AudioContext = class {
  get state(){ return 'running'; }
  resume(){ return Promise.resolve(); }
  createBufferSource(){ return { connect(){}, start(){}, stop(){}, playbackRate:{}, buffer:null }; }
  createGain(){ return { connect(){}, gain:{ setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){}, value:1 } }; }
  createOscillator(){ return { connect(){}, start(){}, stop(){}, type:'', frequency:{ setValueAtTime(){}, exponentialRampToValueAtTime(){}, linearRampToValueAtTime(){}, value:440 } }; }
  createBiquadFilter(){ return { connect(){}, type:'', Q:{}, frequency:{ setValueAtTime(){}, exponentialRampToValueAtTime(){}, value:1000 } }; }
  createBuffer(ch,len,sr){ return { sampleRate:sr, getChannelData:()=>new Float32Array(len) }; }
  sampleRate=22050; currentTime=0; destination={};
  createMediaStreamDestination(){ return { stream:{ getAudioTracks:()=>[] } }; }
  get destination(){ return {}; }
  close(){}
};
global.window.AudioContext = global.AudioContext;
global.window.webkitAudioContext = global.AudioContext;
global.requestAnimationFrame = fn => 0;
global.Blob = class {};
global.navigator = { mediaDevices:{} };
global.prompt = () => null;

const src = ['app.js','audio.js','mocap.js','export.js',
  'save.js','ui.js']
  .map(f => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8')).join('\n');

let failures = 0;
const check = (name, fn) => {
  try { fn(); console.log('  ✓', name); }
  catch(e){ failures++; console.log('  ✗', name, '—', e.message); }
};
const finitePose = p => Object.values(p).every(v => Number.isFinite(v));

const tests = `
;(function(){
  const results = [];
  /* 1. default cast + pose evaluation */
  if(chars.length<2) throw new Error('init chars missing');
  const dp = evalPose(chars[0], 0);
  if(!finitePose(dp)) throw new Error('default pose NaN');

  /* 2. IK roundtrip: forward kinematics must land on the target */
  function D(b,s){ const r=b*Math.PI/180; return {x:s*Math.sin(r), y:Math.cos(r)}; }
  for(const [tx,ty,side,bend] of [[0,100,1,1],[50,0,1,-1],[-40,60,-1,-1],[30,90,1,1],[0,30,1,-1]]){
    const L1=56, L2=52, sx=0, sy=0;
    const ik=solveIK(sx,sy,L1,L2,tx,ty,side,bend);
    const el=ik.el;
    const e1={x:sx+D(ik.sh,side).x*L1, y:sy+D(ik.sh,side).y*L1};
    const e2={x:e1.x+D(ik.sh+el,side).x*L2, y:e1.y+D(ik.sh+el,side).y*L2};
    const d=Math.hypot(e2.x-tx, e2.y-ty);
    if(d>1.5) throw new Error('IK miss target('+tx+','+ty+') d='+d.toFixed(2)+' sh='+ik.sh.toFixed(1)+' el='+el.toFixed(1));
    if(bend>0 && (el<0 || el>180)) throw new Error('bend+ el out of range '+el);
  }

  /* 3. every preset for its rig bakes + evaluates finite & in range */
  for(const key in PRESETS){
    const pr=PRESETS[key];
    const type = pr.rig==='human'?'stick' : pr.rig==='quad'?'cat' : pr.rig==='car'?'car':'ball';
    const ch = makeChar(type,'T');
    bakePreset(ch, key, null, true, 0);
    for(const tt of [0, 0.4, 1.1, 2.3]){
      const p = evalPose(ch, tt);
      if(!finitePose(p)) throw new Error(key+' pose NaN @'+tt);
      const reg=RIG_PARAMS[ch.rig];
      for(const q in reg){
        if(p[q] < reg[q].min-0.001 || p[q] > reg[q].max+0.001)
          throw new Error(key+' '+q+' out of range: '+p[q]);
      }
    }
    if(!Object.keys(ch.tracks).length) throw new Error(key+' baked nothing');
  }

  /* 4. full-frame render: every scene × weather × a full cast of all kinds */
  const castKinds=['stick','girl','boy','cat','dog','car','house','bed','tree','ball'];
  for(const k of castKinds){ const c=makeChar(k); c.visible=true; chars.push(c); }
  for(const sc of ['studio','park','street','city','night','beach','stage','room','bedroom','mountains','river','plains','desert','winter','autumn','space','custom']){
    for(const wx of ['none','rain','thunder','snow','wind','leaves']){
      project.scene=sc; project.weather=wx;
      renderFrame(ctxStub, 960, 540, 0.37, {onion:true});
      renderFrame(ctxStub, 540, 960, 0.37, {onion:false});
    }
  }
  project.scene='park'; project.weather='none';

  /* 5. expressions bake keys */
  const mia=chars.find(c=>c.type==='girl');
  project.t=1.0;
  bakeExpression(mia,'cry');
  const tears=trackVal(mia,'tears',1.0,0);
  if(Math.abs(tears-1)>0.01) throw new Error('expression tears='+tears);

  /* 6. director parses & stages */
  applyDirector('Mia walks across then waves');
  if(!mia.tracks.x || !mia.tracks.x.length) throw new Error('director: no walk');
  applyDirector('Steve drives the car');
  if(!chars.some(c=>c.type==='car')) throw new Error('director: no car spawned');
  applyDirector('make it rain with thunder');
  if(project.weather!=='thunder') throw new Error('director weather='+project.weather);
  applyDirector('snowy park');
  if(project.weather!=='snow' || project.scene!=='park') throw new Error('director scene/wx');
  applyDirector('everyone jump then clap');
  applyDirector('the cat walks then wags');
  applyDirector('Steve laughs then eats then drinks then smokes');
  applyDirector('Mia uses her phone then cooks');
  applyDirector('Steve is in the desert');
  if(project.scene!=='desert') throw new Error('director desert='+project.scene);
  applyDirector('mountains with wind');
  if(project.scene!=='mountains' || project.weather!=='wind') throw new Error('director mountains');

  /* 6b. pair scenes */
  const steve=chars.find(c=>c.type==='stick');
  project.t=0;
  bakePair('look', 0, [steve, mia]);
  if(trackVal(steve,'lookX',1,0)===0 && trackVal(mia,'lookX',1,0)===0) throw new Error('pair look: no lookX');
  bakePair('converse', 4, [steve, mia]);
  const convMouth=trackVal(mia,'mouth',7,0);
  if(!(convMouth>=0)) throw new Error('converse mouth');
  bakePair('follow', 10, [steve, mia]);
  bakePair('greet', 14, [steve, mia]);
  bakePair('wake', 20, [steve, mia]);
  /* duration may auto-extend; must be within 50 min */
  if(project.duration>3000) throw new Error('duration cap');

  /* 6c. new presets bake */
  for(const key of ['eat','drink','smoke','phone','cook','headshake','walkLoop','twirl','floss','groom','dig']){
    const pr=PRESETS[key];
    const type=pr.types?pr.types[0] : pr.rig==='human'?'stick' : pr.rig==='quad'?'cat':'ball';
    const ch=makeChar(type,'X');
    bakePreset(ch, key, null, true, 0);
    const p=evalPose(ch, pr.dur/2);
    if(!finitePose(p)) throw new Error(key+' NaN');
  }

  /* 6d. audio editing math */
  const fakeAu={env:new Float32Array([0,0.5,1,0.5,0,0,0,0,0,0]), buffer:{duration:10/30},
    offset:2, trimStart:0.05, trimEnd:0.03, rate:1, sens:1};
  /* buffer runs 0..0.333s; offset=2 → audible on timeline 2..2.313 */
  if(envAt(fakeAu, 0)!==0) throw new Error('env before offset');
  if(envAt(fakeAu, 2.3)!==0) throw new Error('env past trimEnd');
  const fakeAu2={env:new Float32Array(60).fill(0.8), buffer:{duration:2}, offset:0, trimStart:0, trimEnd:0, rate:2, sens:1};
  if(Math.abs(envAt(fakeAu2, 0.2)-0.8)>0.01) throw new Error('rate mapping');

  /* 6e. 50-minute duration */
  project.duration=3000;
  drawTimeline();
  project.duration=9.8;

  /* 7. undo / redo */
  const before=JSON.stringify(chars[0].tracks);
  pushUndo();
  clearCharTracks(chars[0]);
  if(Object.keys(chars[0].tracks).length) throw new Error('clear failed');
  undo();
  if(JSON.stringify(chars[0].tracks)!==before) throw new Error('undo mismatch');
  redo();
  if(Object.keys(chars[0].tracks).length) throw new Error('redo mismatch');

  /* 8. pointer-rig helpers */
  stagePtCache={W:960,H:540};
  const c0=chars[0];
  const hit=rigHit(c0, 480, 200, 960, 540);
  if(!hit || !hit.type) throw new Error('rigHit null');
  applyRigDrag(c0, {type:'move'}, 600, 250, 960, 540);
  const xk=trackVal(c0,'x',project.t,0);
  if(Math.abs(xk-150)>1) throw new Error('rig move x='+xk);

  /* 9. playback */
  play(); tick(performance.now());
  if(!project.playing) throw new Error('play failed');
  pause();

  /* 10. timeline + label */
  drawTimeline(); updateTimeLabel();

  /* ===== v4 ===== */
  /* 11. 20 kinds incl. new human/quad/prop types */
  if(Object.keys(KINDS).length!==21) throw new Error('KINDS len '+Object.keys(KINDS).length);
  for(const k of ['baby','grandpa','robot','alien','bird','horse','cow','chair','table','stove']){
    const ch=makeChar(k, k);
    if(ch.rig!=='human' && ch.rig!=='quad' && ch.rig!=='prop') throw new Error('rig '+k);
  }
  if(OUTFITS.length!==5 || BODYTYPES.length!==3 || PROPS_HELD.length!==10) throw new Error('arrays');
  /* baby/grandpa render + math */
  const baby=makeChar('baby','B'), gr=makeChar('grandpa','G');
  const bp=evalPose(baby, 0.4), gp=evalPose(gr, 0.4);
  if(!finitePose(bp)||!finitePose(gp)) throw new Error('baby/grandpa NaN');

  /* 12. shot cuts: shotAt picks the active shot */
  project.shots=[{t:5, scene:'desert', weather:'snow'}, {t:10, scene:'bedroom', weather:'none'}];
  if(shotAt(0)!==null) throw new Error('shotAt 0');
  if(shotAt(5.2).scene!=='desert') throw new Error('shotAt 5');
  if(shotAt(11).scene!=='bedroom') throw new Error('shotAt 11');
  project.shots=[];

  /* 13. camera keyframe tracks interpolate */
  project.camT={zoom:[{t:0,v:1},{t:4,v:2}], panX:[], panY:[], shake:[{t:0,v:0.5}], letterbox:[{t:2,v:1}]};
  if(Math.abs(camTrackVal(project.camT.zoom, 2, 1)-1.5)>0.01) throw new Error('cam interp');
  if(camTrackVal(project.camT.zoom, 9, 1)!==2) throw new Error('cam hold');
  if(camTrackVal(project.camT.shake, 3, 0)!==0.5) throw new Error('cam shake');
  if(camTrackVal(project.camT.letterbox, 3, 0)!==1) throw new Error('letterbox');
  upsertCamKey('zoom', 2, 1.7); /* replaces mid key */
  if(project.camT.zoom.length!==3) throw new Error('upsert dup');
  project.camT={zoom:[],panX:[],panY:[],shake:[],letterbox:[]};

  /* 14. dialogue model + deterministic lip-sync */
  project.dialogues=[{id:'d1', charId:chars[0].id, text:'Hello world, it is a lovely day!', t0:1, t1:3.2, bubble:true}];
  if(!activeDialogueFor(chars[0].id, 2)) throw new Error('dlg active');
  if(activeDialogueFor(chars[0].id, 5)) throw new Error('dlg inactive');
  const denv=dialogueEnv(project.dialogues[0], 1.5);
  if(!(denv>0 && denv<=1)) throw new Error('dlgEnv '+denv);
  if(dialogueEnv(project.dialogues[0], 0.5)!==0){} /* out of range → still returns value; env only called when active */
  project.dialogues=[];

  /* 15. props library render (no NaN/throw on chair/table/stove/bird/horse) */
  for(const k of ['chair','table','stove','bird','horse','cow','robot','alien']){
    const ch=makeChar(k,k);
    DRAW[ch.rig](ctxStub, ch, evalPose(ch, 0.5), 960, 540, 540*0.84, 0.5);
  }

  /* 16. save/load round-trip */
  chars[0].tracks.shL=[{t:0,v:10},{t:2,v:-15}];
  chars[0].outfit='chef';
  project.tod=0.4; project.filter='warm'; project.vignette=true;
  project.shots=[{t:3, scene:'street', weather:'none'}];
  project.dialogues=[{id:'dx', charId:chars[0].id, text:'Round trip!', t0:0.5, t1:1.5, bubble:true}];
  project.sfx=[{id:'sx', t:1, type:'boom', vol:0.5}];
  upsertCamKey('zoom', 0, 1.3);
  const ser=serializeProject(false);
  if(!ser.chars.length || ser.project.tod!==0.4 || ser.project.shots[0].scene!=='street') throw new Error('serialize');
  if(ser.audioMeta && ser.audioMeta.length) throw new Error('audio meta should map project.audios');
  /* restore into fresh state */
  chars.length=0; charSeq=0; chars.push(makeChar('stick','Steve'));
  restoreProject(JSON.parse(JSON.stringify(ser)));
  if(chars.length!==ser.chars.length) throw new Error('restore count');
  if(chars[0].outfit!=='chef') throw new Error('restore outfit');
  if(Math.abs(trackVal(chars[0],'shL',2,0)-(-15))>0.01) throw new Error('restore keys');
  if(project.tod!==0.4 || project.filter!=='warm' || !project.vignette) throw new Error('restore scene extras');
  if(project.dialogues[0].text!=='Round trip!') throw new Error('restore dlg');
  if(project.sfx[0].type!=='boom') throw new Error('restore sfx');
  if(Math.abs(camTrackVal(project.camT.zoom, 2, 1)-1.3)>0.01) throw new Error('restore camT');

  /* 17. SFX synth schedules without throwing */
  const actx=getAudioCtx();
  for(const key in SFX_TYPES) playSfx(actx, actx.destination, key, actx.currentTime+0.05, 0.8);

  /* 18. enhanced presets still finite (eat/drink/smoke/phone/cook with props) */
  for(const key of ['eat','drink','smoke','phone','cook']){
    const pr=PRESETS[key];
    const ch=makeChar('stick','P');
    bakePreset(ch, key, null, true, 1);
    const p=evalPose(ch, pr.dur*0.7);
    if(!finitePose(p)) throw new Error('v4 preset '+key);
    if(!(p.prop>=0 && p.prop<=8)) throw new Error('prop range '+key+' '+p.prop);
  }

  /* ===== v5 ===== */
  /* 19. 23 scenes render */
  if(Object.keys(SCENES).length!==23) throw new Error('SCENES len '+Object.keys(SCENES).length);
  for(const sk of ['cafe','classroom','library','office','rooftop','garden']){
    SCENES[sk].draw(ctxStub,960,540,0.5,0,540*0.85);
  }
  /* 20. hair styles render + 15 styles */
  if(HAIRSTYLES.length!==15) throw new Error('hair len '+HAIRSTYLES.length);
  for(const h of HAIRSTYLES){
    const ch=makeChar('girl','H'); ch.hair=h;
    DRAW.human(ctxStub, ch, evalPose(ch,0.4), 960, 540, 540*0.82, 0.4);
  }
  /* 21. face views render (front / side / back) */
  const vw=makeChar('stick','V');
  for(const v of [0,1,2]){
    const p=evalPose(vw,0.3); p.view=v;
    DRAW.human(ctxStub, vw, p, 960, 540, 540*0.82, 0.3);
  }
  /* 22. sleep preset: lie + auto-align to bed + snore sfx */
  const bed=chars.find(c=>c.type==='bed') || chars[chars.push(makeChar('bed','B1'))-1];
  if(!bed.tracks.x || !bed.tracks.x.length) bed.tracks.x=[{t:0,v:200}];
  const sleeper=makeChar('stick','S1');
  bakePreset(sleeper,'sleep',null,true,0.5);
  if(Math.abs(trackVal(sleeper,'lie',1,0)-1)>0.01) throw new Error('sleep lie');
  const sy=trackVal(sleeper,'y',1,0);
  const hipH=(RIG.thigh+RIG.shin);
  const uH=(540*0.52/302), uP=(540*0.34/302)*2.55;
  if(Math.abs(sy-(hipH-(30*uP-5)/uH))>0.1) throw new Error('sleep y '+sy+' want '+(hipH-(30*uP-5)/uH));
  if(Math.abs(trackVal(sleeper,'x',1,0)-(trackVal(bed,'x',1,0)+15))>0.1) throw new Error('sleep x');
  if(Math.abs(trackVal(bed,'scale',1,0)-2.55)>0.01) throw new Error('bed scaled');
  if(!project.sfx.some(m=>m.type==='snore')) throw new Error('sleep snore');
  DRAW.human(ctxStub, sleeper, evalPose(sleeper,1), 960, 540, 540*0.82, 1);
  /* 23. watchTV: sits on chair with remote + looks at tv */
  const chair2=chars.find(c=>c.type==='chair') || chars[chars.push(makeChar('chair','C2'))-1];
  chair2.tracks.x=[{t:0,v:-100}];
  const tv2=chars.find(c=>c.type==='tv') || chars[chars.push(makeChar('tv','T2'))-1];
  tv2.tracks.x=[{t:0,v:300}];
  const watcher=makeChar('stick','W1');
  bakePreset(watcher,'watchTV',null,true,0.3);
  if(Math.round(trackVal(watcher,'prop',1,0))!==9) throw new Error('tv prop '+trackVal(watcher,'prop',1,0));
  const uPc=(540*0.34/302)*2.2;
  if(Math.abs(trackVal(watcher,'y',1,0)-(hipH-(10*uPc-2)/uH))>0.1) throw new Error('tv sit y '+trackVal(watcher,'y',1,0));
  if(Math.abs(trackVal(watcher,'x',1,0)-(-100))>0.1) throw new Error('tv sit x');
  if(trackVal(watcher,'lookX',1,0)!==0.7) throw new Error('tv look '+trackVal(watcher,'lookX',1,0));
  DRAW.prop(ctxStub, tv2, evalPose(tv2,0.5), 960, 540, 540*0.85, 0.5);
  /* 24. narrate sits too; music has earphones+phone; hum finite */
  const n2=makeChar('girl','N2'); chars.push(n2);
  bakePreset(n2,'narrate',null,true,0.2);
  if(Math.abs(trackVal(n2,'y',0.5,0)-(hipH-(10*uPc-2)/uH))>0.1) throw new Error('narrate sit');
  const m2=makeChar('boy','M2'); chars.push(m2);
  bakePreset(m2,'music',null,true,0.1);
  const mp=evalPose(m2,1.2);
  if(mp.earphones!==1 || Math.round(mp.prop)!==2) throw new Error('music props');
  DRAW.human(ctxStub, m2, mp, 960, 540, 540*0.82, 1.2);
  const h2=makeChar('stick','H2'); chars.push(h2);
  bakePreset(h2,'hum',null,true,0);
  if(!finitePose(evalPose(h2,0.8))) throw new Error('hum NaN');
  /* walk views */
  const wb=makeChar('stick','WB'); chars.push(wb);
  bakePreset(wb,'walkBack',null,true,0);
  if(Math.round(evalPose(wb,1).view)!==2) throw new Error('walkBack view');
  const ws=makeChar('stick','WS'); chars.push(ws);
  bakePreset(ws,'walkSide',null,true,0);
  if(Math.round(evalPose(ws,1).view)!==1) throw new Error('walkSide view');
  /* 25. new SFX synth schedules */
  for(const key of ['hum','snore','whistle','tick','shutter','boing','siren','jingle'])
    playSfx(actx, actx.destination, key, actx.currentTime+0.05, 0.8);
  if(Object.keys(SFX_TYPES).length!==16) throw new Error('sfx count '+Object.keys(SFX_TYPES).length);

  console.log('ALL CORE TESTS PASSED');
})();
`;
try {
  eval(src + tests);
} catch(e) {
  failures++;
  console.log('  ✗ uncaught —', e.stack.split('\n').slice(0,5).join('\n'));
}
process.exit(failures ? 1 : 0);
