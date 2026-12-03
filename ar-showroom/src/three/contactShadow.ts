import * as THREE from 'three';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';
import { localBounds } from './loader';

/**
 * Shape-accurate soft contact shadow ("ambient occlusion on the floor").
 *
 * The object is rendered ONCE from below with an orthographic camera into a small texture. Each
 * surface darkens the texture more the closer it is to the floor, using MAX blending so stacked
 * parts don't over-darken. The texture is then blurred and mapped onto a plane at y = 0.
 * Because it's computed once in the object's own frame, it moves and rotates with the object
 * for free, which matters in AR where this runs on phones.
 */
export interface ContactShadowOptions {
  /** 0..1 overall strength. */
  opacity?: number;
  /** Blur radius in texels. */
  blur?: number;
  /** Only geometry lower than this (metres) casts the contact shadow. */
  maxHeight?: number;
  resolution?: number;
}

const darknessVertex = /* glsl */ `
  varying float vHeight;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vHeight = world.y;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const darknessFragment = /* glsl */ `
  uniform float uMaxHeight;
  varying float vHeight;
  void main() {
    float t = clamp(vHeight / uMaxHeight, 0.0, 1.0);
    float darkness = pow(1.0 - t, 1.6);
    gl_FragColor = vec4(0.0, 0.0, 0.0, darkness);
  }
`;

export function createContactShadow(
  renderer: THREE.WebGLRenderer,
  object: THREE.Object3D,
  options: ContactShadowOptions = {},
): THREE.Mesh {
  const { opacity = 0.82, blur = 2.6, resolution = 384 } = options;
  const bounds = localBounds(object);
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const maxHeight = options.maxHeight ?? THREE.MathUtils.clamp(size.y * 0.55, 0.12, 0.55);

  const margin = Math.max(size.x, size.z) * 0.12 + 0.1;
  const planeW = Math.max(size.x + margin * 2, 0.05);
  const planeD = Math.max(size.z + margin * 2, 0.05);
  const resW = planeW >= planeD ? resolution : Math.max(32, Math.round((resolution * planeW) / planeD));
  const resD = planeD > planeW ? resolution : Math.max(32, Math.round((resolution * planeD) / planeW));

  const target = new THREE.WebGLRenderTarget(resW, resD, { depthBuffer: false });
  target.texture.generateMipmaps = false;
  target.texture.colorSpace = THREE.NoColorSpace;
  const blurTarget = new THREE.WebGLRenderTarget(resW, resD, { depthBuffer: false });
  blurTarget.texture.generateMipmaps = false;

  // Camera at floor level looking straight up: image x → +X, image up → +Z.
  const camera = new THREE.OrthographicCamera(-planeW / 2, planeW / 2, planeD / 2, -planeD / 2, 0.0001, maxHeight);
  camera.position.set(center.x, 0, center.z);
  camera.rotation.set(Math.PI / 2, 0, 0);
  camera.updateMatrixWorld(true);

  const darkness = new THREE.ShaderMaterial({
    vertexShader: darknessVertex,
    fragmentShader: darknessFragment,
    uniforms: { uMaxHeight: { value: maxHeight } },
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    transparent: true,
    blending: THREE.CustomBlending,
    blendEquation: THREE.MaxEquation,
    blendEquationAlpha: THREE.MaxEquation,
  });

  const temp = new THREE.Scene();
  temp.overrideMaterial = darkness;

  // Render the object in its own frame.
  const parent = object.parent;
  const index = parent ? parent.children.indexOf(object) : -1;
  const savedMatrix = object.matrix.clone();
  const savedAuto = object.matrixAutoUpdate;
  object.matrixAutoUpdate = false;
  object.matrix.identity();
  temp.add(object);
  temp.updateMatrixWorld(true);

  const xrEnabled = renderer.xr.enabled;
  renderer.xr.enabled = false;
  const prevTarget = renderer.getRenderTarget();
  const prevClear = renderer.getClearColor(new THREE.Color());
  const prevAlpha = renderer.getClearAlpha();
  const prevAutoClear = renderer.autoClear;
  const prevShadowAuto = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  renderer.autoClear = true;
  renderer.setClearColor(0x000000, 0);

  try {
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(temp, camera);

    // Two blur passes (wide then fine) in both directions.
    const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    const hBlur = new THREE.ShaderMaterial({
      ...HorizontalBlurShader,
      uniforms: THREE.UniformsUtils.clone(HorizontalBlurShader.uniforms),
    });
    const vBlur = new THREE.ShaderMaterial({
      ...VerticalBlurShader,
      uniforms: THREE.UniformsUtils.clone(VerticalBlurShader.uniforms),
    });
    hBlur.depthTest = vBlur.depthTest = false;
    const pass = (amount: number) => {
      quad.material = hBlur;
      hBlur.uniforms.tDiffuse.value = target.texture;
      hBlur.uniforms.h.value = amount / resW;
      renderer.setRenderTarget(blurTarget);
      renderer.render(quad, quadCam);
      quad.material = vBlur;
      vBlur.uniforms.tDiffuse.value = blurTarget.texture;
      vBlur.uniforms.v.value = amount / resD;
      renderer.setRenderTarget(target);
      renderer.render(quad, quadCam);
    };
    pass(blur);
    pass(blur * 0.45);
    quad.geometry.dispose();
    hBlur.dispose();
    vBlur.dispose();
  } finally {
    renderer.setRenderTarget(prevTarget);
    renderer.setClearColor(prevClear, prevAlpha);
    renderer.autoClear = prevAutoClear;
    renderer.shadowMap.autoUpdate = prevShadowAuto;
    renderer.xr.enabled = xrEnabled;

    temp.remove(object);
    object.matrix.copy(savedMatrix);
    object.matrixAutoUpdate = savedAuto;
    if (parent) {
      parent.add(object);
      // keep original child order
      parent.children.splice(parent.children.indexOf(object), 1);
      parent.children.splice(index, 0, object);
    }
    darkness.dispose();
    blurTarget.dispose();
  }

  // rotateX(+90°) maps texture +v to +Z, matching the upward-looking camera image.
  // The face then points down, hence DoubleSide below.
  const geometry = new THREE.PlaneGeometry(planeW, planeD).rotateX(Math.PI / 2);
  const material = new THREE.MeshBasicMaterial({
    map: target.texture,
    transparent: true,
    opacity,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(center.x, 0.0015, center.z);
  mesh.renderOrder = -1;
  mesh.name = 'contact-shadow';
  mesh.userData.ignoreBounds = true;
  mesh.userData.dispose = () => {
    geometry.dispose();
    material.dispose();
    target.dispose();
  };
  return mesh;
}
