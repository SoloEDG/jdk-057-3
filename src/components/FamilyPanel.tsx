import { formatEpoch } from "../orbit/kepler";
import { ORBIT_BOUNDS } from "../orbit/family";
import type { FamilyAnalysis } from "../orbit/types";

interface FamilyPanelProps {
  family: FamilyAnalysis;
  highlightClass: string | null;
  onHighlightClass: (classId: string | null) => void;
}

function ParamLine({ label, range, unit }: { label: string; range: [number, number]; unit: string }) {
  return (
    <span className="param-line">
      {label} <b className="mono">{range[0].toFixed(label === "e" ? 2 : 0)}–{range[1].toFixed(label === "e" ? 2 : 0)}</b>
      {unit}
    </span>
  );
}

export function FamilyPanel({ family, highlightClass, onHighlightClass }: FamilyPanelProps) {
  return (
    <div className="tab-panel family-tab" data-testid="family-panel">
      <div className={`convergence-banner ${family.converged ? "resolved" : "pending"}`} data-testid="convergence">
        <strong>{family.converged ? "轨道族已收敛" : `仍有 ${family.groups.length} 类未决解释`}</strong>
        <span>
          网格候选 <b className="mono">{family.totalGrid.toLocaleString()}</b> · 与全部已拍频谱相容{" "}
          <b className="mono">{family.aliveCount}</b> 点 · 已排除 {family.excludedCount.toLocaleString()}
        </span>
      </div>

      <section className="bounds-card">
        <h3>天体参数有限范围（假设空间）</h3>
        <ul className="bounds-list">
          <li><span>轨道周期 P</span><b className="mono">{ORBIT_BOUNDS.P[0]}–{ORBIT_BOUNDS.P[1]} h</b></li>
          <li><span>偏心率 e</span><b className="mono">0–{ORBIT_BOUNDS.e[1].toFixed(2)}</b></li>
          <li><span>视向速度半振幅 K</span><b className="mono">{ORBIT_BOUNDS.K[0]}–{ORBIT_BOUNDS.K[1]} km/s</b></li>
          <li><span>系统视向速度 γ</span><b className="mono">{ORBIT_BOUNDS.gamma[0]}–{ORBIT_BOUNDS.gamma[1]} km/s</b></li>
          <li><span>近星点经度 ω</span><b className="mono">0°/90°/180°/270°</b></li>
          <li><span>初始相位 m₀</span><b className="mono">{ORBIT_BOUNDS.phaseSteps} 等分</b></li>
        </ul>
        <p className="panel-note">
          频率模型 f(t)=f₀(1−v_r(t)/c)，v_r 为开普勒偏心轨道视向速度曲线；每次匹配都计入该观测的峰定位误差与接收器已知漂移误差。
        </p>
      </section>

      <section className="highlight-cards">
        <h3>短窗同斜线的两条代表轨道</h3>
        {family.highlights.map((h) => (
          <article key={h.id} className="highlight-card" style={{ borderColor: `${h.color}88` }}>
            <header>
              <i className="track-dot" style={{ background: h.color, boxShadow: `0 0 8px ${h.color}` }} />
              <strong style={{ color: h.color }}>{h.label}</strong>
              <span className="mono">{h.params.P.toFixed(1)}h / e{h.params.e.toFixed(2)} / K{h.params.K.toFixed(0)}</span>
            </header>
            <p>{h.note}</p>
            {h.futureF.length > 0 && (
              <div className="hl-future mono">
                下一窗口预测 {h.futureF[0].toFixed(4)} MHz
                {h.futureF.length > 1 && ` · 后续 ${h.futureF.slice(1).map((f) => f.toFixed(3)).join(" / ")}`}
              </div>
            )}
          </article>
        ))}
      </section>

      <section className="group-list-card">
        <div className="section-heading">
          <h3>相容轨道类（点击在总图高亮）</h3>
          {highlightClass && (
            <button type="button" className="subtle small" onClick={() => onHighlightClass(null)}>清除高亮</button>
          )}
        </div>
        <div className="group-list">
          {family.groups.map((g) => {
            const active = highlightClass === g.classId;
            return (
              <button
                key={g.classId}
                type="button"
                className={`group-row ${active ? "active" : ""}`}
                aria-pressed={active}
                data-testid={`group-${g.classId.replace(/[·/]/g, "-")}`}
                onClick={() => onHighlightClass(active ? null : g.classId)}
              >
                <span className="group-color" style={{ background: g.color }} />
                <span className="group-body">
                  <span className="group-title">
                    <b>{g.classId}</b>
                    <em>{g.count} 个网格点</em>
                  </span>
                  <span className="group-ranges">
                    <ParamLine label="P" range={g.P} unit="h" />
                    <ParamLine label="e" range={g.e} unit="" />
                    <ParamLine label="K" range={g.K} unit="km/s" />
                  </span>
                  {g.future[0] && (
                    <span className="group-future mono">
                      {g.future[0].slotId} 预测包络 {g.future[0].lo.toFixed(3)}–{g.future[0].hi.toFixed(3)} MHz
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="future-table-card">
        <h3>未来频率范围（与全部已拍频谱相容）</h3>
        <table className="future-table" data-testid="future-table">
          <thead>
            <tr><th>窗口</th><th>时刻</th><th>预测下限</th><th>预测上限</th><th>含误差包络</th></tr>
          </thead>
          <tbody>
            {family.futureRanges.map((r) => (
              <tr key={r.slotId}>
                <td className="mono">{r.slotId}</td>
                <td className="mono">{formatEpoch(r.t)}</td>
                <td className="mono">{r.lo.toFixed(4)}</td>
                <td className="mono">{r.hi.toFixed(4)}</td>
                <td className="mono dim">{r.loTol.toFixed(3)}–{r.hiTol.toFixed(3)}</td>
              </tr>
            ))}
            {family.futureRanges.length === 0 && (
              <tr><td colSpan={5} className="muted">所有时段均已验证；无未来窗口。最终族见上。</td></tr>
            )}
          </tbody>
        </table>
        <p className="panel-note">
          范围来自全部存活网格轨道在该时刻的多普勒预测，并叠加 ±0.02 MHz 接收机漂移/网格余量。范围越宽说明该窗口对轨道分辨越关键。
        </p>
      </section>
    </div>
  );
}
