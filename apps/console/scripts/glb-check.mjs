/**
 * glb-check —— 占位机器人 .glb 的 GLTFLoader 解析自检（node 环境跑 three 解析器）。
 * 断言：8 个 mesh（4 梁 RobotBody + 4 轮组 Wheel,MK5i 框架底盘）、RobotBody 材质存在、几何非空。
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
  const okCount = meshes.length === 8;
  const okBody = meshes.filter((m) => m.mat === 'RobotBody').length === 4 && meshes.filter((m) => m.mat === 'Wheel').length === 4;
  const okGeom = meshes.every(m => m.verts === 24);
  console.log(`结果: ${okCount && okBody && okGeom ? 'PASS' : 'FAIL'}（8mesh=${okCount} 4梁+4轮组=${okBody} 24v/盒=${okGeom}）`);
  process.exit(okCount && okBody && okGeom ? 0 : 1);
}, (err) => {
  console.error('PARSE FAIL:', String(err).slice(0, 300));
  process.exit(1);
});
