// Fitting-room UI around the TryOn engine.
import { TryOn, COLLECTION } from './tryon.js';
import { buildGarment, garmentFromImage } from './garments.js';
import { SIZES, LENGTHS } from './layout.js';

{
  const $ = (id) => document.getElementById(id);
  const stage = $('stage'), view = $('view'), video = $('src');
  const q = new URLSearchParams(location.search);
  const products = [...COLLECTION];
  const thumbs = new Map();
  let app = null, ready = null, running = false, kind = null, stream = null;
  let current = products[0], mirror = false, lostSince = 0;
  let rec = null;

  const showErr = (msg) => { $('err').textContent = msg; $('err').hidden = !msg; };
  const fontsReady = Promise.all(['80px "Archivo Black"', '80px Graduate', '600 40px Archivo'].map((f) =>
    Promise.race([document.fonts.load(f), new Promise((r) => setTimeout(r, 4000))]).catch(() => {})));

  // ---------------------------------------------------------------- product panel
  function segmented(el, values, get, set) {
    el.innerHTML = values.map((v) => `<button type="button" role="radio" id="${el.id}-${v}" aria-checked="false">${v}</button>`).join('');
    const sync = () => { for (const b of el.children) b.setAttribute('aria-checked', String(b.textContent === get())); };
    el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { set(b.textContent); sync(); } });
    sync();
  }
  let size = 'M', length = 'Regular';
  segmented($('sizes'), Object.keys(SIZES), () => size, (v) => { size = v; app?.setFit({ size: v }); });
  segmented($('lengths'), Object.keys(LENGTHS), () => length, (v) => { length = v; app?.setFit({ length: v }); });

  function renderRail() {
    $('rail').innerHTML = products.map((g, i) =>
      `<li><button type="button" id="g-${i}" data-i="${i}" aria-pressed="${g === current}"><span class="pic"></span><b></b><small></small></button></li>`).join('');
    for (const b of $('rail').querySelectorAll('button')) {
      const g = products[+b.dataset.i];
      b.querySelector('b').textContent = g.name;
      b.querySelector('small').textContent = g.price ? `${g.colour} · ${g.price}` : 'Your upload';
      const t = thumbs.get(g);
      if (t) b.querySelector('.pic').append(t);
    }
  }
  $('rail').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) select(products[+b.dataset.i]);
  });

  function select(g) {
    current = g;
    $('pName').textContent = g.name;
    $('pMeta').textContent = g.price ? `${g.colour} · ${g.price}` : 'Your product photo';
    for (const b of $('rail').querySelectorAll('button')) b.setAttribute('aria-pressed', String(products[+b.dataset.i] === g));
    const t = thumbs.get(g);
    if (t) $('introPic').src = t.src;
    if (app && ready && running) app.setGarment(g, { animate: true });
  }

  function thumbImg(canvas) {
    const img = new Image();
    img.alt = '';
    img.src = canvas.toDataURL('image/png');
    return img;
  }

  // flat-lay thumbnails, built in the background once the brand fonts are in
  (async () => {
    await fontsReady;
    for (const g of COLLECTION) {
      await new Promise((r) => setTimeout(r, 0));
      try { thumbs.set(g, thumbImg(buildGarment(g, { ease: 0, hemT: LENGTHS.Regular }).thumb)); } catch (e) { console.warn(e); }
      renderRail();
      if (g === current) select(g);
    }
  })();
  renderRail();
  select(current);

  $('ownFile').addEventListener('change', async () => {
    const f = $('ownFile').files[0];
    $('ownFile').value = '';
    if (!f) return;
    try {
      const img = new Image();
      img.src = URL.createObjectURL(f);
      await img.decode();
      const spec = { image: img, name: f.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Your product' };
      thumbs.set(spec, thumbImg(garmentFromImage(img, { ease: 0, hemT: LENGTHS.Regular }).thumb));
      products.unshift(spec);
      renderRail();
      select(spec);
    } catch (e) {
      alert(`That photo didn't work: ${e.message}`);
    }
  });

  addEventListener('keydown', (e) => {
    if (e.target.closest('input,textarea') || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
    const i = products.indexOf(current);
    select(products[(i + (e.key === 'ArrowRight' ? 1 : products.length - 1)) % products.length]);
  });

  // ---------------------------------------------------------------- engine
  try {
    app = new TryOn(view, { lite: q.has('lite') });
    app.debug = +q.get('debug') || 0;
    window.tryon = app;
    ready = fontsReady.then(() => app.init((p) => {
      $('loadBar').style.width = `${Math.round(p * 100)}%`;
      $('loadText').textContent = `Loading body tracking · ${Math.round(p * 100)}%`;
    })).then(() => {
      $('loadBar').style.width = '100%';
      $('loadText').textContent = app.tracker.delegate === 'GPU' ? 'Ready' : 'Ready (CPU mode, may be slower)';
      return true;
    }).catch((e) => {
      showErr(`Body tracking could not load: ${e.message}`);
      return false;
    });
  } catch (e) {
    showErr(`${e.message} Try a recent Chrome, Edge, Safari or Firefox.`);
    for (const id of ['startCam']) $(id).disabled = true;
  }

  function setMirror(on) {
    mirror = on;
    stage.classList.toggle('mirror', on);
    $('bMirror').setAttribute('aria-pressed', String(on));
    if (app) app.mirror = on;
    placeSplit();
  }

  async function begin(k) {
    kind = k;
    showErr('');
    $('loadText').textContent = 'Getting ready…';
    if (!(await ready)) return;
    $('intro').hidden = true;
    $('tools').hidden = false;
    $('fps').hidden = false;
    app.setGarment(current, { animate: true });
    if (!running) { running = true; lostSince = performance.now(); schedule(); }
  }

  function stopSource() {
    running = false;
    if (rec) stopRec();
    if (stream) { for (const t of stream.getTracks()) t.stop(); stream = null; }
    video.pause();
    video.removeAttribute('src');
    video.srcObject = null;
  }

  $('startCam').addEventListener('click', async () => {
    showErr('');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(''), { name: 'NoApi' });
      stopSource();
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 } } });
      video.srcObject = stream;
      video.loop = false;
      await video.play();
      setMirror(true);
      begin('camera');
    } catch (e) {
      showErr(e.name === 'NotAllowedError'
        ? 'Camera access is blocked on this page. Allow it in your browser’s site settings, or use a video instead.'
        : e.name === 'NotFoundError' ? 'No camera was found. Use a video instead.'
        : 'This page can’t open a camera here. Use a video instead, or open the hosted version.');
    }
  });

  $('videoFile').addEventListener('change', async () => {
    const f = $('videoFile').files[0];
    $('videoFile').value = '';
    if (!f) return;
    stopSource();
    video.src = URL.createObjectURL(f);
    video.loop = true;
    try { await video.play(); } catch (e) { showErr(`That video can't be played here: ${e.message}`); return; }
    setMirror(false);
    begin('file');
  });

  $('bSource').addEventListener('click', () => {
    stopSource();
    $('tools').hidden = $('fps').hidden = $('hint').hidden = true;
    setCompare(false);
    $('intro').hidden = false;
    $('loadText').textContent = 'Ready';
  });
  $('bMirror').addEventListener('click', () => setMirror(!mirror));

  // ---------------------------------------------------------------- frame loop
  let lastVT = -1;
  function schedule() {
    if (!running) return;
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(tick);
    else requestAnimationFrame(tick);
  }
  function tick() {
    if (!running) return;
    if (video.readyState >= 2 && (kind === 'camera' || video.currentTime !== lastVT)) {
      if (kind === 'file' && video.currentTime < lastVT) app.mesh.reset();
      lastVT = video.currentTime;
      const rig = app.step(video, performance.now());
      const now = performance.now();
      if (rig) lostSince = now;
      $('hint').hidden = now - lostSince < 1200;
      $('fps').textContent = `${Math.round(app.stats.fps)} fps`;
      if (rec) recFrame();
      placeSplit();
    }
    schedule();
  }

  // ---------------------------------------------------------------- compare slider
  let compare = false, splitX = 0.5; // splitX: 0..1 across the displayed picture, left = before
  function shownRect() {
    const r = stage.getBoundingClientRect();
    const W = view.width || 16, H = view.height || 9;
    const s = Math.min(r.width / W, r.height / H);
    return { r, x: (r.width - W * s) / 2, w: W * s };
  }
  function placeSplit() {
    if (!app) return;
    const { x, w } = shownRect();
    $('split').style.left = `${x + splitX * w}px`;
    app.split = { on: compare, x: mirror ? 1 - splitX : splitX, side: mirror ? -1 : 1 };
  }
  function setCompare(on) {
    compare = on;
    $('split').hidden = !on;
    $('bCompare').setAttribute('aria-pressed', String(on));
    placeSplit();
  }
  $('bCompare').addEventListener('click', () => setCompare(!compare));
  let dragging = false;
  const drag = (e) => {
    const { r, x, w } = shownRect();
    splitX = Math.min(1, Math.max(0, (e.clientX - r.left - x) / w));
    placeSplit();
  };
  stage.addEventListener('pointerdown', (e) => {
    if (!compare || e.target.closest('button')) return;
    dragging = true; stage.setPointerCapture(e.pointerId); drag(e);
  });
  stage.addEventListener('pointermove', (e) => { if (dragging) drag(e); });
  stage.addEventListener('pointerup', () => { dragging = false; });
  addEventListener('resize', placeSplit);

  // ---------------------------------------------------------------- snapshot + record
  function frameTo(c) {
    if (c.width !== view.width || c.height !== view.height) { c.width = view.width; c.height = view.height; }
    const x = c.getContext('2d');
    x.setTransform(mirror ? -1 : 1, 0, 0, 1, mirror ? c.width : 0, 0);
    x.drawImage(view, 0, 0);
    return c;
  }
  function save(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  const stamp = () => { const d = new Date(); return `${d.getHours()}${String(d.getMinutes()).padStart(2, '0')}${String(d.getSeconds()).padStart(2, '0')}`; };
  $('bSnap').addEventListener('click', () => {
    frameTo(document.createElement('canvas')).toBlob((b) => b && save(b, `ovra-tryon-${stamp()}.jpg`), 'image/jpeg', 0.92);
  });

  function startRec() {
    const c = frameTo(document.createElement('canvas'));
    const type = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm'].find((t) => window.MediaRecorder?.isTypeSupported?.(t));
    if (!type || !c.captureStream) { alert('Recording is not supported in this browser.'); return; }
    const mr = new MediaRecorder(c.captureStream(30), { mimeType: type, videoBitsPerSecond: 8e6 });
    const chunks = [];
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    mr.onstop = () => save(new Blob(chunks, { type }), `ovra-tryon-${stamp()}.${type.includes('mp4') ? 'mp4' : 'webm'}`);
    mr.start(250);
    rec = { mr, c, t0: performance.now() };
    $('bRec').setAttribute('aria-pressed', 'true');
    $('bRec').textContent = 'Stop';
    $('recChip').hidden = false;
  }
  function recFrame() {
    frameTo(rec.c);
    const s = Math.floor((performance.now() - rec.t0) / 1000);
    $('recChip').textContent = `Recording ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (s >= 60) stopRec();
  }
  function stopRec() {
    rec.mr.stop();
    rec = null;
    $('bRec').setAttribute('aria-pressed', 'false');
    $('bRec').textContent = 'Record';
    $('recChip').hidden = true;
  }
  $('bRec').addEventListener('click', () => (rec ? stopRec() : startRec()));
}
