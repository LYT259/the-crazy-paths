/**
 * NavIcons —— 顶部导航条自绘图标（2026-08-30 用户指令:去 emoji、纯自绘 SVG）。
 * 24 视窗 / 1.8 描边 / currentColor——随按钮状态（常态灰、选中白）着色。
 * 「机器」图标 = MK5i Swerve 框架底盘（四边框 + 四角轮组）,与场上 2D/3D 机器人造型同源。
 */

function Svg({ children }: { children: Array<JSX.Element> }): JSX.Element {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

/** 演出:舞台拱 + 台面 + 开演三角（proscenium + play） */
export function PerformIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M6 20v-8.2a6 5.4 0 0 1 12 0V20" />
      <path d="M3.5 20h17" />
      <path d="M10.4 11.6l4 2.3-4 2.3z" fill="currentColor" stroke="none" />
    </Svg>
  );
}

/** 编辑:航点锚点 + 贝塞尔曲线路径编辑 */
export function EditIcon(): JSX.Element {
  return (
    <Svg>
      <circle cx="6" cy="18" r="2.2" />
      <circle cx="18" cy="6" r="2.2" />
      <path d="M7.7 16.3C10.8 13.4 13.4 10.8 16.3 7.7" />
    </Svg>
  );
}

/** 机器:MK5i Swerve 框架底盘——四边框 + 四角轮组 */
export function RobotsIcon(): JSX.Element {
  return (
    <Svg>
      <rect x="5" y="5" width="14" height="14" rx="1.6" />
      <rect x="2.8" y="2.8" width="4.6" height="4.6" rx="0.9" fill="currentColor" stroke="none" />
      <rect x="16.6" y="2.8" width="4.6" height="4.6" rx="0.9" fill="currentColor" stroke="none" />
      <rect x="2.8" y="16.6" width="4.6" height="4.6" rx="0.9" fill="currentColor" stroke="none" />
      <rect x="16.6" y="16.6" width="4.6" height="4.6" rx="0.9" fill="currentColor" stroke="none" />
    </Svg>
  );
}

/** 回放:历史倒带（逆时针箭头 + 表针） */
export function ReplayIcon(): JSX.Element {
  return (
    <Svg>
      <path d="M3.5 4v5h5" />
      <path d="M4.2 9a8.4 8.4 0 1 1-.7 5" />
      <path d="M12 8v4.2l3 1.8" />
    </Svg>
  );
}

/** 预检:检查通过（对勾环） */
export function PreflightIcon(): JSX.Element {
  return (
    <Svg>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8.3 12.4l2.6 2.6 4.8-5.6" />
    </Svg>
  );
}

/** 齿轮（描边,header ⚙ 与 agent 面板共用;替代过小的 ⚙ 字形） */
export function GearIcon(): JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

/** 智能体星标（四角星 + 轨道点;agent 面板与 header ✨ 按钮共用） */
export function SparkIcon(): JSX.Element {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M7 1l1.7 4L13 7l-4.3 2L7 13l-1.7-4L1 7l4.3-2z" fill="currentColor" />
      <circle cx="13.4" cy="13.4" r="1.5" fill="currentColor" opacity="0.55" />
    </svg>
  );
}
