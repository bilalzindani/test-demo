import React, { useLayoutEffect, useMemo } from "react";
import { staticFile, useDelayRender, useRemotionEnvironment } from "remotion";
import { NoReactInternals } from "remotion/no-react";
import { useThree } from "@react-three/fiber";
import * as THREE from "three";
import { clamp01, ease, rand, tw } from "../../lib/time";
import { Glass, Liquid } from "./fx";
import { Cam, Carton, Logo3D, PD, PH, Panel, Rig, roundRect, useKit } from "./kit3d";

/* The film's scenes. Everything is timed in seconds on the track's grid: 140 BPM, four beats to the bar. */

export const BEAT = 60 / 140;
export const BAR = BEAT * 4;
/** Bar n, beat b, in seconds. */
export const at = (n: number, b = 0) => n * BAR + b * BEAT;

export const CUT = { crack: 0, drop: at(2), swarm: at(3), layers: at(4), feat: at(6), wall: at(8), boxes: at(9), hush: at(10), logo: at(11), end: at(13, 2) };

/** Camera shake after a hit. */
const shake = (t: number, hits: number[], amp = 0.05): [number, number] => {
  let x = 0;
  let y = 0;
  for (const h of hits) {
    const d = t - h;
    if (d < 0 || d > 0.5) continue;
    const e = amp * Math.exp(-d * 11);
    x += e * Math.sin(d * 95 + h * 7);
    y += e * Math.cos(d * 83 + h * 3);
  }
  return [x, y];
};
const shift = (c: Cam, [x, y]: [number, number]): Cam => ({ ...c, p: [c.p[0] + x, c.p[1] + y, c.p[2]], to: [c.to[0] + x, c.to[1] + y, c.to[2]] });

/* ── 1. a cracked screen comes apart, and at the drop it bursts: the new panel spins in behind it ── */

export const camCrack = (t: number): Cam => {
  const d = CUT.drop;
  if (t < d) {
    const k = tw(t, [0, d], [0, 1], ease.inOut);
    return shift({ p: [0.95 - 0.95 * k, 0.55 - 0.45 * k, 3.75 + 1.35 * k], to: [0.02, 0.03 - 0.02 * k, 0], fov: 32, roll: -0.13 + 0.13 * k }, shake(t, [0, at(0, 2)], 0.035));
  }
  return shift({ p: [0, 0, 5.6 - 0.7 * tw(t, [d, CUT.swarm], [0, 1], ease.out)], to: [0, 0, 0], fov: 32, roll: 0.05 * (1 - tw(t, [d, d + 1], [0, 1])) }, shake(t, [d], 0.12));
};

const Shards: React.FC<{ t: number }> = ({ t }) => {
  const { shards, mat, geo } = useKit();
  const lift = tw(t, [at(1) - 0.1, at(2)], [0, 1], ease.inOut);
  const e = Math.max(0, t - CUT.drop);
  if (e > 0.8) return null;
  // the screen flickers, then dies as the pieces lift
  const flick = t < at(0, 2) ? 1 : 0.72 + 0.28 * Math.sign(Math.sin(t * 61) + 0.45);
  mat.lit.emissiveIntensity = 0.92 * flick * (1 - tw(t, [at(1) - 0.05, at(1, 1)], [0, 1], ease.inOut));
  const glow = 1 - tw(t, [at(1) - 0.1, at(1) + 0.25], [0, 1]);
  const jolt = Math.exp(-Math.max(0, t - at(0, 2)) * 9) * (t >= at(0, 2) ? 1 : 0);
  return (
    <>
      <mesh geometry={geo.bezel} material={mat.dark} position={[0, 0, e * 9]} rotation={[e * 1.4, e * -1.1, e * 0.6]} scale={1 + e * 0.6} />
      {glow > 0.01 ? (
        <mesh geometry={geo.face} position={[0, 0, -0.004]}>
          <meshBasicMaterial color="#F2FBFF" transparent opacity={glow} toneMapped={false} />
        </mesh>
      ) : null}
      {shards.map((s, i) => {
        const a = rand(s.seed);
        const b = rand(s.seed + 1.3);
        const c = rand(s.seed + 2.9);
        const near = Math.exp(-s.r * 1.6);
        const dir = Math.atan2(s.c.y - 0.34 + (a - 0.5) * 0.1, s.c.x - 0.12 + (b - 0.5) * 0.1);
        const fly = (1 - Math.exp(-e * 3.4)) / 3.4;
        const out = lift * (0.05 + 0.24 * s.r) + jolt * 0.012 * a + fly * (1.2 + 3.6 * b);
        const z = (a - 0.5) * 0.02 * near + lift * (0.1 + 0.75 * c) * (0.4 + near) + fly * (2 + 11 * c);
        const w = 0.05 * near + 0.018 + jolt * 0.03;
        return (
          <mesh
            key={i}
            geometry={s.geo}
            material={[mat.lit, mat.glassEdge]}
            position={[s.c.x + Math.cos(dir) * out, s.c.y + Math.sin(dir) * out - 2.2 * e * e, z]}
            scale={1 - tw(e, [0.28 + 0.16 * a, 0.52 + 0.24 * a], [0, 1], ease.in)}
            rotation={[(a - 0.5) * 2 * w + lift * (a - 0.5) * 0.9 + e * (a - 0.5) * 13, (b - 0.5) * 2 * w + lift * (b - 0.5) * 0.9 + e * (b - 0.5) * 13, lift * (c - 0.5) * 0.3 + e * (c - 0.5) * 6]}
          />
        );
      })}
    </>
  );
};

const Crack: React.FC<{ t: number }> = ({ t }) => {
  const d = CUT.drop;
  const p = tw(t, [d, d + 1.15], [0, 1], ease.out);
  const go = tw(t, [CUT.swarm - 0.22, CUT.swarm], [0, 1], ease.in);
  return (
    <>
      <Rig cam={camCrack(t)} light={[0.25 * Math.sin(t), t < d ? -0.9 + t * 0.75 : -1.1 + (t - d) * 1.5, 0]} k={t < d ? 1.15 : 1.2} />
      <Shards t={t} />
      {t >= d ? <Panel position={[0, 0.02, -9 * (1 - p) + go * 3]} rotation={[0.3 * (1 - p) - 0.05, -Math.PI * 4 * (1 - p) - 0.42 + 0.7 * tw(t, [d + 0.5, CUT.swarm], [0, 1], ease.inOut), 0.06 - 0.5 * (1 - p)]} scale={1.03} /> : null}
    </>
  );
};

/* ── 2. hundreds of them: through the tunnel, then into a wall that turns face up in a wave ── */

const COLS = 15;
const ROWS = 11;
const N = COLS * ROWS;
const WALL_Z = -27;
export const camSwarm = (t: number): Cam => {
  const u = t - CUT.swarm;
  const fly = tw(u, [0, 1.15], [0, 1], ease.soft);
  const dive = tw(u, [BAR - 0.36, BAR], [0, 1], ease.in);
  return { p: [0.25 * Math.sin(u * 3), 0.2 * Math.cos(u * 2.4), 7 - 21.5 * fly - 10.2 * dive], to: [0, 0, -60], fov: 46 - 8 * dive, roll: -0.9 * (1 - fly) };
};

const Swarm: React.FC<{ t: number }> = ({ t }) => {
  const { geo, mat } = useKit();
  const u = t - CUT.swarm;
  const { front, body, back } = useMemo(() => {
    const f = new THREE.InstancedMesh(geo.face, mat.film, N);
    const b = new THREE.InstancedMesh(geo.body, mat.dark, N);
    const k = new THREE.InstancedMesh(geo.face, mat.steel, N);
    [f, b, k].forEach((m) => (m.frustumCulled = false));
    return { front: f, body: b, back: k };
  }, [geo, mat]);
  const o = new THREE.Object3D();
  const q1 = new THREE.Quaternion();
  const q2 = new THREE.Quaternion();
  const M = new THREE.Matrix4();
  for (let i = 0; i < N; i++) {
    const col = i % COLS;
    const row = Math.floor(i / COLS);
    const gx = (col - (COLS - 1) / 2) * 1.12;
    const gy = (row - (ROWS - 1) / 2) * 2.4;
    const dist = Math.hypot(gx, gy * 0.6);
    const p = tw(u, [0.42 + dist * 0.022, 1.02 + dist * 0.03], [0, 1], ease.inOut);
    // in the tunnel
    const a = i * 2.39996 + u * 1.1;
    const r = 1.55 + 1.7 * rand(i * 3.3);
    const z = 5 - rand(i * 12.7 + 4) * 32;
    o.position.set(Math.cos(a) * r, Math.sin(a) * r, z);
    o.lookAt(0, 0, z + 1.6);
    o.rotateZ((rand(i * 1.9) - 0.5) * 1.6 + u * (rand(i * 7.7) - 0.5) * 3);
    q1.copy(o.quaternion);
    const turn = tw(u, [0.86 + dist * 0.035, 1.2 + dist * 0.035], [Math.PI, 0], ease.inOut);
    q2.setFromEuler(new THREE.Euler(0, turn, 0));
    o.quaternion.copy(q1).slerp(q2, p);
    o.position.lerp(new THREE.Vector3(gx, gy, WALL_Z), p);
    o.updateMatrix();
    body.setMatrixAt(i, o.matrix);
    front.setMatrixAt(i, M.copy(o.matrix).multiply(new THREE.Matrix4().makeTranslation(0, 0, PD / 2 + 0.0062)));
    back.setMatrixAt(i, M.copy(o.matrix).multiply(new THREE.Matrix4().makeRotationY(Math.PI)).multiply(new THREE.Matrix4().makeTranslation(0, 0, PD / 2 + 0.0062)));
  }
  [front, body, back].forEach((m) => (m.instanceMatrix.needsUpdate = true));
  return (
    <>
      <Rig cam={camSwarm(t)} light={[0.2, -1.2 + u * 1.5, 0]} k={1.3} />
      <primitive object={front} />
      <primitive object={body} />
      <primitive object={back} />
    </>
  );
};

/* ── 3. what is inside: film, touch glass, LCD, backlight ── */

export const LAYERS = [
  { at: at(4, 1), name: "Signature film", side: 1 },
  { at: at(4, 2), name: "Touch glass", side: -1 },
  { at: at(4, 3), name: "LCD display", side: 1 },
  { at: at(5, 0), name: "Backlight + flex", side: -1 },
] as const;
const SHUT = at(5, 3);
export const layerPose = (t: number) => {
  const u = t - CUT.layers;
  const tip = tw(u, [0, 0.55], [0, 1], ease.out) - tw(t, [SHUT - 0.05, SHUT + 0.3], [0, 1], ease.inOut);
  const rot = new THREE.Euler(-1.02 * tip, 0, (0.62 + 0.16 * u) * tip, "XYZ");
  const gap = (i: number) => (3 - i) * 0.78 * tw(t, [LAYERS[Math.min(2, i)].at - 0.06, LAYERS[Math.min(2, i)].at + 0.34], [0, 1], ease.out) * (1 - tw(t, [SHUT - 0.16, SHUT], [0, 1], ease.in));
  const z = [0, 1, 2, 3].map((i) => gap(i) - 0.36 * gap(0));
  return { rot, z, y: -0.72 * tip };
};
/** The layer's edge in space, where its label's line starts. */
export const layerAnchor = (t: number, i: number) => {
  const { rot, z, y } = layerPose(t);
  const s = LAYERS[i].side;
  return new THREE.Vector3(s * PW2, s * 0.18, z[i]).applyEuler(rot).add(new THREE.Vector3(0, y, 0));
};
const PW2 = 0.46;
export const camLayers = (t: number): Cam => {
  const u = t - CUT.layers;
  const back = tw(u, [0, 1.3], [0, 1], ease.out) - tw(t, [SHUT - 0.1, SHUT + 0.35], [0, 1], ease.inOut);
  const end = tw(t, [SHUT - 0.1, SHUT + 0.35], [0, 1], ease.inOut); // finish with the panel low, clear of the word
  return shift({ p: [0, 0.24 * end, 4.4 + 4.5 * back + 0.95 * end], to: [0, 0.24 * end, 0], fov: 32 }, shake(t, [SHUT], 0.09));
};

const Layers: React.FC<{ t: number }> = ({ t }) => {
  const { geo, mat } = useKit();
  const { rot, z, y } = layerPose(t);
  const clear = useMemo(() => new THREE.MeshPhysicalMaterial({ color: "#1A1712", transparent: true, opacity: 0.9, roughness: 0.12, clearcoat: 1, envMapIntensity: 1.2, side: THREE.DoubleSide }), []);
  const glass = useMemo(() => new THREE.MeshPhysicalMaterial({ color: "#BFE3EE", transparent: true, opacity: 0.36, roughness: 0.04, metalness: 0.1, clearcoat: 1, envMapIntensity: 2.2, side: THREE.DoubleSide, depthWrite: false }), []);
  const lamp = useMemo(() => new THREE.MeshBasicMaterial({ color: new THREE.Color("#FFFDF6").multiplyScalar(1.15), toneMapped: false }), []);
  const grid = useMemo(() => {
    const p: number[] = [];
    for (let i = -7; i <= 7; i++) p.push(i * 0.063, -PH / 2 + 0.06, 0, i * 0.063, PH / 2 - 0.06, 0);
    for (let j = -16; j <= 16; j++) p.push(-0.46, j * 0.065, 0, 0.46, j * 0.065, 0);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    return g;
  }, []);
  const wire = useMemo(() => new THREE.LineBasicMaterial({ color: "#B98A2E", transparent: true, opacity: 0.75 }), []);
  const lit = tw(t, [LAYERS[2].at, LAYERS[2].at + 0.4], [0, 1], ease.out);
  const open = Math.abs(z[0] - z[3]) > 0.02;
  return (
    <>
      <Rig cam={camLayers(t)} light={[0.5, 0.4 + (t - CUT.layers) * 0.8, 0]} k={1.15} />
      <group position={[0, y, 0]} rotation={rot}>
        {!open ? (
          <Panel />
        ) : (
          <>
            {/* backlight, with the flex */}
            <group position={[0, 0, z[3]]}>
              <mesh geometry={geo.body} material={mat.steel} />
              <mesh geometry={geo.face} material={lamp} position={[0, 0, PD / 2 + 0.0062]} scale={[0.95, 0.975, 1]} />
              <mesh geometry={geo.ribbon} material={mat.flex} />
            </group>
            <group position={[0, 0, z[2] + 0.022]}>
              <mesh geometry={geo.body} material={mat.dark} scale={[1, 1, 0.5]} />
              <group position={[0, 0, 0.012]} scale={[0.96, 0.98, 1]}>
                <Liquid t={t * 1.4} on={lit} />
              </group>
            </group>
            <group position={[0, 0, z[1] + 0.034]} renderOrder={2}>
              <mesh geometry={geo.body} material={glass} scale={[1, 1, 0.6]} renderOrder={2} />
              <lineSegments geometry={grid} material={wire} position={[0, 0, 0.012]} renderOrder={3} />
            </group>
            <group position={[0, 0, z[0] + 0.046]}>
              <mesh geometry={geo.face} material={clear} renderOrder={4} />
              <mesh geometry={geo.face} material={mat.film} position={[0, 0, 0.002]} renderOrder={5} />
              <mesh material={mat.gold} position={[0.255, PH / 2 + 0.055, 0]}>
                <boxGeometry args={[0.13, 0.13, 0.003]} />
              </mesh>
            </group>
          </>
        )}
      </group>
    </>
  );
};

/* ── 4. the film's four promises, two beats each ── */

export const FEAT = [0, 1, 2, 3].map((i) => at(6, i * 2));
export const camFeat = (t: number): Cam => {
  const i = Math.min(3, Math.floor((t - CUT.feat) / (2 * BEAT)));
  const u = t - FEAT[i];
  const w = 1 - tw(u, [0, 0.42], [0, 1], ease.out); // each shot whips in
  const c: Cam = [
    { p: [0.55 + 1.3 * w, -1.9, 1.75 + 0.7 * w], to: [0.02 + 0.1 * u, 0.3, 0], fov: 40, roll: 0.16 - 0.5 * w } as Cam,
    { p: [-0.5 - 1.6 * w, 0.3, 5.2 - 0.35 * u], to: [0, 0.23, 0], fov: 33, roll: -0.05 + 0.4 * w } as Cam,
    { p: [0.9 - 0.4 * u, 1.5 + 1.5 * w, 4.75 - 0.2 * u], to: [0, 0.23, 0], fov: 33, roll: -0.12 - 0.3 * w } as Cam,
    { p: [0.2 + 0.5 * u, 0.05 - 1.8 * w, 5.15 - 0.25 * u], to: [0, 0.23, 0], fov: 33, roll: 0.07 } as Cam,
  ][i];
  return i === 0 ? shift(c, shake(t, [FEAT[0], FEAT[0] + 0.2, FEAT[0] + 0.4, FEAT[0] + 0.6], 0.012)) : c;
};

const tip = (u: number): [number, number] => {
  const p = tw(u, [0.06, 0.8], [0, 1], ease.inOut);
  return [-0.36 + 0.74 * p, 0.2 - 0.26 * p];
};
const Sparks: React.FC<{ u: number }> = ({ u }) => {
  const mesh = useMemo(() => {
    const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 0.72, 0.1), toneMapped: false }), 150);
    m.frustumCulled = false;
    return m;
  }, []);
  const o = new THREE.Object3D();
  for (let i = 0; i < 150; i++) {
    const born = 0.08 + (i / 150) * 0.72;
    const d = u - born;
    const life = 0.12 + 0.3 * rand(i * 3.1);
    if (d < 0 || d > life) {
      o.scale.setScalar(0);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      continue;
    }
    const [x, y] = tip(born);
    const v = new THREE.Vector3(-0.6 - 1.7 * rand(i * 1.7), (rand(i * 2.3) - 0.45) * 2.0, 0.5 + 2.4 * rand(i * 5.9));
    o.position.set(x + v.x * d, y + v.y * d, PD / 2 + 0.02 + Math.max(0, v.z * d - 5.5 * d * d));
    v.z -= 11 * d;
    o.lookAt(o.position.clone().add(v));
    const k = 1 - d / life;
    o.scale.set(0.006 * k + 0.0015, 0.006 * k + 0.0015, 0.05 + 0.09 * k);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  return <primitive object={mesh} />;
};
const Blade: React.FC<{ u: number }> = ({ u }) => {
  const { mat } = useKit();
  const g = useMemo(() => {
    // a box-cutter blade: ground edge, snap lines
    const s = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(0.62, 0.27), new THREE.Vector2(0.57, 0.39), new THREE.Vector2(-0.006, 0.142)]);
    return new THREE.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: true, bevelSize: 0.003, bevelThickness: 0.004, bevelSegments: 2 });
  }, []);
  const [x, y] = tip(u);
  return (
    <group position={[x, y, PD / 2 + 0.014 + 0.6 * tw(u, [0.8, 0.86], [0, 1], ease.in)]} rotation={[Math.PI / 2, 0.35, 0]}>
      <mesh geometry={g} material={mat.steel} />
      {[0.16, 0.3, 0.44].map((k) => (
        <mesh key={k} material={mat.dark} position={[k, k * 0.435 + 0.07, 0.0115]} rotation={[0, 0, 0.14]}>
          <boxGeometry args={[0.004, 0.128, 0.002]} />
        </mesh>
      ))}
    </group>
  );
};

const Features: React.FC<{ t: number }> = ({ t }) => {
  const i = Math.min(3, Math.floor((t - CUT.feat) / (2 * BEAT)));
  const u = t - FEAT[i];
  const [x, y] = tip(u);
  return (
    <>
      <Rig cam={camFeat(t)} light={[[-0.55, 0.3, 0.3, 0.3][i], [-0.5, -1.0, 0.5, -0.9][i] + u * 1.6, 0]} k={[0.85, 1.15, 1.2, 1.15][i]} />
      {i === 0 ? (
        <Panel rotation={[0, 0, 0.12]}>
          <Blade u={u} />
          <Sparks u={u} />
          <pointLight position={[x, y, 0.16]} color="#FF8A2A" intensity={u > 0.08 && u < 0.8 ? 1.3 + 0.7 * Math.sin(u * 160) : 0} distance={1.6} decay={1.6} />
        </Panel>
      ) : i === 1 ? (
        <Panel rotation={[-0.04, -0.25 + 0.35 * u, 0.04]}>
          <Glass mode={2} t={u} p={tw(u, [0.3, 0.78], [0, 1], ease.inOut)} />
        </Panel>
      ) : i === 2 ? (
        <Panel rotation={[-0.1, 0.28 - 0.2 * u, -0.05]}>
          <Glass mode={3} t={u - 0.04} p={0} />
        </Panel>
      ) : (
        <Panel rotation={[0.06, 0.22 - 0.35 * u, 0.03]}>
          <Glass mode={4} t={u} p={tw(u, [0.24, 0.76], [0, 1], ease.inOut)} />
        </Panel>
      )}
    </>
  );
};

/* ── 5. the real thing: the line's own footage, on a wall of panels ── */

const CLIPS = ["test2", "label", "made1", "crate", "rows", "pack"];
const WALL: number[][] = [
  [4, 2, 5, 3, 1],
  [3, 1, 0, 4, 2],
  [2, 5, 3, 1, 4],
];
export const camWall = (t: number): Cam => {
  const u = t - CUT.wall;
  const p = tw(u, [0.1, 1.35], [0, 1], ease.inOut);
  return { p: [0.9 * Math.sin(p * 2.6) * p, -0.3 * p, 1.42 + 7.0 * p], to: [0, 0, 0], fov: 40, roll: -0.16 * p };
};
/**
 * This frame of each clip, on its material. The canvas has already drawn when the frames arrive, so it is drawn again
 * once all of them are in, and only then is the frame let go. (Footage shows in renders, not in the studio preview.)
 */
const useFootage = (mats: THREE.MeshBasicMaterial[], frame: number) => {
  const { advance } = useThree();
  const { delayRender, continueRender, cancelRender } = useDelayRender();
  const { isRendering } = useRemotionEnvironment();
  useLayoutEffect(() => {
    if (!isRendering) return;
    const hold = delayRender(`footage, frame ${frame}`);
    let live = true;
    Promise.all(
      CLIPS.map((c) => new THREE.TextureLoader().loadAsync(NoReactInternals.getOffthreadVideoSource({ currentTime: frame / 30, src: new URL(staticFile(`projects/signature-combo/small/${c}.mp4`), window.location.href).href, transparent: false, toneMapped: true }))),
    )
      .then((tex) => {
        if (!live) return;
        tex.forEach((x, i) => {
          x.colorSpace = THREE.SRGBColorSpace;
          mats[i].map?.dispose();
          mats[i].map = x;
          mats[i].needsUpdate = true;
        });
        advance(performance.now());
        continueRender(hold);
      })
      .catch(cancelRender);
    return () => {
      live = false;
      continueRender(hold);
    };
  }, [frame, isRendering, mats, advance, delayRender, continueRender, cancelRender]);
};
const Wall: React.FC<{ t: number }> = ({ t }) => {
  const { face, mats } = useMemo(() => {
    const g = new THREE.ShapeGeometry(roundRect(0.965, PH - 0.035, 0.1), 12);
    const p = g.attributes.position;
    const uv = new Float32Array(p.count * 2);
    const crop = 0.965 / (PH - 0.035) / (9 / 16);
    for (let i = 0; i < p.count; i++) {
      uv[2 * i] = 0.5 + (p.getX(i) / 0.965) * crop;
      uv[2 * i + 1] = p.getY(i) / (PH - 0.035) + 0.5;
    }
    g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    return { face: g, mats: CLIPS.map(() => new THREE.MeshBasicMaterial({ toneMapped: false })) };
  }, []);
  useFootage(mats, Math.max(0, Math.round((t - CUT.wall) * 30)));
  const { geo, mat } = useKit();
  const RAD = 7;
  return (
    <>
      <Rig cam={camWall(t)} light={[0, (t - CUT.wall) * 1.2, 0]} k={1.2} />
      {WALL.map((row, r) =>
        row.map((c, k) => {
          const a = (k - 2) * 0.175;
          return (
            <group key={`${r}${k}`} position={[Math.sin(a) * RAD, (1 - r) * 2.4, RAD - Math.cos(a) * RAD]} rotation={[0, -a, 0]}>
              <mesh geometry={geo.body} material={mat.gold} />
              <mesh geometry={face} material={mats[c]} position={[0, 0, PD / 2 + 0.0062]} />
            </group>
          );
        }),
      )}
    </>
  );
};

/* ── 6. boxes, thrown on the table, two a beat, and the last one lands in your face ── */

const THROWS = [
  { x: -0.06, y: 1.32, r: 0.1, z: 0 },
  { x: 0.05, y: -1.3, r: -0.09, z: 0 },
  { x: 0.08, y: 0.42, r: -0.14, z: 0.26 },
  { x: -0.08, y: -0.5, r: 0.12, z: 0.26 },
  { x: 0.16, y: 1.0, r: -0.32, z: 0.52 },
  { x: -0.14, y: -1.02, r: 0.27, z: 0.52 },
  { x: 0, y: 0, r: 0.045, z: 1.35 },
].map((b, i) => ({ ...b, t: i < 6 ? at(9, i / 2) : at(9, 3) }));
export const camBoxes = (t: number): Cam => {
  const u = t - CUT.boxes;
  const out = tw(t, [CUT.hush - 0.3, CUT.hush], [0, 1], ease.in);
  return shift({ p: [0.25 - 0.2 * u, -1.5 + 0.6 * u, 7.4 - 0.25 * u - 4.4 * out], to: [0, 0.16 * out, 0], fov: 33, roll: 0.05 - 0.04 * u - 0.3 * out }, shake(t, THROWS.map((b) => b.t), 0.06));
};
const Shadow: React.FC<{ x: number; y: number; z: number; r: number; h: number }> = ({ x, y, z, r, h }) => {
  const m = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d")!;
    g.filter = "blur(9px)";
    g.fillStyle = "#000";
    g.fillRect(22, 22, 84, 84);
    return new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false });
  }, []);
  m.opacity = clamp01(1 - h * 1.6);
  return (
    <mesh material={m} position={[x + 0.05 + h * 0.15, y - 0.07 - h * 0.2, z - 0.115]} rotation={[0, 0, r]} scale={[2.7 * (1 + h * 0.2), 1.5 * (1 + h * 0.2), 1]}>
      <planeGeometry args={[1, 1]} />
    </mesh>
  );
};
const Boxes: React.FC<{ t: number }> = ({ t }) => (
  <>
    <Rig cam={camBoxes(t)} light={[0.7 - (t - CUT.boxes) * 0.25, 0.3 + (t - CUT.boxes) * 1.15, 0]} k={1.05} />
    {THROWS.map((b, i) => {
      const lead = 0.17;
      if (t < b.t - lead) return null;
      const p = tw(t, [b.t - lead, b.t], [i === 0 ? 0.45 : 0, 1], ease.in);
      const bump = THROWS.slice(i + 1).reduce((s, n) => s + (t >= n.t ? Math.exp(-(t - n.t) * 13) * Math.sin((t - n.t) * 34) : 0), 0);
      const h = 1 - p;
      const last = i === THROWS.length - 1;
      const side = i % 2 ? 1 : -1;
      const x = b.x + (last ? 0 : h * side * 2.4);
      return (
        <React.Fragment key={i}>
          <Shadow x={x} y={b.y} z={last ? 0.7 : b.z} r={b.r} h={h} />
          <Carton position={[x, b.y + h * 0.6, b.z + h * (last ? 6 : 4.5) + 0.05 * Math.max(0, bump)]} rotation={[h * 1.3 + 0.02 * bump + (last ? 0.12 : 0), h * side * 1.1 + (last ? 0.16 * Math.sin((t - b.t) * 2.2) : 0), b.r - h * side * 1.6]} />
        </React.Fragment>
      );
    })}
  </>
);

/* ── 7. the breath: light crawling over the gold S ── */

export const camHush = (t: number): Cam => {
  const u = t - CUT.hush;
  const p = tw(u, [0, BAR], [0, 1], ease.inOut);
  return { p: [-0.75 + 1.25 * p, 0.52 - 0.42 * p, 0.98 + 0.32 * p + 5 * tw(u, [BAR - 0.18, BAR], [0, 1], ease.in)], to: [-0.02 + 0.03 * p, 0.13 - 0.05 * p, 0], fov: 38, roll: -0.35 + 0.35 * p };
};
const Hush: React.FC<{ t: number }> = ({ t }) => {
  const u = t - CUT.hush;
  return (
    <>
      <Rig cam={camHush(t)} light={[0.3, -1.3 + u * 1.5, 0.2]} k={0.25 + 0.75 * tw(u, [0, 1.1], [0, 1], ease.soft)} />
      <Logo3D only="mark" />
    </>
  );
};

/* ── 8. the name, the panel and the box ── */

export const camLogo = (t: number): Cam => {
  const u = t - CUT.logo;
  return shift({ p: [0.35 * Math.sin(u * 0.55 - 0.5), 0.05, 7.7 - 0.12 * u], to: [0, 0, 0], fov: 32 }, shake(t, [CUT.logo, at(11, 1), at(11, 2)], 0.07));
};
const Finale: React.FC<{ t: number }> = ({ t }) => {
  const L = CUT.logo;
  const s = tw(t, [L - 0.02, L + 0.2], [3.4, 1], ease.out);
  const up = tw(t, [at(11, 2) - 0.2, at(11, 2) + 0.45], [0, 1], ease.out);
  const u = t - L;
  return (
    <>
      <Rig cam={camLogo(t)} light={[0.2 + 0.12 * Math.sin(u * 0.9), -0.55 + 0.75 * Math.sin(u * 0.75), 0]} k={1.45} />
      <group position={[0, 1.0, 0]} rotation={[0, 0.16 * Math.sin(u * 0.9 + 0.4), 0]}>
        <Logo3D s={s} crown={tw(t, [at(11, 1) - 0.24, at(11, 1)], [0, 1], ease.in)} letter={(i) => tw(t, [L + 0.03 + i * 0.03, L + 0.36 + i * 0.03], [0, 1], ease.out)} combo={tw(t, [at(11, 1) + 0.06, at(11, 1) + 0.42], [0, 1], ease.out)} />
      </group>
      {/* these angles keep the film black and its gold bright while the lights turn */}
      <group position={[0, -0.62 - 2.9 * (1 - up), 0]}>
        <Carton position={[0.24, -0.02, -0.55]} rotation={[-0.08, 0.03 + 0.05 * Math.sin(u * 0.8) - (1 - up) * 1.2, 0.03]} scale={0.74} />
        <Panel position={[-0.5, 0.03, 0.12]} rotation={[-0.05, 0.45 + 0.05 * Math.sin(u * 0.8 + 1) + (1 - up) * 2.2, 0.05]} scale={0.54} flex={false} />
      </group>
    </>
  );
};

/** Everything in the canvas at second t. */
export const World: React.FC<{ t: number }> = ({ t }) => {
  if (t < CUT.swarm) return <Crack t={t} />;
  if (t < CUT.layers) return <Swarm t={t} />;
  if (t < CUT.feat) return <Layers t={t} />;
  if (t < CUT.wall) return <Features t={t} />;
  if (t < CUT.boxes) return <Wall t={t} />;
  if (t < CUT.hush) return <Boxes t={t} />;
  if (t < CUT.logo) return <Hush t={t} />;
  return <Finale t={t} />;
};
