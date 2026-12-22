// Particles drawn into the lit HDR buffer after the deferred passes:
// dust motes that glitter only inside sunbeams, the barrel fire and its smoke,
// drops falling from the broken roof, shower spray. Soft depth test against
// the G-buffer depth (no depth buffer is shared).
import * as THREE from '../../vendor/three.module.min.js';
import { HALL } from '../scene/layout.js';

const COMMON = /* glsl */`
uniform sampler2D tDepth, tShadow; uniform mat4 uShadowMat; uniform vec4 uShadowInfo; uniform vec2 uRes; uniform float uNear, uFar;
uniform sampler3D tProbeA; uniform vec3 uProbeMin, uProbeDims; uniform float uProbeStep;
uniform vec3 uSunDir, uSunColor; uniform float uSunIntensity, uTime;
float linDepth(float d) { float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
float sunVis(vec3 p) {
  vec4 sc = uShadowMat * vec4(p, 1.0);
  if (any(lessThan(sc.xy, vec2(0.0))) || any(greaterThan(sc.xy, vec2(1.0)))) return 1.0;
  return step(sc.z - 0.05 / uShadowInfo.y, texture(tShadow, sc.xy).r);
}
vec3 ambient(vec3 p) { vec3 uvw = ((p - uProbeMin) / uProbeStep + 0.5) / uProbeDims; vec4 a = texture(tProbeA, uvw); return a.rgb; }
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
`;

const VERT = /* glsl */`
in vec4 seed; // xyz base, w random
uniform int uKind; uniform vec3 uOrigin; uniform vec3 uBoxMin, uBoxMax; uniform float uSize, uScale;
out vec4 vData; out vec3 vWorld; out float vViewZ; out float vKind;
${COMMON}
void main() {
  vec3 p; float a = 1.0, s = uSize, life = 0.0;
  float r = seed.w;
  if (uKind == 0) {
    // dust: slow brownian drift, wrapped inside the box
    vec3 drift = vec3(sin(uTime * 0.05 + r * 40.0), sin(uTime * 0.031 + r * 17.0) * 0.35 - 0.12, cos(uTime * 0.043 + r * 29.0)) * uTime * 0.02;
    p = uBoxMin + mod(seed.xyz - uBoxMin + drift + vec3(sin(uTime * 0.3 + r * 9.0), sin(uTime * 0.21 + r * 5.0), cos(uTime * 0.27 + r * 3.0)) * 0.08, uBoxMax - uBoxMin);
    s *= 0.6 + r * 0.8;
  } else if (uKind == 1) {
    // flames: rise and shrink
    float T = 0.9 + r * 0.6; float t = mod(uTime + r * 7.0, T) / T; life = t;
    float ang = r * 40.0 + uTime * 0.7;
    p = uOrigin + vec3(cos(ang) * 0.18 * (1.0 - t) + sin(uTime * 3.0 + r * 9.0) * 0.04 * t, t * (0.55 + r * 0.35), sin(ang) * 0.18 * (1.0 - t));
    s *= (1.0 - t * 0.8) * (0.7 + r * 0.6);
    a = smoothstep(0.0, 0.08, t) * (1.0 - t);
  } else if (uKind == 2) {
    // smoke: slow, widening, drifts with the draught towards the roof holes
    float T = 6.0 + r * 4.0; float t = mod(uTime + r * 31.0, T) / T; life = t;
    p = uOrigin + vec3(sin(r * 50.0) * 0.15 + t * 1.6 + sin(uTime * 0.4 + r * 6.0) * 0.3 * t, 0.6 + t * 6.5, cos(r * 50.0) * 0.15 + t * 0.6);
    s *= 0.5 + t * 3.5;
    a = smoothstep(0.0, 0.15, t) * (1.0 - t) * 0.5;
  } else if (uKind == 3) {
    // falling drops (seed.xyz = top, seed.w = period; uOrigin.y unused)
    float T = 2.4 + r * 3.0; float tt = mod(uTime + r * 13.0, T);
    float fall = 0.5 * 9.81 * tt * tt;
    p = seed.xyz - vec3(0.0, fall, 0.0);
    a = step(uBoxMin.y, p.y) * step(tt, 2.0);
    life = tt;
  } else {
    // shower spray: parabolic jets
    float T = 0.7 + r * 0.3; float t = mod(uTime * 1.0 + r * 11.0, T);
    vec3 v0 = uBoxMax * 1.6 + (vec3(hash11(r * 91.0), hash11(r * 37.0), hash11(r * 53.0)) - 0.5) * 0.9;
    p = uOrigin + v0 * t + vec3(0.0, -4.9 * t * t, 0.0);
    a = step(0.03, p.y) * 0.7;
  }
  vWorld = p;
  vec4 mv = viewMatrix * vec4(p, 1.0);
  vViewZ = -mv.z;
  gl_Position = projectionMatrix * mv;
  gl_PointSize = max(1.0, s * uScale / max(0.1, vViewZ));
  vData = vec4(a, life, r, s);
  vKind = float(uKind);
}`;

const FRAG = /* glsl */`
precision highp float; precision highp sampler3D;
layout(location = 0) out vec4 outColor;
in vec4 vData; in vec3 vWorld; in float vViewZ; in float vKind;
uniform vec3 uFireCol; uniform float uGain;
${COMMON}
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(q, q); if (r2 > 1.0) discard;
  float scene = linDepth(texture(tDepth, gl_FragCoord.xy / uRes).r);
  float soft = clamp((scene - vViewZ) / (0.08 + vViewZ * 0.01), 0.0, 1.0);
  if (soft <= 0.0) discard;
  float a = vData.x * soft;
  int k = int(vKind + 0.5);
  vec3 col;
  if (k == 0) {
    float vis = sunVis(vWorld);
    vec3 V = normalize(vWorld - cameraPosition);
    float c = dot(V, uSunDir);
    float ph = 0.08 + 2.5 * pow(max(c, 0.0), 6.0);
    col = uSunColor * uSunIntensity * vis * ph * 0.9 + ambient(vWorld) * 0.04;
    a *= exp(-r2 * 3.0);
    outColor = vec4(col * a * uGain, 0.0); // additive
    return;
  } else if (k == 1) {
    float t = vData.y;
    col = mix(vec3(6.0, 3.0, 0.9), vec3(2.5, 0.5, 0.08), t) * (0.6 + 0.4 * vData.z);
    a *= exp(-r2 * 2.2);
    outColor = vec4(col * a * uGain, 0.0);
    return;
  } else if (k == 2) {
    vec3 lit = ambient(vWorld) * 0.6 + uSunColor * uSunIntensity * sunVis(vWorld) * 0.12 + uFireCol * 0.02 / (1.0 + vData.y * 4.0);
    col = vec3(0.3, 0.29, 0.28) * lit;
    a *= (1.0 - r2) * (1.0 - r2);
    outColor = vec4(col * a, a); // premultiplied
    return;
  } else {
    vec3 lit = ambient(vWorld) * 1.6 + uSunColor * uSunIntensity * sunVis(vWorld) * 0.7;
    col = vec3(0.7, 0.75, 0.78) * lit;
    a *= exp(-r2 * 2.0) * 0.8;
    outColor = vec4(col * a, a * 0.5);
  }
}`;

function points(n, fill) {
  const g = new THREE.BufferGeometry();
  const a = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) fill(i, a);
  g.setAttribute('seed', new THREE.BufferAttribute(a, 4));
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5);
  return g;
}

export class FX {
  constructor(B, U, rng = Math.random) {
    this.scene = new THREE.Scene();
    this.scene.matrixWorldAutoUpdate = false;
    this.U = U;
    const base = {
      tDepth: { value: null }, uRes: { value: new THREE.Vector2(1, 1) }, uNear: { value: 0.05 }, uFar: { value: 400 },
      tShadow: U.tShadow, uShadowMat: U.uShadowMat, uShadowInfo: U.uShadowInfo, tProbeA: U.tProbeA, uProbeMin: U.uProbeMin, uProbeDims: U.uProbeDims, uProbeStep: U.uProbeStep,
      uSunDir: U.uSunDir, uSunColor: U.uSunColor, uSunIntensity: U.uSunIntensity, uTime: U.uTime, uFireCol: U.uFireCol,
      uScale: { value: 500 },
    };
    this.base = base;
    const mk = (kind, n, fill, opts) => {
      const u = Object.assign({}, base, {
        uKind: { value: kind }, uOrigin: { value: new THREE.Vector3(...(opts.origin || [0, 0, 0])) },
        uBoxMin: { value: new THREE.Vector3(...(opts.min || [0, 0, 0])) }, uBoxMax: { value: new THREE.Vector3(...(opts.max || [1, 1, 1])) },
        uSize: { value: opts.size }, uGain: { value: opts.gain ?? 1 },
      });
      const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms: u,
        transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor, blendDst: opts.additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
      const p = new THREE.Points(points(n, fill), m);
      p.frustumCulled = false; p.matrixAutoUpdate = false; p.renderOrder = opts.order || 0;
      this.scene.add(p);
      return p;
    };
    // dust in the hall air
    const dmin = [HALL.x0, 0.2, HALL.z0], dmax = [HALL.x1, 9, HALL.z1];
    mk(0, 6000, (i, a) => { a.set([dmin[0] + rng() * (dmax[0] - dmin[0]), dmin[1] + rng() * (dmax[1] - dmin[1]), dmin[2] + rng() * (dmax[2] - dmin[2]), rng()], i * 4); },
      { min: dmin, max: dmax, size: 0.012, additive: true, gain: 1.0 });
    // fires
    for (const e of B.emitters.filter(e => e.type === 'fire')) {
      mk(2, 70, (i, a) => a.set([0, 0, 0, rng()], i * 4), { origin: e.pos, size: 0.5, order: 1 });
      mk(1, 90, (i, a) => a.set([0, 0, 0, rng()], i * 4), { origin: [e.pos[0], e.pos[1] + 0.05, e.pos[2]], size: 0.16, additive: true, order: 2, gain: 1.0 });
    }
    // drops: several drops per leak, staggered
    // one drop per leak; JS mirrors the shader timing so rings and sounds land with the drop
    this.drips = B.emitters.filter(e => e.type === 'drip').map(e => {
      const r = rng(), T = 2.4 + r * 3.0, hit = Math.sqrt(Math.max(0.01, e.pos[1] - e.floor) / 4.905);
      return { e, r, T, hit, phase: r * 13.0 - hit, last: -1 };
    });
    const dr = this.drips;
    if (dr.length) mk(3, dr.length, (i, a) => { const e = dr[i].e; a.set([e.pos[0], e.pos[1], e.pos[2], dr[i].r], i * 4); }, { min: [0, -3, 0], size: 0.014, order: 1 });
    // showers
    for (const e of B.emitters.filter(e => e.type === 'shower')) mk(4, 260, (i, a) => a.set([0, 0, 0, rng()], i * 4), { origin: e.pos, max: e.dir, size: 0.014, order: 1 });
    this.meshes = this.scene.children;
  }
  // drops that hit the water this frame: cb(position)
  update(time, cb) {
    for (const d of this.drips) {
      const k = Math.floor((time + d.phase) / d.T);
      if (k !== d.last) { if (d.last >= 0) cb([d.e.pos[0], d.e.floor, d.e.pos[2]], d.e); d.last = k; }
    }
  }
  render(r, target, camera, depth, W, H) {
    this.base.tDepth.value = depth; this.base.uRes.value.set(W, H);
    this.base.uNear.value = camera.near; this.base.uFar.value = camera.far;
    this.base.uScale.value = H / (2 * Math.tan(camera.fov * Math.PI / 360));
    r.setRenderTarget(target);
    r.render(this.scene, camera);
  }
}
