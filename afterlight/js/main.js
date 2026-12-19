// Afterlight — Piscine des Ormes. Entry point: loading, UI, input, game loop.
import * as THREE from '../vendor/three.module.min.js';
import { buildWorld } from './scene/world.js';
import { loadTextures, loadFonts } from './render/textures.js';
import { createWorld, sharedUniforms, probeTextures } from './render/world.js';
import { Pipeline, SunShadow } from './render/pipeline.js';
import { FX } from './render/fx.js';
import { skyUniforms, SKY } from './core/sky.js';
import { Player } from './game/player.js';
import { Audio, zoneOf } from './game/audio.js';

const params = new URLSearchParams(location.search);
const SHOT = params.has('shot');
const $ = (id) => document.getElementById(id);
const canvas = $('world');
const setProgress = (f, msg) => { $('progress').style.width = (f * 100).toFixed(1) + '%'; if (msg) $('loading').textContent = msg; };
const touchDevice = matchMedia('(pointer: coarse)').matches;

export const app = { THREE };
window.__app = app;

const STORE = 'afterlight.settings.v1';
const defaults = { ev: 0, sharp: 0.6, quality: touchDevice ? 0.67 : 0.8, aa: 1, lens: 1, body: 1, mblur: 1, torch: 0, gi: 1, shafts: 1, ssr: 1, ao: 1, sound: 1 };
let saved = {};
try { saved = JSON.parse(localStorage.getItem(STORE) || '{}'); } catch (e) { /* private mode */ }
const S = Object.assign({}, defaults, saved);
const persist = () => { try { localStorage.setItem(STORE, JSON.stringify(S)); } catch (e) { /* ignore */ } };

async function loadBake() {
  const bake = await (await fetch('assets/bake/bake.json')).json();
  // hosted builds ship the probe grid as base64 text (see tools/build_artifact.mjs)
  const probesBuf = self.AFTERLIGHT_HOSTED
    ? Uint8Array.from(atob(await (await fetch('assets/bake/probes.b64.txt')).text()), c => c.charCodeAt(0)).buffer
    : await (await fetch('assets/bake/probes.bin')).arrayBuffer();
  const lm = await new Promise((res, rej) => new THREE.TextureLoader().load('assets/bake/lightmap.png', res, undefined, rej));
  lm.flipY = false; lm.colorSpace = THREE.NoColorSpace; lm.generateMipmaps = false;
  lm.minFilter = lm.magFilter = THREE.LinearFilter; lm.needsUpdate = true;
  return { bake, probesBuf, lm };
}

async function init() {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: SHOT });
  renderer.autoClear = false;
  renderer.setPixelRatio(1);
  app.renderer = renderer;

  setProgress(0.02, 'Opening the pool hall');
  const audio = new Audio();
  app.audio = audio;
  await loadFonts('assets/fonts');
  let pTex = 0, pSfx = 0;
  const prog = () => setProgress(0.05 + pTex * 0.5 + pSfx * 0.15);
  const [texs, bk] = await Promise.all([
    loadTextures('assets/tex', f => { pTex = f; prog(); }),
    loadBake(),
    SHOT ? Promise.resolve() : audio.prefetch('assets/sfx', f => { pSfx = f; prog(); }),
  ]);
  setProgress(0.72, 'Laying the tiles');
  await new Promise(r => setTimeout(r, 0));
  const B = buildWorld();
  app.B = B;
  const probes = probeTextures(bk.probesBuf, bk.bake.probes.dims);
  const U = sharedUniforms(bk.bake, probes, bk.lm, texs.noise, skyUniforms(THREE));
  app.U = U;
  if (params.get('wdbg')) U.uDbg.value = +params.get('wdbg');
  const world = createWorld(B, texs, U);
  const scene = new THREE.Scene();
  scene.add(world.group);
  scene.matrixWorldAutoUpdate = false;
  world.group.updateMatrixWorld(true);
  app.scene = scene; app.world = world;
  setProgress(0.86, 'Letting the light in');
  await new Promise(r => setTimeout(r, 0));

  const shadow = new SunShadow(renderer, U, params.get('shadow') ? +params.get('shadow') : 4096);
  const box = new THREE.Box3();
  for (const m of world.meshes) box.union(m.geometry.boundingBox);
  shadow.fit(box, new THREE.Vector3(...SKY.sunDir));
  shadow.render(scene, world.meshes);
  app.shadow = shadow;

  const pipe = new Pipeline(renderer, U);
  app.pipe = pipe;
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const fx = new FX(B, U, rnd);
  pipe.fx = fx; app.fx = fx;
  if (params.get('dbg')) { pipe.mComp.uniforms.uDebug.value = +params.get('dbg'); pipe.mSSR.uniforms.uDebug.value = +params.get('dbg'); }

  const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 400);
  camera.rotation.order = 'YXZ';
  app.camera = camera;
  const player = new Player(B, camera);
  app.player = player;

  // ------------------------------------------------------------ settings
  const applySettings = () => {
    const P = pipe.settings;
    P.ev = S.ev; P.sharp = S.sharp; P.taa = S.aa; P.lens = S.lens; P.motionBlur = S.mblur; P.shafts = S.shafts; P.ssr = S.ssr; P.ao = S.ao;
    player.settings.body = S.body;
    U.uGI.value = S.gi;
    audio.setEnabled(!!S.sound);
    if (P.scale !== S.quality) { P.scale = S.quality; resize(); }
  };
  for (const k of ['lens', 'shafts', 'ao', 'ssr', 'taa', 'motionBlur', 'grain', 'ev', 'bloom', 'sharp']) if (params.has(k)) pipe.settings[k] = +params.get(k);

  const resize = () => {
    const w = params.get('w') ? +params.get('w') : window.innerWidth, h = params.get('h') ? +params.get('h') : window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const sc = SHOT ? 1 : pipe.settings.scale * dpr;
    renderer.setSize(Math.round(w * sc), Math.round(h * sc), false);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    pipe.setSize(Math.round(w * sc), Math.round(h * sc));
    camera.aspect = w / h; camera.updateProjectionMatrix();
    pipe.resetHistory = true;
  };
  window.addEventListener('resize', resize);
  if (SHOT) { for (const k of ['lens', 'shafts', 'ao', 'ssr', 'taa', 'motionBlur', 'grain', 'ev', 'bloom', 'sharp']) if (params.has(k)) pipe.settings[k] = +params.get(k); resize(); }
  else applySettings();
  resize();

  // ------------------------------------------------------------ start points
  const spawnAt = (key) => {
    const s = B.spawns[key] || B.spawns[''];
    player.spawn(s);
    pipe.resetHistory = true; pipe.resetExpo = true;
  };
  const sel = $('start');
  for (const [k, s] of Object.entries(B.spawns)) { const o = document.createElement('option'); o.value = k; o.textContent = s.name; sel.appendChild(o); }
  spawnAt(params.get('spawn') || '');
  if (params.get('cam')) {
    const c = params.get('cam').split(',').map(Number);
    player.pos.set(c[0], c[1] - 1.6, c[2]); player.smoothY = player.pos.y; player.yaw = c[3] || 0; player.pitch = c[4] || 0;
  }
  player.updateCamera(0, 0);

  // ------------------------------------------------------------ state machine: loading -> intro -> play <-> pause
  let state = 'intro';
  const show = (id, on) => { $(id).hidden = !on; };
  const setState = (s) => {
    state = s;
    show('intro', s === 'intro'); show('pause', s === 'pause');
    show('touch', s === 'play' && touchDevice); show('crosshair', s === 'play' && !touchDevice);
    show('credits-link', s === 'intro' || s === 'pause');
    if (s !== 'play') { player.input.f = player.input.s = 0; player.input.run = false; }
  };
  setProgress(1, 'Ready');
  $('loader').hidden = true;
  setState(SHOT ? 'shot' : 'intro');

  // pointer lock may be refused (embedded frames): mouse drag still looks around
  const lockPlain = () => { try { const q = canvas.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch (e) { /* refused */ } };
  const lock = () => { if (!touchDevice && canvas.requestPointerLock) { try { const p = canvas.requestPointerLock({ unadjustedMovement: true }); if (p && p.catch) p.catch(lockPlain); } catch (e) { lockPlain(); } } };
  // keep the walker's place across a reload of the hosted page
  const hot = self.claude?.hot; let resumeAt = null;
  try {
    hot?.ready?.((d) => { if (d && Array.isArray(d.pos)) { resumeAt = d; if (B.spawns[d.spawn] !== undefined) sel.value = d.spawn; } });
    hot?.snapshot?.(() => ({ spawn: sel.value, pos: [player.pos.x, player.pos.y, player.pos.z], yaw: player.yaw, pitch: player.pitch }));
  } catch (e) { /* not hosted */ }
  $('explore').addEventListener('click', async () => {
    spawnAt(sel.value);
    if (resumeAt) { const [x, y, z] = resumeAt.pos; player.pos.set(x, y, z); player.smoothY = y; player.yaw = +resumeAt.yaw || 0; player.pitch = +resumeAt.pitch || 0; resumeAt = null; }
    setState('play'); lock();
    try { await audio.start(B); applySettings(); } catch (e) { console.warn('audio', e); }
  });
  $('resume').addEventListener('click', () => { setState('play'); lock(); audio.ctx?.resume(); });
  $('restart').addEventListener('click', () => setState('intro'));
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && state === 'play' && !touchDevice) setState('pause'); });
  canvas.addEventListener('click', () => { if (state === 'play' && !document.pointerLockElement) lock(); });

  // settings panel bindings
  const bindRange = (id, key, fmt) => { const el = $(id), out = $(id + 'Out'); el.value = S[key]; const upd = () => { S[key] = +el.value; out.textContent = fmt(S[key]); applySettings(); persist(); }; el.addEventListener('input', upd); out.textContent = fmt(S[key]); };
  bindRange('ev', 'ev', v => (v > 0 ? '+' : '') + v.toFixed(1) + ' EV');
  bindRange('sharp', 'sharp', v => Math.round(v * 100) + '%');
  const bindSel = (id, key) => { const el = $(id); el.value = String(S[key]); el.addEventListener('change', () => { S[key] = +el.value; applySettings(); persist(); }); };
  bindSel('quality', 'quality'); bindSel('aa', 'aa');
  const toggles = { lens: 'lens', body: 'body', mblur: 'mblur', torch: 'torch', gi: 'gi', shafts: 'shafts', ssr: 'ssr', ao: 'ao', sound: 'sound' };
  const syncToggles = () => { for (const [id, key] of Object.entries(toggles)) $(id).checked = !!S[key]; };
  for (const [id, key] of Object.entries(toggles)) $(id).addEventListener('change', (e) => { S[key] = e.target.checked ? 1 : 0; if (key === 'torch') audio.torch(!!S.torch); applySettings(); persist(); });
  syncToggles();
  let wantStill = false, stillURL = null, stillBlob = null, stillName = '';
  $('still').addEventListener('click', () => { wantStill = true; });
  // saving a file: a plain download link locally; inside a Claude artifact the
  // frame may not download, so go through its downloads capability if granted
  let saver = self.AFTERLIGHT_HOSTED ? null : (blob, name) => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return Promise.resolve();
  };
  if (self.AFTERLIGHT_HOSTED && self.claude && typeof self.claude.use === 'function') {
    self.claude.use('downloads').then((dl) => {
      if (!dl) return;
      saver = (blob, name) => dl.save({ filename: name, data: blob });
      if (stillBlob) $('stilldl').hidden = false;
    }).catch(() => {});
  }
  $('stilldl').addEventListener('click', () => {
    if (!saver || !stillBlob) return;
    $('stillmsg').textContent = '';
    saver(stillBlob, stillName).then(() => { $('stillmsg').textContent = 'Saved.'; }, (e) => {
      const code = e && e.code;
      if (code === 'declined') { $('stillmsg').textContent = ''; return; }
      if (code === 'rate_limited') { $('stillmsg').textContent = 'Busy, try again in a moment.'; return; }
      $('stilldl').hidden = true;
      $('stillmsg').textContent = code === 'host_unavailable' ? 'This app cannot save files; open the page in a browser to save.' : 'Saving is not available here. Right-click or long-press the image to save it.';
    });
  });
  const closeOverlay = (id) => { $(id).hidden = true; };
  $('stillclose').addEventListener('click', () => closeOverlay('stillview'));
  $('creditsclose').addEventListener('click', () => closeOverlay('credits'));
  const showStill = (blob) => {
    if (!blob) return;
    if (stillURL) URL.revokeObjectURL(stillURL);
    stillURL = URL.createObjectURL(blob);
    stillBlob = blob; stillName = `piscine-des-ormes-${new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')}.png`;
    $('stillimg').src = stillURL;
    $('stilldl').hidden = !saver;
    $('stillmsg').textContent = saver ? '' : 'Right-click or long-press the image to save it.';
    $('stillview').hidden = false;
  };
  // credits: CREDITS.md rendered in place (tables, headings, links)
  const esc = (t) => t.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const inline = (t) => esc(t).replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, (m, a, u) => `<a href="${u}" target="_blank" rel="noopener">${a}</a>`).replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>');
  const mdToHtml = (md) => {
    const out = []; let rows = null;
    const flush = () => { if (rows) { const [h, ...b] = rows; out.push('<div class="scroll"><table><thead><tr>' + h.map(c => `<th>${inline(c)}</th>`).join('') + '</tr></thead><tbody>' + b.map(r => '<tr>' + r.map(c => `<td>${inline(c)}</td>`).join('') + '</tr>').join('') + '</tbody></table></div>'); rows = null; } };
    for (const line of md.split(/\r?\n/)) {
      if (/^\s*\|/.test(line)) { const cells = line.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim()); if (cells.every(c => /^:?-{2,}:?$/.test(c))) continue; (rows = rows || []).push(cells); continue; }
      flush();
      const h = line.match(/^(#{1,4})\s+(.*)$/);
      if (h) out.push(h[1].length === 1 ? '' : `<h3>${inline(h[2])}</h3>`);
      else if (line.trim()) out.push(`<p>${inline(line.replace(/^[-*]\s+/, ''))}</p>`);
    }
    flush();
    return out.join('');
  };
  $('credits-link').addEventListener('click', async (e) => {
    e.preventDefault();
    const body = $('creditsbody');
    if (!body.childElementCount) {
      try { body.innerHTML = mdToHtml(await (await fetch('CREDITS.md')).text()); } catch (err) { body.textContent = 'Credits could not be loaded.'; }
    }
    $('credits').hidden = false;
  });

  // ------------------------------------------------------------ input
  const keys = new Set();
  const updMove = () => {
    const I = player.input;
    I.f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    I.s = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    I.run = keys.has('ShiftLeft') || keys.has('ShiftRight');
    I.crouch = keys.has('KeyC') || keys.has('ControlLeft');
  };
  const toggleTorch = () => { S.torch = S.torch ? 0 : 1; audio.torch(!!S.torch); syncToggles(); persist(); };
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape') { for (const id of ['stillview', 'credits']) if (!$(id).hidden) { closeOverlay(id); return; } }
    if (state !== 'play') return;
    if (e.code === 'KeyF' && e.shiftKey) { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.(); return; }
    keys.add(e.code); updMove();
    if (e.repeat) return;
    if (e.code === 'Space') { player.input.jump = true; e.preventDefault(); }
    if (e.code === 'KeyE') player.input.use = true;
    if (e.code === 'KeyF') toggleTorch();
    if (e.code === 'KeyG') { S.gi = S.gi ? 0 : 1; syncToggles(); applySettings(); persist(); }
    if (e.code === 'Escape' && (touchDevice || document.pointerLockElement !== canvas)) setState('pause');
  });
  window.addEventListener('keyup', (e) => { keys.delete(e.code); updMove(); });
  window.addEventListener('blur', () => { keys.clear(); updMove(); });
  document.addEventListener('mousemove', (e) => {
    if (state !== 'play') return;
    if (document.pointerLockElement !== canvas && !(e.buttons & 1)) return;
    player.look(e.movementX * 0.0022, e.movementY * 0.0022);
  });

  // touch: left stick moves, drag elsewhere looks, buttons
  if (touchDevice) {
    const stick = $('stick'), knob = stick.querySelector('i');
    let stickId = null, lookId = null, lx = 0, ly = 0;
    stick.addEventListener('pointerdown', (e) => { stickId = e.pointerId; stick.setPointerCapture(e.pointerId); });
    stick.addEventListener('pointermove', (e) => {
      if (e.pointerId !== stickId) return;
      const r = stick.getBoundingClientRect(); let dx = (e.clientX - r.left - r.width / 2) / (r.width / 2), dy = (e.clientY - r.top - r.height / 2) / (r.height / 2);
      const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
      knob.style.transform = `translate(${dx * 36}px, ${dy * 36}px)`;
      player.input.f = -dy; player.input.s = dx;
    });
    const endStick = (e) => { if (e.pointerId !== stickId) return; stickId = null; knob.style.transform = ''; player.input.f = player.input.s = 0; };
    stick.addEventListener('pointerup', endStick); stick.addEventListener('pointercancel', endStick);
    canvas.addEventListener('pointerdown', (e) => { if (state !== 'play') return; lookId = e.pointerId; lx = e.clientX; ly = e.clientY; });
    canvas.addEventListener('pointermove', (e) => { if (e.pointerId !== lookId) return; player.look((e.clientX - lx) * 0.006, (e.clientY - ly) * 0.006); lx = e.clientX; ly = e.clientY; });
    const endLook = (e) => { if (e.pointerId === lookId) lookId = null; };
    canvas.addEventListener('pointerup', endLook); canvas.addEventListener('pointercancel', endLook);
    for (const b of document.querySelectorAll('.tbtns button')) {
      const act = b.dataset.act;
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (act === 'pause') setState('pause');
        if (act === 'torch') { toggleTorch(); b.classList.toggle('on', !!S.torch); }
        if (act === 'run') { player.input.run = !player.input.run; b.classList.toggle('on', player.input.run); }
        if (act === 'jump') player.input.jump = true;
        if (act === 'use') player.input.use = true;
        if (act === 'crouch') { player.input.crouch = !player.input.crouch; b.classList.toggle('on', player.input.crouch); }
      });
    }
  }

  // ------------------------------------------------------------ events -> sound
  player.onStep = (surf, k) => audio.step(surf, k, audio.zone);
  player.onLand = (k, surf) => audio.land(k, surf, audio.zone);
  player.onJump = () => audio.step(player.surface, 0.8, audio.zone);
  player.onLadder = () => audio.step('metal', 0.6, audio.zone);

  // ------------------------------------------------------------ frame loop
  const sunV = new THREE.Vector3(...SKY.sunDir);
  const sunScreen = { p: new THREE.Vector3(), vis: 1 };
  const fire = B.lights.find(l => l.type === 'fire');
  if (fire) U.uFirePos.value.set(...fire.pos);
  const fwd = new THREE.Vector3(), right = new THREE.Vector3();
  const hint = $('hint');
  let last = performance.now(), frames = 0, hintText = '';
  const frame = () => {
    const now = performance.now();
    const dt = SHOT ? 1 / 30 : Math.min(0.05, (now - last) / 1000); last = now;
    U.uTime.value += dt;
    if (state === 'play') player.update(dt);
    else player.updateCamera(dt, 0);
    // fire flicker
    if (fire) { const t = U.uTime.value; const f = 1.6 + 0.35 * Math.sin(t * 13.1) * Math.sin(t * 7.3 + 1) + 0.25 * Math.sin(t * 23.7); U.uFireCol.value.set(1.0, 0.42, 0.12).multiplyScalar(f * 1.8); }
    // flashlight: chest mounted, slightly right and low
    camera.getWorldDirection(fwd); right.set(-fwd.z, 0, fwd.x).normalize();
    U.uFlash.value += ((S.torch ? 9 : 0) - U.uFlash.value) * Math.min(1, dt * 20);
    U.uFlashPos.value.copy(camera.position).addScaledVector(right, 0.12).add(new THREE.Vector3(0, -0.25, 0));
    U.uFlashDir.value.lerp(fwd, Math.min(1, dt * 14)).normalize();
    // particles and their sounds
    fx.update(U.uTime.value, (p) => audio.drip(p));
    if (state === 'play') {
      audio.update(dt, camera, player);
      if (player.input.run && Math.hypot(player.vel.x, player.vel.z) > 2.5) audio.startle(player.pos);
      const L = player.nearLadder();
      const h = player.ladder ? 'E — let go · W/S climb' : L ? 'E — climb the ladder' : '';
      if (h !== hintText) { hintText = h; hint.textContent = h; hint.hidden = !h; }
    }
    pipe.jitter(camera);
    const sp = camera.position.clone().addScaledVector(sunV, 1000).applyMatrix4(camera.matrixWorldInverse);
    const inFront = sp.z < 0;
    sp.applyMatrix4(pipe.unjitteredProj);
    sunScreen.p.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5, inFront ? 1 : 0);
    if (params.has('shadowview')) { renderer.setRenderTarget(null); renderer.clear(); renderer.render(scene, shadow.cam); } else
      pipe.render(scene, camera, dt, sunScreen);
    if (wantStill) {
      wantStill = false;
      canvas.toBlob(showStill, 'image/png');
    }
    frames++; app.frames = frames;
    if (SHOT && frames === (+params.get('shot') || 24)) window.__ready = true;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

init().catch(e => { console.error(e); $('loading').textContent = 'Error: ' + e.message; window.__error = String(e && e.stack || e); });
