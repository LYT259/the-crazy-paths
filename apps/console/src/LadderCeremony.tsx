/**
 * LadderCeremony —— 干测试锁解除仪式（§10.21 v1.24/ADR-0023）。
 * 双确认 + 四项条件清单;确认解除 → 干测试锁关闭 + 安全阶梯强制 P1（5%）。
 * 不存在绕过仪式直接全性能的路径。
 */
import { useState } from 'react';
import { useI18n } from './i18n';
import { setDryTest } from './dryTest';
import { setLadder } from './useLadder';

export function LadderCeremony({ onDone }: { onDone: () => void }): JSX.Element {
  const { S } = useI18n();
  const [checked, setChecked] = useState([false, false, false, false]);
  const [armedConfirm, setArmedConfirm] = useState(false);
  const allChecked = checked.every(Boolean);
  const conditions = [S.lcCond1, S.lcCond2, S.lcCond3, S.lcCond4];

  return (
    <div className="prefs-overlay">
      <div
        className="prefs-card ladder-ceremony"
        role="dialog"
        aria-modal="true"
        aria-label={S.lcTitle}
        onClick={(e) => e.stopPropagation()}
      >
        <h2>{S.lcTitle}</h2>
        <p className="lc-warning">{S.lcWarning}</p>
        <div className="prefs-section">{S.lcConditions}</div>
        <ul className="lc-conditions">
          {conditions.map((c, i) => (
            <li key={i}>
              <label>
                <input
                  type="checkbox"
                  checked={checked[i] ?? false}
                  onChange={(e) => setChecked((cs) => cs.map((v, j) => (j === i ? e.target.checked : v)))}
                />
                {c}
              </label>
            </li>
          ))}
        </ul>
        <div className="prefs-options">
          <button
            className={armedConfirm ? 'stop-all' : ''}
            disabled={!allChecked}
            onClick={() => {
              if (!armedConfirm) {
                setArmedConfirm(true); // 第一次确认:进入armed,等第二次
                return;
              }
              setDryTest(false);
              setLadder('P1', 'ceremony'); // 解除即入 P1——不存在直接全性能路径
              onDone();
            }}
          >
            {armedConfirm ? S.lcConfirm2 : S.lcConfirm1}
          </button>
          <button onClick={onDone}>{S.lcCancel}</button>
        </div>
      </div>
    </div>
  );
}
