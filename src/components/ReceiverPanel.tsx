import { RECEIVER_HARDWARE, type ReceiverDraft } from "../scenario";
import type { FamilyAnalysis } from "../orbit/types";

interface ReceiverPanelProps {
  draft: ReceiverDraft;
  updateDraft: (patch: Partial<ReceiverDraft>) => void;
  family: FamilyAnalysis;
  focusSlotId: string;
}

export function ReceiverPanel({ draft, updateDraft, family, focusSlotId }: ReceiverPanelProps) {
  const hw = RECEIVER_HARDWARE.find((h) => h.id === draft.hardwareId) ?? RECEIVER_HARDWARE[1];
  const lo = draft.center - draft.span / 2;
  const hi = draft.center + draft.span / 2;
  const focusRange = family.futureRanges.find((r) => r.slotId === focusSlotId);

  function applyFocusEnvelope() {
    if (!focusRange) return;
    const margin = 0.03;
    const span = Math.min(2.4, Math.max(0.2, focusRange.hiTol - focusRange.loTol + margin * 2));
    const center = (focusRange.loTol + focusRange.hiTol) / 2;
    updateDraft({ span: Math.round(span * 100) / 100, center: Math.round(center * 1000) / 1000 });
  }

  return (
    <section className="panel receiver-panel" aria-labelledby="receiver-title">
      <div className="panel-head">
        <h2 id="receiver-title">
          接收器设置 <span>作用于下一次验证</span>
        </h2>
      </div>

      <div className="rx-presets" role="group" aria-label="接收器硬件预设">
        {RECEIVER_HARDWARE.map((h) => (
          <button
            key={h.id}
            type="button"
            className="rx-preset"
            data-testid={`rx-${h.id}`}
            aria-pressed={draft.hardwareId === h.id}
            onClick={() => updateDraft({ hardwareId: h.id })}
          >
            <strong>{h.name}</strong>
            <em>漂移误差 ±{h.driftBound.toFixed(3)} MHz</em>
            <span>漂移率 {h.driftRate.toFixed(3)} MHz/h</span>
          </button>
        ))}
      </div>
      <p className="rx-note">{hw.note}</p>

      <label className="ctrl">
        <span className="ctrl-label">
          读数中心频率 <output data-testid="receiver-center-value">{draft.center.toFixed(3)} MHz</output>
        </span>
        <input
          type="range"
          min={1419.0}
          max={1421.8}
          step={0.005}
          value={draft.center}
          data-testid="receiver-center"
          onChange={(e) => updateDraft({ center: Number(e.target.value) })}
        />
        <input
          type="number"
          min={1419.0}
          max={1421.8}
          step={0.001}
          className="num-input"
          value={draft.center.toFixed(3)}
          aria-label="读数中心频率数值（MHz）"
          onChange={(e) => updateDraft({ center: Number(e.target.value) })}
        />
      </label>

      <label className="ctrl">
        <span className="ctrl-label">
          频率读数范围宽度 <output data-testid="receiver-span-value">{draft.span.toFixed(2)} MHz</output>
        </span>
        <input
          type="range"
          min={0.2}
          max={2.4}
          step={0.05}
          value={draft.span}
          data-testid="receiver-span"
          onChange={(e) => updateDraft({ span: Number(e.target.value) })}
        />
      </label>

      <div className="band-readout" data-testid="current-band">
        <span>本次将读取</span>
        <strong className="mono">{lo.toFixed(3)} – {hi.toFixed(3)} MHz</strong>
      </div>

      <label className="ctrl">
        <span className="ctrl-label">
          窄带峰检出门槛 <output data-testid="threshold-value">{draft.threshold.toFixed(1)} σ</output>
        </span>
        <input
          type="range"
          min={3}
          max={8}
          step={0.1}
          value={draft.threshold}
          data-testid="threshold"
          onChange={(e) => updateDraft({ threshold: Number(e.target.value) })}
        />
        <span className="ctrl-hint">门槛越高越不容易报峰；信号缺失时按此门槛与覆盖给出约束。</span>
      </label>

      <button type="button" className="full" onClick={applyFocusEnvelope} disabled={!focusRange}>
        按聚焦窗口（{focusSlotId}）族预测范围调宽带
      </button>
      <p className="panel-note">
        已归档观测的读数范围与漂移误差为不可变记录；这里的设置只决定玩家新验证窗口怎么读。窄带配高稳接收机定位准但易漏；宽带覆盖大但漂移容差宽。
      </p>
    </section>
  );
}
