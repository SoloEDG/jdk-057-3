import {
  Activity,
  ClipboardList,
  Download,
  Orbit,
  RadioTower,
  RotateCcw,
  ScrollText,
} from "lucide-react";
import { useTracking } from "./useTracking";
import { SCHEDULE } from "../scenario";
import { OrbitMap } from "../components/OrbitMap";
import { SchedulePanel } from "../components/SchedulePanel";
import { ReceiverPanel } from "../components/ReceiverPanel";
import { SpectrumPanel } from "../components/SpectrumPanel";
import { FamilyPanel } from "../components/FamilyPanel";
import { AuditPanel } from "../components/AuditPanel";
import { LogPanel } from "../components/LogPanel";

export function Workspace() {
  const t = useTracking();
  const verifiedCount = SCHEDULE.length - t.remainingCount;

  return (
    <div className="tracking-app">
      <header className="app-header">
        <div className="brand">
          <span className="eyebrow">
            <RadioTower size={13} strokeWidth={2.2} /> ORBITAL DOPPLER TRACKING · 窄带信号甄别
          </span>
          <h1>
            伴星轨道信号追踪
            <span>随伴星运动弯曲漂移的窄带信号 · 轨道族与未来频段推演</span>
          </h1>
        </div>
        <div className="header-right">
          <div className="header-chips" aria-live="polite">
            <span className="chip chip-gold" data-testid="status-remaining">
              <Orbit size={13} /> 剩余时段 <b className="mono">{t.remainingCount}</b>/{SCHEDULE.length}
            </span>
            <span className={`chip ${t.family.converged ? "chip-ok" : "chip-cyan"}`} data-testid="status-family">
              <Activity size={13} /> {t.family.converged ? "轨道族已收敛" : `${t.family.groups.length} 类轨道未决`}
            </span>
            <span className="chip chip-muted">已拍 {verifiedCount} 窗</span>
          </div>
          <div className="header-actions">
            <button type="button" className="primary" onClick={t.exportLog} data-testid="header-export">
              <Download size={15} /> 导出核对日志
            </button>
            <button type="button" onClick={t.resetMission} data-testid="reset-mission">
              <RotateCcw size={14} /> 重置任务
            </button>
          </div>
        </div>
      </header>

      <main className="tracking-layout">
        <aside className="col-left">
          <section className="panel brief-card">
            <h2>
              <ClipboardList size={15} /> 任务要点
            </h2>
            <ol className="brief-steps">
              <li>
                <b>核对已拍频谱</b>：每次观测的实际时刻、频率读数范围与接收器已知漂移误差均为不可变记录；W01–W03
                的窄带峰在短窗内近似同一条斜线。
              </li>
              <li>
                <b>审视轨道族与未来范围</b>：周期、偏心率、视向速度在有限范围内网格搜索；两条不同轨道可在短弧重合，W04
                起预测分叉。
              </li>
              <li>
                <b>选择未发生时段验证</b>：点击日程中的「验证」即实际占用该剩余时段；可用接收器面板调整频段与门槛。
              </li>
              <li>
                <b>缺失也给约束</b>：无峰时按当次覆盖与门槛排除「理应可见」的轨道类，绝不自动填峰；事件分析与日志可逐次核对排除归因，未决解释与实际频段永久保留。
              </li>
            </ol>
          </section>

          <SchedulePanel
            schedule={SCHEDULE}
            observations={t.observations}
            family={t.family}
            focusSlotId={t.focusSlotId}
            onFocusSlot={t.focusSlot}
            onVerify={t.verifySlot}
            remainingCount={t.remainingCount}
          />

          <ReceiverPanel
            draft={t.draft}
            updateDraft={t.updateDraft}
            family={t.family}
            focusSlotId={t.focusSlotId}
          />
        </aside>

        <section className="col-center">
          <section className="panel map-panel">
            <div className="panel-head">
              <h2>
                轨道–频率总图 <span>已拍频段 · 实测峰 · 相容轨道族 · 未来频率范围</span>
              </h2>
            </div>
            <OrbitMap
              schedule={SCHEDULE}
              observations={t.observations}
              family={t.family}
              focusSlotId={t.focusSlotId}
              selectedObsId={t.selectedObs?.id ?? ""}
              highlightClass={t.highlightClass}
              onFocusSlot={t.focusSlot}
              onSelectObservation={t.selectObservation}
            />
          </section>

          <SpectrumPanel
            observations={t.observations}
            selected={t.selectedObs}
            family={t.family}
            onSelect={t.selectObservation}
          />
        </section>

        <aside className="col-right">
          <div className="right-tabs" role="tablist" aria-label="分析与核对">
            <button
              type="button"
              role="tab"
              data-testid="tab-family"
              aria-selected={t.tab === "family"}
              className={t.tab === "family" ? "active" : ""}
              onClick={() => t.setTab("family")}
            >
              <Orbit size={14} /> 轨道族
            </button>
            <button
              type="button"
              role="tab"
              data-testid="tab-audit"
              aria-selected={t.tab === "audit"}
              className={t.tab === "audit" ? "active" : ""}
              onClick={() => t.setTab("audit")}
            >
              <ClipboardList size={14} /> 事件分析
              <em className="tab-badge">{t.family.audits.length}</em>
            </button>
            <button
              type="button"
              role="tab"
              data-testid="tab-log"
              aria-selected={t.tab === "log"}
              className={t.tab === "log" ? "active" : ""}
              onClick={() => t.setTab("log")}
            >
              <ScrollText size={14} /> 日志
              <em className="tab-badge">{t.entries.length}</em>
            </button>
          </div>
          <div className="right-tab-body">
            <div className={t.tab === "family" ? "tab-show" : "tab-hide"}>
              <FamilyPanel
                family={t.family}
                highlightClass={t.highlightClass}
                onHighlightClass={t.setHighlightClass}
              />
            </div>
            <div className={t.tab === "audit" ? "tab-show" : "tab-hide"}>
              <AuditPanel
                family={t.family}
                selectedObsId={t.selectedObs?.id ?? ""}
                onSelect={t.selectObservation}
              />
            </div>
            <div className={t.tab === "log" ? "tab-show" : "tab-hide"}>
              <LogPanel
                entries={t.entries}
                onSelectObservation={t.selectObservation}
                onExportLog={t.exportLog}
                onExportJson={t.exportJson}
              />
            </div>
          </div>
        </aside>
      </main>

      <footer className="app-footer">
        <span>本地确定性合成任务 · 同一重置结果可复现 · 数据不离开浏览器</span>
        <span className="mono">f(t)=f₀[1−v_r(t)/c] · Keplerian RV · 128 bins/频谱 · 241,920 轨道网格</span>
      </footer>
    </div>
  );
}
