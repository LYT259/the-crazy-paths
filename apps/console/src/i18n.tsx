/**
 * i18n —— 演控台的多语言机制（ADR-0008 骨架；§8.7 扩展路线与排序口径见 ADR-0028）。
 *
 *  - 语言清单/排序/方向 = `langs.ts` 注册表（新增语言在那里加一行 + 放一个 strings-xx.ts）；
 *  - zh-CN：ui-strings.ts 的 S（单一来源）；
 *  - en-US / es-MX / fr-CA / tr-TR / pt-BR / he-IL / ja-JP：手写包（键位与未翻译残留由
 *    scripts/i18n-check.mjs 把门，术语口径见 docs/i18n-glossary.md）；
 *  - zh-TW / zh-HK：OpenCC 从 zh-CN 运行时派生，各地走自己的字形标准（cn→tw / cn→hk）+ 两层词表
 *    （台港共享定稿 + 分区覆写）；**澳门不单开 locale，检测链并入 zh-HK**（派生逻辑见 traditional.ts，§8.7 v1.32/v1.33）
 *  - 默认跟随系统（检测链：精确 region/脚本 → 主语言 → en-US 兜底）；手动覆盖存 localStorage
 *    （打包后迁 Tauri store——ADR-0008）；数据与 topic/日志字段不翻译；
 *  - RTL：he-IL 时 <html dir="rtl">,界面镜像由 CSS 逻辑属性承担,画布/场地几何永不镜像。
 *
 * 不用 react-i18next：本应用文案是带类型的函数式目录（S 里的 (n)=>`...`）,
 * 自带 Provider/钩子即可保留全量类型检查,依赖更少（ADR 允许"或同级"方案）。
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { S, type Strings } from './ui-strings';
import { EN } from './strings-en';
import { ES } from './strings-es';
import { FR } from './strings-fr';
import { TR } from './strings-tr';
import { PT } from './strings-pt';
import { HE } from './strings-he';
import { JA } from './strings-ja';
import { detectLang, isLang, langInfo, type Lang, type LangPref } from './langs';
import { deriveZhTW, deriveZhHK } from './traditional';
import { persistedSet } from './appStorage';

export type { Lang, LangPref };
export { LANGUAGES, detectLang, isLang, langInfo } from './langs';

const STORAGE_KEY = 'ghpaths.lang';

const PACKS: Record<Lang, Strings> = {
  'zh-CN': S,
  'zh-TW': deriveZhTW(S),
  'zh-HK': deriveZhHK(S),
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
