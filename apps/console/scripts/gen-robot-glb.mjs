/**
 * gen-robot-glb —— 生成 3D 视图的占位机器人 .glb（Phase 3 .glb 管线的首个模型资产）。
 *
 * 模型：底盘盒（材质名 RobotBody——运行时按机器人色着色）+ 4 个轮盒（深灰）。
 * 单位米,原点底盘中心,长轴 +x（与 DEFAULT_FOOTPRINT 0.9×0.8 一致）。
 * 真机 CAD→Blender 流程（ADR-0006）产出正式模型后,替换 public/models/robot-placeholder.glb 即可,
 * 命名约定不变（RobotBody 材质 = 着色锚点）。
 *
 * 运行：node scripts/gen-robot-glb.mjs（无依赖,纯手写 GLB:JSON chunk + BIN chunk）
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, '..', 'public', 'models', 'robot-placeholder.glb');

/** 生成一个轴对齐盒的顶点/法线/索引（尺寸 sx,sy,sz,中心偏移 ox,oy,oz） */
function box(sx, sy, sz, ox, oy, oz) {
  const x = sx / 2, y = sy / 2, z = sz / 2;
  const faces = [
    { n: [0, 0, 1], v: [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z]] },
    { n: [0, 0, -1], v: [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z]] },
    { n: [1, 0, 0], v: [[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z]] },
    { n: [-1, 0, 0], v: [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z]] },
    { n: [0, 1, 0], v: [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z]] },
    { n: [0, -1, 0], v: [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z]] },
  ];
  const positions = [], normals = [];
  const indices = [];
  let base = 0;
  for (const f of faces) {
    for (const p of f.v) {
      positions.push(p[0] + ox, p[1] + oy, p[2] + oz);
      normals.push(...f.n);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    base += 4;
  }
  return { positions, normals, indices };
}

// MK5i Swerve 框架底盘（2026-08-30 用户指令:无中间部分——四根梁 + 四角轮组,中空）。
// 长轴 +x=0.9 / 宽 0.8(与 DEFAULT_FOOTPRINT 一致);梁高 0.09、梁厚 0.07。
const FRAME_L = 0.9, FRAME_W = 0.8, RAIL_H = 0.09, RAIL_T = 0.07, RAIL_Y = 0.30;
const SIDE_Z = FRAME_W / 2 - RAIL_T / 2;
const END_X = FRAME_L / 2 - RAIL_T / 2;
const RAILS = [
  box(FRAME_L, RAIL_H, RAIL_T, 0, RAIL_Y, SIDE_Z),                // 右梁(沿 x)
  box(FRAME_L, RAIL_H, RAIL_T, 0, RAIL_Y, -SIDE_Z),               // 左梁
  box(RAIL_T, RAIL_H, FRAME_W - RAIL_T * 2, END_X, RAIL_Y, 0),    // 前梁(沿 z)
  box(RAIL_T, RAIL_H, FRAME_W - RAIL_T * 2, -END_X, RAIL_Y, 0),   // 后梁
];
// 四角 swerve 轮组:近地、上端与梁搭接
const POD = 0.26, POD_H = 0.22, POD_Y = 0.15;
const POD_OFF = [
  [END_X - 0.03, POD_Y, SIDE_Z - 0.03], [END_X - 0.03, POD_Y, -SIDE_Z + 0.03],
  [-END_X + 0.03, POD_Y, SIDE_Z - 0.03], [-END_X + 0.03, POD_Y, -SIDE_Z + 0.03],
];
const PODS = POD_OFF.map(([ox, oy, oz]) => box(POD, POD_H, POD, ox, oy, oz));

// ---- 组装 buffer：每个 mesh 三个 accessor（positions/normals/indices）----
// mat: 'body'=RobotBody 材质(运行时按机器人色着色), 'wheel'=深灰
const meshes = [
  ...RAILS.map((geom, i) => ({ name: `Rail${i + 1}`, geom, mat: 'body' })),
  ...PODS.map((geom, i) => ({ name: `Pod${i + 1}`, geom, mat: 'wheel' })),
];
const bin = [];
const bufferViews = [];
const accessors = [];
let byteOffset = 0;
function pushF32(arr) {
  const b = Buffer.alloc(arr.length * 4);
  arr.forEach((v, i) => b.writeFloatLE(v, i * 4));
  bin.push(b);
  const view = { buffer: 0, byteOffset, byteLength: b.length };
  byteOffset += b.length;
  return { view, count: arr.length / 3, type: 'VEC3', componentType: 5126 };
}
function pushU16(arr) {
  const pad = byteOffset % 4 ? 4 - (byteOffset % 4) : 0;
  if (pad) { bin.push(Buffer.alloc(pad)); byteOffset += pad; }
  const b = Buffer.alloc(arr.length * 2);
  arr.forEach((v, i) => b.writeUInt16LE(v, i * 2));
  bin.push(b);
  const view = { buffer: 0, byteOffset, byteLength: b.length, target: 34963 };
  byteOffset += b.length;
  return { view, count: arr.length, type: 'SCALAR', componentType: 5123 };
}
for (const m of meshes) {
  const p = pushF32(m.geom.positions);
  const n = pushF32(m.geom.normals);
  const i = pushU16(m.geom.indices);
  bufferViews.push(p.view, n.view, i.view);
  accessors.push(
    { bufferView: bufferViews.length - 3, componentType: 5126, count: p.count, type: 'VEC3' },
    { bufferView: bufferViews.length - 2, componentType: 5126, count: n.count, type: 'VEC3' },
    { bufferView: bufferViews.length - 1, componentType: 5123, count: i.count, type: 'SCALAR' },
  );
  m.accessors = [accessors.length - 3, accessors.length - 2, accessors.length - 1];
}

// 顶点范围（min/max;GLB 规范 POSITION accessor 必填）
let allPos = [];
for (const m of meshes) allPos = allPos.concat(m.geom.positions);
const minX = Math.min(...allPos.filter((_, i) => i % 3 === 0));
const maxX = Math.max(...allPos.filter((_, i) => i % 3 === 0));
const minY = Math.min(...allPos.filter((_, i) => i % 3 === 1));
const maxY = Math.max(...allPos.filter((_, i) => i % 3 === 1));
const minZ = Math.min(...allPos.filter((_, i) => i % 3 === 2));
const maxZ = Math.max(...allPos.filter((_, i) => i % 3 === 2));
accessors.filter(a => a.type === 'VEC3').forEach((a, idx) => {
  if (idx === 0 || a === accessors.find(x => x.type === 'VEC3')) { /* 只给 POSITION 填 */ }
});
// 第一个 VEC3 都是各 mesh 的 POSITION——全部补 min/max（Body 用全局近似即可,仅影响剔除）
for (let mi = 0; mi < meshes.length; mi++) {
  accessors[mi * 3].min = [minX, minY, minZ];
  accessors[mi * 3].max = [maxX, maxY, maxZ];
}

const gltf = {
  asset: { version: '2.0', generator: 'GHPaths gen-robot-glb' },
  scene: 0,
  scenes: [{ nodes: meshes.map((_, i) => i) }],
  nodes: meshes.map((m, i) => ({ mesh: i, name: m.name })),
  meshes: meshes.map((m, i) => ({ primitives: [{ attributes: { POSITION: m.accessors[0], NORMAL: m.accessors[1] }, indices: m.accessors[2], material: m.mat === 'body' ? 0 : 1 }], name: m.name })),
  materials: [
    { name: 'RobotBody', pbrMetallicRoughness: { baseColorFactor: [0.47, 0.71, 1, 1], metallicFactor: 0.2, roughnessFactor: 0.6 } },
    { name: 'Wheel', pbrMetallicRoughness: { baseColorFactor: [0.12, 0.13, 0.16, 1], metallicFactor: 0.1, roughnessFactor: 0.9 } },
  ],
  accessors,
  bufferViews,
  buffers: [{ byteLength: byteOffset }],
};

// ---- GLB 封装：header + JSON chunk(空格补 4 字节) + BIN chunk(0 补齐) ----
let json = Buffer.from(JSON.stringify(gltf));
if (json.length % 4) json = Buffer.concat([json, Buffer.alloc(4 - (json.length % 4), 0x20)]);
let binBuf = Buffer.concat(bin);
if (binBuf.length % 4) binBuf = Buffer.concat([binBuf, Buffer.alloc(4 - (binBuf.length % 4), 0)]);
const jsonLen = Buffer.alloc(4); jsonLen.writeUInt32LE(json.length);
const binLen = Buffer.alloc(4); binLen.writeUInt32LE(binBuf.length);
const jsonType = Buffer.from([0x4a, 0x53, 0x4f, 0x4e]); // 'JSON' (LE 0x4E4F534A)
const binType = Buffer.from([0x42, 0x49, 0x4e, 0x00]);  // 'BIN\0' (LE 0x004E4942)——曾误写全零致 three 识别不出 BIN 块
const total = 12 + 8 + json.length + 8 + binBuf.length;
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0); // 'glTF'
header.writeUInt32LE(2, 4);
header.writeUInt32LE(total, 8);

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, Buffer.concat([header, jsonLen, jsonType, json, binLen, binType, binBuf]));
console.log(`生成 ${OUT}（${total} 字节,${meshes.length} mesh）`);
