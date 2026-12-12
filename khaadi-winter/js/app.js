/* Khaadi · Winter ’26 — design concept. Vanilla JS, no build step. */
(function () {
  'use strict';
  const KW = window.KW;
  const P = KW.PIECES, N = P.length;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const E = {
    out3: (t) => 1 - Math.pow(1 - t, 3),
    io: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
    smooth: (t) => t * t * (3 - 2 * t),
    outBack: (t) => { const c = 1.5; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
  };
  const RM = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mobile = () => innerWidth <= 900;
  const pad = (n) => String(n).padStart(2, '0');
  const fmt = KW.fmt;
  const damp = (k, dt) => 1 - Math.exp(-k * dt);
  const now = () => performance.now() / 1000;

  /* =========================================================
     ASSETS — every garment becomes an image URL
     ========================================================= */
  const A = { front: [], back: [], bare: [], mannequin: '', scenes: {}, store: {} };
  P.forEach((p, i) => { A.front[i] = p.img || KW.svgURL(KW.garmentSVG(p, { view: 'front' })); });
  const loadedAt = new Array(N).fill(Infinity);
  const decode = (url) => new Promise((res) => {
    const im = new Image(); im.src = url;
    (im.decode ? im.decode() : Promise.resolve()).then(res, res);
  });
  const t0 = now();
  const frontReady = A.front.map((u, i) => decode(u).then(() => { loadedAt[i] = now(); }));
  const fontsReady = Promise.race([
    Promise.all([document.fonts.load('400 120px Anton'), document.fonts.load('400 40px "Instrument Serif"')]).catch(() => {}),
    new Promise((r) => setTimeout(r, 1400)),
  ]);
  function buildSecondary() {
    P.forEach((p, i) => {
      A.back[i] = p.imgBack || KW.svgURL(KW.garmentSVG(p, { view: 'back' }));
      A.bare[i] = p.imgBare || KW.svgURL(KW.garmentSVG(p, { view: 'front', hanger: false, shadowOpacity: 0.14 }));
    });
    A.mannequin = KW.svgURL(KW.mannequinSVG());
    ['north', 'fog', 'snow'].forEach((k) => { A.scenes[k] = KW.svgURL(KW.sceneSVG(k)); });
    KW.STORE.khussa.forEach((it) => { A.store[it.id] = KW.svgURL(KW.khussaSVG(it)); });
    KW.STORE.accessories.forEach((it) => { A.store[it.id] = KW.svgURL(it.kind === 'topi' ? KW.topiSVG(it) : KW.potliSVG(it)); });
    A.ajrak = KW.svgURL(KW.ajrakTileSVG());
  }
  buildSecondary();

  const storeItems = [...KW.STORE.khussa, ...KW.STORE.accessories];
  const storeById = Object.fromEntries(storeItems.map((it) => [it.id, it]));
  const sizesFor = (it) => (it.kind === 'khussa' ? ['39', '40', '41', '42', '43'] : it.kind === 'topi' ? ['S', 'M', 'L'] : ['One size']);
  // a product reference is a piece index (number) or a store item id (string)
  function product(ref) {
    if (typeof ref === 'number') {
      const p = P[ref];
      return { key: p.id, ref, name: p.name, colour: p.colour, price: p.price, thumb: A.front[ref], sizes: p.sizes, urdu: p.urdu, cat: p.cat };
    }
    const it = storeById[ref];
    return { key: it.id, ref, name: it.name, colour: it.colour, price: it.price, thumb: A.store[it.id], sizes: sizesFor(it), urdu: it.urdu, cat: it.kind === 'khussa' ? 'Khussa' : it.kind === 'topi' ? 'Topi' : 'Potli' };
  }

  /* =========================================================
     SMALL UI: toast, text swapper
     ========================================================= */
  const toastEl = $('#toast');
  let toastT;
  function toast(msg) {
    toastEl.textContent = msg; toastEl.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 2600);
  }
  function setField(el, v) {
    if (el.tagName === 'DL') el.innerHTML = v.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('');
    else el.textContent = v;
  }
  function swapper(root) {
    const fields = {};
    $$('[data-k]', root).forEach((el) => { (fields[el.dataset.k] = fields[el.dataset.k] || []).push(el); });
    let token = 0;
    return function (data, animate = true) {
      const my = ++token;
      let idx = 0;
      Object.keys(data).forEach((k) => {
        (fields[k] || []).forEach((el) => {
          const order = idx++;
          if (!animate || RM) { setField(el, data[k]); return; }
          if (el.tagName === 'DL') {
            el.classList.add('out');
            setTimeout(() => { if (my !== token) return; setField(el, data[k]); el.classList.remove('out'); }, 280);
            return;
          }
          el.getAnimations().forEach((a) => a.cancel());
          const out = el.animate([{ transform: 'translateY(0)', opacity: 1 }, { transform: 'translateY(-105%)', opacity: 0 }],
            { duration: 230, delay: order * 22, easing: 'cubic-bezier(.55,0,.75,.2)', fill: 'forwards' });
          out.onfinish = () => {
            if (my !== token) return;
            setField(el, data[k]);
            el.animate([{ transform: 'translateY(105%)', opacity: 0 }, { transform: 'translateY(0)', opacity: 1 }],
              { duration: 640, delay: order * 40, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' });
          };
        });
      });
    };
  }
  const pieceData = (i) => {
    const p = P[i];
    return { idx: `${pad(i + 1)} / ${pad(N)} · ${p.cat}`, name: p.name, colour: `in ${p.colour}`, urdu: p.urdu, desc: p.desc, specs: p.specs, price: fmt(p.price) };
  };

  /* =========================================================
     BAG
     ========================================================= */
  const bag = {
    items: [],
    el: $('#bag'), count: $('#bagCount'), list: $('#bagList'), total: $('#bagTotal'),
    add(prod, size, fromEl) {
      this.items.push({ ...prod, size, uid: Math.random().toString(36).slice(2) });
      this.render();
      if (fromEl && !RM) this.fly(prod.thumb, fromEl);
      this.count.classList.remove('bump'); void this.count.offsetWidth; this.count.classList.add('bump');
    },
    fly(src, fromEl) {
      const r = fromEl.getBoundingClientRect(), t = $('#bagBtn').getBoundingClientRect();
      const img = document.createElement('img'); img.className = 'fly'; img.src = src; document.body.appendChild(img);
      const x0 = r.left + r.width / 2 - 30, y0 = r.top + r.height / 2 - 40, x1 = t.left + t.width / 2 - 30, y1 = t.top - 20;
      img.animate([
        { transform: `translate(${x0}px,${y0}px) scale(1)`, opacity: 1 },
        { transform: `translate(${(x0 + x1) / 2}px,${Math.min(y0, y1) - 120}px) scale(.8)`, opacity: 1, offset: 0.5 },
        { transform: `translate(${x1}px,${y1}px) scale(.25)`, opacity: 0.2 },
      ], { duration: 900, easing: 'cubic-bezier(.45,0,.2,1)' }).onfinish = () => img.remove();
    },
    render() {
      const n = this.items.length;
      this.count.textContent = n; this.count.classList.toggle('has', n > 0);
      this.list.innerHTML = n ? this.items.map((it) => `
        <div class="bag__item"><span class="tag__img" style="background-image:url(${it.thumb})"></span>
          <div><b>${it.name}</b><span class="mono">${it.colour} · ${it.size}</span><div class="price">${fmt(it.price)}</div></div>
          <button data-rm="${it.uid}">Remove</button></div>`).join('') : `<div class="bag__empty">Nothing on hold yet. Take something off the rail.</div>`;
      this.total.textContent = fmt(this.items.reduce((a, b) => a + b.price, 0));
    },
    open() { this.el.hidden = false; document.body.classList.add('is-locked'); },
    close() { this.el.hidden = true; if (!pdp.isOpen && !sv.isOpen) document.body.classList.remove('is-locked'); },
  };
  bag.render();
  $('#bagBtn').addEventListener('click', () => bag.open());
  $('#bagClose').addEventListener('click', () => bag.close());
  $('#bagBg').addEventListener('click', () => bag.close());
  bag.list.addEventListener('click', (e) => {
    const b = e.target.closest('[data-rm]'); if (!b) return;
    bag.items = bag.items.filter((x) => x.uid !== b.dataset.rm); bag.render();
  });

  /* =========================================================
     CUT-OUT LETTERS (canvas): a colour sheet with the wordmark punched through
     ========================================================= */
  class Cutout {
    constructor(canvas, opts) {
      this.c = canvas; this.ctx = canvas.getContext('2d');
      this.color = opts.color; this.text = opts.text || 'KHAADI'; this.widthFrac = opts.widthFrac || 0.86;
      this.yFrac = opts.yFrac || 0.5;
      this.resize();
    }
    resize() {
      const r = this.c.getBoundingClientRect();
      this.W = r.width || innerWidth; this.H = r.height || innerHeight;
      this.dpr = Math.min(devicePixelRatio || 1, 2);
      this.c.width = Math.round(this.W * this.dpr); this.c.height = Math.round(this.H * this.dpr);
      this.measure();
    }
    measure() {
      const ctx = this.ctx, fam = 'Anton, Impact, "Arial Narrow", sans-serif';
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.font = `400 100px ${fam}`;
      const w100 = ctx.measureText(this.text).width;
      const m100 = ctx.measureText(this.text);
      const asc100 = m100.actualBoundingBoxAscent || 74;
      let fs = (100 * this.W * (mobile() ? 0.9 : this.widthFrac)) / w100;
      fs = Math.min(fs, (100 * this.H * 0.4) / asc100);
      this.fs = fs; this.font = `400 ${fs}px ${fam}`;
      ctx.font = this.font;
      const m = ctx.measureText(this.text);
      this.tw = m.width;
      this.asc = m.actualBoundingBoxAscent || fs * 0.74;
      this.x0 = (this.W - this.tw) / 2;
      this.base = this.H * this.yFrac + this.asc / 2;
      const pre = ctx.measureText(this.text.slice(0, -1)).width;
      const mi = ctx.measureText(this.text.slice(-1));
      const l = this.x0 + pre - (mi.actualBoundingBoxLeft || 0), rr = this.x0 + pre + (mi.actualBoundingBoxRight || mi.width);
      this.focus = { x: (l + rr) / 2, y: this.base - this.asc / 2 };
      const stem = Math.max(8, rr - l);
      this.maxS = Math.max((this.W / stem) * 1.35, (this.H / this.asc) * 1.35, 8);
    }
    draw(z = 0, ox = 0, oy = 0) {
      const { ctx, W, H, dpr } = this;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = 'source-over';
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = this.color; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'destination-out';
      const s = Math.exp(Math.log(this.maxS) * z);
      const k = E.io(clamp(z * 1.15, 0, 1));
      const ax = lerp(this.focus.x + ox, W / 2, k), ay = lerp(this.focus.y + oy, H / 2, k);
      ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (ax - this.focus.x * s), dpr * (ay - this.focus.y * s));
      ctx.font = this.font; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#000';
      ctx.fillText(this.text, this.x0, this.base);
    }
  }

  /* =========================================================
     POINTER (shared)
     ========================================================= */
  const ptr = { x: innerWidth / 2, y: innerHeight / 2, sx: innerWidth / 2, sy: innerHeight / 2, vx: 0, vy: 0 };
  addEventListener('pointermove', (e) => {
    ptr.vx = e.clientX - ptr.x; ptr.vy = e.clientY - ptr.y; ptr.x = e.clientX; ptr.y = e.clientY;
  }, { passive: true });

  /* =========================================================
     HERO: the 3D winter rail
     ========================================================= */
  const rack = {
    sec: $('#rail'), stage: $('#railStage'), bar: $('#railBar polygon'), prog: $('#railProg'),
    items: [], sw: [], arr: new Array(N).fill(-1), landed: new Array(N).fill(false),
    p: 0, pv: 0, active: -1, drawStart: 0, L: null, visible: true,
    init() {
      P.forEach((p, i) => {
        const b = document.createElement('button');
        b.className = 'g-item is-pending'; b.type = 'button';
        b.setAttribute('aria-label', `${p.name} in ${p.colour}, ${fmt(p.price)}. Open piece ${i + 1} of ${N}`);
        b.innerHTML = `<img src="${A.front[i]}" alt="" draggable="false">`;
        b.addEventListener('click', (e) => {
          if (this.dragMoved) return;
          const d = i - this.p;
          if (Math.abs(d) < 0.5) pdp.open(i, b.firstChild);
          else scrollToPiece(i);
        });
        this.stage.appendChild(b); this.items.push(b); this.sw.push({ a: 0, v: 0 });
      });
      this.copy = swapper($('#railCopy'));
      $('#railView').addEventListener('click', () => { const i = clamp(Math.round(this.p), 0, N - 1); pdp.open(i, this.items[i].firstChild); });
      // drag the rail
      let sx = 0, sy = 0, sScroll = 0, dragging = false, decided = false;
      this.stage.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        dragging = true; decided = false; this.dragMoved = false; sx = e.clientX; sy = e.clientY; sScroll = scrollY;
      });
      addEventListener('pointermove', (e) => {
        if (!dragging) return;
        const dx = e.clientX - sx, dy = e.clientY - sy;
        if (!decided && Math.hypot(dx, dy) > 8) { decided = true; this.dragMoved = Math.abs(dx) > Math.abs(dy); if (!this.dragMoved) dragging = false; }
        if (this.dragMoved) {
          const per = pieceScroll();
          window.scrollTo(0, sScroll - (dx / (this.L.Wd * 0.7)) * per);
        }
      });
      addEventListener('pointerup', () => {
        if (dragging && this.dragMoved) { snapRack(); setTimeout(() => { this.dragMoved = false; }, 50); }
        dragging = false;
      });
      this.stage.addEventListener('pointermove', (e) => {
        const b = e.target.closest('.g-item'); if (!b) return;
        const i = this.items.indexOf(b); this.sw[i].v += ptr.vx * 1.4;
      });
      this.layout();
    },
    layout() {
      const W = innerWidth, H = innerHeight, m = mobile();
      const L = {};
      if (!m) {
        L.Hd = Math.min(H * 0.66, W * 0.42 * 660 / 460); L.hx0 = W * 0.34; L.railY = Math.max(H * 0.225, 176);
        L.xc = W * 0.55; L.yh = L.railY + H * 0.08; L.gapX = W * 0.035; L.gapZ = 230; L.f = 1500; L.out = W * 0.34;
      } else {
        L.Hd = Math.min(H * 0.5, W * 0.78 * 660 / 460); L.hx0 = W * 0.45; L.railY = Math.max(H * 0.19, 152);
        L.xc = W * 0.68; L.yh = L.railY + H * 0.04; L.gapX = W * 0.06; L.gapZ = 240; L.f = 1300; L.out = W * 0.7;
      }
      L.Wd = L.Hd * 460 / 660; L.W = W; L.H = H;
      this.L = L;
      this.items.forEach((b) => { b.style.width = L.Wd + 'px'; b.style.height = L.Hd + 'px'; });
      $('#railBar').setAttribute('viewBox', `0 0 ${W} ${H}`);
    },
    proj(d) {
      const L = this.L, s = L.f / (L.f + d * L.gapZ);
      return { x: L.xc + ((L.hx0 - L.xc) + d * L.gapX) * s, y: L.yh + (L.railY - L.yh) * s, s };
    },
    update(dt, t) {
      const L = this.L;
      const target = sectionProgress(this.sec) * (N - 1);
      const prev = this.p;
      this.p += (target - this.p) * damp(RM ? 60 : 9, dt);
      if (Math.abs(target - this.p) < 0.0005) this.p = target;
      this.pv = lerp(this.pv, (this.p - prev) / Math.max(dt, 0.001), damp(10, dt));
      const r = this.sec.getBoundingClientRect();
      this.visible = r.bottom > 0 && r.top < innerHeight;
      if (!this.visible) return;

      // rail line (draws itself in on load)
      const dr = RM ? 1 : E.io(clamp((t - this.drawStart) / 0.9, 0, 1));
      const d0 = -1.25, d1 = lerp(d0, N - 0.4, dr);
      const a = this.proj(d0), b = this.proj(d1);
      const ta = Math.max(1.2, 3.4 * a.s), tb = Math.max(1, 3.4 * b.s);
      this.bar.setAttribute('points', `${a.x},${a.y - ta / 2} ${b.x},${b.y - tb / 2} ${b.x},${b.y + tb / 2} ${a.x},${a.y + ta / 2}`);

      const bias = clamp(-this.pv * 5, -12, 12);
      let arrivedCount = 0;
      for (let i = 0; i < N; i++) {
        const el = this.items[i], sw = this.sw[i];
        // arrival
        if (this.arr[i] < 0 && t >= this.drawStart + 0.55 + i * 0.24 && loadedAt[i] <= t) this.arr[i] = t;
        let ar = this.arr[i] < 0 ? 0 : clamp((t - this.arr[i]) / 0.75, 0, 1);
        if (RM && this.arr[i] >= 0) ar = 1;
        if (ar > 0) { arrivedCount++; if (el.classList.contains('is-pending')) el.classList.remove('is-pending'); }
        if (ar > 0.55 && !this.landed[i]) { this.landed[i] = true; sw.v += (i % 2 ? 1 : -1) * 70; }
        // swing
        if (!RM) { sw.v += (-34 * (sw.a - bias) - 2.6 * sw.v) * dt; sw.a += sw.v * dt; }
        const d = i - this.p;
        let x, y, s, op = 1, rot = sw.a, z;
        if (d >= 0) {
          ({ x, y, s } = this.proj(d));
          op = clamp(1 - (d - 4.6) / 2.4, 0, 1); z = 100 - Math.round(d * 10);
        } else {
          const k = -d, p0 = this.proj(0);
          s = 1 + k * 0.16; x = p0.x - E.smooth(clamp(k, 0, 1)) * L.out; y = p0.y - k * 26;
          op = clamp(1 - k * 1.3, 0, 1); z = 120; rot += -k * 10;
        }
        const ea = E.out3(ar);
        y -= (1 - ea) * L.Hd * 0.42 * s;
        op *= ea;
        if (pdp.isOpen && pdp.i === i) op = 0;
        el.style.transform = `translate3d(${(x - L.Wd / 2).toFixed(2)}px,${(y - L.Hd * 0.006).toFixed(2)}px,0) scale(${s.toFixed(4)}) rotate(${rot.toFixed(3)}deg)`;
        el.style.opacity = op.toFixed(3);
        el.style.zIndex = z;
        el.style.visibility = op < 0.01 ? 'hidden' : 'visible';
        el.tabIndex = Math.abs(d) < 0.5 ? 0 : -1;
      }
      const lo = $('#railLoading');
      lo.querySelector('b').textContent = pad(arrivedCount);
      if (arrivedCount === N && !lo.classList.contains('done')) setTimeout(() => lo.classList.add('done'), 600);

      this.prog.style.transform = `scaleY(${((this.p + 1) / N).toFixed(4)})`;
      const act = clamp(Math.round(this.p), 0, N - 1);
      if (act !== this.active) { const first = this.active < 0; this.active = act; this.copy(pieceData(act), !first); }
    },
  };
  function sectionProgress(sec) {
    const r = sec.getBoundingClientRect();
    const dist = r.height - innerHeight;
    return dist <= 0 ? 0 : clamp(-r.top / dist, 0, 1);
  }
  const pieceScroll = () => (rack.sec.offsetHeight - innerHeight) / (N - 1);
  function scrollToPiece(i, smooth = true) {
    window.scrollTo({ top: rack.sec.offsetTop + i * pieceScroll() + 1, behavior: smooth && !RM ? 'smooth' : 'auto' });
  }
  function snapRack() {
    const pr = sectionProgress(rack.sec);
    if (pr <= 0 || pr >= 1) return;
    scrollToPiece(clamp(Math.round(pr * (N - 1)), 0, N - 1));
  }

  /* =========================================================
     INTRO: cut-out letters over the loading site, then fly through the I
     ========================================================= */
  const intro = {
    el: $('#intro'), count: $('.intro__count'), state: 'wait', z: 0, start: 0, shown: 0, ox: 0, oy: 0,
    init() {
      this.cut = new Cutout($('.intro__canvas'), { color: '#16120f', widthFrac: 0.88, yFrac: 0.5 });
      this.cut.draw(0);
      const go = () => this.leave();
      ['wheel', 'touchstart', 'keydown', 'click'].forEach((ev) => this.el.ownerDocument.addEventListener(ev, (e) => { if (this.state === 'wait' && t() - this.start > 0.35) go(); }, { passive: true }));
      const t = now;
      this.start = now();
      fontsReady.then(() => { this.cut.measure(); });
      Promise.all([fontsReady, Promise.race([Promise.all(frontReady.slice(0, 3)), new Promise((r) => setTimeout(r, 2500))])])
        .then(() => setTimeout(() => go(), Math.max(0, 1900 - (now() - this.start) * 1000)));
      if (RM) this.finish();
    },
    leave() {
      if (this.state !== 'wait') return;
      this.state = 'zoom'; this.zt = now(); this.el.classList.add('is-leaving');
    },
    finish() {
      this.state = 'done'; this.el.remove(); document.body.classList.remove('is-intro');
    },
    update(dt, t) {
      if (this.state === 'done') return;
      // progress counter tracks the real garment decodes
      const ready = loadedAt.filter((x) => x <= t).length / N;
      const want = Math.min(ready, (t - this.start) / 1.6);
      this.shown = Math.max(this.shown, lerp(this.shown, want, damp(6, dt)));
      this.count.textContent = String(Math.round(this.shown * 100)).padStart(3, '0');
      const tx = (ptr.x / innerWidth - 0.5) * -26, ty = (ptr.y / innerHeight - 0.5) * -16;
      this.ox = lerp(this.ox, tx, damp(4, dt)); this.oy = lerp(this.oy, ty, damp(4, dt));
      if (this.state === 'zoom') {
        const k = clamp((t - this.zt) / 1.35, 0, 1);
        this.z = E.io(k);
        if (k >= 1) { this.finish(); return; }
      }
      this.cut.draw(this.z, this.ox * (1 - this.z), this.oy * (1 - this.z));
    },
  };

  /* =========================================================
     PRODUCT PAGE — take one off, turn it around
     ========================================================= */
  const pdp = {
    el: $('#pdp'), fig: $('#pdpFig'), flip: $('#pdpFlip'), isOpen: false, i: 0, rot: 0, target: 0, size: null,
    init() {
      this.set = swapper(this.el);
      $('#pdpClose').addEventListener('click', () => this.close());
      $('#pdpPrev').addEventListener('click', () => this.go(-1));
      $('#pdpNext').addEventListener('click', () => this.go(1));
      $$('.pdp__toggle button', this.el).forEach((b) => b.addEventListener('click', () => { this.target = b.dataset.v === 'back' ? 180 : 0; this.syncToggle(); }));
      $('#pdpSizes').addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        this.size = b.dataset.s; $$('#pdpSizes button').forEach((x) => x.classList.toggle('on', x === b));
      });
      $('#pdpAdd').addEventListener('click', (e) => {
        const p = P[this.i];
        if (!this.size) {
          if (p.sizes.length === 1) this.size = p.sizes[0];
          else { toast('Pick a size first'); $('#pdpSizes').animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 300 }); return; }
        }
        bag.add(product(this.i), this.size, $('.pdp__front', this.el));
        const lab = $('.pdp__addlabel', this.el); lab.textContent = 'Added ✓'; $('#pdpAdd').classList.add('added');
        setTimeout(() => { lab.textContent = 'Add to bag'; $('#pdpAdd').classList.remove('added'); }, 1700);
      });
      // drag to turn it around
      let sx = 0, sr = 0, drag = false;
      this.fig.addEventListener('pointerdown', (e) => { drag = true; sx = e.clientX; sr = this.target; this.fig.setPointerCapture(e.pointerId); });
      this.fig.addEventListener('pointermove', (e) => { if (drag) { this.target = sr + (e.clientX - sx) * 0.6; this.rot = this.target; } });
      const end = () => { if (!drag) return; drag = false; this.target = Math.round(this.target / 180) * 180; this.syncToggle(); };
      this.fig.addEventListener('pointerup', end); this.fig.addEventListener('pointercancel', end);
      addEventListener('keydown', (e) => {
        if (!this.isOpen) return;
        if (e.key === 'Escape') this.close();
        if (e.key === 'ArrowRight') this.go(1);
        if (e.key === 'ArrowLeft') this.go(-1);
      });
    },
    syncToggle() {
      const back = Math.round(((this.target % 360) + 360) % 360) === 180;
      $$('.pdp__toggle button', this.el).forEach((b) => b.classList.toggle('on', (b.dataset.v === 'back') === back));
    },
    fill(i, animate) {
      this.i = i; this.size = null;
      const p = P[i];
      $('.pdp__front', this.el).src = A.front[i];
      $('.pdp__back', this.el).src = A.back[i];
      $('.pdp__front', this.el).alt = `${p.name} in ${p.colour}, front`;
      $('.pdp__back', this.el).alt = `${p.name} in ${p.colour}, back`;
      this.set(pieceData(i), animate);
      $('#pdpSizes').innerHTML = p.sizes.map((s) => `<button data-s="${s}">${s}</button>`).join('');
      if (p.sizes.length === 1) { this.size = p.sizes[0]; $('#pdpSizes button').classList.add('on'); }
    },
    open(i, fromImg) {
      if (this.isOpen) return;
      this.isOpen = true; this.rot = 0; this.target = 0; this.syncToggle();
      this.fill(i, false);
      this.el.hidden = false; document.body.classList.add('is-locked');
      $$('.pdp__toggle, .pdp__hint, .pdp__info, .pdp__close, .pdp__arrows', this.el).forEach((x) => x.classList.add('fade'));
      requestAnimationFrame(() => this.el.classList.add('open'));
      if (!RM) {
        this.el.querySelector('.pdp__bg').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 450, easing: 'ease-out' });
        this.el.querySelector('.pdp__railstub').animate([{ transform: 'scaleX(6)', opacity: 0.6 }, { transform: 'scaleX(1)', opacity: 1 }], { duration: 900, easing: 'cubic-bezier(.22,1,.36,1)' });
        if (fromImg) {
          const s = fromImg.getBoundingClientRect(), d = this.fig.getBoundingClientRect();
          const sc = s.height / d.height;
          this.fig.animate([
            { transform: `${this.baseTransform()} translate(${s.left - d.left}px,${s.top - d.top}px) scale(${sc})` },
            { transform: `${this.baseTransform()} translate(0,0) scale(1)` },
          ], { duration: 900, easing: 'cubic-bezier(.22,1,.36,1)' });
        }
      }
      setTimeout(() => this.el.focus({ preventScroll: true }), 50);
    },
    baseTransform() { return ''; },
    go(dir) {
      const i = (this.i + dir + N) % N;
      this.target = 0; this.rot = 0; this.syncToggle();
      this.fig.animate([{ opacity: 1, transform: 'translateX(0)' }, { opacity: 0, transform: `translateX(${-dir * 40}px)` }], { duration: 180, easing: 'ease-in' }).onfinish = () => {
        this.fill(i, true);
        this.fig.animate([{ opacity: 0, transform: `translateX(${dir * 40}px)` }, { opacity: 1, transform: 'translateX(0)' }], { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' });
      };
      scrollToPiece(i, false); rack.p = i;
    },
    close() {
      if (!this.isOpen) return;
      const i = this.i, target = rack.items[i].firstChild;
      this.el.classList.remove('open');
      const finish = () => { this.el.hidden = true; this.isOpen = false; if (bag.el.hidden && !sv.isOpen) document.body.classList.remove('is-locked'); rack.items[i].focus({ preventScroll: true }); };
      if (RM) return finish();
      // put it back on the rail
      this.isOpen = false; rack.update(0.016, now()); this.isOpen = true;
      const s = target.getBoundingClientRect(), d = this.fig.getBoundingClientRect();
      const sc = s.height / d.height;
      this.flip.style.transform = 'rotateY(0deg)';
      this.fig.animate([{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${s.left - d.left}px,${s.top - d.top}px) scale(${sc})` }], { duration: 650, easing: 'cubic-bezier(.65,0,.35,1)', fill: 'forwards' });
      this.el.querySelector('.pdp__bg').animate([{ opacity: 1 }, { opacity: 0 }], { duration: 650, easing: 'ease-in', fill: 'forwards' }).onfinish = () => {
        this.fig.getAnimations().forEach((a) => a.cancel());
        this.el.querySelector('.pdp__bg').getAnimations().forEach((a) => a.cancel());
        finish();
      };
    },
    update(dt) {
      if (!this.isOpen) return;
      this.rot = lerp(this.rot, this.target, damp(RM ? 60 : 7, dt));
      this.flip.style.transform = `rotateY(${this.rot.toFixed(2)}deg)`;
    },
  };

  /* =========================================================
     TRY-ON — one form, eight pieces
     ========================================================= */
  const tryon = {
    sec: $('#tryon'), fig: $('#tryFig'), imgs: [], p: 0, active: -1,
    init() {
      const mq = new Image(); mq.className = 'mq'; mq.src = A.mannequin; mq.alt = 'A tailor’s form in an ivory kurta, shalwar and chappals'; this.fig.appendChild(mq);
      P.forEach((p, i) => { const im = new Image(); im.className = 'tg'; im.src = A.bare[i]; im.alt = ''; this.fig.appendChild(im); this.imgs.push(im); });
      this.set = swapper($('#tryNow'));
      $('#tryList').innerHTML = P.map((p, i) => `<li data-i="${i}"><span>${pad(i + 1)}</span><span>${p.name}</span></li>`).join('');
      $('#tryList').addEventListener('click', (e) => { const li = e.target.closest('li'); if (li) this.scrollTo(+li.dataset.i); });
      $('#tryView').addEventListener('click', () => pdp.open(clamp(Math.round(this.p), 0, N - 1), this.imgs[clamp(Math.round(this.p), 0, N - 1)]));
    },
    scrollTo(i) {
      const dist = this.sec.offsetHeight - innerHeight;
      window.scrollTo({ top: this.sec.offsetTop + (i / (N - 1)) * dist + 1, behavior: RM ? 'auto' : 'smooth' });
    },
    update(dt) {
      const r = this.sec.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return;
      const target = sectionProgress(this.sec) * (N - 1);
      this.p += (target - this.p) * damp(RM ? 60 : 8, dt);
      const m = mobile();
      for (let i = 0; i < N; i++) {
        const e = i - this.p, ae = Math.abs(e);
        const im = this.imgs[i];
        if (ae > 1.7) { im.style.opacity = 0; im.style.visibility = 'hidden'; continue; }
        im.style.visibility = 'visible';
        const near = clamp(ae, 0, 1);
        const x = e * (m ? 92 : 118);
        const lift = -E.smooth(near) * 9;
        const sc = 1 - E.smooth(near) * 0.28;
        let op = ae < 1 ? 1 - E.smooth(near) * 0.82 : 0.18 * clamp((1.7 - ae) / 0.7, 0, 1);
        im.style.opacity = op.toFixed(3);
        im.style.transform = `translate(${x.toFixed(2)}%, ${lift.toFixed(2)}%) scale(${sc.toFixed(4)}) rotate(${(e * 5).toFixed(2)}deg)`;
        im.style.zIndex = 10 - Math.round(ae * 4);
      }
      const act = clamp(Math.round(this.p), 0, N - 1);
      if (act !== this.active) {
        const first = this.active < 0; this.active = act;
        const p = P[act];
        this.set({ idx: `${pad(act + 1)} / ${pad(N)} · Try it on`, name: p.name, colour: `in ${p.colour}`, price: fmt(p.price) }, !first);
        $$('#tryList li').forEach((li, k) => li.classList.toggle('on', k === act));
      }
    },
  };

  /* =========================================================
     WOVEN ONCE — letters as windows, fly through, lookbook with diagonal wipes
     ========================================================= */
  const woven = {
    sec: $('#woven'), scenes: [], caps: [], gs: [], sw: [], snow: [],
    init() {
      const wrap = $('#scenes'), capWrap = $('#caps');
      KW.LOOKS.forEach((lk, i) => {
        const pi = P.findIndex((p) => p.id === lk.piece);
        const sc = document.createElement('div');
        sc.className = 'scene';
        sc.innerHTML = `<img class="scene__img" src="${A.scenes[lk.scene]}" alt="${lk.place}">
          <div class="scene__rail"><svg preserveAspectRatio="none" viewBox="0 0 100 100"><path d="M-2,${i === 1 ? 23 : 21} L76,${i === 1 ? 26 : 24.5}" stroke="#14110e" stroke-width=".35" vector-effect="non-scaling-stroke" style="stroke-width:3px"/></svg>
          <img class="scene__g" src="${A.front[pi]}" alt=""></div>`;
        wrap.appendChild(sc);
        this.scenes.push(sc); this.gs.push(sc.querySelector('.scene__g')); this.sw.push({ a: 0, v: 0 });
        const p = P[pi];
        const cap = document.createElement('div');
        cap.className = 'cap' + (lk.scene === 'fog' ? ' cap--dark' : '');
        cap.innerHTML = `<div class="mono">${pad(i + 1)} / ${pad(KW.LOOKS.length)} · Lookbook</div><h3>${lk.place}</h3><div class="urdu">${lk.urduPlace}</div><p>${lk.line}</p>
          <button class="cap__buy"><img src="${A.front[pi]}" alt=""><span><b>${p.name} in ${p.colour}</b><span class="mono">${fmt(p.price)}</span></span><span class="pill">View</span></button>`;
        cap.querySelector('.cap__buy').addEventListener('click', () => pdp.open(pi, this.gs[i]));
        capWrap.appendChild(cap); this.caps.push(cap);
      });
      this.cut = new Cutout($('#cut'), { color: '#ebe6dd', widthFrac: 0.84, yFrac: 0.52 });
      fontsReady.then(() => this.cut.measure());
      this.snowC = $('#snow'); this.sctx = this.snowC.getContext('2d');
      const R = KW.rng(9);
      for (let i = 0; i < 220; i++) this.snow.push({ x: R(), y: R(), r: 0.6 + R() * 2.2, v: 0.04 + R() * 0.09, ph: R() * 6.28 });
      this.resize();
      this.top = $('.woven__line--top'); this.bot = $('.woven__line--bottom'); this.count = $('#lookCount');
    },
    resize() {
      this.cut && this.cut.resize();
      const d = Math.min(devicePixelRatio || 1, 2), r = this.snowC.getBoundingClientRect();
      this.snowC.width = r.width * d; this.snowC.height = r.height * d; this.sdpr = d;
      const m = mobile(), H = innerHeight, W = innerWidth;
      this.gs.forEach((g, i) => {
        const h = H * (m ? 0.42 : 0.56), w = h * 460 / 660;
        const hx = W * (m ? 0.58 : 0.6), hy = H * ((i === 1 ? 23 : 21) + (hx / W) * 100 * ((i === 1 ? 3 : 3.5) / 78)) / 100;
        g.style.width = w + 'px'; g.style.height = h + 'px';
        g.dataset.x = hx - w / 2; g.dataset.y = hy - h * 0.006;
      });
    },
    update(dt, t) {
      const r = this.sec.getBoundingClientRect();
      const vis = r.bottom > 0 && r.top < innerHeight;
      this.visible = vis;
      if (!vis) return;
      const p = sectionProgress(this.sec);
      // phase 1: letters
      const z = clamp((p - 0.05) / 0.27, 0, 1);
      const zz = E.io(z);
      const ox = (ptr.x / innerWidth - 0.5) * -18;
      if (z < 1) { this.cut.c.style.visibility = 'visible'; this.cut.draw(zz, ox * (1 - zz), 0); }
      else this.cut.c.style.visibility = 'hidden';
      const lo = clamp(1 - z * 3.2, 0, 1);
      this.top.style.opacity = lo; this.top.style.transform = `translateY(${-z * 60}px)`;
      this.bot.style.opacity = lo; this.bot.style.transform = `translateY(${z * 60}px)`;
      // wipes
      const w1 = E.io(clamp((p - 0.5) / 0.12, 0, 1)), w2 = E.io(clamp((p - 0.76) / 0.12, 0, 1));
      const clip = (w) => { const xt = 130 - 165 * w, xb = xt - 35; return `polygon(${xt}% 0, 100% 0, 100% 100%, ${xb}% 100%)`; };
      this.scenes[1].style.clipPath = clip(w1); this.scenes[2].style.clipPath = clip(w2);
      this.scenes[1].style.visibility = w1 > 0 ? 'visible' : 'hidden';
      this.scenes[2].style.visibility = w2 > 0 ? 'visible' : 'hidden';
      const px = (ptr.x / innerWidth - 0.5) * -14, py = (ptr.y / innerHeight - 0.5) * -10;
      const sImg = (i, s, dx) => { this.scenes[i].firstElementChild.style.transform = `translate(${(px + dx).toFixed(2)}px,${py.toFixed(2)}px) scale(${s.toFixed(4)})`; };
      sImg(0, 1.22 - 0.22 * zz, -w1 * 60); sImg(1, 1.12 - 0.12 * w1, -w2 * 60); sImg(2, 1.12 - 0.12 * w2, 0);
      // garments in the landscapes
      const wind = Math.sin(t * 0.7) * 3 + (ptr.x / innerWidth - 0.5) * 6;
      this.gs.forEach((g, i) => {
        const sw = this.sw[i];
        if (!RM) { sw.v += (-26 * (sw.a - wind) - 2 * sw.v) * dt; sw.a += sw.v * dt; }
        const enter = i === 0 ? clamp((z - 0.6) / 0.4, 0, 1) : i === 1 ? w1 : w2;
        const drop = (1 - E.out3(enter)) * -140;
        g.style.transform = `translate(${g.dataset.x}px,${(+g.dataset.y + drop).toFixed(1)}px) rotate(${sw.a.toFixed(2)}deg)`;
        g.style.opacity = enter;
      });
      // captions
      const on = [p >= 0.33 && p < 0.53, p >= 0.62 && p < 0.79, p >= 0.88];
      this.caps.forEach((c, i) => c.classList.toggle('on', on[i]));
      const cur = w2 > 0.5 ? 2 : w1 > 0.5 ? 1 : 0;
      this.count.textContent = `${pad(cur + 1)} / ${pad(KW.LOOKS.length)}`;
      this.count.classList.toggle('on', z >= 1);
      this.count.classList.toggle('dark', cur === 1);
      this.darkUnderNav = z > 0.9 && cur !== 1 && r.top <= 0;
      // snow
      const dens = z < 0.02 ? 0.25 : lerp(lerp(0.45, 0.05, w1), 1, w2);
      this.drawSnow(dt, t, dens, wind);
    },
    drawSnow(dt, t, dens, wind) {
      const c = this.sctx, W = this.snowC.width / this.sdpr, H = this.snowC.height / this.sdpr;
      c.setTransform(this.sdpr, 0, 0, this.sdpr, 0, 0); c.clearRect(0, 0, W, H);
      if (RM) return;
      const n = Math.floor(this.snow.length * dens);
      c.fillStyle = '#fff';
      for (let i = 0; i < n; i++) {
        const f = this.snow[i];
        f.y += f.v * dt * (0.6 + f.r * 0.3); f.x += ((wind * 0.004) + Math.sin(t + f.ph) * 0.006) * dt * f.r;
        if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
        if (f.x > 1.02) f.x = -0.02; if (f.x < -0.02) f.x = 1.02;
        c.globalAlpha = 0.35 + f.r * 0.2;
        c.beginPath(); c.arc(f.x * W, f.y * H, f.r, 0, 6.283); c.fill();
      }
      c.globalAlpha = 1;
    },
  };

  /* =========================================================
     STORE — walk-through room with a camera
     ========================================================= */
  const store = {
    view: 'store', sel: null, wg: [], wsw: [], rects: null,
    init() {
      this.vp = $('#storeView'); this.room = $('#room');
      const rail = $('#wallRail');
      P.forEach((p, i) => {
        const b = document.createElement('button'); b.className = 'wg'; b.type = 'button';
        b.setAttribute('aria-label', `${p.name} in ${p.colour}`);
        b.innerHTML = `<img src="${A.front[i]}" alt="">`;
        b.addEventListener('click', () => this.select({ type: 'piece', i }, b));
        rail.appendChild(b); this.wg.push(b); this.wsw.push({ a: 0, v: 0 });
      });
      const shelf = (el, list) => list.forEach((it) => {
        const b = document.createElement('button'); b.className = 'shelf'; b.type = 'button';
        b.setAttribute('aria-label', `${it.name}, ${it.colour}`);
        b.innerHTML = `<img src="${A.store[it.id]}" alt=""><span class="shelf__tag">${it.name}</span>`;
        b.addEventListener('click', () => this.select({ type: 'item', id: it.id }, b));
        el.appendChild(b);
      });
      shelf($('#shelfKhussa'), KW.STORE.khussa);
      shelf($('#shelfAcc'), KW.STORE.accessories);
      $$('.store__pills button').forEach((b) => b.addEventListener('click', () => this.setView(b.dataset.view)));
      this.card = $('#storeCard');
      this.vp.addEventListener('pointermove', (e) => this.brush(e));
      new IntersectionObserver((ents) => ents.forEach((en) => {
        if (en.isIntersecting && !this.entered) { this.entered = true; this.enter(); }
      }), { threshold: 0.35 }).observe(this.vp);
      this.layout();
    },
    layout() {
      const vw = this.vp.clientWidth, vh = this.vp.clientHeight, m = mobile();
      const Wr = m ? 560 : Math.min(980, vw * 0.74), Hr = m ? 480 : Math.min(640, vh * 0.86), Dr = Wr;
      const Pp = m ? 700 : 1100;
      this.vp.style.perspective = Pp + 'px';
      this.dims = { W: Wr, H: Hr, D: Dr, P: Pp, vw, vh };
      const set = (sel, w, h, tf) => { const el = $(sel, this.room); el.style.width = w + 'px'; el.style.height = h + 'px'; el.style.transform = `translate(-50%,-50%) ${tf}`; };
      set('.wall--back', Wr, Hr, `translateZ(${-Dr / 2}px)`);
      set('.wall--left', Dr, Hr, `translateX(${-Wr / 2}px) rotateY(90deg)`);
      set('.wall--right', Dr, Hr, `translateX(${Wr / 2}px) rotateY(-90deg)`);
      set('.floor', Wr, Dr, `translateY(${Hr / 2}px) rotateX(90deg)`);
      // garment sizes on the back wall
      const railW = Wr * 0.84, slot = railW / N, gw = slot * 1.62;
      this.wg.forEach((b, i) => { b.style.width = gw + 'px'; b.style.left = (i + 0.5) * slot - gw / 2 + 'px'; });
      this.applyView(true);
    },
    camFor(v) {
      const { W, D, P: Pp, vw } = this.dims, m = mobile();
      // keep every plane of the room in front of the camera: nearest edge stays at 86% of the perspective distance
      const tzFor = (wallW, frac) => { const sc = (vw * frac) / wallW; const z = Pp - Pp / sc; return clamp(z + D / 2, -700, Pp * 0.86 - Math.max(W, D) / 2); };
      if (v === 'store') return { tz: m ? tzFor(W, 0.72) : tzFor(W, 0.5), ry: 0 };
      if (v === 'rail') return { tz: tzFor(W, m ? 1.02 : 0.9), ry: 0 };
      if (v === 'khussa') return { tz: tzFor(D, m ? 1.02 : 0.88), ry: -90 };
      return { tz: tzFor(D, m ? 1.02 : 0.88), ry: 90 };
    },
    applyView(instant) {
      const c = this.camFor(this.view);
      if (instant) this.room.style.transition = 'none';
      this.room.style.transform = `translateZ(${c.tz.toFixed(1)}px) rotateY(${c.ry}deg)`;
      if (instant) { void this.room.offsetWidth; this.room.style.transition = ''; }
      $$('.wall', this.room).forEach((w) => {
        const k = w.dataset.wall;
        w.classList.toggle('hide', this.view !== 'store' && k !== this.view && !(this.view === 'rail' && k !== 'rail' && false));
      });
      this.rects = null;
    },
    enter() {
      if (RM) return;
      const c = this.camFor('store');
      this.room.style.transition = 'none';
      this.room.style.transform = `translateZ(${c.tz - 500}px) rotateY(-14deg)`;
      void this.room.offsetWidth;
      this.room.style.transition = 'transform 2s cubic-bezier(.22,1,.36,1)';
      this.room.style.transform = `translateZ(${c.tz}px) rotateY(0deg)`;
      setTimeout(() => { this.room.style.transition = ''; }, 2100);
    },
    setView(v) {
      if (v !== this.view) this.deselect();
      this.view = v;
      $$('.store__pills button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.view === v)));
      this.applyView(false);
    },
    select(ref, el) {
      const wall = ref.type === 'piece' ? 'rail' : storeById[ref.id].kind === 'khussa' ? 'khussa' : 'acc';
      if (this.view !== wall) this.setView(wall);
      this.deselect();
      this.sel = ref; el.classList.add('sel');
      if (ref.type === 'piece') {
        $('#wallRail').classList.add('has-sel');
        this.wg.forEach((b, i) => {
          const d = i - ref.i;
          b.style.translate = d === 0 ? '0 14px' : `${Math.sign(d) * (mobile() ? 16 : 26)}px 0`;
          b.style.scale = d === 0 ? '1.22' : '1';
          b.style.zIndex = d === 0 ? 5 : 1;
        });
      }
      this.showCard(ref);
    },
    deselect() {
      $$('.sel', this.room).forEach((x) => x.classList.remove('sel'));
      $('#wallRail').classList.remove('has-sel');
      this.wg.forEach((b) => { b.style.translate = ''; b.style.scale = ''; b.style.zIndex = ''; });
      this.sel = null; this.card.hidden = true;
    },
    showCard(ref) {
      const pr = product(ref.type === 'piece' ? ref.i : ref.id);
      let size = pr.sizes.length === 1 ? pr.sizes[0] : null;
      this.card.innerHTML = `<button class="x" aria-label="Close">✕</button>
        <div class="mono">${pr.cat} · Winter ’26</div><h4>${pr.name} <em>in ${pr.colour}</em></h4><div class="urdu">${pr.urdu}</div>
        <span class="price">${fmt(pr.price)}</span>
        <div class="mono" style="margin-bottom:8px">Select size</div>
        <div class="sizes">${pr.sizes.map((s) => `<button data-s="${s}" class="${s === size ? 'on' : ''}">${s}</button>`).join('')}</div>
        <button class="btn btn--dark add"><span>Add to bag</span><span>${fmt(pr.price)}</span></button>
        ${ref.type === 'piece' ? `<div class="row"><button class="btn btn--ghost view">Turn it around</button></div>` : ''}`;
      this.card.hidden = false;
      this.card.querySelector('.x').onclick = () => this.deselect();
      this.card.querySelector('.sizes').onclick = (e) => {
        const b = e.target.closest('button'); if (!b) return; size = b.dataset.s;
        $$('.sizes button', this.card).forEach((x) => x.classList.toggle('on', x === b));
      };
      const add = this.card.querySelector('.add');
      add.onclick = () => {
        if (!size) { toast('Pick a size first'); return; }
        bag.add(pr, size, add);
        add.classList.add('added'); add.firstElementChild.textContent = 'Added to bag ✓';
        setTimeout(() => { add.classList.remove('added'); add.firstElementChild.textContent = 'Add to bag'; }, 1800);
      };
      const v = this.card.querySelector('.view');
      if (v) v.onclick = () => pdp.open(ref.i, this.wg[ref.i].firstChild);
    },
    brush(e) {
      if (RM) return;
      if (!this.rects) this.rects = this.wg.map((b) => b.getBoundingClientRect());
      const x = e.clientX, y = e.clientY, px = x - ptr.vx;
      this.rects.forEach((r, i) => {
        if (y < r.top || y > r.bottom) return;
        const cx = r.left + r.width / 2;
        if ((px - cx) * (x - cx) <= 0 && px !== x) this.wsw[i].v += clamp(ptr.vx, -40, 40) * 4;
        else if (x > r.left && x < r.right) this.wsw[i].v += ptr.vx * 0.5;
      });
    },
    update(dt) {
      if (RM) return;
      const r = this.vp.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
      this.wg.forEach((b, i) => {
        const s = this.wsw[i];
        s.v += (-30 * s.a - 2.2 * s.v) * dt; s.a += s.v * dt;
        b.style.transform = `rotate(${s.a.toFixed(2)}deg)`;
      });
    },
  };
  addEventListener('scroll', () => { store.rects = null; }, { passive: true });
  $('#room').addEventListener('transitionend', () => { store.rects = null; });

  /* =========================================================
     STORIES — shoppable, Instagram-style
     ========================================================= */
  const pi = (id) => P.findIndex((p) => p.id === id);
  const GROUPS = [
    { id: 'new', title: 'New in', cover: () => ({ img: A.front[pi('ajrak-kurta')], bg: '#e9e3d8' }), slides: [
      { bg: { color: '#e9e3d8' }, line: 30, items: [{ g: pi('khes-kurta'), x: 26, y: 29, w: 44 }, { g: pi('khaddar-kurta'), x: 76, y: 29, w: 44 }, { g: pi('ajrak-kurta'), x: 50, y: 29.5, w: 60, z: 2 }],
        text: { pos: 'top', eyebrow: 'New on the rail', title: 'Eight pieces for eight weeks of winter.', dark: true }, tags: [pi('ajrak-kurta')], time: '2h' },
      { bg: { color: '#1d2a5c' }, dress: { g: pi('ajrak-kurta'), x: 50, y: 18, h: 78 },
        text: { pos: 'top', eyebrow: 'Block by block', title: 'Ajrak, the Sindhi way.', urdu: 'اجرک' }, tags: [pi('ajrak-kurta')], time: '2h' },
      { bg: { color: '#2b2a2c' }, items: [{ g: pi('khes-kurta'), x: 50, y: -40, w: 230, still: true }],
        text: { pos: 'bottom', eyebrow: 'Close up', title: 'Khes, from the blanket chest.', urdu: 'کھیس' }, tags: [pi('khes-kurta')], time: '1h' },
    ] },
    { id: 'hunza', title: 'Hunza', cover: () => ({ img: A.scenes.north, cover: true }), slides: [
      { bg: { scene: 'north' }, line: 34, items: [{ g: pi('karandi-shawl'), x: 58, y: 33.5, w: 62 }],
        text: { pos: 'top', eyebrow: 'Hunza · −9° at four', title: 'The wind comes down off the glacier.', urdu: 'ہنزہ' }, tags: [pi('karandi-shawl')], time: '5h' },
      { bg: { color: '#2a2825' }, items: [{ g: pi('karandi-shawl'), x: 50, y: -170, w: 250, still: true }],
        text: { pos: 'top', eyebrow: 'Karandi wool', title: 'Hand-twisted fringe.' }, tags: [pi('karandi-shawl')], time: '5h' },
    ] },
    { id: 'lahore', title: 'Lahore fog', cover: () => ({ img: A.scenes.fog, cover: true }), slides: [
      { bg: { scene: 'fog' }, line: 32, items: [{ g: pi('khaddar-kurta'), x: 56, y: 31.5, w: 60 }],
        text: { pos: 'top', eyebrow: 'Lahore · 7:40 am', title: 'You hear the city before you see it.', urdu: 'لاہور', dark: true }, tags: [pi('khaddar-kurta')], time: '8h' },
      { bg: { color: '#efe2c8' }, dress: { g: pi('cable-sweater'), x: 50, y: 18, h: 78 },
        text: { pos: 'top', eyebrow: 'Tag the whole look', title: 'Over the kurta, the way abba wore it.', dark: true }, tags: [pi('cable-sweater'), pi('khaddar-kurta')], time: '8h' },
    ] },
    { id: 'mehndi', title: 'Mehndi', cover: () => ({ img: A.front[pi('velvet-waistcoat')], bg: '#4a1119' }), slides: [
      { bg: { color: '#3d0e15', bokeh: true }, dress: { g: pi('velvet-waistcoat'), x: 50, y: 18, h: 78 },
        text: { pos: 'top', eyebrow: 'Mehndi season', title: 'Velvet, tilla, and a long night.', urdu: 'مہندی' }, tags: [pi('velvet-waistcoat'), pi('phulkari-shawl'), 'khussa-gold'], time: '12h' },
      { bg: { color: '#4a1119', bokeh: true }, line: 30, items: [{ g: pi('phulkari-shawl'), x: 50, y: 29.5, w: 70 }],
        text: { pos: 'bottom', eyebrow: 'Phulkari', title: 'Made to be handed down.', urdu: 'پھلکاری' }, tags: [pi('phulkari-shawl')], time: '12h' },
    ] },
    { id: 'khussa', title: 'Khussa', cover: () => ({ img: A.store['khussa-gold'], bg: '#d9c3a0' }), slides: [
      { bg: { color: '#d9c3a0' }, items: [{ s: 'khussa-maroon', x: 50, y: 22, w: 78 }, { s: 'khussa-gold', x: 46, y: 42, w: 84 }, { s: 'khussa-tan', x: 54, y: 62, w: 78 }],
        text: { pos: 'top', eyebrow: 'From the Multan lanes', title: 'Tilla, velvet, leather.', dark: true, urdu: 'کھسہ' }, tags: ['khussa-gold', 'khussa-maroon', 'khussa-tan'], time: '1d' },
    ] },
    { id: 'murree', title: 'Murree', cover: () => ({ img: A.scenes.snow, cover: true }), slides: [
      { bg: { scene: 'snow' }, line: 33, items: [{ g: pi('quilted-jacket'), x: 56, y: 32.5, w: 62 }], snow: true,
        text: { pos: 'top', eyebrow: 'Murree · first snow', title: 'Chai on the porch, nobody in a hurry.', urdu: 'مری' }, tags: [pi('quilted-jacket')], time: '1d' },
      { bg: { color: '#5a3c29' }, items: [{ back: pi('quilted-jacket'), x: 50, y: 18, w: 84 }],
        text: { pos: 'bottom', eyebrow: 'Turn it around', title: 'Rust piping, all the way round.' }, tags: [pi('quilted-jacket')], time: '1d' },
    ] },
  ];

  const sv = {
    el: $('#sv'), frame: $('#svFrame'), stage: $('#svStage'), bars: $('#svBars'), tagsEl: $('#svTags'), sheet: $('#svSheet'),
    isOpen: false, g: 0, s: 0, t: 0, paused: false, hold: false, seen: new Set(), dur: 5.5,
    init() {
      const row = $('#stories');
      row.innerHTML = GROUPS.map((g, i) => {
        const c = g.cover();
        const st = c.cover ? `background-image:url(${c.img});background-size:cover` : `background:${c.bg} url(${c.img}) 50% 18%/86% auto no-repeat`;
        return `<button class="story-dot" data-g="${i}" aria-label="Open story: ${g.title}"><span class="story-dot__ring"><span style="${st}"></span></span><span class="story-dot__label">${g.title}</span></button>`;
      }).join('');
      row.addEventListener('click', (e) => { const b = e.target.closest('.story-dot'); if (b) this.open(+b.dataset.g); });
      $('#svClose').addEventListener('click', () => this.close());
      $('#svPause').addEventListener('click', () => { this.paused = !this.paused; $('#svPause').textContent = this.paused ? '▶' : '❚❚'; });
      $('#svPrevGroup').addEventListener('click', () => this.group(-1));
      $('#svNextGroup').addEventListener('click', () => this.group(1));
      $('.sv__backdrop').addEventListener('click', () => this.close());
      $('#svLike').addEventListener('click', (e) => { e.currentTarget.classList.toggle('liked'); e.currentTarget.textContent = e.currentTarget.classList.contains('liked') ? '♥' : '♡'; });
      $('#svShare').addEventListener('click', () => this.share());
      // tap, hold, swipe
      let sx = 0, sy = 0, st = 0, zone = null, pid = null;
      this.frame.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.sv__tags, .sv__sheet, .sv__head, .sv__foot')) return;
        sx = e.clientX; sy = e.clientY; st = now(); pid = e.pointerId;
        zone = e.target.closest('.sv__tap--l') ? 'l' : 'r';
        this.holdT = setTimeout(() => { this.hold = true; }, 200);
      });
      const up = (e) => {
        if (pid === null || e.pointerId !== pid) return;
        pid = null; clearTimeout(this.holdT);
        const dx = e.clientX - sx, dy = e.clientY - sy, held = this.hold; this.hold = false;
        if (dy > 90 && Math.abs(dy) > Math.abs(dx)) return this.close();
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy)) return this.group(dx < 0 ? 1 : -1);
        if (!held && Math.hypot(dx, dy) < 12) this.step(zone === 'l' ? -1 : 1);
      };
      this.frame.addEventListener('pointerup', up);
      this.frame.addEventListener('pointercancel', () => { pid = null; clearTimeout(this.holdT); this.hold = false; });
      addEventListener('keydown', (e) => {
        if (!this.isOpen) return;
        if (e.key === 'Escape') { if (!this.sheet.hidden) this.closeSheet(); else this.close(); }
        if (e.key === 'ArrowRight') this.step(1);
        if (e.key === 'ArrowLeft') this.step(-1);
        if (e.key === ' ') { e.preventDefault(); this.paused = !this.paused; }
      });
    },
    open(g) {
      this.isOpen = true; this.el.hidden = false; document.body.classList.add('is-locked');
      this.paused = false; $('#svPause').textContent = '❚❚';
      this.show(g, 0);
    },
    close() {
      if (!this.isOpen) return;
      this.isOpen = false; this.closeSheet(true);
      this.el.hidden = true; this.stage.innerHTML = '';
      if (bag.el.hidden && !pdp.isOpen) document.body.classList.remove('is-locked');
    },
    group(dir) {
      const g = this.g + dir;
      if (g < 0) return this.show(0, 0);
      if (g >= GROUPS.length) return this.close();
      this.frame.classList.remove('turn-next', 'turn-prev'); void this.frame.offsetWidth;
      if (!RM) this.frame.classList.add(dir > 0 ? 'turn-next' : 'turn-prev');
      setTimeout(() => this.show(g, 0), RM ? 0 : 190);
    },
    step(dir) {
      const G = GROUPS[this.g];
      const s = this.s + dir;
      if (s < 0) { if (this.g > 0) this.group(-1); else this.show(this.g, 0); return; }
      if (s >= G.slides.length) return this.group(1);
      this.show(this.g, s);
    },
    show(g, s) {
      this.g = g; this.s = s; this.t = 0; this.closeSheet(true);
      const G = GROUPS[g], S = G.slides[s];
      this.seen.add(g);
      $$('.story-dot').forEach((d, i) => d.classList.toggle('seen', this.seen.has(i)));
      const c = G.cover();
      $('#svAvatar').style.background = c.cover ? `url(${c.img}) center/cover` : `${c.bg} url(${c.img}) 50% 18%/86% auto no-repeat`;
      $('#svTitle').textContent = '· ' + G.title; $('#svTime').textContent = S.time || '';
      this.bars.innerHTML = G.slides.map((_, k) => `<i><b style="transform:scaleX(${k < s ? 1 : 0})"></b></i>`).join('');
      this.bar = this.bars.children[s].firstChild;
      this.stage.innerHTML = '';
      this.stage.appendChild(this.renderSlide(S));
      this.tagsEl.innerHTML = '';
      clearTimeout(this.tagT);
      this.tagT = setTimeout(() => this.renderTags(S.tags || []), RM ? 0 : 700);
      $('#svPrevGroup').style.visibility = g > 0 ? 'visible' : 'hidden';
    },
    renderSlide(S) {
      const sl = document.createElement('div'); sl.className = 'slide';
      let h = '';
      if (S.bg.scene) h += `<img class="slide__bg" src="${A.scenes[S.bg.scene]}" alt="">`;
      else {
        let bk = '';
        if (S.bg.bokeh) { const R = KW.rng(3); for (let i = 0; i < 16; i++) bk += `radial-gradient(circle at ${Math.round(R() * 100)}% ${Math.round(R() * 100)}%, rgba(255,196,110,${(0.15 + R() * 0.25).toFixed(2)}) 0, transparent ${Math.round(3 + R() * 6)}%),`; }
        h += `<div class="slide__fill" style="background:${bk}${S.bg.color}"></div>`;
      }
      if (S.line != null) h += `<div class="slide__item" style="left:-4%;right:12%;top:${S.line}%;height:3px;background:#15120f;border-radius:2px"></div>`;
      (S.items || []).forEach((it, k) => {
        const src = it.g != null ? A.front[it.g] : it.back != null ? A.back[it.back] : A.store[it.s];
        const cls = it.still || it.s ? 'slide__item' : 'slide__item slide__sway';
        h += `<img class="${cls}" src="${src}" alt="" style="left:${it.x - it.w / 2}%;top:${it.y}%;width:${it.w}%;z-index:${it.z || 1};animation-delay:${k * 0.12}s">`;
      });
      if (S.dress) {
        const d = S.dress;
        h += `<div class="slide__item" style="left:50%;top:${d.y}%;height:${d.h}%;aspect-ratio:460/1120;transform:translateX(-50%);margin-left:${d.x - 50}%">
          <img src="${A.mannequin}" alt="" style="position:absolute;inset:0;width:100%;height:100%">
          <img src="${A.bare[d.g]}" alt="" style="position:absolute;left:0;width:100%;top:9.821%;height:58.93%"></div>`;
      }
      if (S.text) {
        const T = S.text;
        h += `<div class="slide__text ${T.dark ? 'dark' : ''}" style="${T.pos === 'top' ? 'top:12%' : 'bottom:25%'}"><div class="mono">${T.eyebrow}</div><h4>${T.title}</h4>${T.urdu ? `<div class="urdu">${T.urdu}</div>` : ''}</div>`;
      }
      sl.innerHTML = h;
      if (S.snow && !RM) {
        const cv = document.createElement('canvas'); cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none'; sl.appendChild(cv);
        this.snowCv = cv;
      } else this.snowCv = null;
      return sl;
    },
    renderTags(tags) {
      this.tagsEl.innerHTML = tags.map((ref, k) => {
        const pr = product(ref);
        const inBag = bag.items.some((x) => x.key === pr.key);
        return `<div class="tag" style="animation-delay:${k * 0.12}s" data-ref="${typeof ref === 'number' ? ref : ref}" data-type="${typeof ref}">
          <span class="tag__img" style="background-image:url(${pr.thumb})"></span>
          <span class="tag__txt"><span class="mono">Khaadi · Winter ’26</span><b>${pr.name}</b><span>${fmt(pr.price)}</span></span>
          <button class="tag__add ${inBag ? 'done' : ''}" aria-label="Add ${pr.name} to bag">${inBag ? '✓' : '+'}</button></div>`;
      }).join('');
      $$('.tag', this.tagsEl).forEach((el) => {
        const ref = el.dataset.type === 'number' ? +el.dataset.ref : el.dataset.ref;
        el.addEventListener('click', () => this.openSheet(ref, el));
      });
    },
    openSheet(ref, tagEl) {
      const pr = product(ref);
      this.paused = true; this.sheetRef = ref;
      let size = pr.sizes.length === 1 ? pr.sizes[0] : null;
      this.sheet.innerHTML = `<div class="grab"></div>
        <div class="top"><span class="tag__img" style="background-image:url(${pr.thumb})"></span><div><div class="mono">${pr.cat} · ${pr.colour}</div><h5>${pr.name}</h5><span class="price">${fmt(pr.price)}</span></div><button class="x" aria-label="Close">✕</button></div>
        <div class="mono" style="margin-bottom:8px;color:var(--muted)">Pick a size</div>
        <div class="sizes">${pr.sizes.map((s) => `<button data-s="${s}" class="${s === size ? 'on' : ''}">${s}</button>`).join('')}</div>
        <button class="btn btn--dark"><span>Add to bag · keep watching</span></button>`;
      this.sheet.hidden = false;
      this.sheet.querySelector('.x').onclick = () => this.closeSheet();
      this.sheet.querySelector('.sizes').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; size = b.dataset.s; $$('.sizes button', this.sheet).forEach((x) => x.classList.toggle('on', x === b)); };
      this.sheet.querySelector('.btn').onclick = (e) => {
        if (!size) { toast('Pick a size first'); return; }
        bag.add(pr, size, e.currentTarget);
        const add = tagEl.querySelector('.tag__add'); add.classList.add('done'); add.textContent = '✓';
        toast(`${pr.name} added — keep watching`);
        this.closeSheet();
      };
    },
    closeSheet(silent) {
      if (this.sheet.hidden) return;
      this.sheet.hidden = true; this.sheet.innerHTML = '';
      if (!silent) this.paused = false;
    },
    share() {
      const G = GROUPS[this.g];
      const data = { title: `Khaadi winter concept · ${G.title}`, text: 'A shoppable winter story (design concept).', url: location.href.split('#')[0] + '#rail' };
      this.paused = true;
      const done = () => { this.paused = false; };
      if (navigator.share) navigator.share(data).then(done, done);
      else if (navigator.clipboard) navigator.clipboard.writeText(data.url).then(() => { toast('Link copied'); done(); }, () => { toast('Copy failed'); done(); });
      else { toast(data.url); done(); }
    },
    update(dt, t) {
      if (!this.isOpen) return;
      if (!this.paused && !this.hold && this.sheet.hidden) this.t += dt;
      const k = clamp(this.t / this.dur, 0, 1);
      if (this.bar) this.bar.style.transform = `scaleX(${k.toFixed(4)})`;
      if (k >= 1) this.step(1);
      if (this.snowCv) {
        const cv = this.snowCv, d = Math.min(devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
        if (cv.width !== Math.round(w * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); this.flakes = woven.snow.slice(0, 90).map((f) => ({ ...f })); }
        const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0); c.clearRect(0, 0, w, h); c.fillStyle = '#fff';
        this.flakes.forEach((f) => {
          f.y += f.v * dt; f.x += Math.sin(t + f.ph) * 0.01 * dt; if (f.y > 1.02) f.y = -0.02;
          c.globalAlpha = 0.4 + f.r * 0.2; c.beginPath(); c.arc(f.x * w, f.y * h, f.r * 0.9, 0, 6.283); c.fill();
        });
      }
    },
  };

  /* =========================================================
     NEWSLETTER + FOOTER
     ========================================================= */
  $('#letterForm').addEventListener('submit', (e) => {
    e.preventDefault();
    toast('Thank you. This is a concept page, so nothing was sent.');
    e.target.reset();
  });
  const foot = $('#footMark');
  foot.style.backgroundImage = `url(${A.ajrak})`;
  let fx = 0, fy = 0;
  function footUpdate(dt, t) {
    const r = foot.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) return;
    fx = lerp(fx, (ptr.x - r.left) * -0.25, damp(3, dt)); fy = lerp(fy, (ptr.y - r.top) * -0.25, damp(3, dt));
    foot.style.backgroundPosition = `${(fx + t * 8).toFixed(1)}px ${(fy).toFixed(1)}px`;
  }

  /* =========================================================
     NAV contrast + keyboard + resize
     ========================================================= */
  const nav = $('.nav');
  function navUpdate() {
    const fr = $('.foot').getBoundingClientRect();
    const dark = (woven.visible && woven.darkUnderNav) || fr.top < 40;
    nav.classList.toggle('on-dark', !!dark);
  }
  addEventListener('keydown', (e) => {
    if (pdp.isOpen || sv.isOpen || !bag.el.hidden) return;
    if (e.target.matches('input, textarea')) return;
    const r = rack.sec.getBoundingClientRect();
    if (r.top <= 1 && r.bottom >= innerHeight - 1) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); scrollToPiece(clamp(rack.active + 1, 0, N - 1)); }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); scrollToPiece(clamp(rack.active - 1, 0, N - 1)); }
    }
  });
  let rsT;
  addEventListener('resize', () => {
    clearTimeout(rsT);
    rsT = setTimeout(() => { rack.layout(); woven.resize(); store.layout(); if (intro.state !== 'done') intro.cut.resize(); }, 120);
  });

  /* =========================================================
     BOOT
     ========================================================= */
  rack.init(); pdp.init(); tryon.init(); woven.init(); store.init(); sv.init(); intro.init();
  rack.drawStart = now() + 0.3;
  if (location.hash && location.hash !== '#rail') { intro.finish(); }

  let last = performance.now();
  function frame(ms) {
    const dt = Math.min(0.05, (ms - last) / 1000); last = ms;
    const t = ms / 1000;
    intro.update(dt, t);
    rack.update(dt, t);
    pdp.update(dt);
    tryon.update(dt);
    woven.update(dt, t);
    store.update(dt);
    sv.update(dt, t);
    footUpdate(dt, t);
    navUpdate();
    ptr.vx *= 0.85; ptr.vy *= 0.85;
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // a tiny hook for screenshots / QA
  window.__kw = { rack, intro, woven, store, sv, pdp, tryon, scrollToPiece };
})();
