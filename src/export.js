'use strict';
/* =====================================================================
   Stick Studio — export: real-time canvas recording (WebM/MP4) in
   horizontal 16:9 or vertical 9:16, with optional mixed audio, plus
   PNG snapshots.
===================================================================== */
const EXP_MIMES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];
function pickMime(){
  if(typeof MediaRecorder==='undefined') return null;
  for(const m of EXP_MIMES) if(MediaRecorder.isTypeSupported(m)) return m;
  return null;
}
function pickExt(mime){ return mime && mime.includes('mp4') ? 'mp4' : 'webm'; }

async function doExport(opts){
  const { w, h, withAudio, fps } = opts;
  const mime = pickMime();
  if(!mime) throw new Error('MediaRecorder is not supported in this browser');

  const canvas = document.createElement('canvas');
  canvas.width=w; canvas.height=h;
  const ctx = canvas.getContext('2d');
  const vStream = canvas.captureStream(fps||30);
  const tracks = [...vStream.getVideoTracks()];

  let exCtx=null, dest=null, sources=[];
  if(withAudio && (project.audios.length || project.sfx.length)){
    exCtx = new (window.AudioContext||window.webkitAudioContext)();
    dest = exCtx.createMediaStreamDestination();
    sources = spawnAudioSources(exCtx, dest, 0); /* honors volume/offset/trim/rate */
    scheduleSfx(exCtx, dest, 0, 1);
    tracks.push(...dest.stream.getAudioTracks());
  }
  const mixed = new MediaStream(tracks);
  const rec = new MediaRecorder(mixed, {
    mimeType: mime,
    videoBitsPerSecond: h>=1080 ? 10_000_000 : 6_000_000,
    audioBitsPerSecond: 160_000,
  });
  const chunks=[];
  rec.ondataavailable = e => { if(e.data.size) chunks.push(e.data); };
  const stopped = new Promise(res => rec.onstop = res);

  rec.start(200);
  if(exCtx){ await exCtx.resume(); sources.forEach(s=>s.start(0,0)); }

  const dur = project.duration;
  const t0 = performance.now();
  const blinkSave = chars.map(c=>({c, nb:c._nextBlink, bu:c._blinkUntil}));
  chars.forEach((c,i)=>{ c._nextBlink=1+Math.random()*2.5; c._blinkUntil=0; });

  await new Promise(res=>{
    (function frame(now){
      const t=(now-t0)/1000;
      if(t>=dur){ renderFrame(ctx,w,h,dur-0.001,{onion:false}); res(); return; }
      renderFrame(ctx,w,h,t,{onion:false});
      $('expBar').style.width=(t/dur*100).toFixed(1)+'%';
      $('expPct').textContent=Math.round(t/dur*100)+'% — recording…';
      requestAnimationFrame(frame);
    })(t0);
  });

  rec.stop();
  await stopped;
  sources.forEach(s=>{try{s.stop()}catch(e){}});
  if(exCtx) exCtx.close();
  blinkSave.forEach(s=>{ s.c._nextBlink=s.nb; s.c._blinkUntil=s.bu; });

  const blob = new Blob(chunks, {type:mime.split(';')[0]});
  return { blob, ext:pickExt(mime), mime };
}

function downloadBlob(blob, filename){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob); a.download=filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href), 20000);
}

/* ---------------- GIF export (vendored gif.js) ---------------- */
let gifLibReady=null;
function loadGifLib(){
  if(gifLibReady) return gifLibReady;
  gifLibReady=new Promise((res,rej)=>{
    if(window.GIF) return res();
    const s=document.createElement('script');
    s.src='./vendor/gif/gif.js';
    s.onload=()=>res();
    s.onerror=()=>rej(new Error('gif.js failed to load (serve the app over http)'));
    document.head.appendChild(s);
  });
  return gifLibReady;
}
async function exportGif(){
  if(!project.duration){ throw new Error('Nothing to export'); }
  await loadGifLib();
  const dur=Math.min(project.duration, 12); /* GIFs get heavy — cap 12 s */
  const vert=project.aspect==='9:16';
  const w=vert?270:480, h=vert?480:270;
  const fps=12, delay=Math.round(1000/fps);
  const canvas=document.createElement('canvas');
  canvas.width=w; canvas.height=h;
  const ctx=canvas.getContext('2d');
  const gif=new GIF({workers:2, quality:10, width:w, height:h, workerScript:'./vendor/gif/gif.worker.js'});
  const wasExporting=project.exporting;
  project.exporting=true;
  $('expProgWrap').classList.remove('hidden');
  $('expPct').classList.remove('hidden');
  try{
    const total=Math.max(1, Math.round(dur*fps));
    for(let f=0; f<total; f++){
      renderFrame(ctx,w,h,f/fps);
      gif.addFrame(ctx, {copy:true, delay});
      if(f%5===0 || f===total-1){
        $('expBar').style.width=(f/total*55).toFixed(1)+'%';
        $('expPct').textContent=`Rendering frames ${Math.round(f/total*100)}%`;
        await new Promise(r=>setTimeout(r));
      }
    }
    $('expPct').textContent='Encoding GIF…';
    const blob=await new Promise((res,rej)=>{
      gif.on('progress', p=>{ $('expBar').style.width=(55+p*45).toFixed(1)+'%'; $('expPct').textContent=`Encoding ${Math.round(p*100)}%`; });
      gif.on('finished', b=>res(b));
      gif.on('abort', ()=>rej(new Error('aborted')));
      try{ gif.render(); }catch(e){ rej(e); }
    });
    downloadBlob(blob, `stick-studio-${Date.now()}.gif`);
    return blob.size;
  } finally {
    project.exporting=wasExporting;
    $('expBar').style.width='0%';
    $('expPct').classList.add('hidden');
    $('expProgWrap').classList.add('hidden');
  }
}
