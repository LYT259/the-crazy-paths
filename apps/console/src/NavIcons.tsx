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
