// The surface shader: every wall, prop, person and gun goes through it and lands in the G-buffer.
//   o0 sqrt(albedo) | metal 0..0.5, or 0.5 + leaf translucency / 2     o1 octahedral normal, roughness     o2 indirect light x cavity (or glow / albedo)
import { COMMON, PROBE, GROUND, SEA } from './glsl.js';
import { SKY_GLSL } from '../core/sky.js';
import { BATHS } from '../map/places.js';

export const VERT = /* glsl */`
#ifdef MODEL
  uniform vec3 uBoxMin, uBoxSize; uniform vec4 uUvr;
  #ifdef USE_INSTANCING
    in vec4 iTint;
  #else
    uniform vec4 uTintI;
  #endif
  #ifdef SKIN
    in vec4 bi, bw; uniform highp sampler2D tBones; uniform highp float uRow; out vec3 vRs;
    #ifndef CANVAS
    uniform vec4 uHat; uniform vec3 uHatR; // a helmet, and how much room is in it
    #endif
    #ifdef FACE
    #ifndef HAIR
    in vec4 k0, k1, k2, k3;
    #endif
    in vec4 k4, k5, k6, k7; uniform float uFaceK[8]; // eight ways a face can move
    #endif
    #ifdef HAIR
    in vec4 hl, hn, hg, hc; uniform float uShell, uLean, uCurl, uHairL, uSoak; out vec4 vHair; out vec3 vRest, vRestN; // one layer of a coat of hair: length, thickness, lie and colour at every point
    #endif
    mat4 bone(float i) { int x = int(i) * 3, y = int(uRow); vec4 a = texelFetch(tBones, ivec2(x, y), 0), b = texelFetch(tBones, ivec2(x + 1, y), 0), c = texelFetch(tBones, ivec2(x + 2, y), 0); return mat4(a.x, b.x, c.x, 0.0, a.y, b.y, c.y, 0.0, a.z, b.z, c.z, 0.0, a.w, b.w, c.w, 1.0); }
  #endif
#else
  in vec2 uvl; in vec4 col4; in float aux;
  #ifdef RIGID
    out vec3 vLoc, vLocN;
    #ifdef BOAT
    out vec4 vPaint;
    #endif
    #ifdef USE_INSTANCING
      in vec4 iTint;
    #else
      uniform vec4 uTintI;
    #endif
  #endif
#endif
#ifdef FPV
  uniform float uVm;
#endif
uniform float uTime, uSway; uniform vec4 uWind; // x, z, strength
out vec3 vWorld; out vec3 vNormal; out vec2 vUv; out vec2 vUvl; out vec4 vCol; out float vAux;
void main() {
#ifdef MODEL
  vec3 lp = uBoxMin + position.xyz * uBoxSize;
  #ifdef FACE
    { vec4 a = texelFetch(tBones, ivec2(162, int(uRow)), 0), b = texelFetch(tBones, ivec2(163, int(uRow)), 0); 
    #ifndef HAIR
      lp += k0.xyz * (uFaceK[0] * a.x) + k1.xyz * (uFaceK[1] * a.y) + k2.xyz * (uFaceK[2] * a.z) + k3.xyz * (uFaceK[3] * a.w);
    #endif
      lp += k4.xyz * (uFaceK[4] * b.x) + k5.xyz * (uFaceK[5] * b.y) + k6.xyz * (uFaceK[6] * b.z) + k7.xyz * (uFaceK[7] * b.w); }
  #endif
  #if defined(SKIN) && !defined(CANVAS)
    if (uHat.w > 0.5) { vec3 q = (lp - uHat.xyz) / uHatR; float r = length(q); if (q.y > -0.62 && r > 1.0 && r < 3.0) lp = uHat.xyz + q / mix(r, 1.0, smoothstep(-0.36, -0.62, q.y)) * uHatR; }
  #endif
  #ifdef HAIR
    { float t = 1.0 - float(gl_InstanceID) / uShell, press = 1.0; vRest = uBoxMin + position.xyz * uBoxSize; vRestN = normal.xyz; if (uHat.w > 0.5) press = smoothstep(-0.20, -0.75, (vRest.y - uHat.y) / uHatR.y) * 0.92 + 0.08;
      float L = hl.w * uHairL * press * (1.0 - 0.72 * uSoak * (1.0 - hg.w)), k = min(uLean, 1.0) * (0.75 + 0.25 * uSoak); lp += (normal.xyz * t * (1.0 - 0.45 * k * t) + hg.xyz * uLean * 0.7 * t * t) * L; vHair = vec4(t, hn.w, hg.w, hc.w); }
  #endif
  #ifdef SKIN
    vRs = lp; vec4 w4 = bw / max(dot(bw, vec4(1.0)), 1e-4); mat4 M = bone(bi.x) * w4.x + bone(bi.y) * w4.y + bone(bi.z) * w4.z + bone(bi.w) * w4.w; vec4 tint = uTintI;
  #elif defined(USE_INSTANCING)
    mat4 M = modelMatrix * instanceMatrix; vec4 tint = iTint;
  #else
    mat4 M = modelMatrix; vec4 tint = uTintI;
  #endif
  vec3 p = (M * vec4(lp, 1.0)).xyz; vNormal = normalize(mat3(M) * normal.xyz);
  vUv = mix(uUvr.xy, uUvr.zw, uv); vUvl = vec2(0.0); vCol = vec4(tint.rgb, clamp(length(normal.xyz) * 2.0 - 1.0, 0.0, 1.0)); vAux = M[3].y;
  #ifdef HAIR
    vCol = vec4(pow(hc.rgb, vec3(2.2)), 1.0);
  #endif
  float w = uSway * clamp(lp.y / max(uBoxMin.y + uBoxSize.y, 0.01), 0.0, 1.0); w *= w; float hh = p.y - vAux;
#else
  vec3 p = position; vNormal = normal; vUv = uv; vUvl = uvl; vCol = col4; vAux = aux; float w = col4.a * uSway; float hh = 0.4;
  #ifdef RIGID
    #ifdef USE_INSTANCING
      mat4 M = modelMatrix * instanceMatrix;
      #ifdef BOAT
      vPaint = iTint;
      #else
      vCol.rgb *= iTint.rgb;
      #endif
      #ifdef HELM
      vCol.a += 10.0 * iTint.a;
      #endif
    #else
      mat4 M = modelMatrix; vCol.rgb *= uTintI.rgb;
    #endif
    vLoc = p; vLocN = normal; p = (M * vec4(p, 1.0)).xyz; vNormal = normalize(mat3(M) * normal); vAux = -1e3;
  #endif
#endif
  if (uSway > 0.0) { float ph = uTime * (1.1 + uWind.z * 0.8) + p.x * 0.35 + p.z * 0.21; float g = 0.5 + 0.5 * sin(uTime * 0.7 - dot(p.xz, uWind.xy) * 0.12) * sin(uTime * 0.31 + p.z * 0.05);
    p += (vec3(sin(ph) + 0.35 * sin(ph * 2.7 + p.y * 3.0), 0.25 * sin(ph * 1.3 + 1.0), cos(ph * 0.8) + 0.3 * cos(ph * 3.1 + p.y * 2.0)) * 0.035 + vec3(uWind.x, -0.1, uWind.y) * 0.05 * uWind.z * (0.4 + g)) * w * (0.5 + g * uWind.z) * min(hh, 3.5); }
  vWorld = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
#ifdef FPV
  gl_Position.xy *= uVm; gl_Position.z = gl_Position.w * 0.7928 - 0.071; // own depth range: always in front of the world, and nothing is cut off until 4 cm from the eye
#endif
}`;

export const FRAG = /* glsl */`
precision highp float; precision highp sampler3D;
layout(location = 0) out vec4 o0; layout(location = 1) out vec4 o1; layout(location = 2) out vec4 o2;
in vec3 vWorld; in vec3 vNormal; in vec2 vUv; in vec2 vUvl; in vec4 vCol; in float vAux;
#ifdef RIGID
in vec3 vLoc, vLocN;
#endif
#ifdef BOAT
in vec4 vPaint;
#endif
#ifdef SKIN
in vec3 vRs; uniform highp sampler2D tBones; uniform highp float uRow;
#endif
#ifdef HAIR
in vec4 vHair; in vec3 vRest, vRestN; uniform float uCurl, uSoak;
#endif
uniform sampler2D tAlb, tNrm, tNoise, tLM, tLMc;
#ifdef LAYER
uniform sampler2D tAlb2, tNrm2; uniform vec4 uLayer; uniform vec3 uLayerTint;
#endif
#ifdef TILE
uniform vec4 uTile, uTileB; uniform vec3 uTileC1, uTileC2, uTileC3, uGrout; uniform vec4 uAccent;
#endif
uniform float uScale; uniform vec3 uTint; uniform float uRough, uMetal, uGrime, uMoss, uStreak, uMacro, uWet, uPom, uNrmK, uFrame, uRoofTau, uAmb; uniform vec3 uEye;
${SKY_GLSL}
${COMMON}
${GROUND}
${PROBE}
${SEA}
vec2 wproj(vec3 p, vec3 n) { vec3 a = abs(n); return a.y > max(a.x, a.z) ? p.xz : (a.x > a.z ? vec2(p.z, p.y) : p.xy); }
void main() {
  vec3 Ng = normalize(vNormal);
#if defined(TWOSIDED) && !defined(CROWN)
  if (!gl_FrontFacing) Ng = -Ng;
#endif
  vec3 V = normalize(uEye - vWorld); float viewD = length(uEye - vWorld);
#ifdef HELM
  // olive paint with sand in it, worn to the steel where hands and door frames have been; some wear a net with rags tied in
  float hPart = mod(vCol.a + 0.5, 10.0) - 0.5, hCov = floor((vCol.a + 0.5) / 10.0), hH = 0.0, hNet = 0.0, hRag = 0.0, hChip = 0.0; vec3 hCol; { vec3 h = vLoc; float fine = 1.0 - smoothstep(1.5, 9.0, viewD), sd = dot(vCol.rgb, vec3(7.1, 3.3, 5.7)); vec2 g = normalize(h.xz * vec2(1.19, 1.0) + 1e-6) * 0.150 * acos(clamp((h.y + 0.045) / 0.159, -1.0, 1.0)); vec4 t1 = texture(tNoise, g * 2.6 + sd), t2 = texture(tNoise, g * 11.0 + sd), t3 = texture(tNoise, g * 47.0); float outer = step(hPart, 1.5), edge = hPart > 0.5 ? 1.0 : smoothstep(0.012, 0.0, h.y - (-0.049 + 0.045 * smoothstep(0.30, 0.96, normalize(h.xz * vec2(1.19, 1.0)).y)));
    hCol = vec3(0.079, 0.080, 0.052) * vCol.rgb * (0.62 + 0.76 * t1.g) * (0.84 + 0.32 * t2.b) * (0.88 + 0.24 * t3.r); hCol = mix(hCol, vec3(0.115, 0.100, 0.074), 0.30 * smoothstep(0.50, 0.70, t2.g * 0.6 + t1.b * 0.4)); hH = (t3.g - 0.5) * 0.0005 * fine; vec3 dent = vec3(t1.rg - 0.5, t2.g - 0.5);
    hChip = outer * smoothstep(0.66, 0.72, t2.r * 0.62 + t3.b * 0.34 + (edge - 1.0) * 0.16 + (t1.r - 0.5) * 0.20); float scr = outer * smoothstep(0.80, 0.86, texture(tNoise, vec2(g.x * 1.1 + g.y * 0.3, g.y * 26.0 - g.x * 7.0) + sd).r) * smoothstep(0.52, 0.66, t1.g); hChip = max(hChip, scr * 0.7);
    if (hCov > 1.5 && hCov < 2.5 && hPart < 0.5) { float b = smoothstep(0.0012, 0.0, abs(h.y - 0.020) - 0.0075) * smoothstep(0.30, 0.42, t2.g + 0.12); hCol = mix(hCol, vec3(0.46, 0.43, 0.36) * (0.7 + 0.5 * t1.g), b); }
    if (hCov > 0.5 && hCov < 1.5 && hPart < 1.5) { vec2 w = g + (t1.rg - 0.5) * 0.010, c = vec2(w.x + w.y, w.x - w.y) / 0.021, f = abs(fract(c) - 0.5), id = floor(c + 0.5); float aa = clamp(length(vec2(length(dFdx(c)), length(dFdy(c)))) * 0.7, 0.02, 0.5), d = 0.5 - max(f.x, f.y), cord = smoothstep(0.055 + aa * 0.7, 0.045, d) / (1.0 + aa * 1.5), knot = smoothstep(0.16, 0.10, length(0.5 - f)); hNet = max(cord, knot * (1.0 - aa));
      vec3 r = hash32(floor(c) + 17.0 + sd); vec2 q = (r.z > 0.5 ? c.yx : c) , e = fract(q) - 0.5; vec4 rr = texture(tNoise, vec2(q.x * 0.045, q.y * 0.40) + r.xy); hRag = step(0.80, r.x + (t1.g - 0.5) * 0.4) * smoothstep(0.40, 0.30, abs(e.x) + (rr.g - 0.5) * 0.35) * smoothstep(0.62, 0.40, abs(e.y) + (rr.r - 0.5) * 0.5); vec3 rag = r.y < 0.4 ? vec3(0.150, 0.118, 0.070) : r.y < 0.75 ? vec3(0.070, 0.082, 0.044) : vec3(0.092, 0.060, 0.036);
      hCol = mix(hCol * (1.0 - 0.45 * smoothstep(0.22, 0.05, d)), vec3(0.125, 0.105, 0.066) * (0.75 + 0.5 * t3.r), hNet); hCol = mix(hCol, rag * (0.70 + 0.60 * rr.b), hRag); hH += (max(hNet * 0.0013, hRag * (0.0016 + 0.0007 * rr.g))) * fine; hChip *= (1.0 - hNet) * (1.0 - hRag); }
    if (hPart > 1.5) { hCol = hPart > 2.5 ? vec3(0.115, 0.066, 0.034) * (0.6 + 0.8 * t2.g) : vec3(0.045, 0.047, 0.034); hChip = 0.0; }
    vec3 dx = dFdx(vWorld), dy = dFdy(vWorld), r1 = cross(dy, Ng), r2 = cross(Ng, dx); float det = dot(dx, r1); vec3 gr = sign(det) * (dFdx(hH) * r1 + dFdy(hH) * r2); Ng = normalize(abs(det) * Ng - clamp(length(gr), 0.0, abs(det) * 0.9) * normalize(gr + 1e-12)); Ng = normalize(Ng + dent * vec3(0.16, 0.16, 0.07)); }
#endif
#ifdef BOAT
  // painted timber. uv.x counts boards and says where across one we are, uv.y is metres along it
  float bRough, bMetal = 0.0, bCav = 1.0, bH = 0.0; vec3 bCol; vec2 bTn = vec2(0.0); { float part = floor(vCol.a + 0.5), sd = vPaint.a * 17.0, fine = 1.0 - smoothstep(2.0, 12.0, viewD), id = floor(vUv.x), fx = fract(vUv.x); vec3 L = vLoc; vec2 g = vec2(L.z + L.x * 0.37, L.y * 1.3 + L.x * 0.8); vec4 t1 = texture(tNoise, g * 0.55 + sd), t2 = texture(tNoise, g * 2.3 + sd), t3 = texture(tNoise, g * 13.0); float grain = texture(tNoise, vec2(vUv.y * 0.35 + id * 0.37, fx * 1.7 + id * 0.61)).g, streak = texture(tNoise, vec2(vUv.y * 0.9 + id * 0.7, fx * 7.0 + id * 0.13)).a;
    vec2 k = vec2(0.0945, 0.42), pu = vec2(0.0605 + (mod(id * 4.0 + floor(vPaint.a * 9.0), 9.0) + 0.075) * 0.1114, vUv.y * k.y + fract(id * 0.377 + vPaint.a)) + vec2(fx * k.x, 0.0), px = dFdx(vUv) * k, py = dFdy(vUv) * k; vec4 wd = textureGrad(tAlb, pu, px, py), wn = textureGrad(tNrm, pu, px, py); float lw = luma(wd.rgb);
    if (part < 3.5) { // timber: 0 hull, 1 top strake and rails, 2 inside, 3 bare wood
      vec3 wood = mix(vec3(0.200, 0.158, 0.112), vec3(0.150, 0.140, 0.124), t1.g) * (0.35 + 9.0 * lw) * (0.8 + 0.4 * grain); wood = min(wood, vec3(0.36, 0.31, 0.25)); bTn = (wn.rg * 2.0 - 1.0) * vec2(0.8, 0.8); bRough = 0.82; bCav = 0.72 + 0.28 * smoothstep(0.02, 0.09, min(fx, 1.0 - fx) + 0.03);
      if (part < 2.5) { vec3 cream = vec3(0.440, 0.400, 0.310), pc = part < 0.5 ? vPaint.rgb : part < 1.5 ? mix(cream, vPaint.rgb * 0.5 + 0.02, step(0.62, fract(vPaint.a * 5.3))) : mix(vec3(0.300, 0.300, 0.260), vPaint.rgb * 1.2 + 0.03, step(0.55, fract(vPaint.a * 3.7)));
        float low = part < 0.5 ? smoothstep(0.200, 0.188, L.y + (t2.g - 0.5) * 0.004) : 0.0; pc = mix(pc, vec3(0.105, 0.030, 0.022), low); pc *= (0.80 + 0.40 * t1.r) * (0.93 + 0.14 * t3.g); pc = mix(pc, vec3(luma(pc)) * 1.25 + 0.012, 0.16 + 0.22 * smoothstep(0.4, 0.75, t1.b * 0.5 + t2.r * 0.5)); // chalked by the sun
        float rim = smoothstep(0.11, 0.0, min(fx, 1.0 - fx)) * 0.10, rub = part > 0.5 && part < 1.5 ? 0.17 : part > 1.5 ? 0.07 + 0.10 * smoothstep(0.25, 0.10, L.y) : 0.10 * smoothstep(0.10, -0.02, L.y) + 0.13 * smoothstep(-1.5, -2.2, L.z), flake = texture(tNoise, vec2(vUv.y * 0.62 + id * 0.43 + sd, fx * 0.55 + id * 0.29)).g, fleck = texture(tNoise, vec2(vUv.y * 4.6 + id * 0.7, fx * 1.9 + id * 0.17)).g, wear = flake * 0.44 + fleck * 0.22 + t1.g * 0.16 + streak * 0.14 + lw * 0.9 + rim + rub, m = smoothstep(0.735, 0.752, wear), lift = smoothstep(0.700, 0.735, wear) * (1.0 - m);
        float cr = smoothstep(0.030, 0.0, abs(streak - 0.5)) * smoothstep(0.45, 0.7, t2.g) * fine; pc *= 1.0 - 0.45 * cr; pc = mix(pc, pc * 1.25 + 0.01, lift); bCol = mix(pc, wood, m); bTn *= mix(0.30, 1.0, m); bRough = mix(0.44 + 0.20 * t2.g + 0.15 * cr, 0.85, m); bCav *= 1.0 - 0.25 * lift; bH = (1.0 - m) * 0.0006 * fine;
        if (part < 0.5) { float scr = smoothstep(0.80, 0.87, texture(tNoise, vec2(L.z * 0.33 + L.y * 0.5, L.y * 9.0 + L.z * 0.7) + sd).r) * smoothstep(0.45, 0.65, t1.g); bCol = mix(bCol, vec3(0.30, 0.27, 0.22), scr * 0.5); float weed = smoothstep(0.23, 0.17, L.y + (t2.r - 0.5) * 0.07) * (0.45 + 0.55 * t2.g); bCol = mix(bCol, vec3(0.040, 0.046, 0.020), weed * 0.62); float scum = exp(-pow((L.y - 0.222 - (t2.g - 0.5) * 0.02) / 0.014, 2.0)); bCol = mix(bCol, vec3(0.185, 0.165, 0.110), scum * 0.42); float barn = smoothstep(0.70, 0.78, t3.g * 0.6 + t2.b * 0.35 + 0.12) * smoothstep(0.16, 0.08, L.y); bCol = mix(bCol, vec3(0.33, 0.31, 0.27), barn * 0.8); bRough = mix(bRough, 0.55, weed); } // the tide line
        if (part > 0.5) bCol *= 0.90 + 0.10 * t3.r; }
      else { bCol = wood * vec3(1.05, 1.0, 0.92) * 1.15; float oil = smoothstep(0.5, 0.7, t1.b * 0.4 + t2.g * 0.6); bRough = mix(0.80, 0.50, oil); bCol *= 1.0 - 0.28 * oil; }
      if (part > 1.5) { float deep = smoothstep(0.24, 0.05, L.y); bCol *= mix(vec3(1.0), vec3(0.42, 0.37, 0.30), deep * (0.55 + 0.45 * t2.g)); bRough = mix(bRough, 0.32, deep * smoothstep(0.35, 0.6, t1.g)); bCav *= mix(1.0, 0.55, smoothstep(0.42, 0.04, L.y)); } // the bilge
      float nail = smoothstep(0.0042, 0.0028, length(vec2((fract(vUv.y / 0.225 + id * 0.31) - 0.5) * 0.225, (fx - 0.90) * 0.11))) * step(part, 2.5) * fine; bCol = mix(bCol, vec3(0.115, 0.062, 0.038), nail * 0.8); float bleed = smoothstep(0.012, 0.0, abs((fract(vUv.y / 0.225 + id * 0.31) - 0.5) * 0.225)) * step(fx, 0.90) * smoothstep(0.2, 0.9, fx) * step(part, 0.5) * smoothstep(0.5, 0.7, t1.r); bCol = mix(bCol, vec3(0.13, 0.055, 0.028), bleed * 0.35); }
    else if (part < 4.5) { bCol = vec3(0.022) * (0.8 + 0.5 * t2.g) + vec3(0.02, 0.018, 0.014) * smoothstep(0.5, 0.75, t1.g); bRough = 0.68 + 0.2 * t2.r; bTn = (t3.rg - 0.5) * 0.12; }
    else if (part < 5.5) { // the motor's cover: enamel with a stripe, scuffed and stained by its own exhaust
      vec3 c = vPaint.rgb * 1.15 + 0.01; float y = L.y - 0.335, band = smoothstep(0.003, 0.0, abs(y - 0.012) - 0.026), line = smoothstep(0.002, 0.0, abs(y + 0.034) - 0.005); c = mix(c, vec3(0.50, 0.48, 0.43), max(band, line) * smoothstep(0.32, 0.42, t2.r + 0.1)); float lid = smoothstep(0.0035, 0.0015, abs(y + 0.074)); float ch = smoothstep(0.70, 0.73, t2.r * 0.5 + t3.g * 0.35 + 0.20 * smoothstep(0.10, 0.165, abs(y)) + 0.10 * t1.g); c *= 0.85 + 0.3 * t1.g; bCol = mix(c, vec3(0.32, 0.32, 0.31), ch); bCol *= 1.0 - 0.8 * lid; bMetal = 0.0; bRough = mix(0.24 + 0.22 * t2.g, 0.45, ch); bMetal = ch * 0.7; float soot = smoothstep(0.10, 0.30, L.z) * smoothstep(0.03, -0.12, y); bCol *= 1.0 - 0.55 * soot * (0.5 + 0.5 * t2.g); bRough = mix(bRough, 0.7, soot * 0.6); bH = -lid * 0.001 * fine; }
    else if (part < 6.5) { float ru = smoothstep(0.56, 0.72, t2.r * 0.55 + t1.g * 0.35 + t3.g * 0.18); bCol = mix(vec3(0.34, 0.35, 0.35) * (0.7 + 0.5 * t2.g), vec3(0.155, 0.068, 0.034) * (0.6 + 0.9 * t3.r), ru); bMetal = 0.85 * (1.0 - ru); bRough = mix(0.42 + 0.18 * t2.g, 0.88, ru); }
    else if (part < 7.5) { float a = vUv.x * 6.2831853 + vUv.y * 190.0, tw = 0.5 + 0.5 * sin(a * 3.0); tw = mix(0.6, tw, fine); bCol = vec3(0.265, 0.215, 0.140) * (0.45 + 0.65 * tw) * (0.7 + 0.6 * t2.g); bCav = 0.55 + 0.45 * tw; bRough = 0.92; bH = tw * 0.0016 * fine; }
    else { float rib = 0.5 + 0.5 * cos(L.z * 0.0), ru = smoothstep(0.62, 0.70, t2.r * 0.5 + t3.g * 0.25 + t1.g * 0.25 + 0.10 * smoothstep(0.07, 0.10, abs(L.y - 0.262))); bCol = mix(vec3(0.330, 0.036, 0.022) * (0.75 + 0.45 * t1.g) * rib, vec3(0.115, 0.058, 0.034), ru); bRough = mix(0.36 + 0.2 * t2.g, 0.85, ru); }
    bCol *= vCol.rgb; if (bH != 0.0 || fine > 0.0) { vec3 dx = dFdx(vWorld), dy = dFdy(vWorld), r1 = cross(dy, Ng), r2 = cross(Ng, dx); float det = dot(dx, r1); vec3 gr = sign(det) * (dFdx(bH) * r1 + dFdy(bH) * r2); Ng = normalize(abs(det) * Ng - clamp(length(gr), 0.0, abs(det) * 0.8) * normalize(gr + 1e-12)); } }
#endif
#ifdef HAIR
  // single hairs: a dot in every cell of a fine grid on the head, thinner and rarer from layer to layer
  float hT = vHair.x, hShade; vec3 hRnd; { vec3 rn = normalize(vRestN); float px = max(length(dFdx(vRest)), length(dFdy(vRest))), cell = mix(0.00082, 0.0019, uCurl) * mix(1.0, 0.75, vHair.z); cell *= exp2(ceil(max(0.0, log2(px / cell * 0.75))));
    vec3 c = vRest / cell + 40.0, i = floor(c); hRnd = hash33(i); vec3 clump = hash33(floor(vRest / (cell * 5.0) + 40.0)); vec3 d = c - i - 0.5 - (hRnd - 0.5) * 0.45; d += uCurl * 0.42 * vec3(cos(hT * 7.0 + hRnd.x * 6.28), sin(hT * 6.0 + hRnd.y * 6.28), sin(hT * 7.0 + hRnd.x * 6.28)) * hT; d -= rn * dot(d, rn);
    vec4 pic = texture(tNrm, vUv); float own = step(0.995, vHair.w), dens = mix(vHair.y, vHair.y * smoothstep(0.42, 0.33, pic.a) * smoothstep(0.2, 0.28, pic.a), own); if (vHair.z > 0.5) dens = vHair.y;
    float reach = mix(0.40, 1.0, hRnd.z) * mix(0.72, 1.0, clump.x); if (hRnd.y * 0.96 > dens || hT > reach || dot(d, d) > mix(0.36, 0.05, hT / reach)) discard; hShade = mix(mix(0.95, 0.36, dens), 1.14, smoothstep(0.0, 0.85, hT)) * (0.72 + 0.56 * hRnd.x) * (0.86 + 0.28 * clump.y); Ng = normalize(Ng + (hRnd - 0.5) * mix(0.55, 0.9, uCurl) + (clump - 0.5) * 0.35); }
#endif
#if defined(ATLAS) || defined(MODEL)
  vec2 uvT = vUv; float uvS = 1.0;
#else
  vec2 uvT = vUv / uScale; float uvS = 1.0 / uScale;
#endif
  vec3 dp1 = dFdx(vWorld), dp2 = dFdy(vWorld); vec2 du1 = dFdx(uvT), du2 = dFdy(uvT);
  vec3 dp2p = cross(dp2, Ng), dp1p = cross(Ng, dp1); vec3 Tg = dp2p * du1.x + dp1p * du2.x, Bg = dp2p * du1.y + dp1p * du2.y;
#ifdef SKIN
  float im = 1.0; Tg *= inversesqrt(max(dot(Tg, Tg), 1e-20)); Bg *= inversesqrt(max(dot(Bg, Bg), 1e-20)); // the picture is packed at uneven scales
#else
  float mm = max(dot(Tg, Tg), dot(Bg, Bg)); float im = mm > 1e-20 ? inversesqrt(mm) : 0.0; Tg *= im; Bg *= im;
#endif
  
#ifdef RIGID
  vec2 w2 = wproj(vLoc, vLocN);
#else
  vec2 w2 = wproj(vWorld, Ng);
#endif
  vec4 n1 = texture(tNoise, w2 * 0.06), n2 = texture(tNoise, w2 * 0.27 + 0.37); float vert = 1.0 - abs(Ng.y), cav = 1.0;
#ifdef POM
  if (uPom > 0.0 && viewD < 9.0) {
    vec3 vt = vec3(dot(V, normalize(Tg)), dot(V, normalize(Bg)), max(dot(V, Ng), 0.12)); float depth = uPom * uvS * (1.0 - smoothstep(5.0, 9.0, viewD));
    vec2 stepv = -vt.xy / vt.z * depth; const int NS = 12; float jit = ign(gl_FragCoord.xy, uFrame), prevH = 0.0, prevZ = 0.0; vec2 uvc = uvT, best = uvT;
    for (int i = 0; i <= NS; i++) { float z = (float(i) + jit) / float(NS); vec2 q = uvT + stepv * z; float h = 1.0 - (textureGrad(tAlb, q, du1, du2).a - 0.157) * 1.186; if (h <= z) { float a = prevH - prevZ, b = z - h; best = mix(uvc, q, a / max(a + b, 1e-4)); break; } prevH = h; prevZ = z; uvc = q; best = q; }
    uvT = best;
  }
  vec4 A = textureGrad(tAlb, uvT, du1, du2), Pk = textureGrad(tNrm, uvT, du1, du2);
#else
  vec4 A = texture(tAlb, uvT), Pk = texture(tNrm, uvT);
#endif
#ifdef HAIR
  { float own = step(0.995, vHair.w) * (1.0 - vHair.z); A = vec4(mix(vCol.rgb, A.rgb * 0.6 + vCol.rgb * 0.4, own), 1.0); Pk = vec4(0.5, 0.5, 0.52, 0.3); }
#endif
  float alpha = 1.0;
#ifdef CUTOUT
  { vec2 ts = vec2(textureSize(tAlb, 0)); vec2 dx = du1 * ts, dy = du2 * ts; float lod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)))); A.a *= 1.0 + lod * 0.25; }
  #ifdef CROWN
  A.a *= smoothstep(0.08, 0.34, abs(dot(normalize(cross(dp1, dp2)), V)) + 0.22 * (ign(gl_FragCoord.yx, uFrame) - 0.5)); // cards seen edge-on would smear into streaks
  #endif
  if (A.a < 0.42 + 0.16 * (ign(gl_FragCoord.xy, uFrame) - 0.5)) discard;
#endif
#ifdef BLEND
  alpha = A.a; if (alpha < 0.01) discard;
#endif
  vec3 alb = A.rgb * uTint * vCol.rgb; vec2 tn = (Pk.rg * 2.0 - 1.0) * uNrmK; float rough = clamp(Pk.b * uRough, 0.04, 1.0), metal = uMetal, trans = 0.0;
#ifdef BOAT
  alb = bCol; rough = bRough; metal = bMetal; tn = bTn; cav *= bCav;
#endif
#if defined(MODEL) || defined(HELM)
  float kind = 1.0;
#endif
#ifdef HELM
  { float cl = max(hNet, hRag); vec3 steel = mix(vec3(0.115, 0.062, 0.034), vec3(0.33, 0.32, 0.30), smoothstep(0.55, 0.95, hChip)); alb = mix(hCol, steel, hChip); metal = smoothstep(0.55, 0.95, hChip) * 0.9; rough = mix(mix(0.66, 0.92, cl), 0.42, metal); tn = vec2(0.0); if (hPart > 1.5) { rough = 0.85; cav *= hPart > 2.5 ? 0.5 : 0.3; } if (cl > 0.5 || hPart > 2.5) kind = 0.6667; }
#endif
 
#ifdef MODEL
  tn.y = -tn.y; metal = max(0.0, Pk.a * 2.0 - 1.0);
  #ifdef SKIN
  { float near = 1.0 - smoothstep(1.2, 5.0, viewD);
#ifdef CANVAS
    { // heavy cotton that has been worn, wetted and dried: creases, faded ridges, dirt where it folds
      kind = 0.6667; vec4 c1 = texture(tNoise, vUv * 0.33 + 0.21), c2 = texture(tNoise, vUv * 1.15), c3 = texture(tNoise, vUv * 4.3); float fold = c1.g * 0.55 + c2.g * 0.45, soil = smoothstep(0.42, 0.70, c1.r * 0.55 + c2.r * 0.45); alb *= 0.66 + 0.68 * smoothstep(0.25, 0.75, fold); alb = mix(alb, alb * vec3(0.55, 0.50, 0.43), soil * 0.75); alb *= 0.86 + 0.28 * c3.g; tn += ((c2.rg - 0.5) * 1.15 + (c1.rg - 0.5) * 0.7 + (c3.rg - 0.5) * 0.55); cav *= 0.72 + 0.40 * smoothstep(0.28, 0.6, fold); rough = clamp(0.80 + 0.2 * (c2.g - 0.5), 0.0, 1.0); }
#elif defined(HAIR)
    { alb = A.rgb * hShade * (1.0 - 0.45 * uSoak); kind = vHair.z > 0.5 ? 0.6667 : 0.0; rough = mix(vHair.z > 0.5 ? 0.9 : 0.5, 0.25, uSoak); tn = vec2(0.0); cav *= mix(0.45, 1.0, hT); }
#else
    // the picture itself says what each spot is: 0.1 mouth, 0.2 eye, 0.3 hair, 0.4 skin, 0.5 cloth and up to 1 metal
    float what = Pk.a, l0 = luma(A.rgb); vec4 m1 = texture(tNoise, vUv * 5.0), m3 = texture(tNoise, vUv * 47.0), m4 = texture(tNoise, vUv * 131.0);
    if (what > 0.45) { kind = metal > 0.3 ? 1.0 : 0.6667; tn += ((m4.rg - 0.5) * 0.30 + (m3.rg - 0.5) * 0.22) * near; alb *= 0.90 + 0.20 * m1.g; }
    else { alb = A.rgb;
      if (what > 0.25) { float hair = clamp((0.39 - what) / 0.07, 0.0, 1.0); kind = hair > 0.5 ? 0.0 : 0.3333; // pores and a day outdoors on the skin; strands catch the light one by one
        vec3 sk = alb * mix(vec3(1.0), vec3(0.80, 0.74, 0.68), smoothstep(0.45, 0.80, m1.g * 0.65 + m1.r * 0.35) * 0.24); alb = mix(sk, alb * 0.92, hair); tn += ((m4.rg - 0.5) * 0.34 + (m3.rg - 0.5) * 0.16) * near * (1.0 - hair); rough = clamp(rough + (m3.r - 0.5) * 0.18 * (1.0 - hair) + (l0 - 0.1) * -0.5 * hair, 0.25, 0.85); }
      else if (what > 0.15) { alb = pow(alb, vec3(1.12)) * 0.90; tn = vec2(0.0); rough = 0.055; }
      else { alb *= 0.45; rough = 0.55; cav *= 0.45; kind = 0.3333; } }
#endif
  }
  #endif
  #ifdef GUN
  cav *= A.a; { vec4 s1 = texture(tNoise, vUv * vec2(3.0, 41.0)), s2 = texture(tNoise, vUv * 23.0), s3 = texture(tNoise, vUv * 4.0); float smear = s3.g * 0.6 + s2.r * 0.4; rough = clamp(rough * (0.72 + 0.55 * smear) + 0.10 * smoothstep(0.62, 0.8, s1.g), 0.05, 1.0); alb *= 0.90 + 0.2 * s2.g; tn += (s2.rg - 0.5) * 0.10; } // oil, fingers and years
  #endif
#endif
#ifdef LEAF
  metal = 0.0; trans = 0.75; alb = mix(vec3(luma(alb)), alb, 0.70);
  #ifdef THICK
  trans = 0.3;
  #endif
  #if defined(CROWN) && defined(MODEL)
  alb *= 0.65 + 0.35 * vCol.a; cav *= 0.45 + 0.55 * vCol.a;
  #endif
#endif
#ifdef TILE
  { // glazed tiles laid one by one: every tile has its own tone and tilt, some have dropped off
    vec2 sz = uTile.xy, q = vUv / sz; if (uTile.w > 0.5) q.x += 0.5 * mod(floor(q.y), 2.0);
    vec2 id = floor(q), fr = fract(q), dm = min(fr, 1.0 - fr) * sz; float e = min(dm.x, dm.y), fw = max(length(dFdx(vUv)), length(dFdy(vUv))) * 0.75 + 1e-5, g = uTile.z; vec3 h3 = hash32(id + 17.0), h4 = hash32(id * 1.7 + 91.0);
    float far = smoothstep(0.25, 0.9, fw / min(sz.x, sz.y)); float grout = 1.0 - smoothstep(g * 0.5 - fw, g * 0.5 + fw, e), cover = clamp(g * (sz.x + sz.y) / (sz.x * sz.y), 0.0, 1.0); grout = mix(grout, cover, far);
    vec3 col = mix(uTileC1, uTileC2, h3.x * h3.x) * (0.93 + 0.14 * h3.y); float ly = vWorld.y - 13.0; if (uAccent.y > uAccent.x && ly > uAccent.x && ly < uAccent.y) col = uTileC3 * (0.85 + 0.3 * h3.y);
    if (uTileB.w > 0.5) { vec2 c = (id + 0.5) * sz; float wx = ${BATHS.x}.0 - c.x, wz = ${BATHS.z}.0 - c.y; float lz = mod(wz + 7.0, 2.3) - 1.15; float line = step(abs(lz), 0.13) * step(-19.6, wx) * step(wx, 10.4), cr = step(abs(lz), 0.55) * (step(abs(wx + 19.5), 0.13) + step(abs(wx - 10.3), 0.13)); if (line + cr > 0.5) col = uTileC3 * (0.8 + 0.4 * h3.y); }
    float ca = h4.x * 3.14159; vec2 cd = (fr - 0.5) * sz; float cr = abs(dot(cd, vec2(cos(ca), sin(ca))) + (h4.y - 0.5) * sz.x * 0.4 + (texture(tNoise, vUv * 1.7).a - 0.5) * 0.02), crack = step(h4.z, 0.045) * (1.0 - smoothstep(0.0004, 0.0010 + fw, cr)) * (1.0 - far);
    float cl = texture(tNoise, (id * sz) * 0.09 + 0.11).r * 0.65 + texture(tNoise, (id * sz) * 0.5).g * 0.35, miss = step(1.0 - uTileB.x, cl * 0.8 + h4.y * 0.22 + vCol.a * 0.35), tl_ = 1.0 - grout, dirt = clamp(0.35 + 0.9 * (n1.g * 0.6 + n2.r * 0.55 - 0.45), 0.0, 1.0);
    vec3 grc = uGrout * (0.55 + 0.6 * n2.r), cT = mix(col * mix(1.0, 0.72, dirt), grc, grout); cT = mix(cT, cT * 0.5, crack);
    float edgeB = (1.0 - smoothstep(0.0, 0.003 + fw, e - g * 0.5)) * tl_ * (1.0 - far); vec2 bev = (dm.x < dm.y ? vec2(sign(fr.x - 0.5), 0.0) : vec2(0.0, sign(fr.y - 0.5))) * edgeB * 0.6, tilt = (h3.yz - 0.5) * uTileB.z * (1.0 - far);
    float wav = (texture(tNoise, vUv * 3.1 + h3.xy).a - 0.5) * 0.05; vec2 tnT = (tilt + wav) * tl_ + bev + tn * 0.35 * grout; float rT = mix(uTileB.y + 0.35 * dirt * dirt + 0.05 * h3.z, 0.9, max(grout, crack));
  #ifdef LAYER
    vec4 A2 = texture(tAlb2, vUv / uLayer.x), P2 = texture(tNrm2, vUv / uLayer.x); vec3 cM = A2.rgb * uLayerTint * (0.75 + 0.5 * n2.g) * (0.55 + 0.45 * smoothstep(0.0, 0.012, e)); vec2 tnM = (P2.rg * 2.0 - 1.0) * 1.2; float rM = 0.92;
  #else
    vec3 cM = grc; vec2 tnM = tn; float rM = 0.9;
  #endif
    miss *= 1.0 - far * 0.5; alb = mix(cT, cM, miss) * vCol.rgb; tn = mix(tnT, tnM, miss); rough = mix(rT, rM, miss); cav *= 1.0 - 0.45 * miss * (1.0 - smoothstep(0.0, 0.02, e)) - 0.35 * grout * tl_;
  }
#elif defined(LAYER)
  { // paint or render flaking off to what is underneath
    vec2 uv2 = vUv / uLayer.x; vec4 A2 = texture(tAlb2, uv2), P2 = texture(tNrm2, uv2);
    float wear = n1.r * 0.62 + n2.g * 0.30 + texture(tNoise, w2 * 1.1).g * 0.16 + (A2.a - A.a) * uLayer.w + vCol.a * 0.5, m = smoothstep(1.0 - uLayer.y - uLayer.z, 1.0 - uLayer.y + uLayer.z, wear), edge = m * (1.0 - m) * 4.0;
    alb = mix(alb, A2.rgb * uLayerTint * mix(vec3(1.0), vCol.rgb, 0.25), m); tn = mix(tn, (P2.rg * 2.0 - 1.0) * 1.1, m); rough = mix(rough, P2.b, m); alb *= 1.0 - 0.42 * edge; cav *= 1.0 - 0.3 * edge;
  }
#endif
  float tl = dot(tn, tn); if (tl > 0.9) { tn *= sqrt(0.9 / tl); tl = 0.9; }
  vec3 N = im > 0.0 ? normalize(Tg * tn.x + Bg * tn.y + Ng * sqrt(1.0 - tl)) : Ng;
#ifdef BRUSHCOL
  alb = vCol.rgb;
#endif
  // ---- weathering, only where it would really collect
  float h = vWorld.y - vAux; alb *= 1.0 + (n1.r - 0.5) * 0.55 * uMacro + (n2.g - 0.5) * 0.22 * uMacro;
  float grime = uGrime * (1.0 - smoothstep(0.0, 0.10 + 0.55 * n2.r, h)) * vert; grime += uGrime * 0.45 * smoothstep(0.5, 0.8, n1.g) * (1.0 - vert); alb *= mix(vec3(1.0), vec3(0.48, 0.45, 0.40), clamp(grime, 0.0, 1.0));
  float st = texture(tNoise, vec2(w2.x * 0.31, w2.y * 0.010 + n1.r * 0.05)).b, streak = uStreak * vert * smoothstep(0.62, 0.98, st) * (0.35 + 0.65 * n2.g); alb *= mix(vec3(1.0), vec3(0.62, 0.56, 0.47), clamp(streak, 0.0, 1.0));
  float moss = clamp(uMoss * smoothstep(0.55, 0.74, n1.g * 0.7 + n2.r * 0.45) * (0.35 + 0.65 * max(Ng.y, 0.0) + 0.7 * (1.0 - smoothstep(0.0, 0.7, h))), 0.0, 0.9); alb = mix(alb, vec3(0.048, 0.058, 0.018) * (0.6 + 0.9 * n2.a), moss);
  rough = mix(rough, 0.95, clamp(grime * 0.6 + moss, 0.0, 1.0));
  if (uWet > 0.0) { float w = smoothstep(0.50, 0.70, n1.g * 0.55 + texture(tNoise, w2 * 0.13 + 0.7).r * 0.5 + (0.5 - Pk.b) * 0.1) * step(0.75, Ng.y) * uWet, pud = smoothstep(0.55, 0.85, w); alb *= 1.0 - 0.45 * w; rough = mix(rough, 0.22, w * 0.7); rough = mix(rough, 0.03, pud); N = normalize(mix(N, Ng, max(w * 0.4, pud * 0.985))); metal *= 1.0 - pud; }
#ifdef TILE
  { vec3 lp = vec3(${BATHS.x}.0 - vWorld.x, vWorld.y - 13.0, ${BATHS.z}.0 - vWorld.z); if (lp.y < 0.02 && lp.x > -21.5 && lp.x < 12.5 && lp.z > -7.5 && lp.z < 5.2) { // the old pool keeps its own tide marks
    float n = n2.r - 0.5, d = lp.y + 1.16, l1 = exp(-pow((d - 0.03 - n * 0.02) / 0.05, 2.0)), l2 = exp(-pow((d - 0.42 - n * 0.05) / 0.035, 2.0)), slime = smoothstep(0.42 + n * 0.3, -0.10, d);
    alb = mix(alb, alb * vec3(0.42, 0.44, 0.30) + vec3(0.004, 0.006, 0.001), slime * 0.85); alb = mix(alb, vec3(0.045, 0.045, 0.022), l1 * 0.8 * vert); alb = mix(alb, vec3(0.30, 0.27, 0.20), l2 * 0.45 * vert);
    float silt = smoothstep(0.0, -0.01, d) * max(Ng.y, 0.0) * smoothstep(0.25, 0.65, n1.r * 0.6 + n2.r * 0.5 + (-1.0 - lp.y) * 0.12); alb = mix(alb, vec3(0.055, 0.048, 0.026) * (0.7 + 0.6 * n2.a), silt * 0.8); } }
#endif
  // ---- indirect light
  vec3 pA, pD, irr; probeFetch(vWorld + Ng * 0.3 + V * min(0.05, viewD * 0.1), pA, pD);
#ifdef LM
  vec3 lm = texture(tLM, vUvl).rgb; lm *= lm * 4.0 * texture(tLMc, vUvl).rgb; irr = lm * clamp(probeE(pA, pD, N) / max(probeE(pA, pD, Ng), vec3(1e-4)), 0.4, 1.9);
#else
  irr = probeE(pA, pD, N);
  #ifdef LEAF
  irr = mix(irr, pA, 0.5);
  #endif
#endif
  irr = stormGrade(irr) * uAmb;
  // ---- the sea and the rain
#ifdef SKIN
  { // what a body has been through: soaked up to where it stood in the sea, and stained where it was hit
    vec4 st = texelFetch(tBones, ivec2(164, int(uRow)), 0); vec2 sq = vRs.xy * 2.1 + vRs.z * 1.7; vec4 b1 = texture(tNoise, sq * 0.55), b2 = texture(tNoise, sq * 2.7);
    #ifndef HAIR
    float soak = max(st.x * smoothstep(0.10, -0.06, vRs.y - st.y + (b1.g - 0.5) * 0.22), st.z * (0.55 + 0.45 * b1.r)), dirt = st.w * smoothstep(0.62, 0.06, vRs.y + (b1.r - 0.5) * 0.5 + (b2.g - 0.5) * 0.2); alb = mix(alb, vec3(0.105, 0.078, 0.050) * (0.7 + 0.6 * b2.r), dirt * 0.72); rough = mix(rough, 0.9, dirt * 0.8);
    bool skin = kind < 0.5; alb *= 1.0 - (skin ? 0.10 : 0.46) * soak; rough = mix(rough, skin ? 0.26 : 0.62, soak * (skin ? 0.9 : 0.8)); if (skin) N = normalize(N + (texture(tNoise, vUv * 31.0).rgb - 0.5) * 0.28 * soak * (1.0 - smoothstep(1.0, 5.0, viewD)));
    #endif
    for (int i = 0; i < 3; i++) { vec4 wd = texelFetch(tBones, ivec2(165 + i, int(uRow)), 0); if (wd.w < 0.004) continue; vec3 q = vRs - wd.xyz; float run = texture(tNoise, vec2(vRs.x * 5.3 + vRs.z * 3.1, vRs.y * 0.35)).g; q.y = q.y > 0.0 ? q.y * 1.25 : q.y * mix(0.85, 0.34, smoothstep(0.50, 0.72, run)); float r = length(q) + (b1.r - 0.5) * 0.09 + (b2.g - 0.5) * 0.07 + (b2.r - 0.5) * 0.03, m = smoothstep(wd.w, wd.w * 0.55, r), core = smoothstep(wd.w * 0.85, wd.w * 0.15, r); alb = mix(alb, mix(alb * vec3(0.30, 0.085, 0.070) + vec3(0.010, 0.0008, 0.0006), vec3(0.026, 0.0022, 0.0016), core), m * 0.95); rough = mix(rough, mix(0.62, 0.36, core), m * 0.8); metal *= 1.0 - m; }
  }
#endif
  { float d = vWorld.y - seaAt(vWorld.xz), n = n2.r - 0.5; float damp = smoothstep(0.55 + n * 0.5, 0.05, d);
  #ifdef SKIN
    damp = 0.0;
  #endif
  #ifdef BOAT
    damp *= step(vCol.a, 0.5);
  #endif
    float open = smoothstep(0.30, 0.75, luma(irr) / (0.43 * max(uStorm.z, 0.05))); float rn = uStorm.w * open * (0.35 + 0.65 * max(Ng.y, 0.0));
    #if !defined(LEAF) && !defined(GUN)
    float w = max(damp, rn * 0.85); alb *= 1.0 - 0.42 * w * (1.0 - metal); rough = mix(rough, min(rough, 0.24), w * 0.75);
    float pud = rn * step(0.93, Ng.y) * smoothstep(0.50, 0.62, n1.g * 0.6 + n2.g * 0.45); rough = mix(rough, 0.05, pud); N = normalize(mix(N, Ng, pud * 0.95));
    #endif
  }
#ifdef SLUG
  { float s = texture(tNoise, vLoc.xy * 90.0 + vLoc.z * 70.0).r; metal = 1.0; alb = vCol.rgb * (0.86 + 0.26 * s); rough = 0.17 + 0.20 * s * s + 0.30 * step(dot(vCol.rgb, vec3(0.333)), 0.32); N = Ng; cav = 1.0; }
#endif
  alb = clamp(alb, 0.0, 0.96);
#ifdef CROWN
  rough = 0.9;
#endif
  { vec3 dn = fwidth(N); rough = sqrt(clamp(rough * rough + min(dot(dn, dn) * 0.35, 0.22), 0.0, 1.0)); }
  irr *= cav;
#ifdef ROOFGLASS
  { float cs = max(0.0, dot(normalize(vec3(0.0, 1.0, 0.0) + Ng * -0.3), uSunDir)); irr = uRoofTau * A.rgb * 3.2 * (vec3(0.33, 0.43, 0.575) * uStorm.z + sunE() * cs * 0.6) * (0.55 + 0.9 * vCol.a) * (0.6 + 0.8 * n2.r); alb = vec3(0.5); rough = 0.25; }
#endif
#ifdef EMISSIVE
  irr = A.rgb * vCol.rgb * EMISSIVE; alb = vec3(0.9);
#endif
  o0 = vec4(sqrt(alb), trans > 0.0 ? 0.5 + 0.5 * trans : metal * 0.498); o1 = vec4(encodeN(N) * 0.5 + 0.5, rough,
#if defined(MODEL) || defined(HELM)
    kind
#else
    1.0
#endif
  ); o2 = vec4(irr, 1.0);
#ifdef BLEND
  o0.a = alpha; o1.a = alpha; o2.a = alpha;
#endif
}`;

// depth only
export const SHADOW_FRAG = /* glsl */`
precision highp float; in vec3 vWorld; in vec3 vNormal; in vec2 vUv; in vec2 vUvl; in vec4 vCol; in float vAux; uniform sampler2D tAlb; uniform float uScale;
void main() {
#ifdef CUTOUT
  #if defined(ATLAS) || defined(MODEL)
  if (texture(tAlb, vUv).a < 0.45) discard;
  #else
  if (texture(tAlb, vUv / uScale).a < 0.45) discard;
  #endif
#endif
}`;

// old window glass: premultiplied, drawn over the lit picture
export const GLASS_VERT = /* glsl */`in vec4 iA, iB; out vec3 vW; out vec3 vN; out vec2 vQ; out float vDirt; // iA: position, yaw  iB: w, h, dirt, state
void main() { float c = cos(iA.w), s = sin(iA.w); vec2 q = position.xy * iB.xy; vec3 p = iA.xyz + vec3(c * q.x, q.y, -s * q.x); vW = p; vN = vec3(s, 0.0, c); vQ = position.xy + 0.5; vDirt = iB.z; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`;
