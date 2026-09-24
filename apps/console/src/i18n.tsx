/**
 * i18n —— 演控台的多语言机制（ADR-0008 骨架；§8.7 扩展路线与排序口径见 ADR-0028）。
 *
 *  - 语言清单/排序/方向 = `langs.ts` 注册表（新增语言在那里加一行 + 放一个 strings-xx.ts）；
 *  - zh-CN：ui-strings.ts 的 S（单一来源）；
 *  - en-US / es-MX / fr-CA / tr-TR / pt-BR / he-IL / ja-JP：手写包（键位与未翻译残留由
 *    scripts/i18n-check.mjs 把门，术语口径见 docs/i18n-glossary.md）；
 *  - zh-TW：OpenCC 从 zh-CN 运行时派生（s2t 字形级转换——港台通用繁体,不做台湾特有词汇替换）+ 术语表人工校对；
 *  - 默认跟随系统（检测链：精确 region/脚本 → 主语言 → en-US 兜底）；手动覆盖存 localStorage
 *    （打包后迁 Tauri store——ADR-0008）；数据与 topic/日志字段不翻译；
 *  - RTL：he-IL 时 <html dir="rtl">,界面镜像由 CSS 逻辑属性承担,画布/场地几何永不镜像。
 *
 * 不用 react-i18next：本应用文案是带类型的函数式目录（S 里的 (n)=>`...`）,
 * 自带 Provider/钩子即可保留全量类型检查,依赖更少（ADR 允许"或同级"方案）。
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import * as OpenCC from 'opencc-js';
import { S, type Strings } from './ui-strings';
import { EN } from './strings-en';
import { ES } from './strings-es';
import { FR } from './strings-fr';
import { TR } from './strings-tr';
import { PT } from './strings-pt';
import { HE } from './strings-he';
import { JA } from './strings-ja';
import { detectLang, isLang, langInfo, type Lang, type LangPref } from './langs';
import { persistedSet } from './appStorage';

export type { Lang, LangPref };
export { LANGUAGES, detectLang, isLang, langInfo } from './langs';

const STORAGE_KEY = 'ghpaths.lang';

/**
 * 机器人术语表（简体原文 → 繁体定稿）。OpenCC 词典对工程口语的取舍不一定合
 * 本项目语境,人工校对项写在这里;键匹配的是 zh-CN 原文（转换前替换）。
 */
const GLOSSARY_ZH_TW: Record<string, string> = {
  // 产品名保持字形稳定（臺/台 均为正体,取与简体同形）
  演控台: '演控台',
  // 「线上空处」的"线上"指路径线段上,非"online"——繁体改写避免歧义
  线上空处: '路徑上空白處',
  // ---- 港台通用形（s2t 基底上的两地分歧点统一;键为 s2t 转换后的字形）----
  // 啓→啟（台湾标准,香港亦通行）
  啓動: '啟動',
  // 裏→裡（两地日常均用"裡"）
  裏: '裡',
};

// 港台通用:只做简→繁字形转换（s2t）,不采用 twp 的台湾特有词汇（記憶體/軟體等）——
// 两地用户都能读;项目术语由下方术语表统一。
const s2tw = OpenCC.Converter({ from: 'cn', to: 't' });

/** 术语表键先经 s2tw 转换,再在转换结果上替换——保证术语穿越转换保持定稿字形 */
const GLOSSARY_CONV: Array<[string, string]> = Object.entries(GLOSSARY_ZH_TW).map(
  ([k, v]) => [s2tw(k), v],
);

const convCache = new Map<string, string>();
function toTrad(text: string): string {
  let out = convCache.get(text);
  if (out === undefined) {
    out = s2tw(text);
    for (const [k, v] of GLOSSARY_CONV) {
      if (out.includes(k)) out = out.split(k).join(v);
    }
    convCache.set(text, out);
  }
  return out;
}

/** 目录级派生：字符串转译;函数包装为"调用后转译结果"（函数体里的简体模板一并转换） */
function deriveZhTW(pack: Strings): Strings {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(pack) as Array<keyof Strings>) {
    const v = pack[key] as unknown;
    if (typeof v === 'function') {
      out[key] = (...args: unknown[]) => toTrad((v as (...a: unknown[]) => string)(...args));
    } else {
      out[key] = toTrad(v as string);
    }
  }
  return out as Strings;
}

const PACKS: Record<Lang, Strings> = {
  'zh-CN': S,
  'zh-TW': deriveZhTW(S),
  'en-US': EN,
  'es-MX': ES,
  'fr-CA': FR,
  'tr-TR': TR,
  'pt-BR': PT,
  'he-IL': HE,
  'ja-JP': JA,
};

/** 跟随系统：检测链在 langs.ts（精确 region/脚本 → 主语言 → en-US 兜底） */
function systemLang(): Lang {
  const prefs = typeof navigator !== 'undefined' ? navigator.languages ?? [navigator.language] : [];
  return detectLang(prefs.filter(Boolean) as string[]);
}

function readStoredPref(): LangPref {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return v === 'auto' || isLang(v) ? v : 'auto';
  } catch {
    return 'auto'; // localStorage 不可用（隐私模式等）——退跟随系统,不持久化
  }
}

/**
 * 类组件（ErrorBoundary）读取当前语言包的非响应式出口——
 * 语言切换时类组件不重渲（错误页属罕见路径,可接受;注释见 ADR-0008 骨架范围）。
 */
let liveStrings: Strings = PACKS['zh-CN'];
export function getCurrentStrings(): Strings {
  return liveStrings;
}

interface I18nCtx {
  lang: Lang;
  pref: LangPref;
  setPref: (p: LangPref) => void;
  S: Strings;
}

const Ctx = createContext<I18nCtx | null>(null);

export function I18nProvider({ children }: { children: ReactNode }): JSX.Element {
  const [pref, setPrefState] = useState<LangPref>(readStoredPref);
  const lang: Lang = pref === 'auto' ? systemLang() : pref;
  const pack = PACKS[lang];

  const setPref = (p: LangPref): void => {
    setPrefState(p);
    persistedSet(STORAGE_KEY, p);
  };

  useEffect(() => {
    liveStrings = pack;
    document.documentElement.lang = lang;
    // RTL 语言（he-IL）由 dir 属性驱动 CSS 逻辑属性镜像;画布侧显式锁 ltr,见 styles.css
    document.documentElement.dir = langInfo(lang).dir;
  }, [pack, lang]);

  return <Ctx.Provider value={{ lang, pref, setPref, S: pack }}>{children}</Ctx.Provider>;
}

export function useI18n(): I18nCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useI18n 必须在 I18nProvider 内使用');
  return ctx;
}
