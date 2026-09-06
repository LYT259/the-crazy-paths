/**
 * field-model —— 舞台与路径的共享数据模型。
 * 画布渲染（Phase 2）、路径编辑器（Phase 3）、仿真（sim/fake-robot）共用。
 * 坐标系与 show-protocol 一致：+x 向右、+y 向观众、原点舞台中心、米/弧度。
 */

export interface StageConfig {
  /** 舞台宽（左右方向），米 */
  widthM: number;
  /** 舞台深（前后/观众方向），米 */
  depthM: number;
}

/** TODO(Phase 0)：用实际舞台测量尺寸替换 */
export const DEFAULT_STAGE: StageConfig = { widthM: 12, depthM: 8 };

export interface RobotFootprint {
  lengthM: number;
  widthM: number;
}

/** TODO(Phase 0)：用实际机器人底盘尺寸替换 */
export const DEFAULT_FOOTPRINT: RobotFootprint = { lengthM: 0.9, widthM: 0.8 };

/**
 * 地理围栏（报告 §六.4 安全体系）：舞台边界内缩机器人外接圆半径。
 * 取外接圆（½·√(长²+宽²)）而非轴对齐内缩——机器人朝向任意，轴对齐假设会把
 * 横行的机器人放出边界（审校 2026-08-18 修正）。robot 端可直接以此为硬边界。
 */
export function stageGeofence(stage: StageConfig, robot: RobotFootprint): StageConfig {
  const radiusM = Math.sqrt(robot.lengthM ** 2 + robot.widthM ** 2) / 2;
  return {
    widthM: stage.widthM - 2 * radiusM,
    depthM: stage.depthM - 2 * radiusM,
  };
}

/** 航点事件（§9.2 路径事件标记）:到达该航点时触发的动作——机构动画/停顿/段落 */
export type WaypointEvent =
  | { kind: 'turret'; angleRad: number }
  | { kind: 'pause'; durationS: number };

export interface Waypoint {
  xM: number;
  yM: number;
  headingRad: number;
  /** 到访时刻（演出时钟微秒）——多机时间对齐的锚点 */
  tShowUs: number;
  /** 到达事件（可选;§9.2"到这点做动作"） */
  event?: WaypointEvent;
}

export interface RobotShowPath {
  robot: number;
  waypoints: Waypoint[];
}

export interface Show {
  id: string;
  paths: RobotShowPath[];
  /** 演出总时长（微秒）= max(paths 末点时刻) */
  durationShowUs: number;
}

/**
 * 两机路径在全时间轴上的最小间距（米），碰撞预警用。
 * 时间采样 + 分段线性位姿求距离（路径规模小，直接算）。
 */
export function minSeparationM(a: RobotShowPath, b: RobotShowPath): number {
  if (a.waypoints.length === 0 || b.waypoints.length === 0) return Number.POSITIVE_INFINITY;
  const t0 = Math.min(a.waypoints[0]!.tShowUs, b.waypoints[0]!.tShowUs);
  const t1 = Math.max(
    a.waypoints[a.waypoints.length - 1]!.tShowUs,
    b.waypoints[b.waypoints.length - 1]!.tShowUs,
  );
  const STEP_US = 100_000; // 100ms 采样
  let min = Number.POSITIVE_INFINITY;
  for (let t = t0; t <= t1; t += STEP_US) {
    const pa = poseOnPathAt(a, t);
    const pb = poseOnPathAt(b, t);
    if (!pa || !pb) continue;
    min = Math.min(min, Math.hypot(pa.x - pb.x, pa.y - pb.y));
  }
  return min;
}

/**
 * 内置演示演出（sim/预览用，Phase 3 编辑器落地前的占位编排）：
 * 6 台机器人各沿一条正弦"扫场"车道行驶，时长 60s。
 * 无碰撞性：全队同相位同幅值（车道间为纯平移）→ 任意时刻相邻中心距恒等于车道间距；
 * 车道间距 ≥ 机器人倾斜投影宽（0.9·sinθmax + 0.8·cosθmax，θmax≈20.5° ≈ 1.064m），
 * 构建时用 minSeparationM 断言。峰值 |y| = 2.75+0.5 = 3.25 < 围栏 3.398。
 */
export const DEMO_SHOW_ID = 'demo-wave';

/** 全队安全最小间距（米）——演示演出的构建期断言阈值与编辑器/图表的碰撞预警共用 */
export const SAFETY_MIN_SEPARATION_M = 1.05;

/** 待命位纵列（舞台左侧、朝向 +x 即面向场地中心）：间距自适应舞台深度,
 *  9 台（0.85m）也站得下——仅静态待命位,不受路径安全间距约束。
 *  sim 出生位 / console 空白初始 Show / 编辑器新增机车道 共用此单一来源。 */
export function standbyFormation(teams: number[], stage: StageConfig = DEFAULT_STAGE): Array<{ robot: number; xM: number; yM: number; headingRad: number }> {
  const n = teams.length;
  const spacing = n > 1 ? Math.min(1.1, (stage.depthM - 1.2) / (n - 1)) : 1.1;
  const x = -stage.widthM / 2 + 1.8;
  return teams.map((robot, i) => ({
    robot,
    xM: x,
    yM: -((n - 1) / 2) * spacing + i * spacing,
    headingRad: 0,
  }));
}

/** 位姿快照的全对最小间距（米）——实时遥测与回放统计共用。
 *  positions: 机器人 → 世界坐标 {x, y};返回最小中心距,单机/空返回 ∞。 */
export function minSeparationFromPositions(
  positions: Map<number, { x: number; y: number }>,
): number {
  const teams = [...positions.keys()];
  if (teams.length < 2) return Number.POSITIVE_INFINITY;
  let min = Number.POSITIVE_INFINITY;
  for (let i = 0; i < teams.length; i++) {
    for (let j = i + 1; j < teams.length; j++) {
      const a = positions.get(teams[i]!)!;
      const b = positions.get(teams[j]!)!;
      min = Math.min(min, Math.hypot(a.x - b.x, a.y - b.y));
    }
  }
  return min;
}

export function createDemoShow(teams: number[]): Show {
  // 波浪演示硬编码 1.1m 车距——舞台深度 8m 内最多 7 条安全车道(1.05m 阈值),
  // 8~9 机时调用方须禁用入口(field-model 不擅自降间距破坏安全断言语义)
  if (teams.length > 7) {
    throw new Error(`演示编排支持最多 7 机（安全间距 1.05m）,当前 ${teams.length} 机`);
  }
  const durationS = 60;
  const laneSpacing = 1.1;
  const amplitude = 0.5;
  const cycles = 1; // 全程一个正弦周期：λ=8.4m，最大倾角 ≈20.5°
  const paths: RobotShowPath[] = teams.map((robot, i) => {
    const laneY = (-(teams.length - 1) / 2) * laneSpacing + i * laneSpacing;
    const waypoints: Waypoint[] = [];
    const steps = 24;
    for (let s = 0; s <= steps; s++) {
      const x = -4.2 + (8.4 * s) / steps;
      const wave = (u: number): number =>
        amplitude * Math.sin((2 * Math.PI * cycles * (u + 4.2)) / 8.4);
      const y = laneY + wave(x);
      // 航向取段方向；末航点取最后一段（避免结尾朝向突跳）
      const prevX = s === 0 ? x : -4.2 + (8.4 * (s - 1)) / steps;
      const prevY = s === 0 ? y : laneY + wave(prevX);
      const headingRad =
        s === 0
          ? Math.atan2(wave(x + 0.35) - wave(x), 0.35)
          : Math.atan2(y - prevY, x - prevX);
      waypoints.push({
        xM: x,
        yM: y,
        headingRad,
        tShowUs: Math.round((s / steps) * durationS * 1e6),
      });
    }
    return { robot, waypoints };
  });
  // 构建期自检：相邻车道最小间距必须 ≥ 底盘倾斜投影宽（1.064m，见头注释；1.05 留工程余量）
  for (let i = 1; i < paths.length; i++) {
    const sep = minSeparationM(paths[i - 1]!, paths[i]!);
    if (sep < SAFETY_MIN_SEPARATION_M) {
      throw new Error(`demo show 车道 ${i - 1}/${i} 最小间距 ${sep.toFixed(3)}m < 1.05m（碰撞）`);
    }
  }
  return { id: DEMO_SHOW_ID, paths, durationShowUs: durationS * 1e6 };
}

/** 路径上某演出时刻的位姿（分段线性插值；航向取段方向）。
 *  首个航点前 → 起点静止；末个航点后 → 末点静止。空路径返回 null。 */
export function poseOnPathAt(path: RobotShowPath, tShowUs: number): { x: number; y: number; heading: number } | null {
  const wps = path.waypoints;
  if (wps.length === 0) return null;
  if (wps.length === 1 || tShowUs <= wps[0]!.tShowUs) {
    const a = wps[0]!;
    return { x: a.xM, y: a.yM, heading: a.headingRad };
  }
  for (let i = 1; i < wps.length; i++) {
    const a = wps[i - 1]!;
    const b = wps[i]!;
    if (tShowUs < b.tShowUs) {
      const span = b.tShowUs - a.tShowUs;
      const f = span > 0 ? (tShowUs - a.tShowUs) / span : 1;
      return {
        x: a.xM + (b.xM - a.xM) * f,
        y: a.yM + (b.yM - a.yM) * f,
        heading: Math.atan2(b.yM - a.yM, b.xM - a.xM),
      };
    }
  }
  const last = wps[wps.length - 1]!;
  return { x: last.xM, y: last.yM, heading: last.headingRad };
}

/* ============================================================
 * FieldMap —— 场地地图（ADR-0008 §8.8）
 * 赛季场地随版本内置 + 用户导入;AprilTag 布局兼容 WPILib/PhotonVision
 * 官方 AprilTagFieldLayout JSON 格式（导入导出双向）;演出环境假设离线。
 * 坐标系与本包一致（原点场地中心,+x 右,+y 观众方,米）;
 * WPILib 布局原点在场地角——转换在 parse/export 两个边界完成。
 * ============================================================ */

/** AprilTag 位姿（世界坐标;quaternion 为 WPILib 布局的 X/Y/Z/W 四元数） */
export interface FieldTag {
  id: number;
  family?: string;
  /** 标签边长（米） */
  sizeM?: number;
  xM: number;
  yM: number;
  zM?: number;
  quat?: [number, number, number, number];
  /** 由四元数派生的偏航（弧度,标签面朝向;2D 渲染用,parse 时填） */
  yawRad?: number;
}

/** 像素↔世界标定点（底图像素坐标 → 世界米坐标;≥2 点即定仿射,
 *  AS 式角点标定的最小形式。空 = 整幅底图满铺场地矩形） */
export interface CalibrationPoint {
  px: number;
  py: number;
  xM: number;
  yM: number;
}

export interface FieldMapImage {
  /** 底图 URL（data: 或打包资产路径） */
  url: string;
  widthPx: number;
  heightPx: number;
  calibration?: CalibrationPoint[];
}

export interface FieldMap {
  id: string;
  name: string;
  /** 场地尺寸（米）——世界坐标范围 ±size/2 */
  sizeM: { widthM: number; depthM: number };
  image?: FieldMapImage;
  tags: FieldTag[];
  /** 围栏覆盖（缺省 = stageGeofence(sizeM, DEFAULT_FOOTPRINT)） */
  geofence?: StageConfig;
  /** 四周实体围栏（渲染标记:FRC 空场等——2D 画厚描边框;3D 围栏墙所有地图恒有,与此无关） */
  walls?: boolean;
}

/** 内置默认舞台模板（纯矢量,无底图无标签）——12×8m,见 DEFAULT_STAGE */
export const DEFAULT_FIELD_MAP: FieldMap = {
  id: 'default-stage',
  name: '默认舞台 12×8m',
  sizeM: { widthM: DEFAULT_STAGE.widthM, depthM: DEFAULT_STAGE.depthM },
  tags: [],
};

/** 四元数（X,Y,Z,W）→ 偏航角（弧度,ZYX 欧拉的 yaw;标签面朝向的水平投影）。
 *  yaw = atan2(2(xy+wz), 1−2(y²+z²))——旋转矩阵 R10/R00 之比（2026-08-21 单元检查纠错:
 *  旧式分子写反,纯 Z 轴 90° 旋转会误报 0） */
export function yawFromQuat(x: number, y: number, z: number, w: number): number {
  return Math.atan2(2 * (x * y + w * z), 1 - 2 * (y * y + z * z));
}

/**
 * 解析 WPILib AprilTagFieldLayout 官方 JSON（PhotonVision 同格式）为 FieldMap。
 * 布局原点在场地一角（+x 沿 length,+y 沿 width）→ 平移到中心原点。
 * 已有地图时可传 base 保留其底图/尺寸（只换标签）。
 */
export function parseAprilTagLayout(json: string, base?: FieldMap): FieldMap {
  const raw = JSON.parse(json) as {
    field?: { length?: number; width?: number };
    tags?: Array<{
      ID?: number;
      family?: string;
      size?: number;
      pose?: {
        translation?: { x?: number; y?: number; z?: number };
        rotation?: { quaternion?: { X?: number; Y?: number; Z?: number; W?: number } };
      };
    }>;
  };
  const fieldL = raw.field?.length ?? 0;
  const fieldW = raw.field?.width ?? 0;
  if (fieldL <= 0 || fieldW <= 0 || !Array.isArray(raw.tags)) {
    throw new Error('字段缺失：需要 field.length/field.width 与 tags 数组（WPILib AprilTagFieldLayout 格式）');
  }
  const tags: FieldTag[] = raw.tags.map((t) => {
    if (typeof t.ID !== 'number') throw new Error(`标签缺 ID：${JSON.stringify(t).slice(0, 60)}`);
    const q = t.pose?.rotation?.quaternion;
    const x = t.pose?.translation?.x ?? 0;
    const y = t.pose?.translation?.y ?? 0;
    const quat: [number, number, number, number] | undefined = q
      ? [q.X ?? 0, q.Y ?? 0, q.Z ?? 0, q.W ?? 1]
      : undefined;
    return {
      id: t.ID,
      family: t.family,
      sizeM: t.size,
      xM: x - fieldL / 2,
      yM: y - fieldW / 2,
      zM: t.pose?.translation?.z,
      quat,
      yawRad: quat ? yawFromQuat(quat[0], quat[1], quat[2], quat[3]) : undefined,
    };
  });
  if (tags.length === 0) throw new Error('tags 为空');
  return {
    id: base?.id ?? `apriltags-${tags.length}`,
    name: base?.name ?? `AprilTag 场地（${tags.length} 标签）`,
    sizeM: base?.sizeM ?? { widthM: fieldL, depthM: fieldW },
    image: base?.image,
    tags,
    geofence: base?.geofence,
  };
}

/** FieldMap.tags → WPILib AprilTagFieldLayout JSON（中心原点 → 场地角原点）。
 *  AprilTag 单一事实来源（ADR-0008）：演控端一份布局,导出给机器人侧 PhotonVision。 */
export function exportAprilTagLayout(map: FieldMap): string {
  const { widthM: L, depthM: W } = map.sizeM;
  const layout = {
    field: { length: L, width: W },
    tags: map.tags.map((t) => ({
      ID: t.id,
      ...(t.family ? { family: t.family } : {}),
      ...(t.sizeM ? { size: t.sizeM } : {}),
      pose: {
        translation: { x: t.xM + L / 2, y: t.yM + W / 2, z: t.zM ?? 0 },
        rotation: { quaternion: { X: t.quat?.[0] ?? 0, Y: t.quat?.[1] ?? 0, Z: t.quat?.[2] ?? 0, W: t.quat?.[3] ?? 1 } },
      },
    })),
  };
  return JSON.stringify(layout, null, 2);
}

/** 底图像素 → 世界坐标（有标定用标定仿射;无标定按满铺场地矩形）。
 *  标定 ≥2 点取两轴线性映射（轴对齐场地图的常规情形）;不足退满铺。 */
export function pixelToWorld(image: FieldMapImage, sizeM: { widthM: number; depthM: number }, px: number, py: number): { xM: number; yM: number } {
  const cal = image.calibration;
  if (cal && cal.length >= 2) {
    const [a, b] = [cal[0]!, cal[1]!];
    const fx = (b.px - a.px) / (b.xM - a.xM || 1);
    const fy = (b.py - a.py) / (b.yM - a.yM || 1);
    return { xM: a.xM + (px - a.px) / (fx || 1), yM: a.yM + (py - a.py) / (fy || 1) };
  }
  return {
    xM: (px / image.widthPx - 0.5) * sizeM.widthM,
    yM: (0.5 - py / image.heightPx) * sizeM.depthM,
  };
}

/** 校验 FieldMap（导入边界;返回错误文案,null = 通过） */
export function validateFieldMap(map: FieldMap): string | null {
  if (!map.id || !map.name) return 'id/name 不能为空';
  if (!(map.sizeM.widthM > 0.5 && map.sizeM.widthM < 100)) return `场地宽 ${map.sizeM.widthM}m 不在 0.5~100m 范围`;
  if (!(map.sizeM.depthM > 0.5 && map.sizeM.depthM < 100)) return `场地深 ${map.sizeM.depthM}m 不在 0.5~100m 范围`;
  const ids = new Set<number>();
  for (const t of map.tags) {
    if (ids.has(t.id)) return `标签 ID ${t.id} 重复`;
    ids.add(t.id);
    if (Math.abs(t.xM) > map.sizeM.widthM / 2 + 1 || Math.abs(t.yM) > map.sizeM.depthM / 2 + 1) {
      return `标签 ${t.id} 坐标 (${t.xM.toFixed(1)},${t.yM.toFixed(1)}) 超出场地 +1m 余量`;
    }
  }
  if (map.image && (!map.image.widthPx || !map.image.heightPx)) return '底图缺像素尺寸';
  return null;
}


/* ============================================================
 * 队形模板库（计划书 Phase 3 编辑器配套）——常用队形一键生成整场 Show。
 * 生成器纯数据、确定性;与 createDemoShow 同标准:构建期逐对断言
 * minSeparationM ≥ SAFETY_MIN_SEPARATION_M（违反即抛错,模板出厂即安全）。
 * 时间模型:60s,航点 13~25 个/机（与演示演出同量级,可继续编辑微调）。
 * ============================================================ */

export type FormationKind = 'wave' | 'line' | 'circle' | 'vee' | 'fan';

/** 队形元数据（UI 列表用;label 由 console i18n 目录翻译,此处只留 kind 与说明键） */
export const FORMATION_KINDS: FormationKind[] = ['wave', 'line', 'circle', 'vee', 'fan'];

/** 单机路径构建辅助:给定位姿锚点序列(等距时间),航向取段方向 */
function pathFromAnchors(robot: number, anchors: Array<{ x: number; y: number }>, durationS: number): RobotShowPath {
  const n = anchors.length;
  const waypoints: Waypoint[] = anchors.map((a, i) => ({
    xM: a.x,
    yM: a.y,
    headingRad: 0,
    tShowUs: Math.round((i / (n - 1)) * durationS * 1e6),
  }));
  for (let i = 0; i < n; i++) {
    const prev = anchors[i - 1] ?? anchors[i]!;
    const next = anchors[i + 1] ?? anchors[i]!;
    waypoints[i]!.headingRad = Math.atan2(next.y - prev.y, next.x - prev.x);
  }
  return { robot, waypoints };
}

/** 构建期安全断言（任一对 < 安全间距即抛——模板 bug 不出厂） */
function assertSafeShow(show: Show, kind: string): void {
  for (let i = 0; i < show.paths.length; i++) {
    for (let j = i + 1; j < show.paths.length; j++) {
      const sep = minSeparationM(show.paths[i]!, show.paths[j]!);
      if (sep < SAFETY_MIN_SEPARATION_M) {
        throw new Error(`队形模板 ${kind}: 机器人 ${show.paths[i]!.robot}/${show.paths[j]!.robot} 最小间距 ${sep.toFixed(3)}m < ${SAFETY_MIN_SEPARATION_M}m`);
      }
    }
  }
}

/** 横排齐步:平行直道并进（车道间距 1.2m ≥ 倾斜投影宽,恒定间距） */
function lineShow(teams: number[], durationS: number): Show {
  const lane = 1.2;
  const paths = teams.map((robot, i) => {
    const y = (-(teams.length - 1) / 2) * lane + i * lane;
    return pathFromAnchors(robot, [{ x: -4.5, y }, { x: 4.5, y }], durationS);
  });
  return { id: 'formation-line', paths, durationShowUs: durationS * 1e6 };
}

/** 环形巡游:半径 2.0m 圆周,等距分布逆时针巡游一圈（相邻弦距 2.0m） */
function circleShow(teams: number[], durationS: number): Show {
  const R = 2.0;
  const N = teams.length;
  const paths = teams.map((robot, i) => {
    const start = (i / N) * 2 * Math.PI;
    const anchors: Array<{ x: number; y: number }> = [];
    const steps = 12;
    for (let s = 0; s <= steps; s++) {
      const a = start + (s / steps) * 2 * Math.PI;
      anchors.push({ x: R * Math.cos(a), y: R * Math.sin(a) });
    }
    return pathFromAnchors(robot, anchors, durationS);
  });
  return { id: 'formation-circle', paths, durationShowUs: durationS * 1e6 };
}

/** V 字进发:楔形编队沿 +x 推进（垂直间隔 1.2m 恒定;腿角 30°） */
function veeShow(teams: number[], durationS: number): Show {
  const N = teams.length;
  const legSin = 0.5; // 30°
  const legCos = Math.sqrt(3) / 2;
  const perp = 1.2; // 相邻垂直间隔
  const offsets: Array<{ f: number; s: number }> = [{ f: 0, s: 0 }];
  for (let k = 1; k <= Math.floor(N / 2); k++) {
    offsets.push({ f: -k * perp * legCos, s: k * perp });
    if (offsets.length < N) offsets.push({ f: -k * perp * legCos, s: -k * perp });
  }
  const paths = teams.map((robot, i) => {
    const o = offsets[i]!;
    return pathFromAnchors(robot, [
      { x: -4 + o.f, y: o.s },
      { x: 4 + o.f, y: o.s },
    ], durationS);
  });
  return { id: 'formation-vee', paths, durationShowUs: durationS * 1e6 };
}

/** 扇形展开:等角弧列（半径 2.2,角距 32°）→ 沿各自射线径向外扩至半径 3.0。
 *  安全由构造保证:等角起点 + 纯径向同速运动 → 相邻间距 = 2r·sin(Δθ/2) 随 r 单调增,
 *  最小值在起点 = 2×2.2×sin16° ≈ 1.21m。（平列起点方案两种顺序映射均实测 <1.05:
 *  非交叉直线段的同步运动仍会在几何交点附近凹降;弧列起点的径向段无交点。） */
function fanShow(teams: number[], durationS: number): Show {
  const N = teams.length;
  const spread = (160 * Math.PI) / 180; // 总张角 160°（顶向 90°±80°,全场围栏内）
  const r1 = 2.2;
  const r2 = 3.0;
  const paths = teams.map((robot, i) => {
    const theta = Math.PI / 2 + ((i / (N - 1)) - 0.5) * spread;
    return pathFromAnchors(robot, [
      { x: r1 * Math.cos(theta), y: r1 * Math.sin(theta) },
      { x: r2 * Math.cos(theta), y: r2 * Math.sin(theta) },
    ], durationS);
  });
  return { id: 'formation-fan', paths, durationShowUs: durationS * 1e6 };
}

/** 按模板生成整场演出（60s;含构建期安全断言） */
export function createFormationShow(kind: FormationKind, teams: number[], durationS = 60): Show {
  let show: Show;
  switch (kind) {
    case 'wave': show = createDemoShow(teams); show.id = 'formation-wave'; break;
    case 'line': show = lineShow(teams, durationS); break;
    case 'circle': show = circleShow(teams, durationS); break;
    case 'vee': show = veeShow(teams, durationS); break;
    case 'fan': show = fanShow(teams, durationS); break;
  }
  assertSafeShow(show, kind);
  return show;
}

/* ============================================================
 * 路径平滑（usePathEditor"Phase 3 后续"项兑现）——Catmull-Rom 样条加密。
 * 语义:航点仍是时间锚点与控制顶点;加密 = 在相邻锚点间按弧长比例插值出新航点,
 * 时间锚点按弧长分段配（锚点时刻不变——多机对齐不破坏）;首末锚点保持原位原时。
 * 用途:直线折角 → 平滑曲线;加密后碰撞检查采样更密 = 更严的安全验证。
 * ============================================================ */

/**
 * Catmull-Rom 样条在参数 t∈[0,1] 的点（P1→P2 段,P0/P3 为邻接控制点;端点复制）
 */
function catmullRom(p0: Waypoint, p1: Waypoint, p2: Waypoint, p3: Waypoint, t: number): { x: number; y: number } {
  const t2 = t * t;
  const t3 = t2 * t;
  const f = (a: number, b: number, c: number, d: number): number =>
    0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  return {
    x: f(p0.xM, p1.xM, p2.xM, p3.xM),
    y: f(p0.yM, p1.yM, p2.yM, p3.yM),
  };
}

/**
 * 平滑加密一条路径:每段插入 n 个中间点（n 由曲率自适应:段两端方向变化越大插越密）。
 * 时间锚点:锚点时刻原样保留;段内新点按累积弧长比例线性分配段时长。
 * 航向:取样条切线方向（与 poseOnPathAt 段方向语义一致）。
 */
export function smoothPath(path: RobotShowPath, maxInsertPerSeg = 6): RobotShowPath {
  const wps = path.waypoints;
  if (wps.length < 3) return path; // 两点一线无折角可平
  const out: Waypoint[] = [];
  for (let i = 1; i < wps.length; i++) {
    const p0 = wps[i - 2] ?? wps[i - 1]!;
    const p1 = wps[i - 1]!;
    const p2 = wps[i]!;
    const p3 = wps[i + 1] ?? wps[i]!;
    // 曲率自适应:入出方向夹角越大插点越多(0°→0 点,90°→满密)
    const inAng = Math.atan2(p2.yM - p1.yM, p2.xM - p1.xM);
    const outAng = Math.atan2(p3.yM - p2.yM, p3.xM - p2.xM);
    let dAng = Math.abs(outAng - inAng);
    if (dAng > Math.PI) dAng = 2 * Math.PI - dAng;
    const n = Math.round((dAng / (Math.PI / 2)) * maxInsertPerSeg);
    out.push(p1); // 锚点原样(位置/时刻不动)
    if (n === 0) continue;
    // 生成段内样条点 + 弧长
    const pts: Array<{ x: number; y: number; s: number }> = [];
    let s = 0;
    for (let k = 1; k <= n; k++) {
      const pt = catmullRom(p0, p1, p2, p3, k / (n + 1));
      const prev = pts[pts.length - 1];
      s += prev ? Math.hypot(pt.x - prev.x, pt.y - prev.y) : Math.hypot(pt.x - p1.xM, pt.y - p1.yM);
      pts.push({ ...pt, s });
    }
    const segSpanUs = p2.tShowUs - p1.tShowUs;
    for (const pt of pts) {
      const frac = pt.s / (s || 1);
      const tShowUs = Math.round(p1.tShowUs + segSpanUs * frac);
      // 航向:与前后样条点的方向（k=1 用 p1,k=n 用 p2 补）
      const prevPt = pts[pts.indexOf(pt) - 1] ?? { x: p1.xM, y: p1.yM };
      const nextPt = pts[pts.indexOf(pt) + 1] ?? { x: p2.xM, y: p2.yM };
      out.push({
        xM: pt.x,
        yM: pt.y,
        headingRad: Math.atan2(nextPt.y - prevPt.y, nextPt.x - prevPt.x),
        tShowUs,
      });
    }
  }
  out.push(wps[wps.length - 1]!); // 末锚点
  return { ...path, waypoints: out };
}

/* ============================================================
 * 静态障碍（§9.3 Choreo 甄别:舞台布景 = 静态障碍,并入碰撞检测）。
 * 障碍 = 世界坐标轴对齐矩形(AABB);与机器人足迹圆做碰撞。
 * ============================================================ */

export interface StageObstacle {
  id: string;
  /** 中心坐标（米,世界系） */
  xM: number;
  yM: number;
  /** 宽深（米） */
  widthM: number;
  depthM: number;
  label?: string;
}

/** 点到 AABB 的最近距离（内部为 0） */
export function distToObstacle(o: StageObstacle, xM: number, yM: number): number {
  const dx = Math.max(Math.abs(xM - o.xM) - o.widthM / 2, 0);
  const dy = Math.max(Math.abs(yM - o.yM) - o.depthM / 2, 0);
  return Math.hypot(dx, dy);
}

/** 路径对障碍的最近距离（采样式,与 minSeparationM 同风格;∞ = 不碰） */
export function minObstacleClearanceM(path: RobotShowPath, obstacle: StageObstacle): number {
  let min = Number.POSITIVE_INFINITY;
  for (let i = 0; i < path.waypoints.length; i++) {
    const w0 = path.waypoints[i]!;
    const w1 = path.waypoints[i + 1] ?? w0;
    const segLen = Math.hypot(w1.xM - w0.xM, w1.yM - w0.yM) || 1;
    const steps = Math.max(1, Math.ceil(segLen / 0.1)); // 10cm 采样
    for (let s = 0; s <= steps; s++) {
      const f = s / steps;
      const x = w0.xM + (w1.xM - w0.xM) * f;
      const y = w0.yM + (w1.yM - w0.yM) * f;
      min = Math.min(min, distToObstacle(obstacle, x, y));
    }
  }
  return min;
}

/* ============================================================
 * OBB-SAT 有向包围盒碰撞（§10.9 规格:保险杠矩形 + SAT 分离轴,
 * 优于中心距模型——斜行机器人真实投影宽 > 轴对齐假设）。
 * ============================================================ */

/** OBB（中心 + 半宽 + 半长 + 朝向弧度） */
export interface OBB {
  cx: number;
  cy: number;
  halfW: number; // 侧向半宽
  halfL: number; // 纵向半长
  angleRad: number;
}

/** 两 OBB 的 SAT 相交测试（true = 碰撞） */
export function obbIntersects(a: OBB, b: OBB): boolean {
  const axes = [
    [Math.cos(a.angleRad), Math.sin(a.angleRad)],
    [-Math.sin(a.angleRad), Math.cos(a.angleRad)],
    [Math.cos(b.angleRad), Math.sin(b.angleRad)],
    [-Math.sin(b.angleRad), Math.cos(b.angleRad)],
  ];
  const corners = (o: OBB): Array<[number, number]> => [
    [o.cx + o.halfL * Math.cos(o.angleRad) - o.halfW * Math.sin(o.angleRad),
     o.cy + o.halfL * Math.sin(o.angleRad) + o.halfW * Math.cos(o.angleRad)],
    [o.cx - o.halfL * Math.cos(o.angleRad) - o.halfW * Math.sin(o.angleRad),
     o.cy - o.halfL * Math.sin(o.angleRad) + o.halfW * Math.cos(o.angleRad)],
    [o.cx + o.halfL * Math.cos(o.angleRad) + o.halfW * Math.sin(o.angleRad),
     o.cy + o.halfL * Math.sin(o.angleRad) - o.halfW * Math.cos(o.angleRad)],
    [o.cx - o.halfL * Math.cos(o.angleRad) + o.halfW * Math.sin(o.angleRad),
     o.cy - o.halfL * Math.sin(o.angleRad) - o.halfW * Math.cos(o.angleRad)],
  ];
  const ca = corners(a);
  const cb = corners(b);
  for (const axis of axes) {
    const ax = axis[0]!;
    const ay = axis[1]!;
    let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
    for (const [x, y] of ca) {
      const p = x * ax + y * ay;
      minA = Math.min(minA, p); maxA = Math.max(maxA, p);
    }
    for (const [x, y] of cb) {
      const p = x * ax + y * ay;
      minB = Math.min(minB, p); maxB = Math.max(maxB, p);
    }
    if (maxA < minB || maxB < minA) return false; // 分离轴存在 → 不碰
  }
  return true;
}

/** 位姿 → OBB（默认足迹 0.9×0.8m） */
export function poseToOBB(xM: number, yM: number, headingRad: number, len = 0.9, wid = 0.8): OBB {
  return { cx: xM, cy: yM, halfL: len / 2, halfW: wid / 2, angleRad: headingRad };
}

/**
 * 两路径的全时段 OBB-SAT 采样碰撞检测（§10.9 规格:0.02~0.05s 采样——取 0.04s = 25Hz）。
 * 返回 true = 存在碰撞时刻。O(n²) 采样点对——路径规模小（≤200 点/机）可接受。
 */
export function obbPathsCollide(a: RobotShowPath, b: RobotShowPath, sampleIntervalS = 0.04): boolean {
  const t0 = Math.max(a.waypoints[0]?.tShowUs ?? 0, b.waypoints[0]?.tShowUs ?? 0);
  const t1 = Math.max(
    a.waypoints[a.waypoints.length - 1]?.tShowUs ?? 0,
    b.waypoints[b.waypoints.length - 1]?.tShowUs ?? 0,
  );
  const stepUs = sampleIntervalS * 1e6;
  for (let t = t0; t <= t1; t += stepUs) {
    const pa = poseOnPathAt(a, t);
    const pb = poseOnPathAt(b, t);
    if (!pa || !pb) continue;
    if (obbIntersects(poseToOBB(pa.x, pa.y, pa.heading), poseToOBB(pb.x, pb.y, pb.heading))) return true;
  }
  return false;
}

/* ============================================================
 * 地图标注层（§10.3-8:道具位/演员活动区/安全区/幕口——编辑器可画,监控可显隐）。
 * ============================================================ */

export type AnnotationKind = 'prop' | 'actor-zone' | 'safe-zone' | 'curtain';

export interface FieldAnnotation {
  id: string;
  kind: AnnotationKind;
  xM: number;
  yM: number;
  widthM: number;
  depthM: number;
  label?: string;
}

export const ANNOTATION_STYLES: Record<AnnotationKind, { stroke: string; fill: string; dash: string }> = {
  prop: { stroke: '#ffa657', fill: 'rgba(255,166,87,0.08)', dash: '' },
  'actor-zone': { stroke: '#d2a8ff', fill: 'rgba(210,168,255,0.08)', dash: '0.15 0.08' },
  'safe-zone': { stroke: '#7ee787', fill: 'rgba(126,231,135,0.08)', dash: '' },
  curtain: { stroke: '#8ab4ff', fill: 'rgba(138,180,255,0.08)', dash: '0.3 0.1' },
};

/* ============================================================
 * 机器人档案（§10.3-7:每台一份——渲染/碰撞/约束按真机参数执行）。
 * sim 阶段统一默认;真机阶段 UI 填写。
 * ============================================================ */

export interface RobotProfile {
  robot: number;
  name: string;
  /** 机器人色（渲染标识;0~5 默认六色板） */
  color: string;
  chassis: 'omni' | 'diff' | 'swerve';
  maxSpeedMps: number;
  maxAccelMps2: number;
  footprint: RobotFootprint;
  /** 3D 模型引用（.glb 路径;null = 占位盒） */
  modelUrl: string | null;
}

/** 默认档案（sim 统一参数;真机阶段替换） */
export function defaultRobotProfile(robot: number): RobotProfile {
  return {
    robot,
    name: `R${robot % 100}`,
    color: ['#ff7b72', '#ffa657', '#f2cc60', '#7ee787', '#79c0ff', '#d2a8ff'][(robot - 9001) % 6] ?? '#79c0ff',
    chassis: 'diff',
    maxSpeedMps: 1.5,
    maxAccelMps2: 1.0,
    footprint: { lengthM: 0.9, widthM: 0.8 },
    modelUrl: null,
  };
}

// §10.24 演出工程文件四要素（实现在 showFile.ts,经此统一出口）
export * from './showFile.ts';
