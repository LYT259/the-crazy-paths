/**
 * showFile —— 演出工程文件四要素（§10.24 v1.26/ADR-0024）。
 *
 * 四要素 = ①每机路线 ②音频 ③视频 ④验证路线——**内容必备,结构不拘**:
 *  - Show 本体即①(既有);②③为引用槽位(文件路径/偏移/卡点表,Phase 4 才做播放——
 *    自本版起格式预留,空引用合法;旧版本读新文件忽略未知键,无损前向兼容);
 *  - ④验证路线 = 每机贴舞台边缘低速绕行一圈的巡边路径(默认自动生成,可手动编辑);
 *    属使能路径——受干测试锁与首使能阶梯管辖,全部通过才允许开演(Preflight 门禁)。
 * 加载校验:四要素缺项 → 警告清单(列入 Preflight)。
 */
import type { RobotShowPath, Show, StageConfig } from './index.ts';
import { standbyFormation } from './index.ts';

/** 巡边贴边安全余量（米,围栏内侧） */
export const PERIMETER_MARGIN_M = 0.3;
/** 巡边速度上限（m/s,§10.24"安全低速"） */
export const PERIMETER_MAX_SPEED_MPS = 0.5;

/** 音频轨槽位（Phase 4 实装;现在只做引用与卡点表存储） */
export interface AudioTrack {
  /** 引用(文件名/相对路径;null = 未配置——空引用合法) */
  ref: string | null;
  /** 起始偏移（秒,相对演出时钟 0） */
  offsetS: number;
  /** 卡点表:音频时刻(秒) → 事件标记,与 §9.2 事件标记系统同总线 */
  cues: Array<{ atS: number; label: string }>;
}

/** 视频轨槽位（回放参考轨;Phase 4 实装） */
export interface VideoTrack {
  ref: string | null;
  /** 帧率(参考轨对齐用) */
  fps: number;
}

/** 四要素齐备的演出工程文件（bundle 载体在 App 层:type 'ghpaths-show-bundle' v2） */
export interface ShowFileElements {
  show: Show;
  audio: AudioTrack;
  video: VideoTrack;
  /** 验证巡线路径(每机一条;robot 字段即机号) */
  perimeterPaths: RobotShowPath[];
}

/** 空槽位（新建工程默认;旧文件升级补此值） */
export function emptyAudioTrack(): AudioTrack {
  return { ref: null, offsetS: 0, cues: [] };
}

export function emptyVideoTrack(): VideoTrack {
  return { ref: null, fps: 30 };
}

/**
 * 默认验证巡线（每机贴边绕行一圈）:自待命位出发 → 沿围栏内侧(贴边余量 0.3m)
 * 顺时针绕行一圈 → 回到起点旁——全部机共用同一圈但起点错开(同速同圈,间距恒定)。
 * 速度受 PERIMETER_MAX_SPEED_MPS 约束(时间戳按限速反推)。
 */
export function defaultPerimeterPaths(teams: number[], stage: StageConfig): RobotShowPath[] {
  const inX = stage.widthM / 2 - PERIMETER_MARGIN_M;
  const inY = stage.depthM / 2 - PERIMETER_MARGIN_M;
  // 圈:四角矩形(顺时针,从左上角起)——周长与分段时长
  const corners: Array<[number, number]> = [
    [-inX, -inY], [inX, -inY], [inX, inY], [-inX, inY], [-inX, -inY],
  ];
  const starts = standbyFormation(teams, stage);
  return teams.map((robot, idx) => {
    const s = starts[idx]!;
    // 起点错开:每机沿圈偏移 idx × (周长/队数),全队同速走同一圈,彼此间距恒定
    const segLens: number[] = [];
    let perimeter = 0;
    for (let i = 1; i < corners.length; i++) {
      const l = Math.hypot(corners[i]![0] - corners[i - 1]![0], corners[i]![1] - corners[i - 1]![1]);
      segLens.push(l);
      perimeter += l;
    }
    const offset = (idx / teams.length) * perimeter;
    // 展开圈为等距采样点(0.25m 粒度),再按限速打时间戳
    const pts: Array<[number, number]> = [];
    let acc = 0;
    for (let i = 1; i < corners.length; i++) {
      const [x0, y0] = corners[i - 1]!;
      const [x1, y1] = corners[i]!;
      const l = segLens[i - 1]!;
      const steps = Math.max(1, Math.round(l / 0.25));
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        pts.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
      }
      acc += l;
    }
    pts.push([corners[0]![0], corners[0]![1]]);
    // 环形偏移 + 首尾接送段(待命位 → 圈上起点;圈终点 → 待命位)
    const circ = pts.length;
    const startIdx = Math.round((offset / perimeter) * circ) % circ;
    const ordered = [...pts.slice(startIdx), ...pts.slice(0, startIdx)];
    const loop: Array<[number, number]> = [[s.xM, s.yM], ...ordered, [s.xM, s.yM]];
    // 时间戳:逐段距离/限速累加;heading 取运动方向(圈上段)或 0(接送段首尾朝 +x)
    let tUs = 0;
    const out: RobotShowPath = {
      robot,
      waypoints: loop.map(([x, y], i) => {
        if (i > 0) {
          const [px, py] = loop[i - 1]!;
          const d = Math.hypot(x - px, y - py);
          tUs += (d / PERIMETER_MAX_SPEED_MPS) * 1e6;
        }
        const [nx, ny] = loop[Math.min(i + 1, loop.length - 1)]!;
        const heading = (nx !== x || ny !== y) ? Math.atan2(ny - y, nx - x) : 0;
        return { xM: x, yM: y, headingRad: heading, tShowUs: Math.round(tUs) };
      }),
    };
    return out;
  });
}

/** 修补旧 bundle 为四要素齐备(缺槽位补默认;验证路线缺省自动生成) */
export function upgradeToFourElements(
  show: Show,
  teams: number[],
  stage: StageConfig,
  partial?: Partial<ShowFileElements>,
): ShowFileElements {
  return {
    show,
    audio: partial?.audio ?? emptyAudioTrack(),
    video: partial?.video ?? emptyVideoTrack(),
    perimeterPaths: partial?.perimeterPaths ?? defaultPerimeterPaths(teams, stage),
  };
}

/**
 * 四要素校验:返回缺项/问题清单(空数组 = 齐备)。
 * Preflight 与加载链路共用——警告不阻断编辑,只门禁开演。
 */
export function validateFourElements(file: ShowFileElements, teams: number[]): string[] {
  const issues: string[] = [];
  if (!file.show || file.show.paths.length === 0) issues.push('每机路线缺失(工程无任何路径)');
  else {
    const missing = teams.filter((t) => !file.show.paths.some((p) => p.robot === t));
    if (missing.length > 0) issues.push(`路线缺机:${missing.join(', ')}`);
  }
  if (!file.audio) issues.push('音频槽位缺失');
  else if (file.audio.ref && file.audio.cues.length === 0) {
    // 引用了音频但没有卡点——提示级,不算缺项
  }
  if (!file.video) issues.push('视频槽位缺失');
  if (!file.perimeterPaths || file.perimeterPaths.length === 0) issues.push('验证路线缺失(巡边路径未配置)');
  else {
    const missing = teams.filter((t) => !file.perimeterPaths.some((p) => p.robot === t));
    if (missing.length > 0) issues.push(`巡边路线缺机:${missing.join(', ')}`);
  }
  return issues;
}
