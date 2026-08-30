/**
 * glb-check —— 占位机器人 .glb 的 GLTFLoader 解析自检（node 环境跑 three 解析器）。
 * 断言：5 个 mesh（Body+4 轮）、RobotBody 材质存在、几何非空。
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const glbPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models', 'robot-placeholder.glb');
const buf = readFileSync(glbPath);
const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);

new GLTFLoader().parse(ab, '', (gltf) => {
  const meshes = [];
  gltf.scene.traverse((o) => {
    if (o.isMesh) meshes.push({ name: o.name, mat: o.material.name, verts: o.geometry.attributes.position.count });
  });
  console.log('meshes:', meshes.map(m => `${m.name}(${m.mat},${m.verts}v)`).join(' | '));
  const okCount = meshes.length === 5;
  const okBody = meshes.some(m => m.mat === 'RobotBody');
  const okGeom = meshes.every(m => m.verts === 24);
  console.log(`结果: ${okCount && okBody && okGeom ? 'PASS' : 'FAIL'}（5mesh=${okCount} RobotBody=${okBody} 24v/盒=${okGeom}）`);
  process.exit(okCount && okBody && okGeom ? 0 : 1);
}, (err) => {
  console.error('PARSE FAIL:', String(err).slice(0, 300));
  process.exit(1);
});
