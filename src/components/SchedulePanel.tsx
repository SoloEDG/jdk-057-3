import { formatEpoch } from "../orbit/kepler";
import type { FamilyAnalysis, Observation, ScheduleSlot } from "../orbit/types";

interface SchedulePanelProps {
  schedule: ScheduleSlot[];
  observations: Observation[];
  family: FamilyAnalysis;
  focusSlotId: string;
  onFocusSlot: (slot: ScheduleSlot) => void;
  onVerify: (slotId: string) => void;
  remainingCount: number;
}

function bandText(o: Observation): string {
  const lo = o.receiver.center - o.receiver.span / 2;
  const hi = o.receiver.center + o.receiver.span / 2;
  return `${lo.toFixed(3)}–${hi.toFixed(3)}`;
}

export function SchedulePanel(props: SchedulePanelProps) {
  const { schedule, observations, family, focusSlotId, onFocusSlot, onVerify, remainingCount } = props;
  const obsBySlot = new Map(observations.map((o) => [o.slotId, o]));
  const rangeBySlot = new Map(family.futureRanges.map((r) => [r.slotId, r]));

  // 分辨力最强的未发生窗口：当前族预测包络最宽（轨道分叉最明显）
  const recommendedId = family.futureRanges.reduce<string | null>(
    (best, r) => (!best || r.hi - r.lo > (rangeBySlot.get(best)?.hi ?? 0) - (rangeBySlot.get(best)?.lo ?? 0) ? r.slotId : best),
    null,
  );

  return (
    <section className="panel schedule-panel" aria-labelledby="schedule-title">
      <div className="panel-head">
        <h2 id="schedule-title">
          观测日程 <span>选择未发生窗口验证</span>
        </h2>
        <div className="slot-budget" data-testid="remaining" aria-live="polite">
          <strong data-testid="remaining-slots">{remainingCount}</strong>
          <span>剩余时段 / 共 {schedule.length} 窗</span>
        </div>
      </div>
      <div className="slot-progress" aria-hidden="true">
        {schedule.map((s) => {
          const done = obsBySlot.has(s.id);
          return <i key={s.id} className={done ? "done" : s.id === focusSlotId ? "focus" : ""} />;
        })}
      </div>
      <ol className="slot-list">
        {schedule.map((slot) => {
          const obs = obsBySlot.get(slot.id);
          const range = rangeBySlot.get(slot.id);
          const focused = slot.id === focusSlotId;
          const recommended = slot.id === recommendedId && !obs;
          return (
            <li key={slot.id} className={`slot-row ${focused ? "focused" : ""} ${obs ? "done" : "future"}`}>
              <button
                type="button"
                className="slot-main"
                onClick={() => onFocusSlot(slot)}
                aria-label={`定位 ${slot.label}，时刻 ${formatEpoch(slot.t)}${obs ? "，已拍" : "，未发生"}`}
              >
                <span className="slot-id">{slot.id}</span>
                <span className="slot-time">
                  <strong>{formatEpoch(slot.t)}</strong>
                  <em>
                    {obs
                      ? obs.historical
                        ? "历史已拍"
                        : "玩家验证"
                      : slot.role === "next"
                        ? "下一可用窗口"
                        : "待验证"}
                  </em>
                </span>
                <span className="slot-info">
                  {obs ? (
                    <>
                      <span className="mono band-range" title="实际频率读数范围 MHz">
                        {bandText(obs)} MHz
                      </span>
                      {obs.peaks.length > 0 ? (
                        <span className="slot-peak success">
                          峰 {obs.peaks[0].frequency.toFixed(4)}
                          <em>{obs.peaks[0].snr.toFixed(1)}σ</em>
                        </span>
                      ) : (
                        <span className="slot-miss warning">
                          无峰 · 门槛 {obs.threshold.toFixed(1)}σ
                        </span>
                      )}
                      <span className="slot-drift">漂移误差 ±{obs.receiver.driftBound.toFixed(3)} MHz</span>
                    </>
                  ) : range ? (
                    <>
                      <span className="mono future-range" title="全部相容轨道在该窗口的预测频率范围（含 ±0.02 MHz 误差膨胀）">
                        预测 {range.loTol.toFixed(3)}–{range.hiTol.toFixed(3)} MHz
                      </span>
                      <span className="slot-fan-count">相容点 {range.memberCount}</span>
                      {recommended && <span className="reco-badge">分叉最强 · 推荐</span>}
                      {slot.role === "next" && !recommended && <span className="reco-badge subtle-badge">歧义分叉窗</span>}
                    </>
                  ) : (
                    <span className="muted">分析中…</span>
                  )}
                </span>
              </button>
              {!obs && (
                <button
                  type="button"
                  className="primary verify-btn"
                  data-testid={`verify-${slot.id}`}
                  onClick={() => onVerify(slot.id)}
                  aria-label={`在 ${slot.label}（${formatEpoch(slot.t)}）执行验证观测，占用一个剩余时段`}
                >
                  验证
                </button>
              )}
              {obs && <span className="slot-done-tag">已占用</span>}
            </li>
          );
        })}
      </ol>
      <p className="panel-note">
        每次「验证」在该窗口实际时刻生成一条频谱并永久占用该时段；同一窗口不可重复。调带与门槛在左侧接收器面板设置，仅作用于下一次验证。
      </p>
    </section>
  );
}
