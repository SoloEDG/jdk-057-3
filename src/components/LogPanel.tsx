import { formatEpoch } from "../orbit/kepler";
import type { LogEntry } from "../orbit/types";

interface LogPanelProps {
  entries: LogEntry[];
  onSelectObservation: (id: string) => void;
  onExportLog: () => void;
  onExportJson: () => void;
}

const KIND_TAG: Record<LogEntry["kind"], string> = {
  capture: "观测",
  constraint: "约束",
  resolve: "结论",
  system: "简报",
  tuning: "调参",
  reset: "重置",
  export: "导出",
};

export function LogPanel({ entries, onSelectObservation, onExportLog, onExportJson }: LogPanelProps) {
  const ordered = [...entries].sort((a, b) => b.clock - a.clock || b.id.localeCompare(a.id));
  return (
    <div className="tab-panel log-tab" data-testid="log-panel">
      <div className="log-actions">
        <button type="button" className="primary small" onClick={onExportLog} data-testid="export-log-md">
          导出 Markdown 核对日志
        </button>
        <button type="button" className="small" onClick={onExportJson} data-testid="export-log-json">
          导出 JSON 数据
        </button>
      </div>
      <p className="panel-note">
        日志按任务时刻记录每次观测与归因；点击条目可跳回对应频谱。导出文件包含全部实际频段、漂移误差、逐观测排除的轨道类与未决族。
      </p>
      <ol className="log-list" data-testid="log-list">
        {ordered.map((e) => (
          <li key={e.id} className={`log-entry tone-${e.tone ?? "info"}`} data-testid="log-entry">
            <div className="log-head">
              <span className="log-clock mono">{e.epochLabel}</span>
              <span className={`log-kind kind-${e.kind}`}>{KIND_TAG[e.kind]}</span>
              {e.slotId && <span className="log-slot mono">{e.slotId}</span>}
            </div>
            <p className="log-text">{e.text}</p>
            {e.observationId && (
              <button type="button" className="link-btn" onClick={() => onSelectObservation(e.observationId!)}>
                核对 {e.slotId ?? "该次"} 频谱 →
              </button>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
