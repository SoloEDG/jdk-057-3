import { useState } from "react";
import {
  DEFAULT_DRAFT,
  SCHEDULE,
  SLOT_SEEDS,
  TRUTH,
  createInitialObservations,
  readingFromDraft,
  type ReceiverDraft,
} from "../scenario";
import { analyzeFamily } from "../orbit/family";
import { formatEpoch } from "../orbit/kepler";
import { buildObservation } from "../spectrum/generate";
import type { FamilyAnalysis, LogEntry, Observation, ScheduleSlot } from "../orbit/types";
import { exportMissionJson, exportMissionLog } from "../features/log/download";

let logSeq = 0;
function makeLog(entry: Omit<LogEntry, "id">): LogEntry {
  logSeq += 1;
  return { id: `log-${logSeq}-${Math.random().toString(36).slice(2, 7)}`, ...entry };
}

/** 用初始三次历史观测构造首批日志（含逐观测审计） */
function buildInitialLog(observations: Observation[], family: FamilyAnalysis): LogEntry[] {
  const entries: LogEntry[] = [
    makeLog({
      clock: 0,
      epochLabel: "任务开始",
      kind: "system",
      tone: "info",
      text:
        "任务简报：W01–W03 三次短窗频谱已归档，窄带信号在 f–t 图上近似一条斜线；" +
        "受周期/偏心率/视向速度有限范围约束，存在多条相容轨道，W04 起预测分叉。请选择未发生窗口验证。",
    }),
  ];
  for (const o of observations) {
    const audit = family.auditByObs.get(o.id);
    entries.push(
      makeLog({
        clock: o.epoch,
        epochLabel: formatEpoch(o.epoch),
        kind: "capture",
        tone: audit?.detected ? "good" : "warn",
        text: audit?.summary ?? `${o.slotId} 历史频谱已归档。`,
        observationId: o.id,
        slotId: o.slotId,
        audit,
      }),
    );
  }
  return entries;
}

interface InitialMission {
  observations: Observation[];
  family: FamilyAnalysis;
  entries: LogEntry[];
}

/** 初始任务确定性单例（重置时复用同一批不可变历史记录） */
let initialMissionCache: InitialMission | null = null;
function getInitialMission(): InitialMission {
  if (!initialMissionCache) {
    const observations = createInitialObservations();
    const family = analyzeFamily(observations, SCHEDULE);
    const entries = buildInitialLog(observations, family);
    initialMissionCache = { observations, family, entries };
  }
  return initialMissionCache;
}

export function useTracking() {
  const [draft, setDraft] = useState<ReceiverDraft>({ ...DEFAULT_DRAFT });
  const [observations, setObservations] = useState<Observation[]>(() => getInitialMission().observations);
  const [family, setFamily] = useState<FamilyAnalysis>(() => getInitialMission().family);
  const [selectedObsId, setSelectedObsId] = useState<string>("obs-W03");
  const [focusSlotId, setFocusSlotId] = useState<string>("W04");
  const [highlightClass, setHighlightClass] = useState<string | null>(null);
  const [tab, setTab] = useState<"family" | "audit" | "log">("family");
  const [entries, setEntries] = useState<LogEntry[]>(() => getInitialMission().entries);
  const [resetCount, setResetCount] = useState(0);

  const observedSlotIds = new Set(observations.map((o) => o.slotId));
  const remainingSlots = SCHEDULE.filter((s) => !observedSlotIds.has(s.id));
  const selectedObs =
    observations.find((o) => o.id === selectedObsId) ?? observations[observations.length - 1];

  function updateDraft(patch: Partial<ReceiverDraft>) {
    setDraft((d) => {
      const next = { ...d, ...patch };
      next.center = Math.max(1418.6, Math.min(1422.2, next.center));
      next.span = Math.max(0.2, Math.min(2.4, next.span));
      next.threshold = Math.max(3, Math.min(8, next.threshold));
      return next;
    });
  }

  /** 选择日程行（若该窗口已拍则同时打开其频谱） */
  function focusSlot(slot: ScheduleSlot) {
    setFocusSlotId(slot.id);
    const obs = observations.find((o) => o.slotId === slot.id);
    if (obs) setSelectedObsId(obs.id);
  }

  /** 玩家在一个仍未发生的时段执行验证：实际生成频谱并占用该剩余窗口 */
  function verifySlot(slotId: string) {
    const slot = SCHEDULE.find((s) => s.id === slotId);
    if (!slot) return;
    if (observedSlotIds.has(slotId)) return; // 已占用窗口不可重复验证
    const receiver = readingFromDraft(draft);
    const observation = buildObservation({
      slot,
      receiver,
      threshold: draft.threshold,
      truthParams: TRUTH,
      seed: SLOT_SEEDS[slotId] ?? 900 + SCHEDULE.indexOf(slot),
      historical: false,
      id: `obs-${slotId}`,
    });

    const nextObservations = [...observations, observation];
    const nextFamily = analyzeFamily(nextObservations, SCHEDULE);
    const audit = nextFamily.auditByObs.get(observation.id);
    const wasConverged = family.converged;
    const willBeConverged = nextFamily.converged;

    setObservations(nextObservations);
    setFamily(nextFamily);
    setSelectedObsId(observation.id);
    setFocusSlotId(slotId);
    setTab("audit");

    setEntries((prev) => {
      const next = [
        ...prev,
        makeLog({
          clock: observation.epoch,
          epochLabel: formatEpoch(observation.epoch),
          kind: observation.peaks.length > 0 ? "capture" : "constraint",
          tone: observation.peaks.length > 0 ? "good" : "warn",
          text:
            `玩家验证 ${slotId}（${formatEpoch(observation.epoch)}）：` +
            `读数 ${(receiver.center - receiver.span / 2).toFixed(3)}–${(receiver.center + receiver.span / 2).toFixed(3)} MHz，` +
            `${receiver.hardwareName} 漂移误差 ±${receiver.driftBound.toFixed(3)} MHz，门槛 ${draft.threshold.toFixed(1)}σ。` +
            (audit ? audit.summary : ""),
          observationId: observation.id,
          slotId: slotId,
          audit,
        }),
      ];
      if (!wasConverged && willBeConverged) {
        next.push(
          makeLog({
            clock: observation.epoch + 0.01,
            epochLabel: formatEpoch(observation.epoch),
            kind: "resolve",
            tone: "good",
            text: `轨道族已收敛：相容网格点归入单一主导分类（${nextFamily.groups[0]?.classId ?? "—"}），未来频率预测收窄。未决的其他解释已被本轮观测排除。`,
          }),
        );
      }
      const remainingAfter = SCHEDULE.length - nextObservations.length;
      if (remainingAfter === 0) {
        next.push(
          makeLog({
            clock: SCHEDULE[SCHEDULE.length - 1].t + 0.01,
            epochLabel: "时段用尽",
            kind: "resolve",
            tone: nextFamily.unresolved ? "warn" : "good",
            text:
              `全部 ${SCHEDULE.length} 个时段已占用。最终相容轨道类 ${nextFamily.groups.length} 个、` +
              `网格相容点 ${nextFamily.aliveCount} 个；` +
              (nextFamily.unresolved
                ? "仍有未决解释，实际频段与全部排除归因已保留在日志中，可导出复核。"
                : "轨道解已收敛，可导出完整事件日志核对。"),
          }),
        );
      }
      return next;
    });
  }

  function selectObservation(id: string) {
    setSelectedObsId(id);
    const obs = observations.find((o) => o.id === id);
    if (obs) setFocusSlotId(obs.slotId);
  }

  function resetMission() {
    const mission = getInitialMission();
    setDraft({ ...DEFAULT_DRAFT });
    setObservations(mission.observations);
    setFamily(mission.family);
    setEntries(mission.entries);
    setSelectedObsId("obs-W03");
    setFocusSlotId("W04");
    setHighlightClass(null);
    setTab("family");
    setResetCount((n) => n + 1);
  }

  function exportLog() {
    exportMissionLog(entries, observations, family);
  }
  function exportJson() {
    exportMissionJson(entries, observations, family);
  }

  return {
    resetCount,
    draft,
    updateDraft,
    observations,
    family,
    entries,
    tab,
    setTab,
    selectedObs,
    selectedObsId,
    selectObservation,
    focusSlotId,
    focusSlot,
    remainingSlots,
    remainingCount: remainingSlots.length,
    observedSlotIds,
    highlightClass,
    setHighlightClass,
    verifySlot,
    resetMission,
    exportLog,
    exportJson,
  };
}
