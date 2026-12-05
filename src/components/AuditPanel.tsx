import { useMemo, useState } from "react";
import { formatEpoch } from "../orbit/kepler";
import type { FamilyAnalysis } from "../orbit/types";

interface AuditPanelProps {
  family: FamilyAnalysis;
  selectedObsId: string;
  onSelect: (observationId: string) => void;
}

type Filter = "all" | "detected" | "missing";

const KIND_LABEL: Record<string, string> = {
  "detection-mismatch": "峰不匹配",
  "missing-in-coverage": "覆盖内缺失",
  "below-threshold": "门槛不足",
};

export function AuditPanel({ family, selectedObsId, onSelect }: AuditPanelProps) {
  const [filter, setFilter] = useState<Filter>("all");
  const audits = useMemo(() => {
    const list = [...family.audits].sort((a, b) => b.epoch - a.epoch);
    if (filter === "detected") return list.filter((a) => a.detected);
    if (filter === "missing") return list.filter((a) => !a.detected);
    return list;
  }, [family.audits, filter]);

  const totalExcluded = family.excludedCount;

  return (
    <div className="tab-panel audit-tab" data-testid="audit-panel">
      <div className="audit-toolbar">
        <div className="segmented" role="group" aria-label="按观测结果筛选事件">
          {([
            ["all", `全部 ${family.audits.length}`],
            ["detected", `检出 ${family.audits.filter((a) => a.detected).length}`],
            ["missing", `缺失 ${family.audits.filter((a) => !a.detected).length}`],
          ] as [Filter, string][]).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="audit-total">
          网格共 {family.totalGrid.toLocaleString()} 个候选，逐观测首次归因后累计排除{" "}
          <b className="mono">{totalExcluded.toLocaleString()}</b> 个。
        </p>
      </div>

      <ol className="audit-list">
        {audits.map((a) => {
          const active = a.observationId === selectedObsId;
          return (
            <li key={a.observationId} className={`audit-card ${active ? "active" : ""}`} data-testid={`audit-${a.slotId}`}>
              <button type="button" className="audit-head" onClick={() => onSelect(a.observationId)}>
                <span className="audit-slot mono">{a.slotId}</span>
                <span className="audit-time mono">{formatEpoch(a.epoch)}</span>
                <span className={`result-badge ${a.detected ? "ok" : "miss"}`}>
                  {a.detected ? `检出 ${a.peaks.length} 峰` : "信号缺失"}
                </span>
                <span className={`excl-count ${a.excludedCount > 0 ? "has" : ""}`}>
                  排除 {a.excludedCount}
                </span>
              </button>
              <p className="audit-summary">{a.summary}</p>
              <div className="audit-meta mono">
                频段 {a.bandLo.toFixed(3)}–{a.bandHi.toFixed(3)} MHz · 漂移 ±{a.driftBound.toFixed(3)} · 门槛 {a.threshold.toFixed(1)}σ
              </div>
              {a.excludedClasses.length > 0 && (
                <div className="class-chips">
                  {a.excludedClasses.slice(0, 10).map((c) => (
                    <span
                      key={c.classId}
                      className={`class-chip kind-${c.kind}`}
                      title={`${c.classLabel}；${KIND_LABEL[c.kind] ?? c.kind}；代表预测 ${c.representativeF.toFixed(4)} MHz`}
                      data-testid={`excl-class-${a.slotId}`}
                    >
                      <i className={`chip-kind ${c.kind}`} />
                      {c.classId}
                      <b>×{c.count}</b>
                    </span>
                  ))}
                  {a.excludedClasses.length > 10 && (
                    <span className="class-chip more">+{a.excludedClasses.length - 10} 类</span>
                  )}
                </div>
              )}
              {a.constraintBand && (
                <div className="constraint-line warning">
                  缺失约束带 {a.constraintBand.lo.toFixed(4)}–{a.constraintBand.hi.toFixed(4)} MHz
                </div>
              )}
              <button type="button" className="link-btn" onClick={() => onSelect(a.observationId)}>
                查看该次频谱与原始读数 →
              </button>
            </li>
          );
        })}
        {audits.length === 0 && <li className="muted empty-audit">该筛选下暂无事件。</li>}
      </ol>
    </div>
  );
}
