// Rebuild the two original, texture-free cricket models with node tools/models.js.
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  mergeGeometries,
  mergeVertices,
} from "three/addons/utils/BufferGeometryUtils.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { writeFile } from "node:fs/promises";
globalThis.FileReader = class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend();
  }
};
const pi = Math.PI,
  parts = [];
function add(g, color, x = 0, y = 0, z = 0, angles = [0, 0, 0]) {
  if (g.index) g = g.toNonIndexed();
  g.deleteAttribute("uv");
  g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...angles)));
  g.translate(x, y, z);
  // Bake key and rim lighting once per vertex.
  const normal = g.attributes.normal,
    colors = [];
  for (let i = 0; i < normal.count; i++) {
    const n = new T.Vector3().fromBufferAttribute(normal, i);
    const brightness =
      0.51 +
      0.51 * Math.max(0, n.dot(new T.Vector3(-0.45, 0.75, 0.48))) +
      0.32 * Math.max(0, n.x);
    const shade = new T.Color(color).multiplyScalar(brightness);
    if (g.type === "BufferGeometry" && z === 0 && color === 0xd51230) {
      n.applyAxisAngle(new T.Vector3(1, 0, 0), 1.15).applyAxisAngle(
        new T.Vector3(0, 0, 1),
        -0.56,
      );
      const key = Math.max(0, n.dot(new T.Vector3(-0.47, 0.63, 0.62)));
      shade.setHex(color).multiplyScalar(0.15 + key * 1.05);
      shade.addScalar(0.42 * key ** 26 + 0.18 * Math.max(0, n.x) ** 12);
    }
    colors.push(...shade.toArray());
  }
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.deleteAttribute("normal");
  parts.push(g);
}
const box = (w, h, d, c, ...rest) =>
  add(new T.BoxGeometry(w, h, d), c, ...rest);
async function save(name) {
  const model = new T.Mesh(
    mergeVertices(mergeGeometries(parts)),
    new T.MeshBasicMaterial({ vertexColors: true }),
  );
  model.name = name;
  const glb = await new GLTFExporter().parseAsync(model, {
    binary: true,
    onlyVisible: false,
  });
  await writeFile("frontend/" + name + ".glb", new Uint8Array(glb));
  parts.length = 0;
}
for (let i = -1; i <= 1; i++) {
  add(
    new T.CylinderGeometry(0.095, 0.095, 3.35, 12),
    0xffcc79,
    1 + i * 0.37,
    -0.36,
    -1,
  );
  for (const y of [0.85, 0.96, -1])
    add(
      new T.CylinderGeometry(0.1, 0.1, 0.055, 12),
      0x142736,
      1 + i * 0.37,
      y,
      -1,
    );
  if (i !== 1)
    add(
      new T.CylinderGeometry(0.065, 0.065, 0.42, 10),
      0xf9ce89,
      1.185 + i * 0.37,
      1.35,
      -1,
      [0, 0, pi / 2],
    );
}
const first = parts.length;
add(new RoundedBoxGeometry(0.88, 3.5, 0.35, 2, 0.12), 0xffdc9a);
for (let x = -0.3; x < 0.4; x += 0.082)
  box(0.009, 3.27, 0.007, 0xd69d58, x, 0, 0.178);
add(new T.CylinderGeometry(0.124, 0.135, 1.88, 16), 0x112736, 0, 2.6, 0);
for (let i = 0; i < 12; i++)
  add(
    new T.CylinderGeometry(0.132, 0.14, 0.037, 12),
    i % 4 ? 0x298378 : 0xbaff58,
    0,
    1.85 + i * 0.14,
    0,
  );
box(0.75, 1.47, 0.02, 0x0b292a, 0, 0.68, 0.189);
for (let i = 0; i < 3; i++)
  box(0.57, 0.155, 0.023, 0xbaff65, 0, 0.36 + i * 0.26, 0.206, [0, 0, 0.4]);
for (const g of parts.slice(first))
  g.rotateY(-0.33).rotateZ(-0.62).translate(-0.74, -0.56, 0);
const ball = parts.length;
add(new T.SphereGeometry(0.79, 36, 24), 0xd51230);
for (const i of [-2, -1, 0, 1, 2])
  add(
    new T.TorusGeometry(0.794 - 0.002 * i * i, i === 0 ? 0.019 : 0.009, 4, 60),
    i === 0 ? 0x6b0010 : 0xffe8bc,
    0,
    0,
    i * 0.044,
  );
for (const g of parts.slice(ball))
  g.rotateX(1.15).rotateZ(-0.56).translate(0.59, -0.7, 1.35);
await save("kit");
function ring(r, t, y, c) {
  add(new T.RingGeometry(r, r + t, 72), c, 0, y, 0, [-pi / 2, 0, 0]);
}
ring(0, 72, 0, 0x339264);
for (let r = 8; r < 71; r += 12) ring(r, 6, 0.03, 0x3aa16d);
ring(30, 0.28, 0.07, 0x97cab2);
ring(69, 0.68, 0.08, 0xe7ffd3);
for (let i = 0; i < 7; i++) {
  const r = 72 + i * 2;
  ring(r, 2, 1 + i * 1.42, i === 6 ? 0x50c9b9 : i % 2 ? 0x234958 : 0x162f40);
  add(
    new T.CylinderGeometry(r, r, 1.48, 72, 1, true).scale(-1, 1, 1),
    0x143445,
    0,
    0.31 + i * 1.42,
    0,
  );
}
box(4.4, 0.12, 23, 0xf3cb88, 0, 0.12, 0);
for (const z of [-9, 9]) {
  box(5, 0.03, 0.28, 0xffffff, 0, 0.21, z);
  for (const x of [-0.43, 0, 0.43]) box(0.22, 1.75, 0.2, 0xffea90, x, 1, z);
}
for (let i = 0; i < 8; i++) {
  const angle = ((i + 0.5) * pi) / 4,
    x = Math.sin(angle) * 81,
    z = Math.cos(angle) * 81;
  box(1, 18, 1, 0x507281, x, 14, z);
  box(10, 3, 1, 0xc6ffff, x, 23, z, [0, angle, 0]);
}
await save("bowl");
