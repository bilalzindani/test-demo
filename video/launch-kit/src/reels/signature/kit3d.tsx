import React, { createContext, useContext, useMemo } from "react";
import { staticFile } from "remotion";
import { useLoader, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { rand } from "../../lib/time";

/*
 * Signature Combo in 3D: a studio of softboxes to reflect, gold and glass, and the brand's real artwork (built from its
 * photos by reels/signature-combo/art.py) on a panel, its box and an extruded logo. One unit is a panel's width.
 */

const art = (f: string) => staticFile(`projects/signature-combo/art/${f}`);

export const PW = 1;
export const PH = 792 / 354;
export const PD = 0.026;
const R = 0.112;

type Poly = [number, number][];
type LogoArt = {
  mark: { s: Poly[]; crown: Poly[]; balls: [number, number, number][] };
  signature: Poly[][];
  combo: { outer: Poly[]; holes: Poly[] };
  rules: Poly[];
};

/* ───────────────────────────── shapes ───────────────────────────── */

export const roundRect = (w: number, h: number, r: number) => {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
};

/** Shape UVs are in shape units: map the panel's face to 0..1. */
const faceUV = (g: THREE.BufferGeometry, w = PW, h = PH) => {
  const p = g.attributes.position;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[2 * i] = p.getX(i) / w + 0.5;
    uv[2 * i + 1] = p.getY(i) / h + 0.5;
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return g;
};

/** The logo's artwork is in the box's frame (1080 wide, y down): centre it and scale to 3D units. */
const LX = 540;
const LY = 200;
const LS = 1 / 260;
const toShape = (outer: Poly, holes: Poly[] = []) => {
  const v = (p: Poly) => p.map(([x, y]) => new THREE.Vector2((x - LX) * LS, -(y - LY) * LS));
  const s = new THREE.Shape(v(outer));
  holes.forEach((h) => s.holes.push(new THREE.Path(v(h))));
  return s;
};

const inside = (pt: [number, number], poly: Poly) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

/** Closed outline, resampled evenly and softened a little, so a bevel does not fold over itself at sharp tips. */
const soften = (poly: Poly, step: number, passes: number): Poly => {
  const v = poly.map(([x, y]) => new THREE.Vector2(x, y));
  const out: THREE.Vector2[] = [];
  let carry = 0;
  for (let i = 0; i < v.length; i++) {
    const a = v[i];
    const b = v[(i + 1) % v.length];
    const d = a.distanceTo(b);
    for (let s = carry; s < d; s += step) out.push(a.clone().lerp(b, s / d));
    carry = (((carry - d) % step) + step) % step;
  }
  let q = out;
  for (let k = 0; k < passes; k++) q = q.map((p, i) => p.clone().multiplyScalar(0.5).addScaledVector(q[(i + q.length - 1) % q.length], 0.25).addScaledVector(q[(i + 1) % q.length], 0.25));
  return q.map((p) => [p.x, p.y]);
};

/** Break the panel into a spider web around the point of impact: rays crossed by ragged rings, some cells split. */
export type Shard = { geo: THREE.BufferGeometry; c: THREE.Vector2; r: number; seed: number };
export const IMPACT = new THREE.Vector2(0.12, 0.34);
const makeShards = (): Shard[] => {
  const outline = roundRect(PW, PH, R).getPoints(8);
  const rays = 17;
  const rings = [0, 0.035, 0.085, 0.16, 0.27, 0.43, 0.66, 1.0, 1.5, 2.2];
  const ang = Array.from({ length: rays }, (_, i) => ((i + (rand(i * 7.7 + 2) - 0.5) * 0.75) / rays) * Math.PI * 2);
  const vert = (i: number, j: number) => {
    const k = ((i % rays) + rays) % rays;
    const r = j === 0 ? 0 : rings[j] * (0.78 + 0.44 * rand(k * 13.1 + j * 5.7));
    const a = ang[k] + (i >= rays ? Math.PI * 2 : 0) + (j > 1 ? (rand(k * 3.3 + j * 9.1) - 0.5) * 0.07 : 0);
    return new THREE.Vector2(IMPACT.x + Math.cos(a) * r, IMPACT.y + Math.sin(a) * r);
  };
  const cells: THREE.Vector2[][] = [];
  for (let i = 0; i < rays; i++) {
    let j0 = 0;
    for (let j = 1; j < rings.length; j++) {
      if (j < rings.length - 1 && j > 3 && rand(i * 4.1 + j * 2.9) < 0.3) continue; // a long shard: skip this ring
      const quad = j0 === 0 ? [vert(i, 0), vert(i, j), vert(i + 1, j)] : [vert(i, j0), vert(i, j), vert(i + 1, j), vert(i + 1, j0)];
      if (quad.length === 4 && rand(i * 6.3 + j * 1.7) < 0.45) cells.push([quad[0], quad[1], quad[2]], [quad[0], quad[2], quad[3]]);
      else cells.push(quad);
      j0 = j;
    }
  }
  const out: Shard[] = [];
  cells.forEach((cell, i) => {
    let poly = cell;
    for (let k = 0; k < outline.length && poly.length > 2; k++) {
      const a = outline[k];
      const b = outline[(k + 1) % outline.length];
      const n = new THREE.Vector2(b.y - a.y, a.x - b.x);
      if (n.lengthSq() < 1e-12) continue;
      const next: THREE.Vector2[] = [];
      for (let m = 0; m < poly.length; m++) {
        const p = poly[m];
        const q = poly[(m + 1) % poly.length];
        const dp = n.dot(p.clone().sub(a));
        const dq = n.dot(q.clone().sub(a));
        if (dp <= 0) next.push(p);
        if (dp * dq < 0) next.push(p.clone().lerp(q, dp / (dp - dq)));
      }
      poly = next;
    }
    if (poly.length < 3 || Math.abs(THREE.ShapeUtils.area(poly)) < 2e-5) return;
    const c = poly.reduce((m, p) => m.add(p), new THREE.Vector2()).divideScalar(poly.length);
    const local = poly.map((p) => {
      const d = p.clone().sub(c);
      return d.multiplyScalar(Math.max(0.2, 1 - 0.0012 / Math.max(1e-4, d.length()))); // a hair of a gap: the crack
    });
    const geo = new THREE.ExtrudeGeometry(new THREE.Shape(local), { depth: 0.022, bevelEnabled: false });
    const p = geo.attributes.position;
    const uv = new Float32Array(p.count * 2);
    for (let k = 0; k < p.count; k++) {
      uv[2 * k] = (p.getX(k) + c.x) / PW + 0.5;
      uv[2 * k + 1] = (p.getY(k) + c.y) / PH + 0.5;
    }
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    out.push({ geo, c, r: c.distanceTo(IMPACT), seed: i * 5.3 + 1 });
  });
  return out;
};

/* ───────────────────────────── the kit: textures, geometry and materials, made once ───────────────────────────── */

const useBuild = () => {
  const [film, filmOrm, box, boxOrm, wall] = useLoader(THREE.TextureLoader, ["film.png", "film_orm.png", "box.png", "box_orm.png", "wall.png"].map(art));
  const raw = useLoader(THREE.FileLoader, art("logo.json")) as string;
  const { gl } = useThree();
  return useMemo(() => {
    [film, box, wall].forEach((t) => (t.colorSpace = THREE.SRGBColorSpace));
    [film, filmOrm, box, boxOrm, wall].forEach((t) => {
      t.anisotropy = 8;
      t.needsUpdate = true;
    });
    const logo = JSON.parse(raw) as LogoArt;

    // the studio: black, with softboxes and thin strip lights for the gold and the glass to catch
    const room = new THREE.Scene();
    const strip = (w: number, h: number, pos: [number, number, number], c: string, k: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(...pos);
      m.lookAt(0, 0, 0);
      room.add(m);
    };
    room.background = new THREE.Color(0.15, 0.13, 0.11); // never pitch dark, or gold turns black when it looks away from a light
    strip(7, 1.7, [0, 7, 2.5], "#FFF3DC", 9);
    strip(1.1, 9, [-6.5, 0.5, 3], "#FFFFFF", 10);
    strip(0.45, 9, [-4.4, 0.5, 5.6], "#FFE2AE", 8);
    strip(1.5, 9, [6.8, 0, 1.5], "#FFD08A", 8);
    strip(0.35, 9, [4.2, 0, 6], "#FFF4E2", 7);
    strip(9, 0.9, [0, -6.5, 3], "#FFB861", 4);
    strip(5, 2.0, [1.5, 2.5, -8], "#FFE9C8", 3);
    // in front, for what faces the camera: a low wash with two brighter bars in it, so flat gold carries a gradient
    strip(9, 7, [0, 0, 9], "#FFE6BC", 0.62);
    strip(1.5, 7, [-1.7, 0.6, 8.2], "#FFF0D2", 3.4);
    strip(0.7, 7, [2.1, 0.2, 8.0], "#FFF6E6", 3.0);
    const pm = new THREE.PMREMGenerator(gl);
    const env = pm.fromScene(room, 0.006).texture;

    const gold = new THREE.MeshPhysicalMaterial({ color: "#E8A93F", metalness: 1, roughness: 0.2, envMapIntensity: 1.25, clearcoat: 0.4, clearcoatRoughness: 0.12 });
    const filmMat = new THREE.MeshPhysicalMaterial({ map: film, metalnessMap: filmOrm, roughnessMap: filmOrm, metalness: 1, roughness: 1, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.2, emissive: "#FFFFFF", emissiveMap: film, emissiveIntensity: 0.16 });
    // the broken phone: its lock screen glows through the shards until it dies
    const lit = new THREE.MeshPhysicalMaterial({ color: "#050506", metalness: 0, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.1, emissive: "#FFFFFF", emissiveMap: wall, emissiveIntensity: 1 });
    const glassEdge = new THREE.MeshPhysicalMaterial({ color: "#DDEBEE", metalness: 0, roughness: 0.25, emissive: "#9FB4BC", emissiveIntensity: 0.35, envMapIntensity: 1.6 });
    const steel = new THREE.MeshPhysicalMaterial({ color: "#C9CBD0", metalness: 1, roughness: 0.3, envMapIntensity: 1.1 });
    const dark = new THREE.MeshPhysicalMaterial({ color: "#17161A", metalness: 0.7, roughness: 0.35 });
    const flex = new THREE.MeshPhysicalMaterial({ color: "#D9781E", metalness: 0.35, roughness: 0.38, clearcoat: 0.6, side: THREE.DoubleSide });
    const boxFace = new THREE.MeshPhysicalMaterial({
      map: box,
      metalnessMap: boxOrm,
      roughnessMap: boxOrm,
      metalness: 0.82,
      roughness: 1,
      iridescence: 0.22,
      iridescenceMap: boxOrm,
      iridescenceIOR: 1.9,
      clearcoat: 0.35,
      clearcoatRoughness: 0.25,
      envMapIntensity: 1.0,
    });
    Object.assign(boxFace, { iridescenceThicknessMinimum: 260, iridescenceThicknessMaximum: 720 });
    const cream = new THREE.MeshPhysicalMaterial({ color: "#E9DFCB", roughness: 0.55, envMapIntensity: 0.8 });

    const shape = roundRect(PW, PH, R);
    const body = new THREE.ExtrudeGeometry(shape, { depth: PD, bevelEnabled: true, bevelThickness: 0.005, bevelSize: 0.005, bevelOffset: -0.005, bevelSegments: 3, curveSegments: 14 });
    body.translate(0, 0, -PD / 2);
    const face = faceUV(new THREE.ShapeGeometry(roundRect(PW - 0.012, PH - 0.012, R - 0.006), 14));

    const opts = (depth: number, bevel: number, seg = 4): THREE.ExtrudeGeometryOptions => ({ depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: seg, curveSegments: 6 });
    const centred = (g: THREE.ExtrudeGeometry, d: number) => {
      g.translate(0, 0, -d / 2);
      return g;
    };
    const s3 = centred(new THREE.ExtrudeGeometry(toShape(soften(logo.mark.s[0], 0.5, 6)), { ...opts(0.07, 0.0075, 5), bevelThickness: 0.02 }), 0.07);
    const crown3 = centred(new THREE.ExtrudeGeometry(toShape(soften(logo.mark.crown[0], 0.35, 4)), opts(0.05, 0.004, 3)), 0.05);
    const letters3 = logo.signature.map((l) => {
      const g = centred(new THREE.ExtrudeGeometry(toShape(soften(l[0], 0.5, 3), l.slice(1).map((h) => soften(h, 0.5, 3))), opts(0.05, 0.005, 3)), 0.05);
      g.computeBoundingBox();
      const c = g.boundingBox!.getCenter(new THREE.Vector3());
      g.translate(-c.x, -c.y, 0);
      return { g, x: c.x, y: c.y };
    });
    const combo3 = logo.combo.outer.map((o) => centred(new THREE.ExtrudeGeometry(toShape(o, logo.combo.holes.filter((h) => inside(h[0], o))), opts(0.03, 0.005, 3)), 0.03));
    const rules3 = logo.rules.map((o) => centred(new THREE.ExtrudeGeometry(toShape(o), opts(0.012, 0.002, 1)), 0.012));
    const balls = logo.mark.balls.map(([x, y, r]) => ({ x: (x - LX) * LS, y: -(y - LY) * LS, r: r * LS }));

    const rim = roundRect(PW + 0.085, PH + 0.085, R + 0.04);
    rim.holes.push(roundRect(PW, PH, R) as THREE.Path);
    const bezel = new THREE.ExtrudeGeometry(rim, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelOffset: -0.012, bevelSegments: 4, curveSegments: 14 });
    bezel.translate(0, 0, -0.05);

    // the flex: a ribbon that leaves the back of the panel, folds and hangs
    const path = new THREE.CatmullRomCurve3([
      [0.05, -0.62, -0.022],
      [0.05, -0.95, -0.03],
      [0.05, -1.12, -0.035],
      [0.05, -1.26, -0.05],
      [0.06, -1.42, -0.12],
      [0.08, -1.56, -0.13],
    ].map((p) => new THREE.Vector3(...(p as [number, number, number]))));
    const ribbon = new THREE.PlaneGeometry(0.2, 1, 1, 40);
    const rp = ribbon.attributes.position;
    for (let i = 0; i < rp.count; i++) {
      const q = path.getPoint(0.5 - rp.getY(i));
      rp.setXYZ(i, q.x + rp.getX(i), q.y, q.z);
    }
    ribbon.computeVertexNormals();

    return {
      env,
      mat: { gold, film: filmMat, lit, glassEdge, steel, dark, flex, boxFace, cream },
      geo: { body, face, bezel, ribbon, s3, crown3, letters3, combo3, rules3, balls, box: new THREE.BoxGeometry(BW, BH, BD), sphere: new THREE.SphereGeometry(1, 20, 14) },
      shards: makeShards(),
    };
  }, [film, filmOrm, box, boxOrm, wall, raw, gl]);
};

export const BW = 1.9;
export const BH = 1.0;
export const BD = 0.24;

type Kit = ReturnType<typeof useBuild>;
const Ctx = createContext<Kit | null>(null);
export const useKit = () => useContext(Ctx)!;
export const Kit3D: React.FC<{ children: React.ReactNode }> = ({ children }) => <Ctx.Provider value={useBuild()}>{children}</Ctx.Provider>;

/* ───────────────────────────── camera and light ───────────────────────────── */

export type Cam = { p: [number, number, number]; to: [number, number, number]; fov: number; roll?: number };

export const applyCam = (camera: THREE.PerspectiveCamera, c: Cam) => {
  camera.position.set(...c.p);
  camera.up.set(0, 1, 0);
  camera.lookAt(...c.to);
  camera.rotateZ(c.roll ?? 0);
  camera.fov = c.fov;
  camera.near = 0.08;
  camera.far = 120;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
};

/** Point the camera and turn the studio: turning the lights is what makes the gold and glass come alive. */
export const Rig: React.FC<{ cam: Cam; light?: [number, number, number]; k?: number }> = ({ cam, light = [0, 0, 0], k = 1 }) => {
  const { camera, scene } = useThree();
  const { env } = useKit();
  applyCam(camera as THREE.PerspectiveCamera, cam);
  scene.environment = env;
  scene.environmentRotation.set(...light);
  scene.environmentIntensity = k;
  return null;
};

/** Where a point in space lands on the 1080x1920 frame, for labels set in the page. */
const probe = new THREE.PerspectiveCamera(30, 1080 / 1920);
export const project = (cam: Cam, v: THREE.Vector3): [number, number] => {
  applyCam(probe, cam);
  const q = v.clone().project(probe);
  return [(q.x * 0.5 + 0.5) * 1080, (-q.y * 0.5 + 0.5) * 1920];
};

/* ───────────────────────────── the product ───────────────────────────── */

type G = { position?: [number, number, number]; rotation?: [number, number, number]; scale?: number; children?: React.ReactNode };

/** The panel as it ships: black film with the gold print, steel back, flex. */
export const Panel: React.FC<G & { flex?: boolean; screen?: React.ReactNode }> = ({ flex = true, screen, children, ...g }) => {
  const { geo, mat } = useKit();
  return (
    <group {...g}>
      <mesh geometry={geo.body} material={mat.dark} />
      {screen ? <group position={[0, 0, PD / 2 + 0.0062]}>{screen}</group> : <mesh geometry={geo.face} material={mat.film} position={[0, 0, PD / 2 + 0.0062]} />}
      <mesh geometry={geo.face} material={mat.steel} position={[0, 0, -PD / 2 - 0.0062]} rotation={[0, Math.PI, 0]} />
      {/* the film's pull tab */}
      <mesh material={mat.gold} position={[0.255, PH / 2 + 0.055, PD / 2 + 0.004]}>
        <boxGeometry args={[0.13, 0.13, 0.003]} />
      </mesh>
      {flex ? <mesh geometry={geo.ribbon} material={mat.flex} /> : null}
      {children}
    </group>
  );
};

/** The box, its printed face to the front. */
export const Carton: React.FC<G> = ({ children, ...g }) => {
  const { geo, mat } = useKit();
  return (
    <group {...g}>
      <mesh geometry={geo.box} material={[mat.cream, mat.cream, mat.cream, mat.cream, mat.boxFace, mat.cream]} />
      {children}
    </group>
  );
};

/** The extruded logo. Each part takes a 0..1 entrance: 0 is off, 1 is home. */
export const Logo3D: React.FC<G & { s?: number; crown?: number; letter?: (i: number) => number; combo?: number; only?: "mark" }> = ({ s = 1, crown = 1, letter = () => 1, combo = 1, only, ...g }) => {
  const { geo, mat } = useKit();
  return (
    <group {...g}>
      {s > 0.001 ? (
        <group position={[0, 0.29, 0]} scale={s}>
          <mesh geometry={geo.s3} material={mat.gold} position={[0, -0.29, 0]} />
        </group>
      ) : null}
      {crown > 0.001 ? (
        <group position={[0, (1 - crown) * 1.6, 0]} rotation={[0, (1 - crown) * 5, 0]}>
          <mesh geometry={geo.crown3} material={mat.gold} />
          {geo.balls.map((b, i) => (
            <mesh key={i} geometry={geo.sphere} material={mat.gold} position={[b.x, b.y, 0]} scale={b.r} />
          ))}
        </group>
      ) : null}
      {only
        ? null
        : geo.letters3.map((l, i) => {
            const p = letter(i);
            if (p <= 0.001) return null;
            return <mesh key={i} geometry={l.g} material={mat.gold} position={[l.x, l.y, (1 - p) * 2.4]} rotation={[(1 - p) * -1.7, (1 - p) * (i % 2 ? 2.4 : -2.4), 0]} />;
          })}
      {only || combo <= 0.001 ? null : (
        <group position={[0, (1 - combo) * -0.35, (1 - combo) * 0.8]} scale={0.6 + 0.4 * combo}>
          {geo.combo3.map((c, i) => (
            <mesh key={i} geometry={c} material={mat.gold} position={[0, 0, 0.03]} />
          ))}
          {geo.rules3.map((c, i) => (
            <mesh key={i} geometry={c} material={mat.gold} />
          ))}
        </group>
      )}
    </group>
  );
};
