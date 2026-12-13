// WebGL2 compositor.
//
// Per frame:
//  1. prep   : low-res pass storing (L*clothes, clothes, L*skin, skin)
//  2. blur   : separable Gaussian on (1) -> large-scale lighting per material,
//              then a mip chain whose top level gives the mean brightness
//  3. uv     : rasterise the garment mesh into a float G-buffer holding
//              atlas coordinates, coverage and part id (sleeves win via depth)
//  4. final  : re-dress the person. New fabric colour comes from the atlas;
//              lighting, folds and wrinkles come from the camera image itself:
//                 shade = (blurredL / meanL)^k1 * (L / blurredL)^k2
//              so every real crease, shadow and highlight of what the person
//              is actually wearing moves on the new garment, frame-accurately.

const VS_QUAD = `#version 300 es
in vec2 aPos; out vec2 vUv;
void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;

const FS_PREP = `#version 300 es
precision highp float;
in vec2 vUv;
layout(location = 0) out vec4 o0;
layout(location = 1) out vec4 o1;
uniform sampler2D tVideo, tMask; uniform vec2 uPx;
uniform vec2 uRes, uSM, uDown; uniform float uT, uHasRig;
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// the part of the clothes mask that is (almost certainly) the real top
float band(vec2 p){ float t = dot(p - uSM, uDown) / uT; return smoothstep(-0.3, -0.08, t) * (1.0 - smoothstep(0.72, 0.92, t)); }
void main(){
  vec2 img = vec2(vUv.x, 1.0 - vUv.y);
  vec4 m = texture(tMask, img);
  // 4x4 full-res footprint of this low-res texel: mean luminance, plus the
  // local contrast over clothes pixels. Sharp, strong contrast at this scale
  // is print (stripes, checks, logos) -- folds and light are smooth.
  float sum = 0.0, mx = 0.0, mn = 1.0, n = 0.0;
  for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
    vec2 q = img + uPx * (vec2(float(i), float(j)) * 1.5 - 2.25);
    float l = lum(texture(tVideo, q).rgb);
    sum += l;
    if (texture(tMask, q).r > 0.5) { mx = max(mx, l); mn = min(mn, l); n += 1.0; }
  }
  float L = sum / 16.0;
  float edge = n > 3.0 ? (1.0 - smoothstep(0.4, 0.72, mn / max(mx, 1e-3))) * smoothstep(0.05, 0.12, mx - mn) : 0.0;
  float c = m.r * (uHasRig > 0.5 ? band(img * uRes) : 1.0);
  o0 = vec4(L * c, c, L * m.g, m.g);
  o1 = vec4(L * m.r, m.r, edge * m.r, 1.0);
}`;

const FS_BLUR = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D tSrc; uniform vec2 uDir;
void main(){
  vec4 acc = vec4(0.0); float ws = 0.0;
  for (int i = -7; i <= 7; i++) {
    float w = exp(-float(i * i) / 32.0);
    acc += texture(tSrc, vUv + uDir * float(i)) * w; ws += w;
  }
  o = acc / ws;
}`;

const VS_MESH = `#version 300 es
in vec2 aPos; in vec2 aAtlas; in vec2 aLocal; in float aPart;
uniform vec2 uRes;
out vec2 vAtlas; out vec2 vLocal; flat out float vPart;
void main(){
  vAtlas = aAtlas; vLocal = aLocal; vPart = aPart;
  gl_Position = vec4(aPos.x / uRes.x * 2.0 - 1.0, 1.0 - aPos.y / uRes.y * 2.0, 0.0, 1.0);
}`;

const FS_MESH = `#version 300 es
precision highp float;
in vec2 vAtlas; in vec2 vLocal; flat in float vPart; out vec4 o;
uniform sampler2D tAtlas;
void main(){
  bool inside = vLocal.x >= 0.0 && vLocal.x <= 1.0 && vLocal.y >= 0.0 && vLocal.y <= 1.0;
  bool sleeve = vPart > 1.5;
  // a pattern piece only occludes where the fabric actually exists (e.g. the
  // sleeve cap must not hide the body's shoulder)
  float a = textureLod(tAtlas, vAtlas, 2.0).a;
  bool core = inside && a > 0.5;
  float cov = 0.0;
  if (core) {
    if (sleeve) {
      float du = max(fwidth(vLocal.x), 1e-5);
      cov = clamp(min(vLocal.x, 1.0 - vLocal.x) / du + 0.5, 0.0, 1.0);
    } else cov = 1.0;
  }
  float x = 2.0 * clamp(vLocal.x, 0.0, 1.0) - 1.0;
  float cyl = sqrt(max(0.0, 1.0 - x * x));
  float synth = sleeve ? mix(0.35, 1.0, cyl) : mix(0.7, 1.0, cyl);
  gl_FragDepth = core ? (sleeve ? 0.3 : 0.5) : (sleeve ? 0.8 : 0.9);
  o = vec4(vAtlas, cov, vPart + 0.99 * synth);
}`;

const FS_FINAL = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 o;
uniform sampler2D tVideo, tMask, tUV, tBlur, tAtlas, tZone, tPrep;
uniform vec2 uPatLod;
uniform vec2 uRes; uniform float uTopLod; uniform vec2 uLod; uniform vec3 uLight;
uniform float uReveal, uShow; uniform vec3 uSplit;
uniform vec4 uHands; uniform vec2 uHandR;
uniform vec4 uFace; uniform float uFaceR; uniform float uSw;
uniform vec4 uArm[4]; uniform float uArmR;
uniform vec2 uSlide; uniform float uDetailK, uLowK; uniform int uDebug;
uniform vec2 uSM, uDown; uniform float uT;
float band(vec2 p){ float t = dot(p - uSM, uDown) / uT; return smoothstep(-0.3, -0.08, t) * (1.0 - smoothstep(0.72, 0.92, t)); }

float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float segDist(vec2 p, vec2 a, vec2 b){
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0);
  return length(pa - ba * h);
}

void main(){
  vec2 img = vec2(vUv.x, 1.0 - vUv.y);
  vec3 cam = texture(tVideo, img).rgb;
  vec4 m = texture(tMask, img);
  if (uDebug == 1) { o = vec4(mix(cam * 0.35, vec3(m.r, m.g, m.b), 0.75), 1.0); return; }
  vec4 g = texture(tUV, vUv);
  if (uDebug == 2) { o = vec4(mix(cam * 0.4, vec3(fract(g.r * 12.0), fract(g.g * 12.0), g.b), step(0.5, g.a)), 1.0); return; }
  bool hideSide = uSplit.z > 0.5 && (img.x - uSplit.x) * uSplit.y < 0.0;
  if (g.a < 0.5 || uShow <= 0.0 || hideSide) { o = vec4(cam, 1.0); return; }

  float part = floor(g.a + 0.001);
  float synth = clamp(fract(g.a) / 0.99, 0.0, 1.0);
  bool sleeve = part > 1.5;
  vec2 auv = g.rg;
  vec4 alb = textureLod(tAtlas, auv, sleeve ? uLod.y : uLod.x);
  float zone = texture(tZone, auv).r;
  vec2 p = img * uRes;

  float hand = max(1.0 - smoothstep(uHandR.x * 0.75, uHandR.x, length(p - uHands.xy)),
                   1.0 - smoothstep(uHandR.y * 0.75, uHandR.y, length(p - uHands.zw)));
  // skin past a wrist, along its forearm, is a hand (fingers can reach far
  // beyond the pose model's hand points)
  for (int i = 1; i < 4; i += 2) {
    vec2 e = uArm[i].xy, wr = uArm[i].zw, d = wr - e;
    float dl = max(length(d), 1e-3);
    vec2 dir = d / dl;
    float beyond = smoothstep(-0.01, 0.05, dot(p - wr, dir) / uSw);
    float near = 1.0 - smoothstep(0.16, 0.22, segDist(p, wr, wr + dir * 0.32 * uSw) / uSw);
    hand = max(hand, beyond * near);
  }
  float arm = 0.0;
  for (int i = 0; i < 4; i++) arm = max(arm, 1.0 - smoothstep(uArmR * 0.85, uArmR * 1.15, segDist(p, uArm[i].xy, uArm[i].zw)));

  float clothes = m.r, skin = m.g, faceHair = m.b, person = m.a;
  // bare skin over the body panel is a hand or forearm in front of the torso,
  // except around the neckline (a V-neck / open collar the garment closes)
  float swApprox = uT / 1.32;
  float tt = dot(p - uSM, uDown) / uT;
  float xx = abs(dot(p - uSM, vec2(-uDown.y, uDown.x))) / swApprox;
  float neckZone = (1.0 - smoothstep(0.2, 0.32, xx)) * smoothstep(-0.4, -0.25, tt) * (1.0 - smoothstep(0.1, 0.22, tt));
  float skinOut = smoothstep(0.25, 0.6, skin) * max(1.0 - neckZone, arm);
  float faceCap = 1.0 - smoothstep(uFaceR * 0.8, uFaceR * 1.1, segDist(p, uFace.xy, uFace.zw));
  skinOut = max(skinOut, faceCap * max(smoothstep(0.15, 0.5, skin), faceHair));
  // the garment's own silhouette (sleeves may cover bare arms)
  float meshW = g.b * alb.a * (sleeve ? 1.0 : (1.0 - skinOut));
  meshW *= smoothstep(0.03, 0.45, person);
  // whatever the person is really wearing inside the garment's zone is re-dressed too
  float realW = clothes * zone * (sleeve ? 1.0 : (1.0 - arm));
  float w = max(meshW, realW);
  w *= (1.0 - faceHair) * (1.0 - hand * smoothstep(0.2, 0.6, skin));
  w = clamp((w - 0.16) / 0.62, 0.0, 1.0);
  float rv = 1.0 - smoothstep(uReveal - 0.06, uReveal, auv.y);
  w *= rv * uShow;
  if (uDebug == 3) { o = vec4(vec3(w), 1.0); return; }
  if (uDebug == 6) { o = vec4(mix(cam * 0.4, vec3(part < 1.5 ? 1.0 : 0.0, part > 1.5 && part < 2.5 ? 1.0 : 0.0, part > 2.5 ? 1.0 : 0.0), 0.5 * w) + vec3(hand * 0.35, hand * 0.35, 0.0), 1.0); return; }
  if (w <= 0.0) { o = vec4(cam, 1.0); return; }

  // ---- lighting transfer from the real clothes / skin underneath
  vec2 px = 1.0 / uRes;
  float Lp = lum(cam) * 0.5 + 0.125 * (lum(texture(tVideo, img + vec2(px.x, 0.0)).rgb) + lum(texture(tVideo, img - vec2(px.x, 0.0)).rgb)
           + lum(texture(tVideo, img + vec2(0.0, px.y)).rgb) + lum(texture(tVideo, img - vec2(0.0, px.y)).rgb));
  // Patterned real garments (stripes, checks, prints) must not leak into the
  // shading: where the neighbourhood is mostly print edges, take the fine
  // detail from a mid-scale (print-free) luminance instead of raw pixels.
  vec4 pr = textureLod(tPrep, vUv, uPatLod.y);
  float patt = smoothstep(0.1, 0.26, pr.b / max(pr.g, 1e-3)) * smoothstep(0.05, 0.2, pr.g);
  vec2 tx = uPatLod.x > 0.0 ? 0.5 * exp2(uPatLod.x) / vec2(textureSize(tPrep, 0)) : vec2(0.0);
  vec4 q0 = textureLod(tPrep, vUv + vec2(tx.x, tx.y), uPatLod.x) + textureLod(tPrep, vUv + vec2(-tx.x, tx.y), uPatLod.x)
          + textureLod(tPrep, vUv + vec2(tx.x, -tx.y), uPatLod.x) + textureLod(tPrep, vUv + vec2(-tx.x, -tx.y), uPatLod.x);
  float Lmid = q0.g > 0.02 ? q0.r / q0.g : Lp;
  vec4 b = texture(tBlur, vUv);
  vec4 mean = textureLod(tBlur, vec2(0.5), uTopLod);
  float Lc = b.r / max(b.g, 1e-4), Ls = b.b / max(b.a, 1e-4);
  float Mc = mean.r / max(mean.g, 1e-5), Ms = mean.b / max(mean.a, 1e-5);
  float supC = smoothstep(0.01, 0.12, b.g), supS = smoothstep(0.01, 0.12, b.a);
  // large-scale light field: from the real top where available, else (softened) from skin
  float lowC = clamp(Lc / max(Mc, 0.01), 0.35, 2.2);
  float lowS = clamp(pow(Ls / max(Ms, 0.01), 0.45), 0.6, 1.5);
  float lowF = mix(mix(1.0, lowS, supS), lowC, supC);
  // fine detail (folds, creases, seams, contact shadows) only from what is really under this pixel
  float conf = smoothstep(0.015, 0.09, Mc);
  float cTop = clothes * band(p);
  float wTop = clamp(cTop * 1.4, 0.0, 1.0);
  float wSkin = clamp(skin * 1.4, 0.0, 1.0) * (1.0 - wTop);
  float Ld = mix(Lp, Lmid, patt);
  float dTop = clamp(Ld / max(Lc, 0.01), 0.3, 2.5);
  float dSkin = clamp(Lp / max(Ls, 0.01), 0.6, 1.6);
  float detail = pow(dTop, uDetailK * mix(0.35, 1.0, conf) * wTop) * pow(dSkin, 0.6 * wSkin);
  float known = clamp(wTop + wSkin + supC * 0.5, 0.0, 1.0);
  float synthShade = mix(0.6, 1.0, synth);
  float shadeF = pow(lowF, uLowK) * detail * mix(synthShade, mix(1.0, synthShade, 0.35), known);
  if (sleeve) {
    float s = auv.y * 1.1 - 0.05;
    float sl = part > 2.5 ? uSlide.y : uSlide.x;
    float band = smoothstep(0.28, 0.48, s) * (1.0 - smoothstep(0.72, 0.95, s));
    shadeF *= 1.0 - (0.035 + sl * 2.0) * band * (0.5 + 0.5 * sin(s * 64.0 + 1.3));
  }
  if (uDebug == 4) { o = vec4(vec3(shadeF * 0.5), 1.0); return; }
  if (uDebug == 5) { o = vec4(patt, Lmid, Lp, 1.0); return; }
  vec3 col = alb.rgb * shadeF * uLight;
  float glow = exp(-abs(auv.y - uReveal) * 80.0) * step(uReveal, 1.02) * 0.8;
  col += vec3(0.72, 0.82, 1.0) * glow;
  o = vec4(mix(cam, col, w), 1.0);
}`;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + src.split('\n').map((l, i) => `${i + 1}: ${l}`).join('\n'));
  return s;
}
function program(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) {
    const info = gl.getActiveUniform(p, i);
    u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name);
  }
  return { p, u };
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: true, alpha: false });
    if (!gl) throw new Error('WebGL2 is not available in this browser.');
    this.gl = gl;
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) {
      throw new Error('This GPU cannot render to float textures (EXT_color_buffer_float).');
    }
    gl.getExtension('OES_texture_float_linear');
    this.aniso = gl.getExtension('EXT_texture_filter_anisotropic');

    this.pPrep = program(gl, VS_QUAD, FS_PREP);
    this.pBlur = program(gl, VS_QUAD, FS_BLUR);
    this.pMesh = program(gl, VS_MESH, FS_MESH);
    this.pFinal = program(gl, VS_QUAD, FS_FINAL);

    // fullscreen triangle
    this.quad = gl.createVertexArray();
    gl.bindVertexArray(this.quad);
    const qb = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, qb);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    for (const pr of [this.pPrep, this.pBlur, this.pFinal]) {
      const loc = gl.getAttribLocation(pr.p, 'aPos');
      if (loc >= 0) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0); }
    }

    this.tVideo = this.tex(gl.LINEAR);
    this.tMask = this.tex(gl.LINEAR);
    this.tAtlas = null;
    this.tZone = null;
    this.W = this.H = 0;
    this.maskSize = [0, 0];
  }

  tex(filter, wrap = this.gl.CLAMP_TO_EDGE) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter === gl.LINEAR_MIPMAP_LINEAR ? gl.LINEAR : filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  }

  resize(W, H) {
    if (W === this.W && H === this.H) return;
    const gl = this.gl;
    this.W = W; this.H = H;
    this.canvas.width = W; this.canvas.height = H;
    const lw = Math.max(8, Math.round(W / 4)), lh = Math.max(8, Math.round(H / 4));
    this.lw = lw; this.lh = lh;
    this.levels = Math.floor(Math.log2(Math.max(lw, lh))) + 1;
    const mk = (w, h, levels, filter) => {
      const t = this.tex(filter);
      gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA16F, w, h);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      return { t, fb };
    };
    this.blurA = mk(lw, lh, this.levels, gl.LINEAR_MIPMAP_LINEAR);
    this.blurB = mk(lw, lh, 1, gl.LINEAR);
    this.prep = mk(lw, lh, this.levels, gl.LINEAR_MIPMAP_LINEAR);
    this.prepFb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.prepFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.blurA.t, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.prep.t, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    this.uv = mk(W, H, 1, gl.NEAREST);
    const depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.uv.fb);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
    const st = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
    if (st !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Framebuffer incomplete: ' + st);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  setGarment(built) {
    const gl = this.gl;
    if (!this.tAtlas) this.tAtlas = this.tex(gl.LINEAR_MIPMAP_LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, this.tAtlas);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, built.atlas);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (this.aniso) gl.texParameterf(gl.TEXTURE_2D, this.aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    if (!this.tZone) this.tZone = this.tex(gl.LINEAR);
    gl.bindTexture(gl.TEXTURE_2D, this.tZone);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, built.zone);
  }

  setMesh(mesh) {
    const gl = this.gl;
    this.mesh = mesh;
    this.meshVao = gl.createVertexArray();
    gl.bindVertexArray(this.meshVao);
    this.meshVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.meshVbo);
    gl.bufferData(gl.ARRAY_BUFFER, mesh.data.byteLength, gl.DYNAMIC_DRAW);
    const stride = 7 * 4;
    const attr = (name, size, off) => {
      const loc = gl.getAttribLocation(this.pMesh.p, name);
      if (loc < 0) return;
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, off * 4);
    };
    attr('aPos', 2, 0); attr('aAtlas', 2, 2); attr('aLocal', 2, 4); attr('aPart', 1, 6);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
  }

  // source: video / canvas; mask: {data: Uint8Array RGBA, w, h}
  render(source, mask, rig, opts) {
    const gl = this.gl;
    const W = source.videoWidth || source.width, H = source.videoHeight || source.height;
    if (!W || !H) return;
    this.resize(W, H);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tVideo);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);

    gl.bindTexture(gl.TEXTURE_2D, this.tMask);
    if (mask) {
      if (mask.w !== this.maskSize[0] || mask.h !== this.maskSize[1]) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, mask.w, mask.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, mask.data);
        this.maskSize = [mask.w, mask.h];
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, mask.w, mask.h, gl.RGBA, gl.UNSIGNED_BYTE, mask.data);
      }
    }

    const active = rig && this.tAtlas && mask && opts.show > 0;
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);

    if (active) {
      // 1. prep (MRT: lighting chain + print-detection chain)
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.prepFb);
      gl.viewport(0, 0, this.lw, this.lh);
      gl.useProgram(this.pPrep.p);
      this.bindTex(this.pPrep, 'tVideo', this.tVideo, 0);
      this.bindTex(this.pPrep, 'tMask', this.tMask, 1);
      gl.uniform2f(this.pPrep.u.uPx, 1 / W, 1 / H);
      gl.uniform2f(this.pPrep.u.uRes, W, H);
      gl.uniform2f(this.pPrep.u.uSM, ...rig.SM);
      gl.uniform2f(this.pPrep.u.uDown, ...rig.down);
      gl.uniform1f(this.pPrep.u.uT, rig.T);
      gl.uniform1f(this.pPrep.u.uHasRig, 1);
      gl.bindVertexArray(this.quad);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindTexture(gl.TEXTURE_2D, this.prep.t);
      gl.generateMipmap(gl.TEXTURE_2D);
      // 2. blur H then V
      gl.useProgram(this.pBlur.p);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurB.fb);
      this.bindTex(this.pBlur, 'tSrc', this.blurA.t, 0);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 0);
      gl.uniform2f(this.pBlur.u.uDir, 1.6 / this.lw, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.blurA.fb);
      this.bindTex(this.pBlur, 'tSrc', this.blurB.t, 0);
      gl.uniform2f(this.pBlur.u.uDir, 0, 1.6 / this.lh);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindTexture(gl.TEXTURE_2D, this.blurA.t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, this.levels - 1);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);

      // 3. garment uv g-buffer
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.uv.fb);
      gl.viewport(0, 0, W, H);
      gl.clearColor(0, 0, 0, 0);
      gl.clearDepth(1);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(this.pMesh.p);
      gl.uniform2f(this.pMesh.u.uRes, W, H);
      this.bindTex(this.pMesh, 'tAtlas', this.tAtlas, 0);
      gl.bindVertexArray(this.meshVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.meshVbo);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.mesh.data);
      gl.drawElements(gl.TRIANGLES, this.mesh.indices.length, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.DEPTH_TEST);
    }

    // 4. final composite to screen
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    const f = this.pFinal;
    gl.useProgram(f.p);
    gl.bindVertexArray(this.quad);
    this.bindTex(f, 'tVideo', this.tVideo, 0);
    this.bindTex(f, 'tMask', this.tMask, 1);
    this.bindTex(f, 'tUV', this.uv.t, 2);
    this.bindTex(f, 'tBlur', this.blurA.t, 3);
    this.bindTex(f, 'tAtlas', this.tAtlas || this.tVideo, 4);
    this.bindTex(f, 'tZone', this.tZone || this.tVideo, 5);
    this.bindTex(f, 'tPrep', this.prep.t, 6);
    gl.uniform2f(f.u.uRes, W, H);
    gl.uniform1f(f.u.uTopLod, this.levels - 1);
    gl.uniform1f(f.u.uShow, active ? opts.show : 0);
    gl.uniform1f(f.u.uReveal, opts.reveal ?? 2);
    gl.uniform3f(f.u.uSplit, opts.split?.x ?? 0.5, opts.split?.side ?? 1, opts.split?.on ? 1 : 0);
    gl.uniform3f(f.u.uLight, ...(opts.light || [1, 1, 1]));
    gl.uniform1f(f.u.uDetailK, opts.detailK ?? 1.35);
    gl.uniform1f(f.u.uLowK, opts.lowK ?? 1.15);
    gl.uniform1i(f.u.uDebug, opts.debug | 0);
    if (rig) {
      const sw = rig.sw;
      gl.uniform2f(f.u.uLod, Math.log2(1040 / sw) + 1.0, Math.log2(1150 / sw) + 1.0);
      // prep texels are 4 source px: mid-scale detail ~8% of shoulder width, print statistics over ~18%
      gl.uniform2f(f.u.uPatLod, Math.max(0, Math.log2(0.08 * sw / 4)), Math.max(0, Math.log2(0.18 * sw / 4)));
      gl.uniform4f(f.u.uHands, ...rig.handR.c, ...rig.handL.c);
      gl.uniform2f(f.u.uHandR, rig.handR.r, rig.handL.r);
      gl.uniform4f(f.u.uFace, ...rig.face.a, ...rig.face.b);
      gl.uniform1f(f.u.uFaceR, rig.face.r);
      gl.uniform1f(f.u.uSw, sw);
      const segs = [rig.armR.s, rig.armR.e, rig.armR.e, rig.armR.w, rig.armL.s, rig.armL.e, rig.armL.e, rig.armL.w].flat();
      gl.uniform4fv(f.u.uArm, new Float32Array(segs));
      gl.uniform1f(f.u.uArmR, sw * (0.2 + (opts.ease || 0) * 0.8));
      const sl = this.mesh?.sleeves || [];
      gl.uniform2f(f.u.uSlide, sl[0]?.slide || 0, sl[1]?.slide || 0);
      gl.uniform2f(f.u.uSM, ...rig.SM);
      gl.uniform2f(f.u.uDown, ...rig.down);
      gl.uniform1f(f.u.uT, rig.T);
    } else {
      gl.uniform2f(f.u.uLod, 0, 0);
      gl.uniform2f(f.u.uPatLod, 0, 0);
      gl.uniform4f(f.u.uHands, -1e4, -1e4, -1e4, -1e4);
      gl.uniform2f(f.u.uHandR, 1, 1);
      gl.uniform4f(f.u.uFace, -1e4, -1e4, -1e4, -1e4);
      gl.uniform1f(f.u.uFaceR, 1);
      gl.uniform1f(f.u.uSw, 1);
      gl.uniform4fv(f.u.uArm, new Float32Array(16).fill(-1e4));
      gl.uniform1f(f.u.uArmR, 1);
      gl.uniform2f(f.u.uSlide, 0, 0);
      gl.uniform2f(f.u.uSM, 0, 0);
      gl.uniform2f(f.u.uDown, 0, 1);
      gl.uniform1f(f.u.uT, 1);
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  bindTex(pr, name, tex, unit) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (pr.u[name] != null) gl.uniform1i(pr.u[name], unit);
  }
}
