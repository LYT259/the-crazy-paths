/**
 * 语言注册表（§8.7 语言设置；ADR-0008 机制 + ADR-0028 扩展口径）。
 *
 * 新增一门语言 = 放一个 `strings-xx.ts`（`Strings` 类型强制全量键）+ 在这里加一行 +
 * `preferences-strings.ts` 补一份分组文案。其余（检测链、下拉顺序、RTL 方向）自动跟随。
 *
 * **列表显示口径（用户指令 2026-09-24）**：排序键 = 英文名（`englishName`，固定不随界面语言变），
 * 显示 = 该语言自称（`endonym`）。于是中文用户看到「简体中文/繁體中文」在最前，
 * 西语用户找 «Español»、法语用户找 «Français»，且**切语言时列表顺序不变**（肌肉记忆不失效）。
 * 「跟随系统」不是语言，由 `Preferences` 钉在最上方，不参与排序。
 */

export type Lang =
  | 'zh-CN' | 'zh-TW' | 'zh-HK' | 'en-US'
  | 'es-MX' | 'fr-CA' | 'tr-TR' | 'pt-BR' | 'he-IL' | 'ja-JP';

/** 持久化的偏好；'auto' = 跟随系统（默认） */
export type LangPref = Lang | 'auto';

export interface LangInfo {
  code: Lang;
  /** 排序键：英文名，恒定不随界面语言变 */
  englishName: string;
  /** 列表里显示的本语言写法（自称） */
  endonym: string;
  /** 界面书写方向；he-IL 为 RTL（画布与场地几何不镜像，见 styles.css 的 [dir] 约定） */
  dir: 'ltr' | 'rtl';
  /** 主语言标签（BCP-47 的 language 子标签），检测链第二级用 */
  base: string;
}

/** 按 `englishName` A→Z 排列——新增语言插到对应字母位即可，顺序即界面列表顺序 */
export const LANGUAGES: readonly LangInfo[] = [
  { code: 'zh-CN', englishName: 'Chinese (Simplified)', endonym: '简体中文', dir: 'ltr', base: 'zh' },
  // 繁体两制（§8.7 v1.32 规划 / v1.33 落地）：台湾走 cn→tw 字形 + 台地词表，
  // 香港走 cn→hk 字形 + 共享词表；**澳门不单开 locale，检测链就近并入 zh-HK**。
  // 英文名排序键下两项相邻，且 Hong Kong 按字母序在 Taiwan 前。
  { code: 'zh-HK', englishName: 'Chinese (Traditional, Hong Kong)', endonym: '繁體中文（香港）', dir: 'ltr', base: 'zh' },
  { code: 'zh-TW', englishName: 'Chinese (Traditional, Taiwan)', endonym: '繁體中文（台灣）', dir: 'ltr', base: 'zh' },
  { code: 'en-US', englishName: 'English', endonym: 'English', dir: 'ltr', base: 'en' },
  { code: 'fr-CA', englishName: 'French (Canada)', endonym: 'Français (Canada)', dir: 'ltr', base: 'fr' },
  { code: 'he-IL', englishName: 'Hebrew', endonym: 'עברית', dir: 'rtl', base: 'he' },
  { code: 'ja-JP', englishName: 'Japanese', endonym: '日本語', dir: 'ltr', base: 'ja' },
  { code: 'pt-BR', englishName: 'Portuguese (Brazil)', endonym: 'Português (Brasil)', dir: 'ltr', base: 'pt' },
  { code: 'es-MX', englishName: 'Spanish (Latin America)', endonym: 'Español (América Latina)', dir: 'ltr', base: 'es' },
  { code: 'tr-TR', englishName: 'Turkish', endonym: 'Türkçe', dir: 'ltr', base: 'tr' },
];

export const LANG_CODES: readonly Lang[] = LANGUAGES.map((l) => l.code);

const BY_CODE = new Map<string, LangInfo>(LANGUAGES.map((l) => [l.code, l]));

/** 大小写无关的精确码/主语言索引（navigator 可能给 'es-mx'、'zh_Hant_TW'） */
const LOWER_CODES = new Map<string, Lang>(LANGUAGES.map((l) => [l.code.toLowerCase(), l.code]));
const LOWER_BASES = new Map<string, Lang>(LANGUAGES.map((l) => [l.base.toLowerCase(), l.code]));

export function langInfo(code: Lang): LangInfo {
  return BY_CODE.get(code) ?? BY_CODE.get('en-US')!;
}

export function isLang(v: unknown): v is Lang {
  return typeof v === 'string' && LOWER_CODES.has(v.toLowerCase().replace(/_/g, '-'));
}

/** 归一化：下划线转连字符、去首尾空白、丢空串 */
function norm(tag: string): string {
  return (tag ?? '').trim().replace(/_/g, '-').toLowerCase();
}

/**
 * 检测链（§8.7 工程注记）：**精确 region/脚本匹配 → 主语言匹配 → en-US 兜底**。
 * 例：`es-AR`/`es-419` 落 es-MX 包，`fr-FR` 落 fr-CA 包，`pt-PT` 落 pt-BR 包。
 * 中文特例：`zh-TW`/`zh-Hant`（无地区）→ zh-TW；`zh-HK`/**`zh-MO`（澳门并入港，不单开 locale）**→ zh-HK；
 * 其余 `zh*` → zh-CN。
 */
export function detectLang(prefs: readonly string[]): Lang {
  const list = prefs.map(norm).filter(Boolean);
  for (const t of list) {
    const exact = LOWER_CODES.get(t);
    if (exact) return exact;
    // 中文：地区优先于脚本判定（zh-Hant-HK 属港，不属台）；澳门并入港；裸 zh / zh-Hans → 简体
    if (/^zh(-|$)/.test(t)) {
      if (/(^|-)(hk|mo)(-|$)/.test(t)) return 'zh-HK';
      if (/(^|-)(tw|hant|hanthk|hantmo)(-|$)/.test(t)) return 'zh-TW';
      return 'zh-CN';
    }
  }
  for (const t of list) {
    const base = t.split('-')[0]!;
    if (base === 'zh') return 'zh-CN';
    const hit = LOWER_BASES.get(base);
    if (hit) return hit;
  }
  return 'en-US';
}
