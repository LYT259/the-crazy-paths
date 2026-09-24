/**
 * traditional —— 繁体两制派生（§8.7 / ADR-0008 起步策略的分区版，v1.33 落地）。
 *
 * 台、港两份繁体都是**运行时从 zh-CN 派生**，不需要手写语言包：字形各走自己的标准
 * （`cn→tw` 台湾《國字標準字體》/ `cn→hk` 香港《常用字字形表》），词彙靠下面两层词表管控。
 * 澳门不单开 locale——检测链把 `zh-MO` 归到 zh-HK 包（`langs.ts`），有澳门独有需求就加进
 * `GLOSSARY_HK`。为什么不再用中间形 `to:'t'`：实测它两头标准都不合（啓動按港、舞臺按台），
 * 且 opencc-js 自己的 README 也不推荐拿 `t` 做显示 locale；同理**不用 `twp`/`hkp` 词汇字典**
 * （前者整片改写不可全信，后者官方注明词典尚小）。
 */
import * as OpenCC from 'opencc-js';
import type { Strings } from './ui-strings';

/**
 * 繁体派生词表（§8.7 / ADR-0008 起步策略的分区版，v1.33）。
 *
 * 两层：**共享层**=台港书面一致的定稿（转换器只给字形、不给词，实测 `cn→tw` 与 `cn→hk`
 * 对 默认/导出/在线/文件 都输出 默認/導出/在線/文件，这类"大陆式繁体词"必须显式覆写）；
 * **分区层**=只在该地成立的写法（台 影片/音訊/搜尋，港沿用 視頻/音頻/搜索 故表为空）。
 * 键=简体原文，值=定稿写法；沿用既有机制——术语先经字形转换再在转换结果上覆写，
 * 保证转换不会把定稿字形冲掉。**不用 `twp`/`hkp` 词汇字典**（前者整片改写不可全信，
 * 后者官方注明词典尚小）。
 */
const GLOSSARY_SHARED: Record<string, string> = {
  // 产品名保持字形稳定（cn→tw 会给出「演控臺」，两地统一取与简体同形的「演控台」）
  演控台: '演控台',
  // 「线上空处」的"线上"指路径线段上,非"online"——改写避免歧义
  线上空处: '路徑上空白處',
  默认: '預設',
  导出: '匯出',
  导入: '匯入',
  在线: '線上',
  文件: '檔案',
  搜索: '搜尋',
};

/** 台湾分区覆写 */
const GLOSSARY_TW: Record<string, string> = {
  视频: '影片',
  音频: '音訊',
  界面: '介面',
  信息: '資訊',
  软件: '軟體',
};

/** 香港分区覆写（暂空=港式书面与共享层一致）；澳门需求也加在这里（zh-MO 归 zh-HK 包） */
const GLOSSARY_HK: Record<string, string> = {};

/** 区域字形转换器：各自走 BCP-47 对应标准，不再用中间形 `t`（两头标准都不合，见 §8.7 v1.32 实测） */
const s2tw = OpenCC.Converter({ from: 'cn', to: 'tw' });
const s2hk = OpenCC.Converter({ from: 'cn', to: 'hk' });

/** 生成一个"某地繁体"转换器：长键先替换，避免短词抢先命中造成残字 */
function makeTraditional(conv: (text: string) => string, region: Record<string, string>) {
  const pairs = Object.entries({ ...GLOSSARY_SHARED, ...region })
    .map(([k, v]) => ({ key: conv(k), val: v }))
    .sort((a, b) => b.key.length - a.key.length);
  const cache = new Map<string, string>();
  const one = (text: string): string => {
    let out = cache.get(text);
    if (out === undefined) {
      out = conv(text);
      for (const { key, val } of pairs) {
        if (key && out.includes(key)) out = out.split(key).join(val);
      }
      cache.set(text, out);
    }
    return out;
  };
  /** 目录级派生：字符串转译;函数包装为"调用后转译结果"（函数体里的简体模板一并转换） */
  return (pack: Strings): Strings => {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(pack) as Array<keyof Strings>) {
      const v = pack[key] as unknown;
      if (typeof v === 'function') {
        out[key] = (...args: unknown[]) => one((v as (...a: unknown[]) => string)(...args));
      } else {
        out[key] = one(v as string);
      }
    }
    return out as Strings;
  };
}

export const deriveZhTW = makeTraditional(s2tw, GLOSSARY_TW);
export const deriveZhHK = makeTraditional(s2hk, GLOSSARY_HK);
