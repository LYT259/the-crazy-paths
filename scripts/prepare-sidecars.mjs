#!/usr/bin/env node
/**
 * prepare-sidecars —— Tauri 构建前准备 sidecar 产物：
 *   1. esbuild 把 sim / multi-DS 入口打成单文件 CJS（含 workspace 源码依赖）；
 *   2. 复制当前 Node 运行时二进制；
 *   3. 全部按 Tauri externalBin 约定命名（-aarch64-apple-darwin 后缀，Tauri 打包时去后缀收进 .app）。
 *
 * 产物目录 src-tauri/binaries/ 已 gitignore（二进制不入库）。
 * 用法：node scripts/prepare-sidecars.mjs   （tauri.conf 的 beforeDev/beforeBuild 自动调用）
 */
import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'darwin') {
  console.error('prepare-sidecars 目前仅支持 macOS（ADR-0007：Mac 优先;Linux/Windows triple 未映射）');
  process.exit(1);
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'apps/console/src-tauri/binaries');
// Tauri/Rust target triple：node 的 arm64 在 Rust 里叫 aarch64；darwin → apple-darwin
const rustArch = process.arch === 'arm64' ? 'aarch64' : process.arch;
const tauriTriple = `${rustArch}-apple-darwin`;
const otherArch = rustArch === 'aarch64' ? 'x86_64' : 'aarch64';
const otherTriple = `${otherArch}-apple-darwin`;
const uniTriple = 'universal-apple-darwin';
const cjsEntries = [
  // .cjs 后缀：CJS 语义不受目录内 package.json 的 type:module 影响（repo 内与分发后一致）
  { src: 'sim/fake-robot/src/main.ts', name: 'ghpaths-sim.cjs' },
  { src: 'packages/multi-ds/src/main.ts', name: 'ghpaths-multids.cjs' },
];
const cjsNames = cjsEntries.map((e) => e.name);

mkdirSync(outDir, { recursive: true });

/** 断言产物存在且非空——0 字节文件曾经静默进过 .app（sidecar 起不来,表现为"后端连不上"） */
function assertFile(path, label) {
  if (!existsSync(path)) throw new Error(`${label} 缺失: ${path}`);
  const size = statSync(path).size;
  if (size === 0) throw new Error(`${label} 为 0 字节: ${path}（构建中断,勿用陈旧产物继续打包）`);
  return size;
}

// ---- 1) 先打包本机架构的 .cjs（2026-09-18 修:此前"其他架构/universal 副本"在 esbuild 之前执行,
//      干净树上会把尚不存在的源文件复制出去,留下 0 字节 sidecar;现在一律构建后再复制）----
for (const e of cjsEntries) {
  const outfile = join(outDir, `${e.name}-${tauriTriple}`);
  execSync(
    `npx esbuild ${JSON.stringify(join(root, e.src))} --bundle --platform=node --format=cjs ` +
      `--outfile=${JSON.stringify(outfile)}`,
    { stdio: 'inherit', cwd: root },
  );
  console.log(`bundled ${e.name} → ${outfile} (${assertFile(outfile, `${e.name}-${tauriTriple}`)} B)`);
}

// ---- 2) Node 运行时（process.execPath 即当前 node 二进制）----
const nodeOut = join(outDir, `node-${tauriTriple}`);
cpSync(process.execPath, nodeOut);
console.log(`copied node runtime → ${nodeOut}（${process.version}, ${assertFile(nodeOut, `node-${tauriTriple}`)} B）`);

// ---- 3) universal 支持(2026-08-30):.cjs 纯 JS 架构无关,直接按另一架构同名复制 ----
for (const name of cjsNames) {
  assertFile(join(outDir, `${name}-${tauriTriple}`), `${name}-${tauriTriple}`);
  cpSync(join(outDir, `${name}-${tauriTriple}`), join(outDir, `${name}-${otherTriple}`));
  cpSync(join(outDir, `${name}-${tauriTriple}`), join(outDir, `${name}-${uniTriple}`));
  assertFile(join(outDir, `${name}-${otherTriple}`), `${name}-${otherTriple}`);
  assertFile(join(outDir, `${name}-${uniTriple}`), `${name}-${uniTriple}`);
}

// ---- 4) node 运行时需真实双架构:另一架构缺失就明说（首次需手动放置官方 darwin-x64 包）----
const nodeOther = join(outDir, `node-${otherTriple}`);
const nodeUni = join(outDir, `node-${uniTriple}`);
if (!existsSync(nodeOther)) {
  const msg = `缺 node-${otherTriple}(universal 构建需要)——从 nodejs.org 下载对应架构后放置该名字的文件`;
  if (existsSync(nodeUni)) {
    console.warn(`[prepare-sidecars] ${msg};沿用已有 node-${uniTriple}`);
  } else {
    writeFileSync(join(outDir, 'MISSING-node-runtime.txt'), `${msg}\n`);
    throw new Error(`[prepare-sidecars] ${msg}（已写 binaries/MISSING-node-runtime.txt,构建终止以免产出跑不起来的 .app）`);
  }
} else {
  execSync(`lipo -create ${JSON.stringify(join(outDir, `node-${tauriTriple}`))} ${JSON.stringify(nodeOther)} -output ${JSON.stringify(nodeUni)}`);
  assertFile(nodeUni, `node-${uniTriple}`);
  console.log(`lipo → node-${uniTriple}（${execSync(`lipo -archs ${JSON.stringify(nodeUni)}`).toString().trim()}）`);
}

console.log(`sidecars 就绪：${[...cjsNames, 'node'].map((n) => `${n}-{${tauriTriple},${otherTriple},${uniTriple}}`).join(' ')}`);
