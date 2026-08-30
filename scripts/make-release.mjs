/**
 * make-release —— 发版打包脚本（ADR-0007 v2:免费分发,Releases 三渠道）。
 *
 * 产物（dist/release/）：
 *  - GHPaths_<ver>_aarch64.dmg + .app.tar.gz（后者 = updater 制品,签名后推 Releases）
 *  - latest.json（updater 端点文件——推到 Releases latest 的固定名下载位）
 *  - SHA256SUMS.txt
 * 前置：TAURI_SIGNING_PRIVATE_KEY 环境变量（或 .tauri/ghpaths-updater.key 的内容）。
 * 运行：npm run release -- 0.1.1（版本号写入 tauri.conf 后构建）
 */
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const ST = join(ROOT, 'apps', 'console', 'src-tauri', 'target', 'release');
const OUT = join(ROOT, 'dist', 'release');

const version = process.argv[2];
if (!version) {
  console.error('用法: npm run release -- <版本号>   例: 0.1.1');
  process.exit(1);
}

// 1) 版本号写入 tauri.conf（package 与 tauri.conf 的 version 同步）
const confPath = join(ROOT, 'apps', 'console', 'src-tauri', 'tauri.conf.json');
const conf = JSON.parse(readFileSync(confPath, 'utf8'));
conf.version = version;
writeFileSync(confPath, JSON.stringify(conf, null, 2));
console.log(`版本 → ${version}`);

// 2) 构建（updater 制品由 createUpdaterArtifacts 生成,签名需私钥环境变量）
const keyPath = join(ROOT, '.tauri', 'ghpaths-updater.key');
if (!process.env.TAURI_SIGNING_PRIVATE_KEY && existsSync(keyPath)) {
  process.env.TAURI_SIGNING_PRIVATE_KEY = readFileSync(keyPath, 'utf8');
  process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD = '';
}
// 只打 .app——dmg 由下方 hdiutil 自产（create-dmg 的 AppleScript 流程在无头会话不可靠,
// 且失败时会顺手删掉已存在的 dmg,故完全绕开）
console.log('构建 Tauri（--bundles app）…');
execSync('npx tauri build --bundles app', { cwd: join(ROOT, 'apps', 'console'), stdio: 'inherit', env: process.env });

// 3) 收集产物
mkdirSync(OUT, { recursive: true });
const dmgName = `GHPaths_${version}_aarch64.dmg`;
let dmgSrc = join(ST, 'bundle', 'dmg', dmgName);
if (!existsSync(dmgSrc)) {
  // 兜底:hdiutil UDZO 直接打 dmg(无 AppleScript,无头会话可靠;无拖拽美化,功能等价)
  console.log('dmg 未产出——hdiutil 兜底生成');
  execSync(
    `hdiutil create -volname GHPaths -srcfolder ${JSON.stringify(join(ST, 'bundle', 'macos', 'GHPaths.app'))} -ov -format UDZO ${JSON.stringify(dmgSrc)}`,
    { stdio: 'inherit' },
  );
}
copyFileSync(dmgSrc, join(OUT, dmgName));

// updater 制品:自产（Tauri 的 createUpdaterArtifacts 在本机未产出——直接对 .app
// 打 tar.gz 并用 tauri signer 签名,即 updater 制品的定义）
const appDir = join(ST, 'bundle', 'macos', 'GHPaths.app');
if (!existsSync(appDir)) throw new Error(`未找到 ${appDir}`);
const tarSrc = join(ST, 'bundle', 'macos', 'GHPaths.app.tar.gz');
const sigSrc = tarSrc + '.sig';
console.log('生成 updater 制品（tar.gz + minisign 签名）…');
execSync(`tar -czf ${JSON.stringify(tarSrc)} -C ${JSON.stringify(join(ST, 'bundle', 'macos'))} GHPaths.app`);
const signEnv = { ...process.env };
delete signEnv.TAURI_SIGNING_PRIVATE_KEY; // 环境变量形式的私钥与 -f 路径互斥
execSync(
  `npx tauri signer sign -f ${JSON.stringify(keyPath)} --password "" ${JSON.stringify(tarSrc)}`,
  { cwd: join(ROOT, 'apps', 'console'), stdio: 'inherit', env: signEnv },
);
if (!existsSync(sigSrc)) throw new Error('签名文件未生成');
const tarName = `GHPaths_${version}_aarch64.app.tar.gz`;
copyFileSync(tarSrc, join(OUT, tarName));
const signature = readFileSync(sigSrc, 'utf8').trim();

// 4) latest.json（端点文件;url 指向 Releases 固定下载名——版本无关,更新只改 json）
const sha256 = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');
const latest = {
  version,
  notes: `GHPaths ${version}`,
  pub_date: new Date().toISOString(),
  platforms: {
    'darwin-aarch64': {
      signature,
      url: `https://github.com/GH-FRC/GHPaths/releases/download/v${version}/${tarName}`,
    },
  },
};
writeFileSync(join(OUT, 'latest.json'), JSON.stringify(latest, null, 2));
writeFileSync(join(OUT, 'SHA256SUMS.txt'), Object.fromEntries([[dmgName, sha256(join(OUT, dmgName))], [tarName, sha256(join(OUT, tarName))]]).map(([n, h]) => `${h}  ${n}`).join('\n') + '\n');

console.log(`\n发版产物 → dist/release/`);
for (const f of [dmgName, tarName, 'latest.json', 'SHA256SUMS.txt']) console.log(`  - ${f}`);
console.log(`\n发布步骤（GitHub 恢复后）:`);
console.log(`  1. tag v${version} 并推 Release,上传 dist/release/ 全部文件`);
console.log(`  2. latest.json 同时作为 latest 资产固定名上传（updater 端点直达）`);
console.log(`  3. Releases 页贴 docs/RELEASE.md 三渠道教程`);
