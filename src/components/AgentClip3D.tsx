import { useEffect, useRef } from "react";
import * as THREE from "three";

type Mood = "idle" | "guiding" | "alert" | "success";
type Point2 = readonly [number, number];
type Gaze = { x: number; y: number };
type Tilt = { rx: number; ry: number };

type SceneHandles = {
  clip: THREE.Group;
  leftPupil: THREE.Group;
  rightPupil: THREE.Group;
  leftLid: THREE.Mesh;
  rightLid: THREE.Mesh;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  browMaterial: THREE.Material;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
};

const clipPoint = (x: number, y: number, z = 0) =>
  new THREE.Vector3((x - 48) / 58, (60 - y) / 58, z);

function appendLine(points: THREE.Vector3[], end: Point2, steps = 8) {
  const start = points.at(-1)!;
  const destination = clipPoint(...end);
  for (let i = 1; i <= steps; i += 1) {
    points.push(start.clone().lerp(destination, i / steps));
  }
}

function appendCubic(
  points: THREE.Vector3[],
  control1: Point2,
  control2: Point2,
  end: Point2,
  steps = 18,
) {
  const start = points.at(-1)!;
  const firstControl = clipPoint(...control1);
  const secondControl = clipPoint(...control2);
  const destination = clipPoint(...end);
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps;
    const inverse = 1 - t;
    points.push(
      start
        .clone()
        .multiplyScalar(inverse ** 3)
        .add(firstControl.clone().multiplyScalar(3 * inverse ** 2 * t))
        .add(secondControl.clone().multiplyScalar(3 * inverse * t ** 2))
        .add(destination.clone().multiplyScalar(t ** 3)),
    );
  }
}

function createTube(
  points: THREE.Vector3[],
  radius: number,
  material: THREE.Material,
  radialSegments = 16,
) {
  const curve = new THREE.CatmullRomCurve3(points, false, "centripetal");
  return new THREE.Mesh(
    new THREE.TubeGeometry(curve, Math.max(64, points.length * 2), radius, radialSegments, false),
    material,
  );
}

function createBrowPoints(mood: Mood, side: "left" | "right") {
  const shapes: Record<
    Mood,
    { left: [Point2, Point2, Point2, Point2]; right: [Point2, Point2, Point2, Point2] }
  > = {
    alert: {
      left: [
        [25.5, 27.5],
        [30, 25.2],
        [35.8, 26.8],
        [40, 29.4],
      ],
      right: [
        [54.5, 29.4],
        [58.7, 26.8],
        [64.5, 25.2],
        [69, 27.5],
      ],
    },
    guiding: {
      left: [
        [25.5, 25.6],
        [30, 21.6],
        [36.2, 21.8],
        [40.5, 25.4],
      ],
      right: [
        [54.5, 26.2],
        [58.8, 23.2],
        [64.4, 23.6],
        [68.5, 27],
      ],
    },
    success: {
      left: [
        [25.5, 25.4],
        [30, 22],
        [36, 22],
        [40.2, 25],
      ],
      right: [
        [54.5, 25],
        [58.8, 22],
        [64.8, 22],
        [69, 25.4],
      ],
    },
    idle: {
      left: [
        [26, 26.8],
        [30.4, 23.2],
        [36, 23.2],
        [40, 26.2],
      ],
      right: [
        [54.5, 26.2],
        [58.5, 23.2],
        [64.1, 23.2],
        [68.5, 26.8],
      ],
    },
  };
  return shapes[mood][side];
}

function addEye(
  clip: THREE.Group,
  x: number,
  eyeMaterial: THREE.Material,
  irisMaterial: THREE.Material,
  pupilMaterial: THREE.Material,
  highlightMaterial: THREE.Material,
  eyelidMaterial: THREE.Material,
) {
  const eye = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), eyeMaterial);
  eye.position.copy(clipPoint(x, 41.5, 0.08));
  eye.scale.set(10 / 58, 11 / 58, 6.5 / 58);
  clip.add(eye);

  const pupil = new THREE.Group();
  pupil.position.copy(clipPoint(x + 0.4, 41.5, 0.185));

  const iris = new THREE.Mesh(new THREE.SphereGeometry(0.078, 24, 18), irisMaterial);
  iris.position.z = 0.015;
  pupil.add(iris);

  const core = new THREE.Mesh(new THREE.SphereGeometry(0.058, 24, 18), pupilMaterial);
  core.position.z = 0.045;
  pupil.add(core);

  const highlight = new THREE.Mesh(new THREE.SphereGeometry(0.022, 16, 12), highlightMaterial);
  highlight.position.set(-0.027, 0.035, 0.091);
  pupil.add(highlight);

  clip.add(pupil);

  const eyelid = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), eyelidMaterial);
  eyelid.position.copy(clipPoint(x, 41.5, 0.2));
  eyelid.scale.set(10 / 58, 0.001, 6.5 / 58);
  clip.add(eyelid);
  return { pupil, eyelid };
}

function createBrow(mood: Mood, side: "left" | "right", material: THREE.Material) {
  const [start, control1, control2, end] = createBrowPoints(mood, side);
  const points = [clipPoint(...start, 0.12)];
  appendCubic(points, control1, control2, end, 16);
  return createTube(points, 0.027, material, 10);
}

function disposeScene(scene: THREE.Scene) {
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    materials.forEach((material) => material.dispose());
  });
}

export function AgentClip3D({
  size,
  mood,
  gaze,
  tilt,
  animated,
  onReady,
}: {
  size: number;
  mood: Mood;
  gaze: Gaze;
  tilt: Tilt;
  animated: boolean;
  onReady: (ready: boolean) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handlesRef = useRef<SceneHandles | null>(null);
  const inputsRef = useRef({ mood, gaze, tilt });
  const redrawRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    inputsRef.current = { mood, gaze, tilt };
    redrawRef.current?.();
  }, [mood, gaze, tilt]);

  useEffect(() => {
    const handles = handlesRef.current;
    if (!handles) return;
    const leftBrow = createBrow(mood, "left", handles.browMaterial);
    const rightBrow = createBrow(mood, "right", handles.browMaterial);
    handles.leftBrow.geometry.dispose();
    handles.rightBrow.geometry.dispose();
    handles.leftBrow.geometry = leftBrow.geometry;
    handles.rightBrow.geometry = rightBrow.geometry;
    redrawRef.current?.();
  }, [mood]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    onReady(false);
    if (typeof WebGL2RenderingContext === "undefined") return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: "low-power",
      });
    } catch (error) {
      console.error("Could not initialize the 3D clip renderer; using the SVG fallback.", error);
      return;
    }

    const width = Math.max(1, Math.round(size * 0.8));
    const height = Math.max(1, Math.round(size));
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setClearColor(0x000000, 0);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 40);
    camera.position.set(0, 0.02, 4.1);
    camera.lookAt(0, 0, 0);

    scene.add(new THREE.HemisphereLight(0xeaf4ff, 0x263449, 1.6));
    const keyLight = new THREE.DirectionalLight(0xffffff, 3.2);
    keyLight.position.set(-2.8, 3.4, 4);
    scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0x60a5fa, 1.5);
    fillLight.position.set(3.2, -0.5, 2.5);
    scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight(0xc7e4ff, 2.4);
    rimLight.position.set(1.8, 2.6, -2.5);
    scene.add(rimLight);

    const clip = new THREE.Group();
    scene.add(clip);
    const metal = new THREE.MeshPhysicalMaterial({
      color: 0xcbd5e1,
      metalness: 0.82,
      roughness: 0.22,
      clearcoat: 0.9,
      clearcoatRoughness: 0.16,
    });
    const innerMetal = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      metalness: 0.72,
      roughness: 0.28,
    });
    const outerPoints = [clipPoint(69, 31)];
    appendCubic(outerPoints, [69, 17.5], [59.8, 10], [49.5, 10]);
    appendCubic(outerPoints, [39.2, 10], [30, 17.5], [30, 31]);
    appendLine(outerPoints, [30, 82], 12);
    appendCubic(outerPoints, [30, 96], [40.8, 105], [53, 105]);
    appendCubic(outerPoints, [65.2, 105], [76, 96], [76, 82]);
    appendLine(outerPoints, [76, 66], 8);
    const innerPoints = [clipPoint(42, 54)];
    appendLine(innerPoints, [42, 74], 8);
    appendCubic(innerPoints, [42, 82.8], [48.8, 89], [56, 89]);
    appendCubic(innerPoints, [63.2, 89], [69, 82.8], [69, 74]);
    appendLine(innerPoints, [69, 31], 12);

    const outerTube = createTube(outerPoints, 0.078, metal);
    outerTube.castShadow = true;
    clip.add(outerTube);
    clip.add(createTube(innerPoints, 0.071, innerMetal));

    const eyeMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      roughness: 0.22,
      clearcoat: 0.8,
    });
    const irisMaterial = new THREE.MeshStandardMaterial({
      color: 0x1d4ed8,
      roughness: 0.24,
    });
    const pupilMaterial = new THREE.MeshStandardMaterial({
      color: 0x08111f,
      roughness: 0.12,
    });
    const highlightMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const eyelidMaterial = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.38,
    });
    const leftEye = addEye(
      clip,
      36.8,
      eyeMaterial,
      irisMaterial,
      pupilMaterial,
      highlightMaterial,
      eyelidMaterial,
    );
    const rightEye = addEye(
      clip,
      61,
      eyeMaterial,
      irisMaterial,
      pupilMaterial,
      highlightMaterial,
      eyelidMaterial,
    );
    const browMaterial = new THREE.MeshStandardMaterial({
      color: 0x08111f,
      roughness: 0.5,
    });
    const leftBrow = createBrow(inputsRef.current.mood, "left", browMaterial);
    const rightBrow = createBrow(inputsRef.current.mood, "right", browMaterial);
    clip.add(leftBrow, rightBrow);

    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.34, 32),
      new THREE.MeshBasicMaterial({
        color: 0x08111f,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
      }),
    );
    shadow.position.set(0.08, -0.91, -0.12);
    shadow.scale.set(1, 0.13, 1);
    scene.add(shadow);

    const handles = {
      clip,
      leftPupil: leftEye.pupil,
      rightPupil: rightEye.pupil,
      leftLid: leftEye.eyelid,
      rightLid: rightEye.eyelid,
      leftBrow,
      rightBrow,
      browMaterial,
      renderer,
      scene,
      camera,
    };
    handlesRef.current = handles;
    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let animationFrame = 0;
    let elapsed = 0;
    let lastFrame = 0;

    const draw = (time = performance.now()) => {
      const input = inputsRef.current;
      const reduceMotion = motionPreference.matches;
      elapsed = time;
      clip.rotation.x = reduceMotion ? 0 : THREE.MathUtils.degToRad(input.tilt.rx);
      clip.rotation.y =
        (reduceMotion ? 0 : THREE.MathUtils.degToRad(input.tilt.ry)) +
        (animated && !reduceMotion ? Math.sin(time * 0.00072) * 0.26 : 0);
      clip.rotation.z = animated && !reduceMotion ? Math.sin(time * 0.0008) * 0.035 : 0;
      clip.position.y = animated && !reduceMotion ? Math.sin(time * 0.0012) * 0.035 : 0;

      const pupilX = reduceMotion ? 0 : THREE.MathUtils.clamp(input.gaze.x, -1, 1) * 0.048;
      const pupilY = reduceMotion ? 0 : -THREE.MathUtils.clamp(input.gaze.y, -1, 1) * 0.043;
      handles.leftPupil.position.x = clipPoint(36.8, 41.5, 0.185).x + pupilX;
      handles.leftPupil.position.y = clipPoint(36.8, 41.5, 0.185).y + pupilY;
      handles.rightPupil.position.x = clipPoint(61, 41.5, 0.185).x + pupilX;
      handles.rightPupil.position.y = clipPoint(61, 41.5, 0.185).y + pupilY;
      const blinkPhase = (time % 5200) / 5200;
      const blinkProgress =
        animated &&
        !reduceMotion &&
        input.mood !== "alert" &&
        blinkPhase >= 0.92 &&
        blinkPhase <= 0.98
          ? blinkPhase < 0.95
            ? (blinkPhase - 0.92) / 0.03
            : (0.98 - blinkPhase) / 0.03
          : 0;
      const lidScale = 0.001 + THREE.MathUtils.clamp(blinkProgress, 0, 1) * (11 / 58);
      handles.leftLid.scale.y = lidScale;
      handles.rightLid.scale.y = lidScale;
      renderer.render(scene, camera);
    };

    redrawRef.current = () => draw(elapsed);
    const animate = (time: number) => {
      if (time - lastFrame >= 1000 / 30) {
        draw(time);
        lastFrame = time;
      }
      if (animated && !motionPreference.matches) {
        animationFrame = window.requestAnimationFrame(animate);
      }
    };
    const stop = () => {
      window.cancelAnimationFrame(animationFrame);
      animationFrame = 0;
    };
    const updateMotion = () => {
      stop();
      draw();
      lastFrame = 0;
      if (animated && !motionPreference.matches) {
        animationFrame = window.requestAnimationFrame(animate);
      }
    };
    const onContextLost = (event: Event) => {
      event.preventDefault();
      stop();
      onReady(false);
    };

    draw();
    if (animated && !motionPreference.matches) {
      animationFrame = window.requestAnimationFrame(animate);
    }
    motionPreference.addEventListener("change", updateMotion);
    canvas.addEventListener("webglcontextlost", onContextLost);
    onReady(true);

    return () => {
      stop();
      motionPreference.removeEventListener("change", updateMotion);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      redrawRef.current = null;
      handlesRef.current = null;
      disposeScene(scene);
      renderer.dispose();
    };
  }, [animated, onReady, size]);

  return <canvas ref={canvasRef} className="mascot-webgl-canvas" aria-hidden="true" />;
}
