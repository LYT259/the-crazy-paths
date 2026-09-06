/** 更新通道单元检查（2026-09-06 边界复查补）:preview→beta 迁移 / 非法值兜底 / 事件订阅 / 配额满 / 存储损坏 */
// 垫片必须先于模块加载就位——updateChannel 在模块加载期做一次性迁移。

let pass = 0, fail = 0;
const ok = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`); }
};

// —— localStorage 垫片（可控投障:setItemThrow / getItemThrow）——
const KEY = 'ghpaths.update.channel';
const store = new Map();
const storage = {
  getItem: (k) => { if (storage.getItemThrow) throw new Error('quota'); return store.has(k) ? store.get(k) : null; },
  setItem: (k, v) => { if (storage.setItemThrow) throw new Error('quota'); store.set(k, String(v)); },
  removeItem: (k) => { store.delete(k); },
  getItemThrow: false,
  setItemThrow: false,
};
globalThis.localStorage = storage;

// —— window 垫片（模块用 window.dispatchEvent/addEventListener）——
const listeners = new Map();
globalThis.window = {
  dispatchEvent: (e) => {
    for (const cb of listeners.get(e.type) ?? []) cb(e);
    return true;
  },
  addEventListener: (t, cb) => { listeners.set(t, [...(listeners.get(t) ?? []), cb]); },
  removeEventListener: (t, cb) => { listeners.set(t, (listeners.get(t) ?? []).filter((f) => f !== cb)); },
};

// ① 预置旧版 preview 值再加载模块——迁移应在加载期完成并落盘
store.set(KEY, 'preview');
const { getUpdateChannel, setUpdateChannel, subscribe } = await import('../src/updateChannel.ts');
ok('旧值 preview 加载期迁移为 beta', getUpdateChannel() === 'beta' && store.get(KEY) === 'beta',
  `got=${getUpdateChannel()} stored=${store.get(KEY)}`);

// ② 非法存量值兜底 stable（损坏/手改/未知未来值都不得逃出联合类型）
store.set(KEY, 'nightly');
ok('非法存量值兜底 stable', getUpdateChannel() === 'stable');
store.delete(KEY);
ok('无存量值默认 stable', getUpdateChannel() === 'stable');

// ③ 写入持久化 + 订阅方收到变更事件
let notified = null;
const unsub = subscribe(() => { notified = getUpdateChannel(); });
setUpdateChannel('beta');
ok('setUpdateChannel 持久化 + 事件通知', store.get(KEY) === 'beta' && notified === 'beta',
  `stored=${store.get(KEY)} notified=${notified}`);
unsub();
setUpdateChannel('stable');
ok('退订后不再收事件', notified === 'beta' && store.get(KEY) === 'stable');

// ④ 配额满:setItem 失败但事件照发（订阅方重读存储,UI 与真值保持一致不悬空）
storage.setItemThrow = true;
let firedOnQuota = null;
const unsub2 = subscribe(() => { firedOnQuota = true; });
setUpdateChannel('beta');
ok('配额满:静默不崩 + 事件照发 + 值不虚写', firedOnQuota === true && store.get(KEY) === 'stable' && getUpdateChannel() === 'stable');
unsub2();
storage.setItemThrow = false;

// ⑤ 存储读路径损坏:getter 兜底 stable,不抛出
storage.getItemThrow = true;
ok('localStorage 读失败兜底 stable', getUpdateChannel() === 'stable');
storage.getItemThrow = false;

console.log(`\n结果: ${pass} 通过 / ${fail} 失败`);
process.exit(fail > 0 ? 1 : 0);
