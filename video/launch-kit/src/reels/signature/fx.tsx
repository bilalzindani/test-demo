import React, { useMemo } from "react";
import * as THREE from "three";
import { PH, useKit } from "./kit3d";

/* Shaders that live on the panel's glass: the lit screen, and one effect for each promise printed on the film. */

const VERT = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const LIQUID = `
varying vec2 vUv; uniform float t; uniform float on; uniform float dots;
void main(){
  vec2 p = (vUv - 0.5) * vec2(1.0, ${PH.toFixed(4)}) * 1.5;
  for (int i = 1; i < 6; i++) { float k = float(i); p += vec2(0.55 / k * sin(k * 1.9 * p.y + t * 1.3 + k), 0.55 / k * cos(k * 1.7 * p.x + t * 1.1 + 1.7 * k)); }
  float a = 0.5 + 0.5 * sin(p.x * 2.0 + p.y);
  float b = 0.5 + 0.5 * sin(p.y * 2.3 - p.x * 1.4 + 1.6);
  vec3 c = mix(vec3(0.16, 0.02, 0.75), vec3(1.0, 0.08, 0.42), smoothstep(0.1, 0.75, a));
  c = mix(c, vec3(1.0, 0.62, 0.05), smoothstep(0.45, 1.0, b));
  c = mix(c, vec3(0.0, 0.72, 1.0), smoothstep(0.72, 1.0, a * (1.0 - b) * 1.6));
  c += pow(a * b, 6.0) * vec3(1.2, 1.0, 0.7);
  float d = abs(vUv.y - 0.5) * 2.0;
  float m = smoothstep(on * 1.08, on * 1.08 - 0.07, d);
  c = mix(c, vec3(3.0), smoothstep(0.14, 0.0, abs(d - on)) * step(on, 0.995));
  if (dots > 0.5) { vec2 q = fract(vUv * vec2(130.0, 290.0)); c *= 0.55 + 0.75 * smoothstep(0.5, 0.2, abs(q.x - 0.5)) * smoothstep(0.5, 0.2, abs(q.y - 0.5)); }
  gl_FragColor = vec4(c * 1.15 * m, m);
  #include <colorspace_fragment>
}`;

const TOUCH = `
varying vec2 vUv; uniform float t; uniform int mode; uniform float p;
float h(vec2 v){ return fract(sin(dot(v, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 q = (vUv - 0.5) * vec2(1.0, ${PH.toFixed(4)});
  vec4 o = vec4(0.0);
  if (mode == 2) { // a fingerprint, wiped off by a bar of light
    vec2 f = (q - vec2(0.0, -0.05)) / vec2(0.36, 0.5);
    float r = length(f);
    vec2 w = f + 0.10 * vec2(sin(f.y * 5.0 + 1.0), sin(f.x * 6.0));
    w.y += 0.22 * w.x * w.x;
    vec2 c = w - vec2(0.02, 0.10); c.x *= 1.22; c.y *= c.y < 0.0 ? 0.62 : 1.0;
    float ang = atan(c.y, c.x);
    float ph = length(c) * 62.0 + ang * 1.0 + 0.5 * sin(ang * 2.0 + length(c) * 9.0);
    float gap = smoothstep(0.02, 0.10, h(floor(vec2(ph / 6.2831, ang * 9.0)))) ;
    float ridge = smoothstep(0.0, 0.5, sin(ph)) * gap;
    float bar = mix(1.35, -1.4, p);
    float left = step(q.y, bar);
    float a = ridge * smoothstep(1.0, 0.82, r) * left;
    float edge = exp(-pow((q.y - bar) * 16.0, 2.0));
    o = vec4(vec3(1.0, 0.74, 0.26) * 1.25, a);
    o = mix(o, vec4(vec3(1.0, 0.95, 0.82) * 2.6, 1.0), edge * 0.95);
  } else if (mode == 3) { // ripples from each touch
    vec3 c = vec3(0.0); float a = 0.0;
    for (int i = 0; i < 3; i++) {
      float k = float(i); float s = t - k * 0.2143; if (s < 0.0) continue;
      vec2 at = i == 0 ? vec2(0.16, 0.42) : i == 1 ? vec2(-0.2, -0.05) : vec2(0.12, -0.5);
      float d = length(q - at); float front = s * 1.55;
      float e = exp(-pow((d - front) * 5.5, 2.0)) * exp(-s * 1.6);
      float w = pow(0.5 + 0.5 * sin((d - front) * 62.0), 2.0) * e + exp(-d * 13.0) * exp(-s * 4.0) * 1.4;
      c += w * (0.55 + 0.45 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + d * 1.3 + k * 0.23))); a += w;
    }
    o = vec4(c * 2.6 / max(a, 0.001), clamp(a * 1.25, 0.0, 1.0));
  } else if (mode == 4) { // bubbles pressed out by the squeegee
    float bar = mix(1.25, -1.3, p); float a = 0.0; float hi = 0.0;
    for (int l = 0; l < 2; l++) {
      float s = l == 0 ? 5.5 : 10.0; vec2 g = q * s + float(l) * 7.3; vec2 id = floor(g); vec2 f = fract(g) - 0.5;
      float n = h(id + float(l)); if (n < 0.42) continue;
      f -= (vec2(h(id + 3.1), h(id + 5.7)) - 0.5) * 0.35; float r = 0.16 + 0.2 * h(id + 9.0); float d = length(f);
      float rim = smoothstep(r, r - 0.03, d) * smoothstep(r - 0.12, r - 0.01, d);
      a = max(a, max(rim, smoothstep(r, r - 0.02, d) * 0.16)); hi = max(hi, smoothstep(0.07, 0.0, length(f - vec2(-r, r) * 0.42)));
    }
    float left = step(q.y, bar);
    o = vec4(vec3(1.5), max(a, hi) * left);
    o = mix(o, vec4(1.0, 0.80, 0.38, 1.0) * vec4(vec3(2.4), 1.0), exp(-pow((q.y - bar) * 20.0, 2.0)));
  }
  gl_FragColor = o;
  #include <colorspace_fragment>
}`;

const make = (frag: string, uniforms: Record<string, { value: unknown }>) =>
  new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, transparent: true, toneMapped: false, side: THREE.DoubleSide });

/** The display, lit: ribbons of colour. `on` opens it from the middle; `dots` shows the pixels. */
export const Liquid: React.FC<{ t: number; on?: number; dots?: boolean }> = ({ t, on = 1, dots = false }) => {
  const { geo } = useKit();
  const m = useMemo(() => make(LIQUID, { t: { value: 0 }, on: { value: 1 }, dots: { value: 0 } }), []);
  m.uniforms.t.value = t;
  m.uniforms.on.value = on;
  m.uniforms.dots.value = dots ? 1 : 0;
  return <mesh geometry={geo.face} material={m} />;
};

/** An effect on the glass: 2 fingerprint wiped, 3 ripples, 4 bubbles pressed out. */
export const Glass: React.FC<{ mode: 2 | 3 | 4; t: number; p: number }> = ({ mode, t, p }) => {
  const { geo } = useKit();
  const m = useMemo(() => {
    const k = make(TOUCH, { t: { value: 0 }, p: { value: 0 }, mode: { value: mode } });
    k.depthWrite = false;
    return k;
  }, [mode]);
  m.uniforms.t.value = t;
  m.uniforms.p.value = p;
  return <mesh geometry={geo.face} material={m} position={[0, 0, 0.026]} renderOrder={5} />;
};
