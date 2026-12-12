/*
 * Procedural hand silhouette.
 *
 * Builds one continuous, clockwise outline (forearm → thenar → thumb → four
 * fingers with rounded webbing → hypothenar edge → forearm) as an SVG path.
 * Units are "hand units": origin at the centre of the palm, y pointing down,
 * a palm roughly 170 units wide.
 *
 * pose = {
 *   press:  0..1   0 = hovering a few centimetres behind the glass,
 *                  1 = flat against it (fingers splay, flesh flattens)
 *   t:      seconds, drives tiny idle movements
 *   spread: extra splay in degrees (optional)
 * }
 */
(function (global) {
  'use strict';

  var DEG = Math.PI / 180;

  // Anatomy, measured off a flat open hand (thumb on the left).
  //   b  : base centre (at the web line)
  //   a  : direction, degrees from straight up (+ = leaning right)
  //   L  : visible length from web to tip
  //   w0 : width at the base, w1 : width just below the tip
  //   k  : sideways bow of the finger (fraction of L)
  //   fl/fr : root flare on the left/right side (0 on the hand's outer edges)
  var FINGERS = [
    { b: [-58, -80], a: -14, L: 140, w0: 35, w1: 28, k: 0.025, fl: 0.0, fr: 0.16, ph: 0.0 },     // index
    { b: [-16, -92], a: -3.5, L: 160, w0: 36, w1: 29, k: 0.01, fl: 0.16, fr: 0.16, ph: 1.7 },    // middle
    { b: [26, -87], a: 8, L: 148, w0: 34.5, w1: 27.5, k: -0.012, fl: 0.16, fr: 0.16, ph: 3.1 },  // ring
    { b: [63, -69], a: 21, L: 116, w0: 30, w1: 24, k: -0.03, fl: 0.16, fr: 0.3, ph: 4.6 }        // pinky
  ];
  var THUMB = { b: [-63, 32], a: -70, L: 106, w0: 58, w1: 33, k: -0.07, fl: 0.0, fr: 0.22, ph: 2.4, thumb: true };

  function lerp(a, b, t) { return a + (b - a) * t; }

  // Width profile along a finger: tapered, with soft knuckle bulges and a
  // slightly flared root where skin runs into the palm.
  function widthAt(f, t, flat) {
    var w = lerp(f.w0, f.w1, Math.pow(t, 0.85));
    w += f.w0 * 0.018 * Math.exp(-Math.pow((t - 0.50) / 0.10, 2)); // PIP joint
    w += f.w0 * 0.012 * Math.exp(-Math.pow((t - 0.80) / 0.08, 2)); // DIP joint
    w -= f.w0 * 0.012 * Math.exp(-Math.pow((t - 0.66) / 0.10, 2)); // middle phalanx waist
    return w * (1 + 0.07 * flat);
  }

  // Extra half-width at the root where skin runs into the palm (webbing).
  function flareAt(f, t, side) {
    var amt = side < 0 ? f.fl : f.fr;
    return f.w0 * amt * Math.exp(-t * 9);
  }

  // Outline of one digit: left side base→tip, elliptical tip, right side tip→base.
  function digit(f, pose, isThumb) {
    var p = pose.press;
    var t = pose.t || 0;
    var spread = (pose.spread || 0);

    // Splay grows as the hand flattens; a little idle drift keeps it alive.
    var a = f.a;
    if (isThumb) {
      a = lerp(-60, -69, p) + Math.sin(t * 0.6 + f.ph) * 1.2;
    } else {
      a = f.a * lerp(0.9, 1.16, p) + (f.a * 0.04 * spread) + Math.sin(t * 0.7 + f.ph) * 0.6;
    }
    // Hovering fingers are a touch curled, so they read shorter.
    var L = f.L * lerp(0.93, 1.02, p) * (1 + Math.sin(t * 0.5 + f.ph) * 0.004);

    var ar = a * DEG;
    var dir = [Math.sin(ar), -Math.cos(ar)];
    var nL = [-Math.cos(ar), -Math.sin(ar)]; // left-hand normal (screen space)
    var bow = f.k * L;

    var N = 22;
    var tipR = widthAt(f, 1, p) / 2;
    var tEnd = 1 - (tipR * 0.9) / L;

    function centre(tt) {
      return [
        f.b[0] + dir[0] * L * tt - nL[0] * bow * tt * tt,
        f.b[1] + dir[1] * L * tt - nL[1] * bow * tt * tt
      ];
    }

    var left = [], right = [];
    for (var i = 0; i <= N; i++) {
      var tt = (i / N) * tEnd;
      var c = centre(tt);
      var hw = widthAt(f, tt, p) / 2;
      var hl = hw + flareAt(f, tt, -1), hr = hw + flareAt(f, tt, 1);
      left.push([c[0] + nL[0] * hl, c[1] + nL[1] * hl]);
      right.push([c[0] - nL[0] * hr, c[1] - nL[1] * hr]);
    }

    // Tip: half an ellipse, a little longer than wide (fingertip pad).
    var c1 = centre(tEnd);
    var tangent = [centre(tEnd)[0] - centre(tEnd - 0.02)[0], centre(tEnd)[1] - centre(tEnd - 0.02)[1]];
    var tl = Math.hypot(tangent[0], tangent[1]) || 1;
    tangent = [tangent[0] / tl, tangent[1] / tl];
    var nrm = [tangent[1], -tangent[0]]; // points to the digit's left
    var hwEnd = widthAt(f, tEnd, p) / 2;
    var tipLen = hwEnd * (isThumb ? 1.12 : 1.2) * lerp(0.97, 1.05, p);
    var tip = [];
    var M = 14;
    for (var j = 1; j < M; j++) {
      var th = Math.PI * (j / M);          // 0 → π, left → right across the tip
      var cx = Math.cos(th), sy = Math.sin(th);
      tip.push([
        c1[0] + nrm[0] * hwEnd * cx + tangent[0] * tipLen * sy,
        c1[1] + nrm[1] * hwEnd * cx + tangent[1] * tipLen * sy
      ]);
    }

    return { left: left, tip: tip, right: right.reverse(), dir: dir };
  }

  // Centripetal Catmull-Rom (alpha = 0.5) through the points, as cubic
  // Béziers. Unlike the uniform kind it never loops or hooks where the point
  // spacing changes abruptly.
  function smoothPath(pts) {
    var n = pts.length;
    function f2(v) { return v.toFixed(2); }
    var d = 'M' + f2(pts[0][0]) + ' ' + f2(pts[0][1]);
    for (var i = 0; i < n; i++) {
      var p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      var d1 = Math.max(1e-4, Math.sqrt(Math.hypot(p1[0] - p0[0], p1[1] - p0[1])));
      var d2 = Math.max(1e-4, Math.sqrt(Math.hypot(p2[0] - p1[0], p2[1] - p1[1])));
      var d3 = Math.max(1e-4, Math.sqrt(Math.hypot(p3[0] - p2[0], p3[1] - p2[1])));
      var a1 = d1 * d1, a2 = d2 * d2, a3 = d3 * d3;
      var m1 = 2 * a1 + 3 * d1 * d2 + a2, n1 = 3 * d1 * (d1 + d2);
      var m2 = 2 * a3 + 3 * d3 * d2 + a2, n2 = 3 * d3 * (d3 + d2);
      var c1x = (a1 * p2[0] - a2 * p0[0] + m1 * p1[0]) / n1;
      var c1y = (a1 * p2[1] - a2 * p0[1] + m1 * p1[1]) / n1;
      var c2x = (a3 * p1[0] - a2 * p3[0] + m2 * p2[0]) / n2;
      var c2y = (a3 * p1[1] - a2 * p3[1] + m2 * p2[1]) / n2;
      d += 'C' + f2(c1x) + ' ' + f2(c1y) + ' ' + f2(c2x) + ' ' + f2(c2y) + ' ' + f2(p2[0]) + ' ' + f2(p2[1]);
    }
    return d + 'Z';
  }

  function web(a, b, depth) {
    // Rounded crotch between two digits: a small U below the midpoint of a→b.
    var mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    var dx = b[0] - a[0], dy = b[1] - a[1];
    return [
      [mx - dx * 0.22, my - dy * 0.22 + depth * 0.7],
      [mx, my + depth],
      [mx + dx * 0.22, my + dy * 0.22 + depth * 0.7]
    ];
  }

  // Where two digit edges, extended back toward the palm, would meet.
  // Used as the control point of the web between them.
  function crotch(a, da, b, db) {
    var den = da[0] * db[1] - da[1] * db[0];
    var mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (Math.abs(den) < 1e-3) return mid;
    var s = ((b[0] - a[0]) * db[1] - (b[1] - a[1]) * db[0]) / den;
    var q = [a[0] + da[0] * s, a[1] + da[1] * s];
    // Keep it sensible if the edges are nearly parallel.
    var maxD = Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.9;
    var dq = Math.hypot(q[0] - mid[0], q[1] - mid[1]);
    if (s < 0 || dq > maxD) return [mid[0] + (q[0] - mid[0]) * maxD / dq, mid[1] + (q[1] - mid[1]) * maxD / dq];
    return q;
  }

  function buildHandPath(pose) {
    pose = pose || {};
    var p = pose.press || 0;
    var flat = 1 + 0.04 * p; // palm spreads a little when pressed

    var pts = [];
    function push(arr) { for (var i = 0; i < arr.length; i++) pts.push(arr[i]); }

    // Smooth concave join a→b: leaves a heading da, arrives at b heading -db.
    function join(a, da, b, db, n) {
      var q = crotch(a, da, b, db);
      for (var w = 1; w < n; w++) {
        var u = w / n, iu = 1 - u;
        pts.push([iu * iu * a[0] + 2 * iu * u * q[0] + u * u * b[0],
                  iu * iu * a[1] + 2 * iu * u * q[1] + u * u * b[1]]);
      }
    }
    function neg(v) { return [-v[0], -v[1]]; }

    var th = digit(THUMB, pose, true);
    var idx = digit(FINGERS[0], pose, false);
    var pinky = digit(FINGERS[3], pose, false);

    // Forearm, left edge (going up). It is faded out by the layer masks.
    push([[-72 * flat, 470], [-68 * flat, 330], [-64 * flat, 210], [-65 * flat, 134]]);
    // Wrist crease, then the heel of the thumb curving out into its lower edge.
    // Heel of the thumb (thenar): a convex arc from the wrist that arrives
    // tangent to the thumb's lower edge.
    var wristL = [-70 * flat, 110];
    var thLow = th.left.slice(5);
    pts.push(wristL);
    var t0 = thLow[0], tq = [t0[0] - th.dir[0] * 24, t0[1] - th.dir[1] * 24];
    for (var h = 1; h < 7; h++) {
      var hu = h / 7, hi = 1 - hu;
      pts.push([hi * hi * wristL[0] + 2 * hi * hu * tq[0] + hu * hu * t0[0],
                hi * hi * wristL[1] + 2 * hi * hu * tq[1] + hu * hu * t0[1]]);
    }
    push(thLow); push(th.tip);

    // Thumb–index web: a wide concave sweep, tangent to both digits.
    var thUp = th.right.slice(0, th.right.length - 9);
    var idxL = idx.left.slice(6);
    push(thUp);
    join(thUp[thUp.length - 1], neg(th.dir), idxL[0], neg(idx.dir), 9);

    var prev = null;
    for (var i = 0; i < FINGERS.length; i++) {
      var f = i === 0 ? idx : i === 3 ? pinky : digit(FINGERS[i], pose, false);
      if (prev) push(web(prev.right[prev.right.length - 1], f.left[0], 4));
      push(i === 0 ? idxL : f.left);
      push(f.tip);
      push(f.right);
      prev = f;
    }

    // Pinky knuckle runs on into the hypothenar edge, down to the wrist,
    // then the forearm's right edge.
    push([[87 * flat, -34], [89 * flat, 4], [86 * flat, 42], [79 * flat, 74], [70 * flat, 102],
          [65 * flat, 134], [63 * flat, 210], [67 * flat, 330], [71 * flat, 470]]);
    // Close across the bottom of the forearm.
    push([[0, 478]]);

    return smoothPath(pts);
  }

  // Fixed frame every layer uses (hand units).
  var FRAME = { x: -300, y: -330, w: 540, h: 880 };

  global.HandShape = { build: buildHandPath, FRAME: FRAME };
})(typeof window !== 'undefined' ? window : globalThis);
