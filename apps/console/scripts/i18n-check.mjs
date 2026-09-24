// i18n 目录自检（回归门槛单元检查之一）——
//  1) 键位齐平：每个人写语言包必须与 zh-CN 源包（ui-strings.ts）键集完全相同；
//  2) 函数形状：同键的函数入参个数一致（模板文案不能改签名）；
//  3) 未翻译残留：渲染值与 zh-CN 同字面且含汉字 → 判失败（纯 ASCII 术语如 Enable/YOLO/2D/⌘Z
//     天然允许同值；确需保留的汉字术语写进 ALLOW_CJK_SAME 并注明理由）；
//  4) 注册表口径：语言码唯一、自称非空、方向标注正确、列表已按英文名 A→Z 排好；
//  5) 检测链：精确 region → 主语言 → en-US 兜底（抽样断言，防回退成"只认 zh/en"）。
// 术语口径见 docs/i18n-glossary.md。运行：node scripts/i18n-check.mjs（regression 先 esbuild 打包再跑）
import { S } from '../src/ui-strings.ts';
import { EN } from '../src/strings-en.ts';
import { ES } from '../src/strings-es.ts';
import { FR } from '../src/strings-fr.ts';
import { TR } from '../src/strings-tr.ts';
import { PT } from '../src/strings-pt.ts';
import { HE } from '../src/strings-he.ts';
import { JA } from '../src/strings-ja.ts';
import { LANGUAGES, detectLang } from '../src/langs.ts';
import { deriveZhTW, deriveZhHK } from '../src/traditional.ts';
import * as OpenCC from 'opencc-js';

/** 手写包（zh-TW 由 OpenCC 运行时派生，不在此列） */
const HAND_PACKS = {
  'en-US': EN, 'es-MX': ES, 'fr-CA': FR, 'tr-TR': TR, 'pt-BR': PT, 'he-IL': HE, 'ja-JP': JA,
};

/** 允许与 zh-CN 同值的汉字条目（按语言登记，需写理由；空表=不放行任何同值汉字） */
const ALLOW_CJK_SAME = {};

const HAN = /[㐀-䶿一-鿿豈-﫿]/;

let failures = 0;
const fail = (msg) => { failures++; console.log('  ✗ ' + msg); };

const zhKeys = Object.keys(S).sort();
/** 取样入参：按函数声明的形参个数喂够（数值/字符串混给，模板里的 toFixed 等才不会炸） */
const POOL = [3, 7, 1.5, 'P2', 'demo.field'];
const sampleArgs = (n) => Array.from({ length: n }, (_, i) => POOL[i % POOL.length]);
const rendered = (v) => {
  if (typeof v === 'string') return v;
  if (typeof v === 'function') {
    try { return String(v(...sampleArgs(v.length))); } catch { return null; }
  }
  return null;
};

for (const [code, pack] of Object.entries(HAND_PACKS)) {
  const missing = zhKeys.filter((k) => !(k in pack));
  const extra = Object.keys(pack).filter((k) => !(k in S));
  if (missing.length) fail(`${code} 缺键 ${missing.length}：${missing.slice(0, 8).join(', ')}${missing.length > 8 ? ' …' : ''}`);
  if (extra.length) fail(`${code} 多键 ${extra.length}：${extra.slice(0, 8).join(', ')}`);

  let shapeBad = 0;
  const residue = [];
  const allow = ALLOW_CJK_SAME[code] ?? [];
  for (const k of zhKeys) {
    if (!(k in pack) || !(k in S)) continue;
    const a = S[k], b = pack[k];
    const aFn = typeof a === 'function', bFn = typeof b === 'function';
    if (aFn !== bFn || (aFn && bFn && a.length !== b.length)) {
      shapeBad++;
      if (shapeBad <= 3) fail(`${code} ${k} 函数形状不一致（应 ${aFn ? a.length : 'string'} 参，实得 ${bFn ? b.length : 'string'}）`);
    }
    const av = rendered(a), bv = rendered(b);
    if (av !== null && av !== '' && av === bv && HAN.test(av) && !allow.includes(av)) residue.push(`${k}="${av.slice(0, 22)}"`);
  }
  if (residue.length) fail(`${code} 未翻译残留 ${residue.length} 处：${residue.slice(0, 6).join(' ')}${residue.length > 6 ? ' …' : ''}`);
  const clean = !missing.length && !extra.length && !residue.length && !shapeBad;
  console.log(`  · ${code}: ${Object.keys(pack).length} 键（zh-CN ${zhKeys.length}）${clean ? 'OK' : '见上'}`);
}

// ---- 注册表口径（§8.7 / ADR-0028：英文名排序键 + 自称显示 + 方向标注） ----
const codes = LANGUAGES.map((l) => l.code);
if (new Set(codes).size !== codes.length) fail(`langs.ts 语言码重复：${codes.join(',')}`);
for (const l of LANGUAGES) {
  if (!l.englishName) fail(`langs.ts ${l.code} 缺英文名（排序键）`);
  if (!l.endonym) fail(`langs.ts ${l.code} 缺自称显示名`);
  if (l.dir !== 'ltr' && l.dir !== 'rtl') fail(`langs.ts ${l.code} dir 必须是 ltr/rtl`);
  if (l.code.startsWith('zh') && !HAN.test(l.endonym)) fail(`langs.ts ${l.code} 自称应为汉字写法（当前 "${l.endonym}"）`);
  // 汉字自称只允许 zh*/ja（日本語本身就是汉字+假名），其余语言自称不得混入汉字
  if (!/^(zh|ja)/.test(l.code) && HAN.test(l.endonym)) fail(`langs.ts ${l.code} 自称混入汉字（当前 "${l.endonym}"）`);
}
const byEnglish = [...LANGUAGES].sort((a, b) => a.englishName.localeCompare(b.englishName, 'en'));
if (byEnglish.map((l) => l.code).join(',') !== codes.join(',')) {
  fail(`langs.ts 语言表未按英文名 A→Z：实际 ${codes.join(' > ')}，应为 ${byEnglish.map((l) => l.code).join(' > ')}`);
}
if (!LANGUAGES.some((l) => l.dir === 'rtl')) fail('langs.ts 没有任何 RTL 语言（he-IL 应为 rtl）');

// ---- 检测链抽样（精确 region → 主语言 → en-US 兜底） ----
const DETECT = [
  [['es-AR'], 'es-MX'], [['es-MX'], 'es-MX'], [['fr'], 'fr-CA'], [['fr-FR'], 'fr-CA'],
  [['pt-PT'], 'pt-BR'], [['tr-TR'], 'tr-TR'], [['he'], 'he-IL'], [['ja-JP'], 'ja-JP'],
  [['zh-TW'], 'zh-TW'], [['zh-Hant'], 'zh-TW'], [['zh-HK'], 'zh-HK'], [['zh-Hant-HK'], 'zh-HK'],
  [['zh-MO'], 'zh-HK'], [['zh-Hant-MO'], 'zh-HK'], [['zh-CN'], 'zh-CN'], [['zh-Hans-CN'], 'zh-CN'], [['zh'], 'zh-CN'],
  [['nl-NL', 'en-GB'], 'en-US'], [['de'], 'en-US'], [[], 'en-US'],
];
for (const [prefs, want] of DETECT) {
  const got = detectLang(prefs);
  if (got !== want) fail(`检测链 ${JSON.stringify(prefs)} → ${got}，应为 ${want}`);
}

// ---- 繁体两制（§8.7 v1.32 规划 / v1.33 落地）：两地各走自己的字形标准 + 共享词表 ----
const TW = deriveZhTW(S);
const HK = deriveZhHK(S);
const txt = (pack, key) => String(pack[key]);
const SHARED_WORDS = ['預設', '匯出', '檔案', '線上', '搜尋'];   // 台港一致的书面定稿
const MAINLAND_TRAD = ['默認', '導出', '在線'];                 // 只走字形转换会得到的大陆式繁体
for (const [code, pack] of [['zh-TW', TW], ['zh-HK', HK]]) {
  if (!txt(pack, 'appName').includes('GHPaths')) fail(`${code} 派生异常：品牌名丢失`);
  for (const w of SHARED_WORDS) {
    const hit = Object.keys(S).some((k) => txt(pack, k).includes(w));
    if (!hit) fail(`${code} 共享词表未生效：整包找不到「${w}」`);
  }
  for (const w of MAINLAND_TRAD) {
    const leaked = Object.keys(S).filter((k) => txt(pack, k).includes(w));
    if (leaked.length) fail(`${code} 大陆式繁体词残留：${w} @ ${leaked.slice(0, 3).join(',')}`);
  }
}
// 两地必须真的不同（防止有人日后又合并成一份、或退回中间形 to:'t'）
const DIFF_PINNED = [
  ['wsVideo', '影片', '視頻'],       // 词：台「影片」/ 港「視頻」
  ['startShow', '啟動', '啓動'],     // 字：台《國字標準字體》/ 港《常用字字形表》
  ['fieldNameDefaultStage', '舞臺', '舞台'],
];
for (const [key, wantTW, wantHK] of DIFF_PINNED) {
  const a = txt(TW, key), b = txt(HK, key);
  if (!a.includes(wantTW)) fail(`zh-TW ${key} 应含「${wantTW}」，实得 "${a}"`);
  if (!b.includes(wantHK)) fail(`zh-HK ${key} 应含「${wantHK}」，实得 "${b}"`);
  if (a === b) fail(`zh-TW 与 zh-HK 在 ${key} 上输出相同——两制派生被合并了`);
}
const diverged = Object.keys(S).filter((k) => txt(TW, k) !== txt(HK, k)).length;
if (diverged < 15) fail(`zh-TW 与 zh-HK 仅 ${diverged} 键不同（预期 ≥15：字形 + 词彙两层差异）`);
if (!LANGUAGES.some((l) => l.code === 'zh-HK')) fail('langs.ts 缺 zh-HK（繁体两制）');

// ---- 繁体派生（OpenCC 可用性回归） ----
const s2tw = OpenCC.Converter({ from: 'cn', to: 't' });
if (!/場|臺|檢/.test(s2tw(S.wsProjectHint + S.wsChecks))) fail(`zh-TW OpenCC 派生异常：${s2tw(S.wsChecks)}`);

console.log(`\n结果: ${failures === 0 ? 'PASS' : `FAIL（${failures} 项）`}（手写包 ${Object.keys(HAND_PACKS).length} + 派生 zh-TW/zh-HK 两制；注册表 ${LANGUAGES.length} 语言）`);
process.exit(failures === 0 ? 0 : 1);
