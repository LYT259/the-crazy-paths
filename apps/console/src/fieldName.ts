import type { Strings } from './ui-strings';

/**
 * 内置场地的展示名本地化（§8.7 / ADR-0028）。
 *
 * 场地名分两类：**用户导入的场地名是数据**，任何界面语言下都原样显示；
 * 而随版本打包的内置场地名是产品文案，英文/西语/希伯来用户不该看到「默认舞台」。
 * 这里按 `FieldMap.id` 做显示层映射——**只改显示，不改数据**：存盘、配置包、
 * 诊断包里仍是 `map.name` 原文（见 App.tsx 的导出路径）。
 *
 * 赛季内置场（`fields/builtin-fields.ts`，由 pack-season-fields 生成）的名字以
 * 官方英文赛季名为主，个别带中文括注（如「Andymark 场」）——那是生成器产物，
 * 要本地化得改生成器口径，暂不在显示层硬翻（记在工程日志的已知缺口）。
 */
const LOCALIZED_BY_ID: Record<string, keyof Strings> = {
  'default-stage': 'fieldNameDefaultStage',
  'builtin-frc-empty': 'fieldNameFrcEmpty',
};

/** 取界面语言下的场地显示名；无映射（用户场地/赛季场）时回退到数据里的原名 */
export function fieldDisplayName(S: Strings, map: { id?: string; name: string }): string {
  const key = map.id ? LOCALIZED_BY_ID[map.id] : undefined;
  if (!key) return map.name;
  const value = S[key];
  return typeof value === 'string' ? value : map.name;
}
