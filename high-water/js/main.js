import * as THREE from '../vendor/three.module.min.js';
import { View, TIERS } from './render/view.js';
import { Actors } from './render/actors.js';
import { Things } from './render/things.js';
import { FX } from './render/fx.js';
import { BoatView } from './render/boats.js';
import { HULL } from './game/boats.js';
import { Replay } from './game/replay.js';
import { Director } from './render/director.js';
import { Q as QT, V as VT } from './core/rig.js';
import { Lamps } from './render/lamps.js';
import { Birds, Motes } from './render/sky_life.js';
import { Sim, PEOPLE, STAGES } from './game/sim.js';
import { Space } from './game/space.js';
import { Nav } from './game/nav.js';
import { GUNS } from './game/weapons.js';
import { Input, KEYS } from './game/input.js';
import { Sound } from './audio/sound.js';
import { Chart } from './ui/chart.js';
import { Hud, clock } from './ui/hud.js';
import { Photo } from './ui/photo.js';

self.HOSTED = !/^(localhost|127\.|\[?::1)/.test(location.hostname) && location.protocol !== 'file:'; // away from home the sign lettering comes from Google Fonts
const $ = (i) => document.getElementById(i), q = new URLSearchParams(location.search), H = 1 / 60, clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t, sm = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const body = document.body, canvas = $('view');
// ---- settings, kept in this browser
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('highwater.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('highwater.' + k, JSON.stringify(v)); } catch { } } };
const phone = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
const guess = () => { if (phone) return Math.min(screen.width, screen.height) > 700 ? 'medium' : 'low'; try { const g = document.createElement('canvas').getContext('webgl2'), x = g.getExtension('WEBGL_debug_renderer_info'), n = String(x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER)); g.getExtension('WEBGL_lose_context')?.loseContext(); if (/RTX|RX [6-9]\d\d\d|RX 7|M[2-9] (Pro|Max|Ultra)|M1 (Max|Ultra)/i.test(n)) return 'high'; if (/swiftshader|llvmpipe|basic render|HD Graphics|UHD|Mali|Adreno/i.test(n)) return 'medium'; } catch { } return 'high'; };
const set = Object.assign({ tier: guess(), sens: 1, fov: 64, vol: 0.85, toggleAim: false, invert: false, third: false, fps: false, skill: 'normal', person: 0, auto: true, again: true }, store.get('set', {})); if (q.get('tier') in TIERS) set.tier = q.get('tier'); const save = () => store.set('set', set);
const best = store.get('best', { games: 0, wins: 0, place: 99, kills: 0 });

const G = self.G = { mode: 'load', set }; const snd = G.snd = new Sound();
const input = G.input = new Input(canvas, set, (k) => act(k)); input.who = () => G.S?.player; if (phone) { input.touch = true; body.classList.add('touch'); }

// ---------------- menu
const cap = (s) => s[0].toUpperCase() + s.slice(1);
function menu() {
  $('who').textContent = cap(PEOPLE[set.person]); for (const b of $('skill').children) { b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', b.dataset.v === set.skill); } $('best').textContent = best.games ? `Best so far: ${best.wins ? `${best.wins} win${best.wins > 1 ? 's' : ''}` : `place ${best.place} of 32`}, ${best.kills} kill${best.kills === 1 ? '' : 's'} in a match` : '';
}
const person = (d) => { set.person = (set.person + d + PEOPLE.length) % PEOPLE.length; save(); menu(); if (G.mode === 'menu') lobby(); snd.ui('cloth', 0.4); };
$('prev').onclick = () => person(-1); $('next').onclick = () => person(1); $('skill').onclick = (e) => { const v = e.target.dataset?.v; if (v) { set.skill = v; save(); menu(); snd.ui('latch', 0.3); } };
$('drop').onclick = () => { if (G.mode !== 'menu') return; snd.start(); snd.ui('gunup', 0.5); start(); };
for (const d of document.querySelectorAll('dialog')) { d.addEventListener('cancel', (e) => { e.preventDefault(); if (d.id === 'end') return; d.id === 'pause' ? resume() : shut(d); }); d.querySelector('.close')?.addEventListener('click', () => shut(d)); d.addEventListener('mousedown', (e) => { if (e.target === d && ['map', 'bag'].includes(d.id)) shut(d); }); }
const open = (id) => { const d = $(id); if (!d.open) d.showModal(); }, shut = (d) => { if (typeof d === 'string') d = $(d); if (!d.open) return; d.close(); if (G.mode === 'play' && !G.paused && !['set', 'keys'].includes(d.id)) grip(); }, grip = () => { if (!input.touch) { canvas.focus(); input.lock(); } };
$('klist').innerHTML = KEYS.map(([a, b]) => `<p><span>${a}</span><b>${b}</b></p>`).join('');
$('bset').onclick = $('pset').onclick = () => { options(); open('set'); }; $('bkeys').onclick = $('pkeys').onclick = () => open('keys'); $('resume').onclick = () => resume(); $('quit').onclick = () => home(); $('home').onclick = () => home(); $('again').onclick = () => { $('end').close(); start(); }; $('watch').onclick = () => { $('end').close(); watch(); };
$('specnext').onclick = () => follow(1); $('specprev').onclick = () => follow(-1); $('specend').onclick = () => home();
function options() {
  const R = (k, l, a, b, s, f) => `<label for="o_${k}">${l}<input type="range" id="o_${k}" min="${a}" max="${b}" step="${s}" value="${set[k]}"><output>${f(set[k])}</output></label>`, C = (k, l) => `<label for="o_${k}">${l}<input type="checkbox" id="o_${k}"${set[k] ? ' checked' : ''}></label>`, F = { sens: v => (+v).toFixed(2), fov: v => v + '°', vol: v => Math.round(v * 100) + '%' };
  $('opts').innerHTML = `<label>Graphics<span class="seg" id="o_tier">${Object.keys(TIERS).map(t => `<button data-v="${t}" aria-checked="${t === set.tier}">${cap(t)}</button>`).join('')}</span></label><p id="o_note">${G.tier && G.tier !== set.tier ? 'The page reloads to change the graphics.' : ''}</p>` + C('auto', 'Keep it smooth') + R('sens', 'Look speed', 0.2, 3, 0.05, F.sens) + R('fov', 'Field of view', 50, 85, 1, F.fov) + R('vol', 'Sound', 0, 1, 0.01, F.vol) + C('third', 'Third person') + C('again', 'Replay the last shot') + C('toggleAim', 'Click to aim, click to stop') + C('invert', 'Invert up and down') + C('fps', 'Show frame rate');
  $('opts').oninput = (e) => { const k = e.target.id.slice(2); if (!(k in set)) return; set[k] = e.target.type === 'checkbox' ? e.target.checked : +e.target.value; const o = e.target.nextElementSibling; if (o) o.textContent = F[k](set[k]); if (k === 'vol') snd.volume(set.vol); if (k === 'third') G.third = set.third; if (k === 'auto' && !set.auto) { G.q = 1; resize(); } save(); };
  $('o_tier').onclick = (e) => { const v = e.target.dataset.v; if (!v || v === set.tier) return; set.tier = v; save(); options(); if (G.mode === 'menu') setTimeout(() => location.reload(), 250); };
}

// ---------------- loading
const TICKS = 268; let ticks = 0; const tick = () => { ticks++; const u = 0.94 * Math.min(1, ticks / TICKS); $('drop').firstElementChild.style.width = u * 100 + '%'; };
async function load() {
  menu(); const base = './assets', V = G.V = new View(canvas); const sound = snd.load(base + '/sfx', tick); await V.load(base, set.tier, tick, q.get('light') !== '0'); G.tier = set.tier; G.A = await new Actors().load(base, V, tick); const W = V.world; G.space = new Space(W.T, W.B); G.nav = new Nav(G.space, W.B); G.H = new Things(V, G.A, G.space); G.X = new FX(V, G.A, G.space); G.X.eye = V.camera.position; G.B = new BoatView(V); G.P = new Photo($('photo'), { view: V, space: G.space, input, sound: (k, g) => snd.ui(k, g), done: () => { A_hold(false); snd.still(false); snd.pause(true); resize(); open('pause'); } }); G.P.men = () => G.S.soldiers.filter(s => s.mode !== 'ship').map(s => { const r = G.A.list[s.id].pup.root; return s.alive ? [r[0], r[1] + 0.95, r[2]] : [r[0], r[1] + 0.1, r[2]]; }); G.R = new Replay(); G.D = new Director(V, G.A, G.X, G.R, snd); G.X.rings = (x, z, k, f) => G.B.ring(x, z, k, f); G.L = new Lamps(V, G.X, W.B.lamps); G.F = new Birds(V, G.space); G.M = new Motes(V); snd.flock = (k, eye, far) => G.F.near(k, eye, far); G.chart = new Chart(W); G.hud = new Hud(G.chart, input.touch); await sound; if (self.DEV) console.log('ticks', ticks);
  G.q = 1; resize(); G.third = set.third; lobby(); G.mode = 'menu'; const w0 = performance.now(); if (q.get('warm') !== '0') try { const n = await V.warm((u) => { G.wm = (G.wm || 0) + u; $('drop').firstElementChild.style.width = 94 + 5 * Math.min(1, G.wm) + '%'; }, G.A.stock()); if (self.DEV) console.log('warm', n, performance.now() - w0 | 0); } catch (e) { console.warn('warm', e); } body.classList.remove('loading'); $('drop').lastElementChild.textContent = 'Drop in'; $('drop').firstElementChild.style.width = 0; last = performance.now(); requestAnimationFrame(frame); G.ready = true;
}
function resize() { const V = G.V; if (!V?.pipe) return; const dpr = Math.min(devicePixelRatio || 1, input.touch ? 1.25 : 1.5); V.tier.scale = TIERS[G.tier].scale * G.q; V.size(innerWidth, innerHeight, +q.get('dpr') || dpr); G.hud?.size(); }
addEventListener('resize', () => { clearTimeout(resize.t); resize.t = setTimeout(resize, 120); });

// ---------------- the room before the match: the chosen person by the sea
const SPOT = { x: 203.2, z: -203.5, yaw: 2.22, cam: [204.44, 1.56, -201.88], look: [202.9, 1.40, -203.9] };
function world(o) { E.cap = 0; const S = G.S = new Sim({ world: G.V.world, space: G.space, nav: G.nav, seed: (Math.random() * 1e9) | 0, bots: 31, skill: set.skill, person: set.person, ...o }); G.A.begin(S); G.H.begin(S); G.X.clear(); G.B.begin(); G.R.clear(); snd.clear(); G.w = { storm: o.bots === 1 ? 0.46 : 0.25, rain: 0, flash: 0, high: 0 }; G.acc = 0; G.next = 20; G.bolt = null; G.V.pipe.reset = G.V.pipe.resetExpo = true; return S; }
function lobby() {
  const S = world({ bots: 1 }), s = S.soldiers[0]; for (const o of S.soldiers) { o.brain = null; o.mode = 'ship'; } S.items.length = 0; s.mode = 'foot'; s.p = [SPOT.x, G.space.floor(SPOT.x, SPOT.z, 60), SPOT.z]; s.q = [...s.p]; s.yaw = SPOT.yaw; const k = ['akm', 'l1a1', 'shotgun', 'rifle', 'smg', 'akm', 'smg', 'rifle', 'shotgun', 'l1a1', 'rifle', 'akm'][set.person]; s.guns[0] = { k, mag: 5 }; s.slot = 0; if (set.person % 3 === 1) s.pack = { k: 'pack1' }; S.ship.x = 60; S.ship.z = -560; S.ship.y = 130; S.ship.dx = 0.8; S.ship.dz = -0.25; S.ship.v = 0; S.wind = [0.8, 0.6]; G.space.sea.wx = 0.8; G.space.sea.wz = 0.6; G.lt = 0;
}
function start() {
  $('fade').classList.add('on'); setTimeout(() => { const S = world({}); G.mode = 'play'; body.classList.remove('waiting'); G.paused = false; G.follow = null; G.dead = 0; G.done = false; body.classList.remove('menu'); $('hud').hidden = false; $('touch').hidden = !input.touch; $('hud').classList.remove('spectating'); G.hud.clear(); G.hud.near = { easy: 220, normal: 150, hard: 0 }[set.skill]; const p = S.player; p.yaw = Math.atan2(S.ship.dx, -S.ship.dz); p.pitch = -0.32; G.look = { yaw: p.yaw, pitch: -0.3 }; input.live = true; input.crouch = false; input.edge = {}; input.adsT = false; input.drop(); $('fade').classList.remove('on'); G.hud.big('Over the island', input.touch ? 'Look around, pick a place, then press Jump' : 'Look around, pick a place, then press Space', 5); }, 460); grip();
}
function home() { input.live = false; input.unlock(); for (const d of document.querySelectorAll('dialog')) if (d.open) d.close(); $('fade').classList.add('on'); setTimeout(() => { G.mode = 'menu'; G.paused = false; $('hud').hidden = $('touch').hidden = true; body.classList.add('menu'); menu(); lobby(); $('fade').classList.remove('on'); }, 460); }
function pause() { if (G.mode !== 'play' || G.paused || $('end').open) return; G.paused = true; input.live = false; input.drop(); input.unlock(); for (const i of ['map', 'bag']) if ($(i).open) $(i).close(); snd.pause(true); open('pause'); }
function resume() { if ($('set').open) $('set').close(); if ($('keys').open) $('keys').close(); $('pause').close(); G.paused = false; input.live = !!G.S.player?.alive && !G.done; snd.pause(false); last = performance.now(); grip(); }
function act(k) {
  if (G.D?.on && ['unlock', 'pause'].includes(k)) return curtain();
  if (k === 'touch') { body.classList.add('touch'); G.hud && (G.hud.touch = true, G.hud.size()); if (G.mode === 'play') $('touch').hidden = false; return; } if (G.mode !== 'play') return; if (k === 'unlock') { if (!$('map').open && !$('bag').open && !$('end').open && !G.follow) pause(); return; } if (k === 'pause') { G.paused ? resume() : pause(); return; } if (G.paused) return; if (k === 'photo') return photo();
  if (k === 'view') { if (G.S.player?.boat) G.deck = !G.deck; else G.third = !G.third; snd.ui('cloth', 0.2); return; } if (k === 'map' || k === 'bag') { const d = $(k), o = $(k === 'map' ? 'bag' : 'map'); if (o.open) o.close(); if (d.open) shut(d); else { if (k === 'bag' && !G.S.player?.alive) return; open(k); input.drop(); input.unlock(); G.hud.memo.delete('near'); G.hud.memo.delete('mine'); G.hud.memo.delete('worn'); if (k === 'map') G.hud.bigMap({ sim: G.S, me: G.me }); snd.ui(k === 'bag' ? 'zip' : 'cloth', 0.35); } }
}
addEventListener('keydown', (e) => { if (G.mode !== 'play') return; if ((e.code === 'KeyM' && $('map').open || ['Tab', 'KeyI'].includes(e.code) && $('bag').open) && !input.k[e.code]) { e.preventDefault(); } if (e.code === 'KeyP' && G.paused && !$('set').open && !$('keys').open) { e.preventDefault(); e.stopImmediatePropagation(); resume(); } }, true);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
$('bag').addEventListener('click', (e) => { const t = e.target.closest('[data-take]'), s = e.target.closest('[data-shed]'), u = e.target.closest('[data-use]'), p = G.S.player; if (!p?.alive) return; if (t) { const i = G.S.items.find(i => i.id === +t.dataset.take); if (i) p.c.pick = i; } else if (s) p.c.shed = s.dataset.shed; else if (u) { p.c.heal = u.dataset.use; shut('bag'); } });

// ---------------- the world stands still for its picture
const A_hold = (v) => { G.A.hold = v; };
function photo() { if (G.mode !== 'play' || G.D.on || G.P.on || $('end').open) return; const S = G.S; if (!G.paused) { G.paused = true; input.live = false; input.drop(); input.unlock(); } for (const i of ['map', 'bag', 'pause']) if ($(i).open) $(i).close(); snd.pause(false); snd.still(true); A_hold(true); G.B.poses(S, G.al ?? 1); G.P.open(input.touch); }
function still(dt) {
  const { V, A, H: Th, X, S, P } = G, cam = V.camera, al = G.al ?? 1; if (P.busy === 1) { const long = Math.max(innerWidth, innerHeight), want = G.tier === 'low' ? 1600 : G.tier === 'medium' ? 1920 : 2560; V.tier.scale = 1; V.size(innerWidth, innerHeight, self.STILL ? 1 : Math.max(1, want / long)); } P.frame(dt); if (cam.view) cam.clearViewOffset(); fr.setFromProjectionMatrix(m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); Th.fp = null; A.update(0, al, cam, fr.planes, null); G.L.update(0, cam.position, sm(0.35, 0.8, G.w.storm)); G.F.update(0, cam.position, G.w.storm); G.M.update(G.w.storm); Th.update(0, cam, al); X.update(0, cam, S, null, G.w.rain); V.render(0, dt);
  if (P.busy) { if (P.busy++ > 24) { P.busy = 1e9; P.keep(V.r.domElement, resize); P.busy = 0.5; } }
}
$('pphoto').onclick = () => photo();

// ---------------- the last shot, seen again
function finale() {
  if (G.D.on || G.done) return false; const S = G.S, L = S.player.alive ? G.last : G.fate; if (!set.again || !L || !G.D.begin(S, L[0], L[1], G.V.time)) { over(); return false; } const [a, b] = Director.words(L[0], S.player); $('cine').querySelector('b').textContent = a; $('cine').querySelector('span').textContent = b; body.classList.add('cine'); input.live = false; input.drop(); for (const i of ['map', 'bag']) if ($(i).open) $(i).close(); snd.me = null; G.B.begin(); G.V.pipe.fxs.hurt = G.V.pipe.fxs.drown = G.V.pipe.fxs.scope = G.V.pipe.fxs.aim = 0; return true;
}
function curtain() { const c = G.D.end(); if (c === null) return; G.V.time = c; body.classList.remove('cine'); G.B.begin(); G.X.pend = null; snd.deaf = 0; over(); }
function again(dt) {
  const { V, A, H: Th, X, S, D } = G, cam = V.camera, r = D.step(dt); if (!r) return curtain(); if (cam.view) cam.clearViewOffset(); V.time = r.clock - r.dt; { const W = S.boats.wave; W.t = r.clock; } G.B.poses(S, r.al); weather(r.dt); D.camera(cam, dt); fr.setFromProjectionMatrix(m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); Th.fp = null; A.update(r.dt, r.al, cam, fr.planes, null); G.L.update(r.dt, cam.position, sm(0.35, 0.8, G.w.storm)); G.F.update(r.dt, cam.position, G.w.storm); G.M.update(G.w.storm); Th.update(r.dt, cam, r.al); G.B.update(r.dt, cam, S, X); X.update(r.dt, cam, S, null, G.w.rain); V.render(r.dt, dt); if (snd.on) snd.update(dt, cam, S, null, G.w);
}
addEventListener('pointerdown', () => { if (G.D?.on && !G.paused && G.D.u + G.D.phase > 0.6) curtain(); }); addEventListener('keydown', (e) => { if (G.D?.on && !G.paused && ['Space', 'Enter'].includes(e.code)) { e.preventDefault(); curtain(); } });

// ---------------- after the player is gone
function over() {
  const S = G.S, p = S.player, won = p.alive, st = p.st; if (G.done) return; G.done = true; best.games++; if (won) best.wins++; best.place = Math.min(best.place, won ? 1 : st.place); best.kills = Math.max(best.kills, st.kills); store.set('best', best); input.live = false; input.unlock(); input.drop(); for (const i of ['map', 'bag']) if ($(i).open) $(i).close(); $('end').className = won ? 'won' : ''; $('eplace').textContent = `Place ${won ? 1 : st.place} of ${S.soldiers.length}`; $('ehead').textContent = won ? 'High and dry' : p.dk === 'sea' ? 'Lost at sea' : 'Washed out';
  const k = p.killer; $('ehow').textContent = won ? 'Everyone else is gone and you are still above the water.' : k ? `${k.name} got you with ${GUNS[p.dk] ? 'the ' + GUNS[p.dk].name : p.dk === 'grenade' ? 'a grenade' : p.dk === 'boat' ? 'a boat' : 'bare steel'}${k.alive ? ` and has ${Math.ceil(k.hp)} health left` : ''}.` : p.dk === 'sea' ? 'The cold water finished it.' : p.dk === 'fall' ? 'That was a long way down.' : p.dk === 'boat' ? 'Run down by a boat.' : ''; const T = [['Kills', st.kills], ['Damage', Math.round(st.dmg)], ['Shots on target', st.shots ? Math.round(100 * Math.min(1, st.hits / st.shots)) + '%' : 'None'], ['Headshots', st.heads], ['Longest kill', st.long ? Math.round(st.long) + ' m' : 'None'], ['Time alive', clock(st.t || S.t)]]; $('estat').innerHTML = T.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join(''); $('watch').hidden = won || S.over; open('end');
}
function watch() { G.follow = G.S.player.killer?.alive ? G.S.player.killer : G.S.soldiers.find(s => s.alive); $('hud').classList.add('spectating'); $('touch').hidden = true; input.live = false; if (!G.follow) home(); else G.look = { yaw: G.follow.yaw, pitch: -0.15 }; }
function follow(d) { const L = G.S.soldiers.filter(s => s.alive); if (!L.length) return; const i = Math.max(0, L.indexOf(G.follow)); G.follow = L[(i + d + L.length) % L.length]; }

// ---------------- weather follows the tide
function weather(dt) {
  const S = G.S, w = G.w, T = S.tide, n = STAGES.length, u = clamp((T.stage + (T.rising ? 1 - T.left / STAGES[T.stage].rise : 0)) / (n - 2)), aim = 0.25 + 0.65 * sm(0.0, 1, u), k = 1 - Math.exp(-dt * 0.25); w.storm += (aim - w.storm) * k; w.rain += (sm(0.24, 0.6, u) - w.rain) * k; w.high = Math.max(w.high, T.level);
  if (w.storm > 0.55 && (G.next -= dt) < 0) { G.next = mix(24, 7, sm(0.55, 0.9, w.storm)) * (0.6 + Math.random()); const d = 250 + Math.random() * 2300, a = Math.random() * 6.283; G.bolt = { t: 0, d, n: 1 + (Math.random() * 3 | 0), g: Math.random() }; snd.on && snd.thunder(d, [Math.cos(a), Math.sin(a)]); } let f = 0; if (G.bolt) { const b = G.bolt; b.t += dt; for (let i = 0; i <= b.n; i++) { const t = b.t - i * (0.09 + 0.05 * b.g); if (t > 0) f = Math.max(f, Math.exp(-t * (i === b.n ? 5 : 16)) * (i === b.n ? 1 : 0.7)); } f *= mix(1, 0.35, clamp(b.d / 2600)); if (b.t > 1.6) G.bolt = null; } w.flash = f;
  G.V.weather({ level: T.level, high: w.high, wind: S.wind, storm: w.storm, rain: w.rain, flash: f });
}

// ---------------- the camera
const fr = new THREE.Frustum(), m4 = new THREE.Matrix4(), v3 = new THREE.Vector3(); const C = { roll: 0, dip: 0, back: 0, eye: 1.64, bob: 0, k: 1, shy: 0 };
function sight(me, al, dt) {
  const cam = G.V.camera, S = G.S, sp = G.space, own = me === S.player && !G.follow; let x = mix(me.q[0], me.p[0], al), y = mix(me.q[1], me.p[1], al), z = mix(me.q[2], me.p[2], al); const B = me.mode === 'boat' ? me.boat.view : null, bv = B ? Math.abs(me.boat.v) : 0; if (B && !me.hop) { const r = QT.rot(B.q, HULL.seat); x = B.x + r[0]; y = B.y + r[1]; z = B.z + r[2]; } let yaw = me.yaw, pitch = me.pitch, first = own && (B ? G.deck : !G.third && (me.mode === 'foot' || me.mode === 'swim')) && me.alive, back = 2.35, up = 0.12, side = 0.5, h = me.eyeY, fov = set.fov;
  if (!own) { const K = 1 - Math.exp(-dt * 5), d = me.yaw - G.look.yaw; G.look.yaw += (d - 6.28318 * Math.round(d / 6.28318)) * K; G.look.pitch += (clamp(me.pitch, -0.5, 0.4) - 0.12 - G.look.pitch) * K; yaw = G.look.yaw; pitch = G.look.pitch; back = me.mode === 'foot' ? 3.0 : 6; if (B) pitch -= 0.06; side = 0.6; up = 0.25; }
  const gun = me.gun && GUNS[me.gun.k], ads = sm(0, 1, me.ads || 0); if (own && me.alive && (me.mode === 'foot' && G.third || B) && me.ads > 0.5 && gun) first = true; if (own && gun && first) fov = 2 * Math.atan(Math.tan(set.fov * Math.PI / 360) / (1 + (gun.zoom - 1) * ads)) * 180 / Math.PI; let px = x, py = y + h, pz = z; C.fast = (C.fast || 0) + ((B ? clamp((bv - 3) / 8) : 0) - (C.fast || 0)) * (1 - Math.exp(-dt * 2.5)); if (!first || !me.ads) fov += 9 * C.fast; if (own && !(me.ads > 0.3)) fov += 7 * sm(0, 1, me.sl || 0);
  if (!me.alive) { back = 3.6; up = 0.5; side = 0; h = 0.4; py = y + h; if (own) { yaw = G.look.yaw += dt * 0.12; pitch = -0.42; } } else if (me.mode === 'ship') { px = S.ship.x + S.ship.dx * S.ship.v * H * (al - 1); py = S.ship.y - 13; pz = S.ship.z + S.ship.dz * S.ship.v * H * (al - 1); back = 0.2; up = 0; side = 0; } else if (me.mode === 'fall') { back = 4.6; up = 1.0; side = 0; py = y + 1; } else if (me.mode === 'chute') { back = 7.8; up = 2.6; side = 0; py = y + 1.6; } else if (me.mode === 'swim' && !first) { back = 3; up = 0.7; py = y + 1.5; } else if (B && !first) { const k = me.hop ? me.hop.t : 1; px = mix(x, B.x, k); pz = mix(z, B.z, k); C.by = C.by === undefined || Math.abs(C.by - B.y) > 2 ? B.y : C.by + (B.y - C.by) * (1 - Math.exp(-dt * 5)); py = mix(y + h, C.by + 1.05, k); back = mix(2.4, 5.4, k); up = mix(0.12, 0.85, k); side *= 1 - k; } if (!B) C.by = undefined;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), f = [sy * cp, Math.sin(pitch), -cy * cp]; C.shy += ((first ? 0 : 1) - C.shy) * (1 - Math.exp(-dt * 14)); let roll = 0;
  if (first) {
    const l = me.lean * 0.34, spd = me.ground ? Math.min(6.5, me.speed || 0) : 0; C.bob += dt * (me.sprint > 0.35 ? 10.6 : 3.2 + spd * 1.55) * (spd > 0.3 ? 1 : 0); const am = clamp(spd / 5) * (1 - 0.8 * ads); if (me.landT2 !== me.lv0) { me.landT2 = me.lv0; } C.dip += (-C.dip * 9) * dt; const land = me.ground && !C.g && C.vy < -3 ? Math.min(0.16, -C.vy * 0.016) : 0; C.dip = Math.max(C.dip, land); C.g = me.ground; C.vy = me.v[1]; if (B) { const u = QT.rot(B.q, [0, 1, 0]); roll += (u[0] * cy + u[2] * sy) * -0.45 * (1 - 0.6 * ads); }
    px += cy * l + cy * Math.sin(C.bob) * 0.012 * am; pz += sy * l + sy * Math.sin(C.bob) * 0.012 * am; py += -Math.abs(me.lean) * 0.06 + Math.sin(C.bob * 2) * 0.020 * am - C.dip; roll += -0.075 * (me.sl || 0) - me.lean * 0.11 - Math.sin(C.bob) * 0.0025 * am; const W = sp.seaAt(px, pz); if (py < W + 0.14) py = W + 0.14; cam.position.set(px, py, pz);
  } else {
    let tx = cy * side - f[0] * back, ty = up - f[1] * back, tz = sy * side - f[2] * back, L = Math.hypot(tx, ty, tz); if (me.mode !== 'ship') { const d = [tx / L, ty / L, tz / L], q = sp.ray(px, py, pz, d[0], d[1], d[2], L + 0.25); let t = 1; if (q && q.kind !== 3) t = clamp((q.t - 0.22) / L, 0.05, 1); C.k = t < C.k ? t : C.k + (t - C.k) * (1 - Math.exp(-dt * 6)); tx *= C.k; ty *= C.k; tz *= C.k; } cam.position.set(px + tx, py + ty, pz + tz); const g = Math.max(sp.ground(cam.position.x, cam.position.z) + 0.2, sp.seaAt(cam.position.x, cam.position.z) + 0.25); if (cam.position.y < g) cam.position.y = g;
  }
  const sh = G.X.shake, k = sh * sh * 0.05; if (sh > 0.01) { const t = performance.now() * 0.001; yaw += Math.sin(t * 61) * k; pitch += Math.sin(t * 53 + 1) * k; roll += Math.sin(t * 47 + 2) * k * 1.4; } cam.rotation.set(pitch, -yaw, roll); if (cam.fov !== fov) { cam.fov = fov; } cam.updateProjectionMatrix(); cam.updateMatrixWorld(); return { first, scope: first && gun?.scope && me.ads > 0.92 };
}
function lobbyCam(dt) { const c = G.V.camera; G.lt += dt; const S = G.S.soldiers[0], y = S.p[1], a = Math.sin(G.lt * 0.13) * 0.10, sx = SPOT.cam[0] - SPOT.x, sz = SPOT.cam[2] - SPOT.z, x = SPOT.x + sx * Math.cos(a) - sz * Math.sin(a), z = SPOT.z + sx * Math.sin(a) + sz * Math.cos(a); c.position.set(x, y + SPOT.cam[1], z); const tall = innerHeight > innerWidth; c.fov = tall ? 58 : 44; v3.set(SPOT.look[0], y + SPOT.look[1], SPOT.look[2]); c.up.set(0, 1, 0); c.lookAt(v3); if (tall) c.setViewOffset?.call(c, innerWidth, innerHeight, 0, innerHeight * 0.26, innerWidth, innerHeight); else if (innerWidth > 720) c.setViewOffset(innerWidth, innerHeight, -innerWidth * 0.13, 0, innerWidth, innerHeight); c.updateProjectionMatrix(); c.updateMatrixWorld(); }

// where a thrown pot or grenade goes
function lob(me, cam) { const k = me.slot === 3 ? 'grenade' : me.slot === 4 ? 'smoke' : 0; if (!k || !(me.thr[k] > 0) || me.act && me.act.out || me.mode !== 'foot' || !(me.c.ads || me.act?.k === 'throw' || me.c.fire || true)) return null; const pw = me.c.pw || 1, e = me.eye([0, 0, 0]), pt = Math.min(1.35, me.pitch + 0.16), c = Math.cos(pt), v = 17.5 * pw; let x = e[0] + Math.cos(me.yaw) * 0.2 + Math.sin(me.yaw) * 0.3, y = e[1] + 0.05, z = e[2] + Math.sin(me.yaw) * 0.2 - Math.cos(me.yaw) * 0.3, vx = Math.sin(me.yaw) * c * v + me.v[0] * 0.6, vy = Math.sin(pt) * v, vz = -Math.cos(me.yaw) * c * v + me.v[2] * 0.6; const P = []; for (let i = 0; i < 60; i++) { const dt = 0.05, L = Math.hypot(vx, vy, vz) * dt; const h = G.space.ray(x, y, z, vx * dt / L, vy * dt / L, vz * dt / L, L); if (h) { x = h.x; y = h.y; z = h.z; } else { x += vx * dt; y += vy * dt; z += vz * dt; vy -= 9.81 * dt; } if (i > 1) { v3.set(x, y, z).project(cam); if (v3.z < 1) P.push([(v3.x * 0.5 + 0.5) * innerWidth, (0.5 - v3.y * 0.5) * innerHeight]); } if (h) break; } return P.length > 1 ? P : null; }

// ---------------- each frame
let last = 0; const E = { n: 0, t: 0, fps: 60 };
function frame(now) {
  requestAnimationFrame(frame); let dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000)); last = now; if (document.hidden) return; tick_(dt, now);
}
// Smooth first, sharp second: when the frames come too slowly the picture gets a little coarser, then loses its dearest effects, one step at a time. What did not help is given back; what was tried and failed is not tried again soon
const LADDER = [{ q: 1 }, { q: 0.9 }, { q: 0.82 }, { q: 0.75 }, { q: 0.75, ssr: 0 }, { q: 0.68, ssr: 0, grass: 0.6 }, { q: 0.62, ssr: 0, shafts: 0, grass: 0.5 }, { q: 0.56, ssr: 0, shafts: 0, grass: 0.4 }, { q: 0.5, ssr: 0, shafts: 0, ao: 0, grass: 0.3 }];
function rung(i) { const L = LADDER[G.rung = i], T = TIERS[G.tier], V = G.V, s = V.pipe.s; s.ssr = L.ssr ?? T.ssr; s.shafts = L.shafts ?? T.shafts; s.ao = L.ao ?? T.ao; V.grass.set(T.grass * (L.grass ?? 1)); V.terrain.u.uRelief.value = T.pom && i < 4 ? 12 : 0; if (Math.abs(G.q - L.q) > 0.005) { G.q = L.q; resize(); } E.skip = 12; E.t = E.n = 0; }
function smooth(dt) {
  if (E.skip > 0) { E.skip--; return; } E.n++; E.t += dt; if (E.t < (E.fps < 40 ? 0.7 : 1.2)) return; const was = E.fps; E.fps = E.n / E.t; E.n = E.t = 0; if (set.fps) $('fps').textContent = `${Math.round(E.fps)} frames a second, ${Math.round(G.q * 100)}% resolution`; else if ($('fps').textContent) $('fps').textContent = ''; if (self.STILL) return; if (!set.auto) { if (G.rung) rung(0); return; }
  const f = E.fps, i = G.rung || 0; E.wait = Math.max(0, (E.wait || 0) - 1); E.fresh = Math.max(0, (E.fresh || 0) - 1); if (E.tried) { const t = E.tried; E.tried = null; if (f < t.f * 1.03 && t.n >= 2) { E.cap = f; rung(t.from); return; } if (f < 54 && f < t.f * 1.03) E.same = t; }
  const want = Math.min(55, (E.cap || 99) * 0.94); if (f < want && i < LADDER.length - 1) { const n = f < 26 ? 3 : f < 40 ? 2 : 1, to = Math.min(LADDER.length - 1, i + n), S = E.same; E.same = null; E.tried = { f: S ? S.f : f, from: S ? S.from : i, n: (S ? S.n : 0) + 1 }; E.up = Math.min(8, E.fresh > 0 ? (E.up || 1) * 2 : 1); E.wait = 40 * E.up; E.good = 0; rung(to); } else if (f >= want && i > 0 && !E.wait) { E.good = (E.good || 0) + 1; if (E.good > 5) { E.good = 0; E.wait = 25; E.fresh = 4; rung(i - 1); } } else E.good = 0;
}
function tick_(dt, now) {
  const { V, A, H: Th, X, S } = G, cam = V.camera; if (G.P?.on) return still(dt); if (G.paused) return; smooth(dt); if (G.D?.on) return again(dt);
  { const W = S.boats.wave; W.x = S.wind[0]; W.z = S.wind[1]; W.a = V.sea.wave.value.z; W.t = V.time; }
  if (G.mode === 'menu') { S.t += dt; if (S.frame++ % 1 === 0) S.boats.step(Math.min(dt, 0.033)); G.B.poses(S, 1); lobbyCam(dt); V.weather({ level: 0, high: 0, wind: S.wind, storm: G.w.storm, rain: 0, flash: 0 }); fr.setFromProjectionMatrix(m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); Th.fp = null; A.gaze = [cam.position.x, cam.position.y, cam.position.z]; A.update(dt, 1, cam, fr.planes, null); A.gaze = null; G.L.update(dt, cam.position, 0.2); G.F.update(dt, cam.position, 0.3); G.M.update(G.w.storm); Th.update(dt, cam, 1); G.B.update(dt, cam, S, X); X.update(dt, cam, S, null, 0); V.render(dt); if (!(G.seen > 4)) { G.seen = (G.seen || 0) + 1; if (G.seen > 4) body.classList.remove('waiting'); } return; }
  if (cam.view) cam.clearViewOffset(); const p = S.player; if (p.alive && input.live) input.turn(p, dt, p.gun && p.ads > 0.3 ? Math.tan(set.fov * Math.PI / 360) / Math.tan(cam.fov * Math.PI / 360) : 1);
  G.acc += dt; let n = 0; while (G.acc >= H && n < 6) { G.acc -= H; n++; if (p.alive && input.live) { input.apply(p, H); if (input.useT > 0.35 && p.mode === 'foot' && S.frame % 9 === 0 && !p.c.pick) p.c.pick = S.around(p, 2.2).find(i => S.want(p, i)) || null; } S.step(H); happen(); G.R.keep(S, V.time, { di: X.di }); } if (n === 6) G.acc = 0; const al = G.al = clamp(G.acc / H);
  const me = G.me = G.follow || p; if (G.follow && !me.alive) { G.fell = (G.fell || 0) + dt; if (G.fell > 2.2) { G.fell = 0; G.follow = me.killer?.alive ? me.killer : S.soldiers.find(s => s.alive) || me; } } if (!p.alive && !G.follow && !G.done) { if (!G.dead) G.look.yaw = p.yaw; G.dead += dt; if (G.dead > 3.0 && finale()) return; } if (S.over && p.alive && !G.done) { G.dead += dt; if (G.dead > 2.5 && finale()) return; }
  G.B.poses(S, al); weather(dt); const view = sight(me, al, dt), fp = view.first ? me : null; fr.setFromProjectionMatrix(m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); Th.fp = fp; A.update(dt, al, cam, fr.planes, fp); G.L.update(dt, cam.position, sm(0.35, 0.8, G.w.storm)); G.F.update(dt, cam.position, G.w.storm); G.M.update(G.w.storm); Th.update(dt, cam, al); G.B.update(dt, cam, S, X); X.update(dt, cam, S, fp, G.w.rain);
  // grass gives way
  { const L = S.soldiers.filter(s => s.alive && s.mode === 'foot' && Math.hypot(s.p[0] - cam.position.x, s.p[2] - cam.position.z) < 25).sort((a, b) => Math.hypot(a.p[0] - cam.position.x, a.p[2] - cam.position.z) - Math.hypot(b.p[0] - cam.position.x, b.p[2] - cam.position.z)); for (let i = 0; i < 6; i++) { const s = L[i]; V.U.uPush.value[i].set(s ? s.p[0] : 0, s ? s.p[2] : 0, 0.75, s ? 0.55 : 0); } }
  const F = V.pipe.fxs, hurt = me.alive ? Math.max(clamp((38 - me.hp) / 38) * 0.75, Math.max(0, 0.6 - me.hurtT * 1.2)) : 0.4; F.hurt += (hurt - F.hurt) * (1 - Math.exp(-dt * 8)); F.scope = view.scope ? 1 : 0; F.aim = view.first ? me.ads : 0; F.drown += ((me.mode === 'swim' && view.first ? 0.35 + 0.65 * clamp((me.cold - 5) / 8) : 0) - F.drown) * (1 - Math.exp(-dt * 3)); V.render(dt); if (snd.on) snd.update(dt, cam, S, me, G.w);
  hud(me, view, dt);
}
function hud(me, view, dt) {
  const S = G.S, cam = G.V.camera, own = me === S.player, Q = G.hudq ||= {}; if (own && me.alive && (me.mode === 'foot' || me.mode === 'swim')) { if (S.frame % 5 === 0 || !Q.focus) Q.focus = S.focus(me); } else Q.focus = null; let aimAt = null; if (own && me.alive && !view.first && (me.mode === 'foot' || me.mode === 'boat')) { const e = me.eye([0, 0, 0]), d = me.dir([0, 0, 0]), h = G.space.ray(e[0], e[1], e[2], d[0], d[1], d[2], 200), t = h ? h.t : 200; v3.set(e[0] + d[0] * t, e[1] + d[1] * t, e[2] + d[2] * t).project(cam); aimAt = [v3.x * innerWidth / 2, -v3.y * innerHeight / 2]; }
  const down = !me.alive && !G.follow; if (down !== Q.down) { Q.down = down; $('hud').classList.toggle('down', down); } G.hud.frame({ sim: S, me, cam, dt, first: view.first, aimAt, own, focus: Q.focus }); G.hud.arc(own && me.alive ? lob(me, cam) : null); if (G.follow) { const t = `${me.name}, ${me.st.kills} kill${me.st.kills === 1 ? '' : 's'}`; if (Q.sp !== t) { Q.sp = t; $('spec').firstElementChild.textContent = t; } } if (S.frame % 12 < 2) { if ($('map').open) G.hud.bigMap({ sim: S, me }); if ($('bag').open) { if (!me.alive) $('bag').close(); else G.hud.bag({ sim: S, me }); } }
}
function happen() {
  const S = G.S, me = G.follow || S.player; if (!S.events.length) return; const ev = S.events; S.events = []; for (const e of ev) {
    G.R.note(e, S.t); if (e.t === 'kill') { e.s.killer = e.by; G.last = [e, S.t]; if (e.s === S.player) G.fate = G.last; } if (e.t === 'glass') G.H.smash(e.g.i); G.X.on(e, G.V.pipe && Th_first() ? me : null); if (e.t === 'flesh') G.A.wound(e.o, e.x, e.y, e.z); G.hud.event(e, S, me); if (snd.on) { snd.me ||= me; snd.event(e, S); }
  }
}
const Th_first = () => G.H.fp;
if (q.get('test')) { self.STILL = true; G.step = (n, dt = H) => { for (let i = 0; i < n; i++) tick_(dt, performance.now()); }; }
load().catch((e) => { console.error(e); $('drop').lastElementChild.textContent = 'This browser cannot run it'; $('pitch').textContent = String(e.message || e) + ' Try a recent Chrome, Edge, Firefox or Safari on a computer.'; });
