/*
 * The hand behind the glass.
 *
 * - Follows the pointer on a spring, tilting as if hinged at an elbow below
 *   the screen and leaning into fast moves.
 * - Hovering: a few centimetres behind frosted glass, so it is soft, and
 *   softer toward the wrist. Pressing: flat on the pane, crisp and black,
 *   fingers splayed.
 * - While pressed, dragging scrolls the page (with momentum on release).
 * - It is painted with mix-blend-mode: difference, so wherever it touches
 *   type, the type flips to light.
 */
(function () {
  'use strict';

  // Newsletter form: no backend here, so just acknowledge it.
  var letter = document.querySelector('.letter');
  if (letter) letter.addEventListener('submit', function (e) {
    e.preventDefault();
    letter.classList.add('is-sent');
  });

  var hand = document.querySelector('.hand');
  if (!hand || !window.HandShape) return;

  var doc = document.documentElement;
  var cursor = document.querySelector('.cursor');
  // Index 0 = fingertips (nearest the glass) … 3 = forearm (farthest).
  var layers = [0, 1, 2, 3].map(function (i) { return hand.querySelector('.hand__layer--' + i); });
  var paths = layers.map(function (l) { return l.querySelector('path'); });
  var svgs = layers.map(function (l) { return l.querySelector('svg'); });
  var F = HandShape.FRAME;

  svgs.forEach(function (svg) {
    svg.setAttribute('viewBox', F.x + ' ' + F.y + ' ' + F.w + ' ' + F.h);
    svg.setAttribute('preserveAspectRatio', 'none');
  });

  var fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  var reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Blur radius (px, at scale 1) for layers 0 (fingers) … 3 (forearm).
  var BLUR_HOVER = [7, 12, 22, 36];
  var BLUR_PRESS = [1.0, 1.3, 5, 18];

  var vw = window.innerWidth, vh = window.innerHeight, scale = 1;

  var target = { x: vw * 0.63, y: vh * 0.6 };
  var pos = { x: target.x, y: target.y + vh * 0.25 };
  var vel = { x: 0, y: 0 };
  var angle = 0, lean = 0;
  var press = 0, pressGoal = 0;
  var presence = 0, presenceGoal = 0;
  var lastMove = -1e9;
  var pointerInside = false;
  var lastPathPress = -1, lastPathT = -1;
  var time = 0;

  function resize() {
    vw = window.innerWidth;
    vh = window.innerHeight;
    // 1 at a 1440px-wide window; never so small it stops reading as a hand.
    scale = Math.max(0.6, Math.min(1.35, vw / 1440));
    if (vw < 760) scale = Math.max(0.58, vw / 640);
    hand.style.width = (F.w * scale) + 'px';
    hand.style.height = (F.h * scale) + 'px';
    hand.style.transformOrigin = (-F.x * scale) + 'px ' + (-F.y * scale) + 'px';
  }
  resize();
  window.addEventListener('resize', resize);

  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function damp(k, dt) { return 1 - Math.exp(-k * dt); }

  /* ---------------- pointer ---------------- */

  var pressing = false;
  var drag = null;           // { startY, lastY, lastT, moved }
  var momentum = 0;
  var suppressClick = false;

  // Jump the page without the CSS smooth-scroll easing (works in every browser).
  function jumpTo(y) {
    var st = doc.style, prevBehavior = st.scrollBehavior;
    st.scrollBehavior = 'auto';
    window.scrollTo(0, y);
    st.scrollBehavior = prevBehavior;
  }

  function isField(el) {
    return !!(el && el.closest && el.closest('input, textarea, select, [contenteditable]'));
  }
  function isInteractive(el) {
    return !!(el && el.closest && el.closest('a, button, input, textarea, select, label'));
  }

  function setPointer(x, y) {
    target.x = x;
    target.y = y;
    lastMove = time;
    if (cursor) cursor.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
  }

  window.addEventListener('pointermove', function (e) {
    // Touch screens send compatibility mouse moves (and some browsers a
    // phantom one at 0,0 on load); touch has its own handlers below.
    if (e.pointerType === 'mouse' && (!fine.matches || (e.clientX === 0 && e.clientY === 0 && lastMove < 0))) return;
    pointerInside = true;
    presenceGoal = 1;
    setPointer(e.clientX, e.clientY);

    if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
      doc.classList.toggle('is-link', isInteractive(e.target));
    }

    if (drag && pressing) {
      var dy = e.clientY - drag.lastY;
      if (!drag.moved && Math.abs(e.clientY - drag.startY) > 4) {
        drag.moved = true;
        doc.classList.add('is-dragging');
      }
      if (drag.moved) {
        var now = performance.now();
        var dtm = Math.max(1, now - drag.lastT);
        jumpTo(window.scrollY - dy);
        // px per ms, smoothed
        drag.v = lerp(drag.v || 0, -dy / dtm, 0.35);
        drag.lastT = now;
      }
      drag.lastY = e.clientY;
    }
  }, { passive: true });

  window.addEventListener('pointerdown', function (e) {
    if (e.button !== 0) return;
    pressing = true;
    pressGoal = 1;
    presenceGoal = 1;
    momentum = 0;
    doc.classList.add('is-pressing');
    setPointer(e.clientX, e.clientY);

    // Mouse and pen drag the page; touch keeps native scrolling.
    if ((e.pointerType === 'mouse' || e.pointerType === 'pen') && !isField(e.target)) {
      drag = { startY: e.clientY, lastY: e.clientY, lastT: performance.now(), moved: false, v: 0 };
    }
  });

  // Stop text selection and native link/image dragging while pressing.
  document.addEventListener('mousedown', function (e) {
    if (e.button === 0 && !isField(e.target)) e.preventDefault();
  });
  document.addEventListener('dragstart', function (e) { e.preventDefault(); });

  function release() {
    if (!pressing) return;
    pressing = false;
    pressGoal = 0;
    doc.classList.remove('is-pressing', 'is-dragging');
    if (drag && drag.moved) {
      momentum = clamp((drag.v || 0) * 16, -90, 90); // px per frame-ish
      suppressClick = true;
      setTimeout(function () { suppressClick = false; }, 0);
    }
    drag = null;
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', function () {
    // Touch scrolling took over: keep the hand pressed while the finger is down.
    drag = null;
  });
  window.addEventListener('touchend', release, { passive: true });
  window.addEventListener('touchcancel', release, { passive: true });
  window.addEventListener('touchmove', function (e) {
    var t = e.touches[0];
    if (t) setPointer(t.clientX, t.clientY);
  }, { passive: true });
  window.addEventListener('blur', release);

  document.addEventListener('click', function (e) {
    if (suppressClick) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  window.addEventListener('wheel', function () { momentum = 0; }, { passive: true });

  document.addEventListener('mouseleave', function () {
    pointerInside = false;
    presenceGoal = 0;
    release();
  });
  document.addEventListener('mouseenter', function () {
    pointerInside = true;
    presenceGoal = 1;
  });

  function updateCursorMode() {
    doc.classList.toggle('has-hand', fine.matches);
  }
  updateCursorMode();
  if (fine.addEventListener) fine.addEventListener('change', updateCursorMode);

  /* ---------------- frame loop ---------------- */

  var prev = performance.now();
  var introAt = 0.35;            // seconds before the hand steps up to the glass

  function frame(now) {
    var dt = Math.min(0.05, (now - prev) / 1000);
    prev = now;
    time += dt;

    // Without a pointer (touch, or before the first move) the hand drifts in on its own.
    if (time > introAt && lastMove < 0) presenceGoal = 1;
    if (lastMove < 0 || !pointerInside) {
      var idleX = vw * (vw < 760 ? 0.62 : 0.66) + Math.sin(time * 0.35) * vw * 0.04;
      var idleY = vh * (vw < 760 ? 0.62 : 0.56) + Math.sin(time * 0.27 + 1) * vh * 0.035;
      if (lastMove < 0) { target.x = idleX; target.y = idleY; }
    }

    // Press: quick to meet the glass, slower to peel away.
    press += (pressGoal - press) * damp(pressGoal > press ? 16 : 7, dt);
    presence += (presenceGoal - presence) * damp(presenceGoal > presence ? 2.6 : 4, dt);

    // Follow on a spring; stiffer when pressed (it is touching the pane).
    var k = lerp(8.5, 26, press);
    if (reduced.matches) k = 40;
    var nx = pos.x + (target.x - pos.x) * damp(k, dt);
    var ny = pos.y + (target.y - pos.y) * damp(k, dt);
    var ivx = (nx - pos.x) / Math.max(dt, 1e-3);
    var ivy = (ny - pos.y) / Math.max(dt, 1e-3);
    vel.x = lerp(vel.x, ivx, damp(10, dt));
    vel.y = lerp(vel.y, ivy, damp(10, dt));
    pos.x = nx;
    pos.y = ny;

    // Hinged at an elbow somewhere below the screen.
    var ex = vw * 0.5, ey = vh * 1.55;
    var hinge = Math.atan2(pos.x - ex, ey - pos.y) * 180 / Math.PI * 0.68;
    var leanGoal = clamp(vel.x * 0.011, -13, 13) * (1 - press * 0.75);
    lean += (leanGoal - lean) * damp(6, dt);
    var breathe = Math.sin(time * 0.9) * 0.6 * (1 - press);
    var angleGoal = hinge + lean + breathe;
    angle += (angleGoal - angle) * damp(9, dt);

    // Breathing: the hand never quite holds still behind the glass.
    var bobY = Math.sin(time * 1.15) * 2.2 * (1 - press);
    var bobX = Math.sin(time * 0.7 + 0.6) * 1.4 * (1 - press);

    // Approach the glass slightly as it presses; flattening spreads the hand a touch.
    var s = scale * lerp(1, 1.015, press) * lerp(1.06, 1, presence);

    var ox = -F.x * scale, oy = -F.y * scale;
    hand.style.transform =
      'translate3d(' + (pos.x + bobX - ox).toFixed(2) + 'px,' + (pos.y + bobY - oy).toFixed(2) + 'px,0)' +
      ' rotate(' + angle.toFixed(3) + 'deg) scale(' + (s / scale).toFixed(4) + ')';

    // Depth → blur. Speed adds a little motion smear when not touching.
    var speed = Math.hypot(vel.x, vel.y);
    var smear = Math.min(speed * 0.0045, 7) * (1 - press);
    var distance = 1 + Math.sin(time * 0.8) * 0.07 * (1 - press);   // drifting nearer/farther
    var away = (1 - presence) * 34;                                  // retreating into the fog
    for (var i = 0; i < layers.length; i++) {
      var b = lerp(BLUR_HOVER[i] * distance, BLUR_PRESS[i], press) + smear * (1 - i * 0.15) + away;
      layers[i].style.filter = 'blur(' + (b * scale).toFixed(2) + 'px)';
    }
    hand.style.opacity = (lerp(0.8, 1, press) * presence).toFixed(3);

    // Re-shape only when the pose has visibly changed.
    if (Math.abs(press - lastPathPress) > 0.004 || time - lastPathT > 0.09) {
      var d = HandShape.build({ press: press, t: time });
      for (var j = 0; j < paths.length; j++) paths[j].setAttribute('d', d);
      hand.style.setProperty('--fa', lerp(55.5, 51.5, press).toFixed(2) + '%');
      hand.style.setProperty('--fm', lerp(64, 55.5, press).toFixed(2) + '%');
      hand.style.setProperty('--fb', lerp(76, 60.5, press).toFixed(2) + '%');
      lastPathPress = press;
      lastPathT = time;
    }

    // Drag momentum.
    if (!pressing && Math.abs(momentum) > 0.2) {
      jumpTo(window.scrollY + momentum);
      momentum *= Math.pow(0.92, dt * 60);
    } else if (!pressing) {
      momentum = 0;
    }

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();
