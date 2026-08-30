/**
 * Stage3D —— 3D 全场监控视图（ADR-0006 优先级二;Phase 3 模型管线第一步）。
 *
 * 几何体占位（ADR-0006：低模起步,Phase 3 后接 .glb 模型管线与 CAD→Blender 流程）：
 *  - 场地 = FieldMap 驱动（ADR-0008 §8.8）:尺寸/底图纹理/AprilTag 立柱标记
 *  - 机器人 = 盒子 + 车头方向楔形标记,按各自机器人色着色
 *  - 轨迹尾巴 = 每机最近 3s 的线段（透明渐隐）
 *
 * 坐标系：field-model 世界坐标（+x 右/+y 向观众/原点场地中心）→ three.js
 * x→x、y→z。底图纹理满铺场地矩形（角点标定的亚米级偏移在 3D 监控视角不可见,
 * 精确标定属 2D 画布职责）。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls as ThreeOrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as THREE from 'three';
import { DEFAULT_FIELD_MAP, stageGeofence, DEFAULT_FOOTPRINT, type FieldMap } from '@ghpaths/field-model';
import type { MechComponentPose, RobotId } from '@ghpaths/show-protocol';

export interface Robot3DData {
  robot: RobotId;
  xM: number;
  yM: number;
  headingRad: number;
  trail: Array<{ x: number; y: number }>;
}

const ROBOT_COLORS = ['#ff7b72', '#ffa657', '#f2cc60', '#7ee787', '#79c0ff', '#d2a8ff'] as const;
const ROBOT_COLORS_LIGHT = ['#c9372c', '#a05e14', '#8f7500', '#1c7a33', '#1059b8', '#6b3fc4'] as const;

/**
 * .glb 模型管线（ADR-0006 Phase 3）：占位模型 public/models/robot-placeholder.glb
 * （scripts/gen-robot-glb.mjs 生成）;真机 CAD→Blender 产物按同名替换即可。
 * 材质命名约定：RobotBody = 运行时按机器人色着色的锚点。加载失败回退几何盒。
 */
const MODEL_URL = '/models/robot-placeholder.glb';
let modelPromise: Promise<THREE.Group> | null = null;
function loadRobotModel(): Promise<THREE.Group> {
  if (!modelPromise) {
    modelPromise = new Promise((resolve, reject) => {
      new GLTFLoader().load(MODEL_URL, (gltf) => resolve(gltf.scene), undefined, reject);
    });
    modelPromise.catch(() => { modelPromise = null; }); // 失败可重试
  }
  return modelPromise;
}

/**
 * FRC SDS Swerve MK5 式底盘占位模型（§10.12 v1.12 用户指令）。
 * 结构:框架(底盘梁) + 4 个 swerve 模块(各含转向圆柱+驱动轮) + 上层板 + 无颜色。
 * 用户导入 CAD .glb 后整体替换;此为几何占位,形状正确但无色彩。
 */
function RobotBox({ data, index, comps, color }: {
  data: Robot3DData;
  index: number;
  comps?: MechComponentPose[] | null;
  /** 机器人区分色（§3d:默认模型要一眼认出是机器人——上层板按机色着色,远看不再灰团） */
  color?: string;
}): JSX.Element {
  const rotY = -data.headingRad;

  // 炮塔组件(componentPoses)
  const turret = comps?.find((c) => c.name === 'turret');
  const turretNode = turret ? (
    <group position={[turret.xM, turret.zM, -turret.yM]} rotation={[0, yawFromQuatY(turret), 0]}>
      <mesh position={[0, 0.12, 0]}>
        <cylinderGeometry args={[0.06, 0.08, 0.20, 8]} />
        <meshStandardMaterial color="#888888" />
      </mesh>
      <mesh position={[0.14, 0.18, 0]} rotation={[0, 0, -Math.PI / 2]}>
        <cylinderGeometry args={[0.03, 0.03, 0.28, 8]} />
        <meshStandardMaterial color="#999999" />
      </mesh>
    </group>
  ) : null;

  const L = 0.9;  // 底盘长
  const W = 0.8;  // 底盘宽
  const fw = W / 2;
  const fl = L / 2;
  const wheelR = 0.055;

  return (
    <group position={[data.xM, 0, data.yM]} rotation={[0, rotY, 0]}>
      {/* 上层板（薄板,略小于底盘——暴露框架结构;按机器人区分色着色） */}
      <mesh position={[0, 0.12, 0]} castShadow>
        <boxGeometry args={[L * 0.85, 0.02, W * 0.85]} />
        <meshStandardMaterial color={color ?? '#7a7a7a'} roughness={0.5} metalness={0.3} />
      </mesh>
      {/* 保险杠色带（上层板四周薄沿——远距离可辨识的"机器人轮廓"） */}
      <mesh position={[0, 0.105, 0]}>
        <boxGeometry args={[L * 0.98, 0.045, W * 0.98]} />
        <meshStandardMaterial color={color ?? '#7a7a7a'} roughness={0.6} />
      </mesh>
      {/* 底盘框架梁（4 根纵梁 + 2 根横梁,暴露式结构） */}
      {[fw * 0.7, -fw * 0.7].map((y, i) => (
        <mesh key={`rail-${i}`} position={[0, 0.05, y]}>
          <boxGeometry args={[L, 0.03, 0.04]} />
          <meshStandardMaterial color="#6a6a6a" metalness={0.5} roughness={0.5} />
        </mesh>
      ))}
      {[fl * 0.6, -fl * 0.6].map((x, i) => (
        <mesh key={`cross-${i}`} position={[x, 0.05, 0]}>
          <boxGeometry args={[0.04, 0.03, W * 0.7]} />
          <meshStandardMaterial color="#6a6a6a" metalness={0.5} roughness={0.5} />
        </mesh>
      ))}
      {/* 4 个 Swerve 模块（角上;各含转向圆柱 + 驱动轮） */}
      {([[fl - 0.12, fw - 0.10], [fl - 0.12, -fw + 0.10], [-fl + 0.12, fw - 0.10], [-fl + 0.12, -fw + 0.10]] as Array<[number, number]>).map(([mx, mz], i) => (
        <group key={`swerve-${i}`} position={[mx, 0, mz]}>
          {/* 模块转向体 */}
          <mesh position={[0, 0.04, 0]}>
            <cylinderGeometry args={[0.05, 0.06, 0.09, 6]} />
            <meshStandardMaterial color="#555555" metalness={0.4} />
          </mesh>
          {/* 驱动轮（圆盘,沿模块朝向） */}
          <mesh position={[0, wheelR, 0]} rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[wheelR, wheelR, 0.035, 12]} />
            <meshStandardMaterial color="#333333" roughness={0.9} />
          </mesh>
        </group>
      ))}
      {turretNode}
    </group>
  );
}

/** 四元数（仅绕 Y 的 yaw 分量）→ 绕 Y 角 */
function yawFromQuatY(c: MechComponentPose): number {
  return -Math.atan2(2 * (c.qw * c.qy + c.qx * c.qz), 1 - 2 * (c.qy * c.qy + c.qz * c.qz));
}

function TrailLine({ points, color }: { points: Array<{ x: number; y: number }>; color: string }): JSX.Element | null {
  if (points.length < 2) return null;
  const verts = new Float32Array(points.length * 3);
  points.forEach((p, i) => {
    verts[i * 3] = p.x;
    verts[i * 3 + 1] = 0.02;
    verts[i * 3 + 2] = p.y;
  });
  return (
    <line>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[verts, 3]} />
      </bufferGeometry>
      <lineBasicMaterial color={color} transparent opacity={0.4} />
    </line>
  );
}

/** 场地地板:FieldMap 尺寸 + 底图纹理（无底图 = 深色哑光面） */
function FieldFloor({ map, dark = true }: { map: FieldMap; dark?: boolean }): JSX.Element {
  const { widthM: w, depthM: d } = map.sizeM;
  const [texture, setTexture] = useState<THREE.Texture | null>(null);
  const url = map.image?.url;

  useEffect(() => {
    if (!url) {
      setTexture(null);
      return;
    }
    let cancelled = false;
    new THREE.TextureLoader().load(url, (tex) => {
      if (cancelled) {
        tex.dispose();
        return;
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      // flipY=false:plane 局部 +y 经 -π/2 旋转指向世界 -y（后台侧）;
      // 默认 flipY 会把图片顶行放到 +v=局部+y=后台,与 2D 画布（顶行=观众侧）相反
      tex.flipY = false;
      setTexture(tex);
    });
    return () => {
      cancelled = true;
    };
  }, [url]);

  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[w, d]} />
      <meshStandardMaterial color={dark ? "#1a2129" : "#dcdce2"} map={texture ?? undefined} />
    </mesh>
  );
}

/** AprilTag 立柱标记:细柱 + 始终面向相机的编号 Sprite */
function TagMarker({ x, y, id, dark: darkTag = true }: { x: number; y: number; id: number; dark?: boolean }): JSX.Element {
  const sprite = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = darkTag ? '#2a2a2c' : '#ffffff';
    ctx.fillRect(0, 0, 128, 64);
    ctx.strokeStyle = darkTag ? '#5b96f6' : '#0066cc';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 124, 60);
    ctx.fillStyle = darkTag ? '#5b96f6' : '#0066cc';
    ctx.font = 'bold 40px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(id), 64, 34);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }, [id]);

  return (
    <group position={[x, 0, y]}>
      <mesh position={[0, 0.45, 0]}>
        <boxGeometry args={[0.05, 0.9, 0.05]} />
        <meshStandardMaterial color="#8ab4ff" opacity={0.8} transparent />
      </mesh>
      <sprite position={[0, 1.0, 0]} scale={[0.55, 0.28, 1]}>
        <spriteMaterial map={sprite} />
      </sprite>
    </group>
  );
}

/** 相机装配:预设/follow 时把相机位置与朝向向目标收敛（用户可随时拖走——OrbitControls 优先） */
function OrbitControls({ targetRef }: { targetRef: React.MutableRefObject<THREE.Vector3> }): null {
  const { camera, gl } = useThree();
  const controls = useMemo(() => {
    const c = new ThreeOrbitControls(camera, gl.domElement);
    c.maxPolarAngle = Math.PI / 2.1;
    c.minDistance = 3;
    c.maxDistance = 60;
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    return c;
  }, [camera, gl]);
  useFrame(() => {
    controls.target.lerp(targetRef.current, 0.12);
    controls.update();
  });
  return null;
}

function CameraRig({
  targetRef,
  camPosRef,
  preset,
  followPosRef,
  followTargetPos,
}: {
  targetRef: React.MutableRefObject<THREE.Vector3>;
  camPosRef: React.MutableRefObject<[number, number, number]>;
  preset: CameraPreset;
  followPosRef: React.MutableRefObject<THREE.Vector3>;
  followTargetPos: [number, number, number] | null;
}): null {
  const { camera } = useThree();
  useFrame(() => {
    if (preset === 'follow' && followTargetPos) {
      followPosRef.current.set(followTargetPos[0], followTargetPos[1], followTargetPos[2]);
      targetRef.current.copy(followPosRef.current);
      const desired = new THREE.Vector3(followPosRef.current.x + 2.5, 2.8, followPosRef.current.z + 2.5);
      camera.position.lerp(desired, 0.06);
    } else {
      camera.position.lerp(new THREE.Vector3(...camPosRef.current), 0.06);
    }
  });
  return null;
}

export type CameraPreset = 'overview' | 'side' | 'follow';

export function Stage3D({
  robots,
  map = DEFAULT_FIELD_MAP,
  componentPoses,
  cameraPreset = 'overview',
  followRobot,
 dark = true,}: {
  robots: Robot3DData[];
  map?: FieldMap;
  /** 各机组件姿态（mech 遥测;炮塔跟随渲染） */
  componentPoses?: Map<number, MechComponentPose[]>;
  cameraPreset?: CameraPreset;
  /** 跟踪机位的目标机器人（cameraPreset='follow' 时生效） */
  followRobot?: RobotId;
 /** 主题(§10.4-9):场景地面/网格/名牌取色联动 */
  dark?: boolean;}): JSX.Element {
  const { widthM: w, depthM: d } = map.sizeM;
  const fence = map.geofence ?? stageGeofence(map.sizeM, DEFAULT_FOOTPRINT);
  const fenceR = map.tags.length > 0 ? 0 : Math.hypot(DEFAULT_FOOTPRINT.lengthM, DEFAULT_FOOTPRINT.widthM) / 2;

  // 相机预设:俯瞰（中心上方）/侧幕（观众侧低角）/跟踪（目标机器人上方,每帧收敛）
  const targetRef = useRef(new THREE.Vector3(0, 0, 0));
  const camPosRef = useRef<[number, number, number]>([0, Math.max(12, d * 1.4), d * 0.9]);
  const followPosRef = useRef(new THREE.Vector3());
  const followTarget = followRobot != null ? robots.find((r) => r.robot === followRobot) : undefined;

  useEffect(() => {
    if (cameraPreset === 'overview') {
      targetRef.current.set(0, 0, 0);
      camPosRef.current = [0, Math.max(12, d * 1.4), d * 0.9];
    } else if (cameraPreset === 'side') {
      targetRef.current.set(0, 0, 0);
      camPosRef.current = [-w * 0.85, 2.2, 0]; // 左侧幕机位（面向 +x）
    }
    // follow 的 target 每帧由 Rig 更新
  }, [cameraPreset, w, d]);

  return (
    <div className="stage3d-wrap">
      <Canvas
        camera={{ position: [0, Math.max(12, d * 1.4), d * 0.9], fov: 50, near: 0.1, far: 200 }}
        shadows
        className="stage3d"
      >
        <CameraRig
          targetRef={targetRef}
          camPosRef={camPosRef}
          preset={cameraPreset}
          followPosRef={followPosRef}
          followTargetPos={followTarget ? [followTarget.xM, 0, followTarget.yM] : null}
        />
        <OrbitControls targetRef={targetRef} />
        <ambientLight intensity={0.6} />
        <directionalLight position={[5, 15, 5]} castShadow intensity={0.8} />
        {/* 场地地板（FieldMap 尺寸/底图;ADR-0008） */}
        <FieldFloor map={map} dark={dark} />
        {/* 边界墙（§2b:中性半透明——蓝色版被用户读成"看不懂的蓝色凸起",不再用彩色墙） */}
        <mesh position={[0, 0.5, d / 2]}>
          <planeGeometry args={[w, 1]} />
          <meshStandardMaterial color="#9a9aa0" transparent opacity={0.12} side={2} />
        </mesh>
        <mesh position={[0, 0.5, -d / 2]}>
          <planeGeometry args={[w, 1]} />
          <meshStandardMaterial color="#9a9aa0" transparent opacity={0.12} side={2} />
        </mesh>
        <mesh position={[w / 2, 0.5, 0]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[d, 1]} />
          <meshStandardMaterial color="#9a9aa0" transparent opacity={0.12} side={2} />
        </mesh>
        <mesh position={[-w / 2, 0.5, 0]} rotation={[0, Math.PI / 2, 0]}>
          <planeGeometry args={[d, 1]} />
          <meshStandardMaterial color="#9a9aa0" transparent opacity={0.12} side={2} />
        </mesh>
        {/* 地理围栏可视化（报告 §8.4;黄色线框 = 围栏内缩矩形） */}
        <lineSegments position={[0, 0.06, 0]}>
          <edgesGeometry args={[new THREE.BoxGeometry(fence.widthM, 0.001, fence.depthM)]} />
          <lineBasicMaterial color="#f2cc60" transparent opacity={0.55} />
        </lineSegments>
        void fenceR;
        {/* 网格线（场地参考格,1m 间隔;随主题取色——浅色主题下深格线不可读） */}
        <gridHelper
          args={[Math.max(w, d), Math.max(w, d), dark ? '#333338' : '#b8b8bd', dark ? '#26262a' : '#d8d8de']}
          position={[0, 0.01, 0]}
        />
        {/* AprilTag 立柱（FieldMap.tags;ADR-0008 单一来源） */}
        {map.tags.map((t) => (
          <TagMarker dark={dark} key={t.id} x={t.xM} y={t.yM} id={t.id} />
        ))}
        {/* 机器人 + 轨迹 */}
        {robots.map((r, i) => (
          <group key={r.robot}>
            <RobotBox
              data={r}
              index={i}
              comps={componentPoses?.get(r.robot)}
              color={(dark ? ROBOT_COLORS : ROBOT_COLORS_LIGHT)[i % 6] ?? '#79c0ff'}
            />
            <TrailLine points={r.trail} color={(dark ? ROBOT_COLORS : ROBOT_COLORS_LIGHT)[i % 6] ?? '#79c0ff'} />
          </group>
        ))}
      </Canvas>
    </div>
  );
}
