# 🎨 Stick Studio — stickman animator

A 100% client-side stick-figure animation studio in **one `index.html`** (MediaPipe + gif.js vendored locally, no build step, no API keys). Serve the folder over http and open it.

```bash
python3 server.py        # http://localhost:3000
# or: npx serve .
```

Deploy anywhere static (Vercel: `vercel deploy --prod`, or drag-drop at vercel.com/new — include `index.html` + `vendor/`).

---

## What's in the box (v4)

### Characters — 21 kinds
- **Humans**: 🧍 stickman (classic), 👩 girl, 👦 boy, 👶 baby, 👴 grandpa (with cane), 🤖 robot (square head + antenna), 👽 alien (antennae, dark eyes)
- **Quadrupeds**: 🐱 cat, 🐶 dog, 🐦 bird (flying, flapping wings), 🐴 horse, 🐮 cow (spots + horns)
- **Rigs/props**: 🚗 car, 🏠 house, 🛏 bed, 🪑 chair, 🪵 table, 🍳 stove (steaming pot), 🌳 tree, ⚽ ball, 📺 TV (animated screen)
- **Profession outfits**: doctor / chef / police / teacher (+ skin tones, 15 hairstyles incl. afro/mohawk/braids/wavy/undercut/buzz, skirts, outline weight, body size)
- **Face direction** slider: front / side profile (ears + nose, one eye) / back view (ears only, no face) — walking presets use it automatically

### Animation
- Keyframe **every** parameter (26 human sliders incl. gaze `lookX`, red-eye `eyeRed`, teeth, held prop) with auto-key, diamonds timeline, copy/paste/mirror, undo/redo, onion skin
- **Curve editor** — per-parameter graph, drag keys, smooth/linear/bounce/elastic easing, copy/paste a ±1 s region
- **~50 motion presets** with realistic detail: eat (hand→mouth, chewing, teeth), drink (cup lifts, head tilts, gulps), smoke (cigarette to lips, puffs), phone (held in hand), cook (spatula + stir/flip), dance, walk, run, jump, wave, floss, twirl, dig, groom…
- **v5 life presets**: 😴 **Sleep** (lies down on the bed, Zzz, snores), 🎧 **Listen to music** (earphones wired from the phone in hand, head-bobs, sings along), 🎵 **Hum & groove** (closed-mouth humming posture with body sway), 📺 **Watch TV** (sits on the chair, remote in hand, looks at the TV), 📖 **Story narrator** (sits on the chair, gestures while talking), 🚶🔙 **Walk away** (back view), 🚶➡ **Walk past** (side profile)
- Sitting/lying presets auto-snap to nearby furniture — align hips to the chair seat / bed mattress and face the TV
- **Pair scenes**: greet / look / talk / follow / wake — and **🏀 Throw ball** (thrower arc + catch) / **🛤 Draw walking path** (draw a curve on stage, character walks it)

### Story & camera
- **Scene cuts / shots** — e.g. 0–2.5 s park → 2.5 s+ desert, per-shot weather
- **Keyframable camera** — zoom / pan X / pan Y / shake (amplitude) / letterbox, plus follow-character
- **Time-of-day** slider (day ↔ dusk ↔ night), warm/cool/mono filters, vignette, film grain
- **Director**: plain-language staging ("Mia eats and drinks in the desert. Then they talk.") + **📜 Script mode** — paste a script, `NAME: line` becomes timed dialogue with bubble + TTS, `[cut to park]` becomes a shot, action lines are staged too

### Speech & sound
- **💬 Talk tab** — dialogue lines with per-line character, voice, optional 🗨 bubble; subtitles baked into the canvas; mouth lip-syncs from the text
- **TTS preview** (browser speech synthesis) — ⚠️ browser TTS can't be captured into recorded video; for a voiced export, upload recorded audio per character in the Audio tab
- **Procedural SFX (16)**: whoosh, pop, footstep, applause, knock, chirp, boom, ding + **v5: 🎵 Hum (melodic vibrato), 😴 Snore, 🤫 Whistle, ⏱ Tick, 📸 Shutter, 🪀 Boing, 🚨 Siren, 🎶 Jingle** — one click at the playhead, volume per marker, scheduled into exports too
- Uploaded audio per character: sensitivity, volume, offset, trim, rate — waveform + lip-sync

### Motion capture
- **Body mocap from video** (MediaPipe Pose, multi-person wizard: pick count, gender, who speaks)
- **😐 Face mocap from webcam** — 12 s capture clones blink / smile / brows / jaw onto the selected character
- Pointer rig for manual posing

### Scene & props library
23 backgrounds — studio, park, street, city, night, beach, stage, room, bedroom, winter, autumn, mountains, river, plains, desert, space + **v5: ☕ Café (lamps, counter, menu board), 🏫 Classroom (blackboard, desks, clock), 📚 Library (book shelves, ladder), 💼 Office (cubicles, monitors), 🌆 Rooftop (skyline, water tower, day/night), 🌷 Garden (roses, butterflies)** — plus custom image, weather (rain/thunder/snow/wind/leaves), props library, and **✏️ scribble overlay** baked into exports.

### Save / load
- 💾 **Save** → `.json` project file (audio optionally embedded as WAV)
- 📂 **Load** project files · **3 browser slots** · **autosave** every 30 s + restore on reopen

### Export
- **MP4/WebM** (H.264 if the browser allows, else VP9/VP8) at 720p/1080p, **30 or 60 fps**, horizontal 16:9 or vertical 9:16, with audio
- **🎞 GIF export** (up to 12 s) · 📸 PNG snapshot · **⬇️ .srt subtitles** from the Talk tab

---

## Project layout

```
index.html          ← the whole app (concatenated from src/)
server.py           ← tiny static server (correct MIME for .mjs/.wasm/.task)
src/
  head.html  app.js  audio.js  mocap.js  export.js  ui.js  save.js  tail.html
vendor/mediapipe/   ← vision bundle + wasm + pose & face landmarker models
vendor/gif/         ← gif.js + worker
test/smoke.js       ← node smoke test (no browser): run `node test/smoke.js`
test/shot-*.png     ← browser verification screenshots
```

Rebuild after editing `src/`:

```bash
cat src/head.html src/app.js src/audio.js src/mocap.js src/export.js src/ui.js src/save.js src/tail.html > index.html
```

Smoke test: `node test/smoke.js` → `ALL CORE TESTS PASSED` (20 kinds, shot cuts, camera tracks, dialogue model, save/load round-trip, SFX synthesis, presets, 3000-s timeline, undo/redo).

## Notes & caveats
- TTS voice-over is preview-only (browser limitation) — record it and upload as audio for exports.
- Face mocap needs the page served over `http://`/`https://` (webcam permission); falls back to CDN if `vendor/` files are missing.
- GIF export caps at 12 s to keep file sizes sane; video export caps at 50 minutes.
