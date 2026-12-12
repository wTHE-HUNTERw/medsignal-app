import {
  CubicBezierCurve3,
  CurvePath,
  DataTexture,
  DirectionalLight,
  Group,
  HemisphereLight,
  LineCurve3,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { MascotMood } from "./AgentMascot";
import type { ClipTravel } from "./useClipRoaming";

export type ClipPose = {
  mood: MascotMood;
  gaze: { x: number; y: number };
  travel?: { current: ClipTravel };
  animated: boolean;
};

const point = (x: number, y: number, z: number) =>
  new Vector3((x - 52) * 0.024, (58 - y) * 0.024, z);
const steel = 0xb4c6df;

function studioShadow() {
  const size = 48;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const radius = Math.hypot((x / (size - 1)) * 2 - 1, (y / (size - 1)) * 2 - 1);
      const offset = (y * size + x) * 4;
      data.set([12, 25, 48, Math.round(77 * Math.max(0, 1 - radius) ** 2)], offset);
    }
  }
  const texture = new DataTexture(data, size, size);
  texture.needsUpdate = true;
  return new Mesh(
    new PlaneGeometry(2.05, 0.31),
    new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }),
  );
}

export function mountClipScene(
  canvas: HTMLCanvasElement,
  readPose: () => ClipPose,
  setReady: (ready: boolean) => void,
) {
  // Check availability first so the illustration is always usable with GPU acceleration disabled.
  const context = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    // Keep the last frame when the small transparent canvas pauses offscreen.
    preserveDrawingBuffer: true,
  });
  if (!context) return;
  const renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  const scene = new Scene();
  const camera = new OrthographicCamera(-1.2, 1.2, 1.5, -1.5, 0.1, 20);
  camera.position.z = 6;

  const room = new RoomEnvironment();
  const generator = new PMREMGenerator(renderer);
  const reflection = generator.fromScene(room, 0.04);
  scene.environment = reflection.texture;
  scene.environmentIntensity = 1.05;
  room.dispose();
  generator.dispose();

  scene.add(new HemisphereLight(0xe4efff, 0x41526a, 1.3));
  const key = new DirectionalLight(0xf3f8ff, 2.6);
  key.position.set(-2, 3, 5);
  const rim = new DirectionalLight(0x91c6ff, 2.2);
  rim.position.set(2, 0.4, -1);
  scene.add(key, rim);

  const shadow = studioShadow();
  shadow.position.set(0.04, -1.31, -0.6);
  const body = new Group();
  body.rotation.set(0.055, -0.22, -0.06);
  scene.add(shadow, body);
  const wireMaterial = new MeshPhysicalMaterial({
    color: steel,
    metalness: 0.8,
    roughness: 0.25,
    clearcoat: 0.22,
    clearcoatRoughness: 0.24,
  });
  const wire = new CurvePath<Vector3>();
  const start = point(41, 55, -0.21);
  const innerLeg = point(41, 73, -0.21);
  const innerTurn = point(67, 73, -0.21);
  const arch = point(67, 32, -0.21);
  const leftLeg = point(29, 32, 0.03);
  const lowerLeft = point(29, 80, 0.03);
  const lowerRight = point(77, 80, 0.17);
  const end = point(77, 66, 0.17);
  wire.add(new LineCurve3(start, innerLeg));
  wire.add(new CubicBezierCurve3(innerLeg, point(41, 94, -0.21), point(67, 94, -0.21), innerTurn));
  wire.add(new LineCurve3(innerTurn, arch));
  wire.add(new CubicBezierCurve3(arch, point(67, 4, -0.21), point(29, 4, 0.03), leftLeg));
  wire.add(new LineCurve3(leftLeg, lowerLeft));
  wire.add(
    new CubicBezierCurve3(lowerLeft, point(29, 111, 0.03), point(77, 111, 0.17), lowerRight),
  );
  wire.add(new LineCurve3(lowerRight, end));
  const radius = 0.105;
  body.add(new Mesh(new TubeGeometry(wire, 120, radius, 12, false), wireMaterial));
  const sphere = new SphereGeometry(1, 24, 16);
  for (const position of [start, end]) {
    const cap = new Mesh(sphere, wireMaterial);
    cap.position.copy(position);
    cap.scale.setScalar(radius);
    body.add(cap);
  }

  const white = new MeshStandardMaterial({ color: 0xfbfdff, roughness: 0.27 });
  const iris = new MeshStandardMaterial({ color: 0x49728d, roughness: 0.36 });
  const pupil = new MeshStandardMaterial({ color: 0x0a1627, roughness: 0.24 });
  const highlight = new MeshBasicMaterial({ color: 0xffffff });
  const expression = new MeshStandardMaterial({ color: 0x132236, roughness: 0.7 });
  const eyes = [36, 61].map((x, index) => {
    const eye = new Group();
    eye.position.copy(point(x, 41 + index * 0.6, 0.22 - index * 0.05));
    body.add(eye);
    const whiteMesh = new Mesh(sphere, white);
    whiteMesh.scale.set(0.232, 0.26, 0.2);
    eye.add(whiteMesh);
    const look = new Group();
    eye.add(look);
    const addLens = (
      material: typeof white | typeof highlight,
      sx: number,
      sy: number,
      sz: number,
      px: number,
      py: number,
      pz: number,
    ) => {
      const mesh = new Mesh(sphere, material);
      mesh.scale.set(sx, sy, sz);
      mesh.position.set(px, py, pz);
      look.add(mesh);
    };
    addLens(iris, 0.127, 0.137, 0.049, 0, 0, 0.172);
    addLens(pupil, 0.086, 0.095, 0.029, 0, 0, 0.206);
    addLens(highlight, 0.034, 0.034, 0.01, -0.034, 0.046, 0.232);
    addLens(highlight, 0.014, 0.014, 0.01, 0.039, -0.035, 0.231);

    const curve = new CubicBezierCurve3(
      new Vector3(-0.175, 0, 0),
      new Vector3(-0.07, 0.13, 0.05),
      new Vector3(0.07, 0.13, 0.05),
      new Vector3(0.175, 0, 0),
    );
    const brow = new Mesh(new TubeGeometry(curve, 16, 0.035, 8, false), expression);
    const browBase = point(x, 26 + index * 0.45, 0.28);
    brow.position.copy(browBase);
    body.add(brow);
    return { eye, look, brow, browBase };
  });

  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const resources = new Set([
    sphere,
    shadow.geometry,
    shadow.material,
    shadow.material.map,
    wireMaterial,
    white,
    iris,
    pupil,
    highlight,
    expression,
    ...body.children.flatMap((child) => (child instanceof Mesh ? [child.geometry] : [])),
  ]);
  let frame = 0;
  let time = 0;
  let previous = 0;
  let visible = true;
  let contextLost = false;
  let ready = false;
  const resize = () => {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const aspect = width / height;
    camera.left = -1.5 * aspect;
    camera.right = 1.5 * aspect;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
  };

  function draw(now: number) {
    frame = 0;
    if (document.hidden || !visible || contextLost) return;
    const pose = readPose();
    const animate = pose.animated && !motion.matches;
    const dt = previous ? Math.min((now - previous) / 1000, 0.05) : 1 / 60;
    previous = animate ? now : 0;
    if (animate) time += dt;
    const cycle = time % 4.8;
    const blink =
      animate && pose.mood !== "alert" && cycle > 4.61
        ? 1 - Math.sin((Math.PI * (cycle - 4.61)) / 0.19) * 0.92
        : 1;
    const elevation = animate ? Math.sin(time * 1.25) : 0;
    const travelX = animate ? (pose.travel?.current.x ?? 0) : 0;
    const travelY = animate ? (pose.travel?.current.y ?? 0) : 0;
    const gaze = pose.travel?.current.gaze ?? pose.gaze;
    const moodLift = pose.mood === "guiding" || pose.mood === "success" ? 0.04 : 0;
    const damp = (value: number, target: number) =>
      animate ? MathUtils.damp(value, target, 8, dt) : target;
    // Keep the wire steady when idle. The eyes track first and the body follows slowly.
    const maxTurn = MathUtils.degToRad(4) * dt;
    const turn = (value: number, target: number) => {
      if (!animate) return target;
      const next = MathUtils.damp(value, target, 1.8, dt);
      return value + MathUtils.clamp(next - value, -maxTurn, maxTurn);
    };
    body.rotation.y = turn(
      body.rotation.y,
      -0.22 + (animate ? MathUtils.clamp(gaze.x, -1, 1) * 0.12 : 0),
    );
    body.rotation.x = turn(
      body.rotation.x,
      0.055 + (animate ? MathUtils.clamp(gaze.y, -1, 1) * 0.075 : 0),
    );
    body.rotation.z = turn(body.rotation.z, -0.06 - travelX * 0.055);
    body.position.y = damp(body.position.y, (animate ? elevation * 0.035 : 0) + moodLift);
    shadow.scale.setScalar(1 - Math.max(0, body.position.y) * 0.7);
    shadow.material.opacity = 1 - Math.max(0, body.position.y) * 2;
    for (const [index, { eye, look, brow, browBase }] of eyes.entries()) {
      eye.scale.y = blink;
      const lookX = MathUtils.clamp(gaze.x + 0.25 * travelX, -1, 1);
      const lookY = MathUtils.clamp(gaze.y + 0.25 * travelY, -1, 1);
      look.rotation.y = damp(look.rotation.y, animate ? lookX * 0.54 : 0);
      look.rotation.x = damp(look.rotation.x, animate ? lookY * 0.4 : 0);
      brow.rotation.z = damp(
        brow.rotation.z,
        pose.mood === "alert" ? (index === 0 ? -0.34 : 0.34) : 0,
      );
      brow.position.y = damp(
        brow.position.y,
        browBase.y + moodLift - (pose.mood === "alert" ? 0.042 : 0),
      );
    }
    renderer.render(scene, camera);
    if (!ready) {
      ready = true;
      setReady(true);
    }
    if (animate) wake();
  }

  function wake() {
    if (!frame && visible && !document.hidden && !contextLost) frame = requestAnimationFrame(draw);
  }

  const resizeObserver =
    typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(() => {
          resize();
          wake();
        });
  resizeObserver?.observe(canvas);
  const observer =
    typeof IntersectionObserver === "undefined"
      ? null
      : new IntersectionObserver((entries) => {
          visible = entries[0]?.isIntersecting ?? true;
          previous = 0;
          wake();
        });
  observer?.observe(canvas);
  const changeVisibility = () => {
    previous = 0;
    wake();
  };
  const loseContext = (event: Event) => {
    event.preventDefault();
    contextLost = true;
    ready = false;
    setReady(false);
  };
  const restoreContext = () => {
    contextLost = false;
    previous = 0;
    wake();
  };
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", changeVisibility);
  motion.addEventListener("change", changeVisibility);
  canvas.addEventListener("webglcontextlost", loseContext);
  canvas.addEventListener("webglcontextrestored", restoreContext);
  resize();
  wake();

  return {
    update: wake,
    dispose() {
      cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      observer?.disconnect();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", changeVisibility);
      motion.removeEventListener("change", changeVisibility);
      canvas.removeEventListener("webglcontextlost", loseContext);
      canvas.removeEventListener("webglcontextrestored", restoreContext);
      resources.forEach((resource) => resource?.dispose());
      reflection.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
