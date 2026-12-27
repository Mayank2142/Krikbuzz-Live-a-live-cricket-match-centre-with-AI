import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import kit from "./kit.glb?url";
import bowl from "./bowl.glb?url";
export async function stage(canvas, kind, signal, fail) {
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 600);
  const isKit = kind === "kit";
  const res = await fetch(isKit ? kit : bowl, { signal });
  if (!res.ok) throw Error("Model unavailable");
  const gltf = await new GLTFLoader().parseAsync(await res.arrayBuffer(), "");
  if (signal.aborted) return;
  const context = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  if (!context) throw Error("Use 2D");
  const renderer = new T.WebGLRenderer({
    canvas,
    context,
    alpha: true,
    antialias: true,
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
  scene.add(gltf.scene);
  const lines = new T.Group();
  scene.add(lines);
  let angle = 0,
    tilt = 0.8,
    previous,
    disposed = false;
  function draw() {
    const width = canvas.clientWidth,
      height = canvas.clientHeight;
    if (disposed || !width || !height) return;
    renderer.setSize(width, height, false);
    const half = isKit
      ? Math.max(2.62, (2.52 * height) / width)
      : Math.max((86 * height) / width, 90 * Math.sin(tilt) + 12);
    camera.top = half;
    camera.bottom = -half;
    camera.right = (half * width) / height;
    camera.left = -camera.right;
    camera.position.set(
      220 * Math.sin(angle) * Math.cos(tilt),
      220 * Math.sin(tilt),
      220 * Math.cos(angle) * Math.cos(tilt),
    );
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  function clear() {
    for (const line of lines.children) {
      line.geometry.dispose();
      line.material.dispose();
    }
    lines.clear();
  }
  function update(view) {
    angle = view.angle;
    tilt = view.tilt;
    if (view.paths !== previous) {
      previous = view.paths;
      clear();
      const groups = new Map();
      for (const shot of previous || []) {
        const list = groups.get(shot.color) || [];
        for (let i = 1; i < shot.points.length; i++)
          list.push(...shot.points[i - 1], ...shot.points[i]);
        groups.set(shot.color, list);
      }
      for (const [color, coords] of groups) {
        const geometry = new T.BufferGeometry();
        geometry.setAttribute(
          "position",
          new T.Float32BufferAttribute(coords, 3),
        );
        lines.add(
          new T.LineSegments(
            geometry,
            new T.LineBasicMaterial({ color, depthTest: false }),
          ),
        );
      }
    }
    draw();
  }
  if (isKit && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    const start = performance.now(),
      base = gltf.scene.rotation.y;
    let frame;
    function reveal(now) {
      if (disposed) return;
      const t = Math.min(1, Math.max(0, (now - start) / 1200));
      gltf.scene.rotation.y = base - 0.85 * (1 - t) ** 3;
      draw();
      if (t < 1) frame = requestAnimationFrame(reveal);
    }
    frame = requestAnimationFrame(reveal);
    signal.addEventListener("abort", () => cancelAnimationFrame(frame), {
      once: true,
    });
  }
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  canvas.addEventListener("webglcontextlost", fail, { signal });
  signal.addEventListener(
    "abort",
    () => {
      disposed = true;
      observer.disconnect();
      clear();
      gltf.scene.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
      renderer.dispose();
      renderer.forceContextLoss();
    },
    { once: true },
  );
  return update;
}
