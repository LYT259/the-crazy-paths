/**
 * regression —— 本地一键回归（stable 升级门槛的全套,2026-08-23 曾以九项矩阵人工执行）。
 *
 * 覆盖：全仓 typecheck → console build → 四组单元检查（i18n 键位/fieldmap/glb/队形）
 *      → robot gradle test+compile（可用 --no-robot 跳过,需 JAVA_HOME/gradle 环境）
 *      → 五套 GUI 冒烟（自动起 dev+sim+ds 三进程,跑完清理;--no-gui 跳过）。
 * 用法：npm run regression [-- --no-gui|--no-robot|--quick]
 * 退出码非零 = 有失败;输出逐项 ✓/✗ 与尾部摘要。
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const CONSOLE = join(ROOT, '..', 'apps', 'console');
const args = process.argv.slice(2);
const quick = args.includes('--quick');
const skipGui = quick || args.includes('--no-gui');
const skipRobot = quick || args.includes('--no-robot');

const results = [];
let failed = false;

function run(name, fn) {
  process.stdout.write(`\n== ${name} ==\n`);
  const t0 = Date.now();
  try {
    const ok = fn();
    results.push([ok ? '✓' : '✗', name, ((Date.now() - t0) / 1000).toFixed(1) + 's']);
    if (!ok) failed = true;
  } catch (e) {
    console.log(String(e).slice(0, 400));
    results.push(['✗', name, ((Date.now() - t0) / 1000).toFixed(1) + 's']);
    failed = true;
  }
}

/** 同步跑 shell 命令;打印尾部;返回是否成功 */
function sh(name, cmd, { cwd = ROOT, tail = 6 } = {}) {
  process.stdout.write(`$ ${cmd}\n`);
  const r = spawnSync(cmd, { shell: true, cwd, encoding: 'utf8', env: process.env });
  const out = (r.stdout + r.stderr).trimEnd().split('\n');
  console.log(out.slice(-tail).join('\n'));
  return r.status === 0;
}

// ---- 1. 全仓 typecheck ----
run('typecheck（全仓）', () => sh('typecheck', 'npm run typecheck', { tail: 2 }));

// ---- 2. console 生产构建 ----
run('console build', () => sh('build', 'npm run build', { tail: 2 }));

// ---- 3. 单元检查（esbuild bundle + node）----
const unitChecks = ['i18n-check', 'fieldmap-check', 'glb-check', 'formation-check', 'updatechannel-check'];
for (const c of unitChecks) {
  run(`单元 ${c}`, () => {
    if (!sh(`${c} bundle`, `npx esbuild scripts/${c}.mjs --bundle --format=esm --platform=node --outfile=scripts/.${c}.bundle.mjs --log-level=error`, { cwd: CONSOLE, tail: 1 })) return false;
    return sh(`${c} run`, `node scripts/.${c}.bundle.mjs`, { cwd: CONSOLE, tail: 2 });
  });
}

// ---- 4. robot gradle（可选）----
if (!skipRobot) {
  run('robot gradle test+compile', () => {
    const env = { ...process.env };
    if (!env.JAVA_HOME && existsSync(`${env.HOME}/jdks/zulu17.68.203-ca-jdk17.0.20.1-macosx_aarch64/Contents/Home`)) {
      env.JAVA_HOME = `${env.HOME}/jdks/zulu17.68.203-ca-jdk17.0.20.1-macosx_aarch64/Contents/Home`;
    }
    if (!env.JAVA_HOME) {
      console.log('（跳过:无 JAVA_HOME）');
      return true; // 环境缺 JDK 视为跳过而非失败
    }
    const r = spawnSync('./gradlew test compileJava --no-daemon --console=plain', {
      shell: true, cwd: join(ROOT, '..', 'robot', 'ghpaths-robot'), encoding: 'utf8', env,
    });
    console.log((r.stdout + r.stderr).trimEnd().split('\n').slice(-3).join('\n'));
    return r.status === 0;
  });
}

// ---- 5. GUI 冒烟（自动起停三进程）----
if (!skipGui) {
  const procs = [];
  const waitHttp = (url, ms) => {
    const deadline = Date.now() + ms;
    while (Date.now() < deadline) {
      try {
        const r = spawnSync(`curl -s -o /dev/null -w '%{http_code}' --max-time 2 ${url}`, { shell: true, encoding: 'utf8' });
        if (r.stdout.trim() === '200') return true;
      } catch { /* retry */ }
      spawnSync('sleep 1', { shell: true });
    }
    return false;
  };
  run('GUI 冒烟（dev+sim+ds）', () => {
    for (const script of ['dev', 'sim', 'ds']) {
      procs.push(spawn('npm', ['run', script], { cwd: ROOT, shell: true, stdio: 'ignore', detached: false }));
    }
    if (!waitHttp('http://localhost:5173/', 30_000)) {
      console.log('dev 服务器 30s 未就绪');
      return false;
    }
    // 预热: vite 首次编译由首个请求触发——先打满 3 次 200 再跑首烟,消首烟冷启动超时(2026-08-28 欠账)
    waitHttp('http://localhost:5173/', 15_000);
    waitHttp('http://localhost:5173/', 15_000);
    spawnSync('sleep 6', { shell: true }); // sim/ds 端口就绪余量
    let allOk = true;
    for (const s of ['i18n-gui-smoke', 'fieldmap-smoke', 'editor-undo-smoke', 'formation-smoke', 'editor-preview-smoke', 'rehearse-smoke', 'heading-smoke', 'time-drag-smoke', 'preflight-smoke', 'firstrun-smoke', 'sim-realism-smoke', 'showbundle-smoke', 'batch1-smoke', 'batch2-smoke', 'batch3-smoke', 'v14-smoke', 'v16-smoke', 'v17-smoke', 'export-replay-roundtrip', 'drytest-smoke', 'ladder-smoke', 'diag-smoke', 'fourelements-smoke', 'robots-custom-smoke']) {
      const r = spawnSync(`node scripts/${s}.mjs`, { shell: true, cwd: CONSOLE, encoding: 'utf8' });
      const out = (r.stdout + r.stderr).trimEnd().split('\n');
      const summary = out.find((l) => /结果:/.test(l)) ?? out.slice(-1)[0] ?? '(无输出)';
      console.log(`  ${r.status === 0 ? '✓' : '✗'} ${s}: ${summary}`);
      if (r.status !== 0) { allOk = false; console.log(out.slice(-8).join('\n')); }
    }
    return allOk;
  });
  // 无论成败都清掉三进程
  for (const p of procs) {
    try { p.kill('SIGTERM'); } catch { /* 已退出 */ }
  }
  spawnSync(`pkill -f 'node src/main.ts' || true`, { shell: true });
}

// ---- 摘要 ----
console.log('\n========== 回归摘要 ==========');
for (const [mark, name, t] of results) console.log(`${mark} ${name}（${t}）`);
console.log(failed ? `\n✗ 回归失败（${results.filter((r) => r[0] === '✗').length} 项）` : '\n✓ 全部通过');
process.exit(failed ? 1 : 0);
