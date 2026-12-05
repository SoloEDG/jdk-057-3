import { predictedFrequency } from "./kepler";
import { evaluateObservation, priorSignalSnr } from "./evaluate";
import {
  FUTURE_MARGIN_MHZ,
  iterateGrid,
  classIdOf,
  classLabelOf,
  CLUSTER_COLORS,
  GRID_TOTAL,
} from "./taxonomy";
import type {
  FamilyAnalysis,
  FamilyGroup,
  HighlightTrack,
  HypothesisState,
  Observation,
  ObservationAudit,
  ScheduleSlot,
} from "./types";

export {
  ORBIT_BOUNDS,
  P_GRID,
  E_GRID,
  K_GRID,
  GAMMA_GRID,
  OMEGA_GRID,
  FUTURE_MARGIN_MHZ,
  CLUSTER_COLORS,
  classIdOf,
  classLabelOf,
  periodClass,
  eccentricityClass,
  velocityClass,
} from "./taxonomy";

function formatClock(t: number): string {
  const h = Math.floor(t + 1e-9);
  const m = Math.round((t - h) * 60);
  if (m === 60) return `${String(h + 1).padStart(2, "0")}:00`;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** 由分类 id 稳定分配颜色（同一类在多次分析间颜色不变） */
export function colorForClass(classId: string): string {
  let h = 0;
  for (let i = 0; i < classId.length; i++) h = (Math.imul(h, 31) + classId.charCodeAt(i)) | 0;
  return CLUSTER_COLORS[Math.abs(h) % CLUSTER_COLORS.length];
}

const PRIMARY_COLOR = "#ffd479";
const CONTRAST_COLOR = "#6fe3ff";

/**
 * 主分析：遍历有界参数网格，按时间顺序做逐观测归因过滤，
 * 再按轨道分类聚合相容族、提取“最佳拟合 vs 最大分叉对照”两条强调轨道，
 * 给出未来频率范围与逐观测审计。
 */
export function analyzeFamily(
  observations: Observation[],
  schedule: ScheduleSlot[],
  f0 = 1420.4,
): FamilyAnalysis {
  const chronological = [...observations].sort((a, b) => a.epoch - b.epoch);

  const hypotheses: HypothesisState[] = [];
  let totalGrid = 0;

  for (const params of iterateGrid(f0)) {
    totalGrid++;
    const predicted: number[] = [];
    let alive = true;
    let excludedBy: string | undefined;
    let exclusionKind: HypothesisState["exclusionKind"];
    let exclusionDetail: string | undefined;
    let worstRatio = 0;

    for (let k = 0; k < chronological.length; k++) {
      const o = chronological[k];
      const priorSnr = priorSignalSnr(chronological, k);
      const result = evaluateObservation(params, o, priorSnr);
      predicted.push(result.fPred);
      if (o.peaks.length > 0) {
        let nearestRatio = Infinity;
        for (const p of o.peaks) {
          nearestRatio = Math.min(
            nearestRatio,
            Math.abs(p.frequency - result.fPred) / o.matchTol,
          );
        }
        worstRatio = Math.max(worstRatio, nearestRatio);
      }
      if (!result.pass) {
        alive = false;
        excludedBy = o.id;
        exclusionKind = result.kind;
        exclusionDetail = result.detail;
        break;
      }
    }

    hypotheses.push({
      params,
      predicted,
      worstRatio,
      alive,
      excludedBy,
      exclusionKind,
      exclusionDetail,
      classId: classIdOf(params),
      classLabel: classLabelOf(params),
    });
  }
  totalGrid = GRID_TOTAL;

  const alive = hypotheses
    .filter((h) => h.alive)
    .sort((a, b) => a.worstRatio - b.worstRatio);

  // ---- 逐观测审计：把“首次排除”归因到具体观测，并按轨道类汇总 ----
  const audits: ObservationAudit[] = chronological.map((o, idx) => {
    const [bandLo, bandHi] = [
      o.receiver.center - o.receiver.span / 2,
      o.receiver.center + o.receiver.span / 2,
    ];
    const firstFailures = hypotheses.filter((h) => h.excludedBy === o.id);
    const byClass = new Map<string, ObservationAudit["excludedClasses"][number]>();
    const constraintPreds: number[] = [];
    let weakCount = 0;

    for (const h of firstFailures) {
      const kind = h.exclusionKind ?? "detection-mismatch";
      const fAtObs = h.predicted[idx] ?? predictedFrequency(h.params, o.epoch);
      if (kind === "missing-in-coverage") constraintPreds.push(fAtObs);
      if (kind === "below-threshold") weakCount++;
      const existing = byClass.get(h.classId);
      if (existing) {
        existing.count++;
        existing.representativeF = fAtObs;
      } else {
        byClass.set(h.classId, {
          classId: h.classId,
          classLabel: h.classLabel,
          count: 1,
          representativeF: fAtObs,
          kind,
        });
      }
    }

    const excludedClasses = [...byClass.values()].sort((a, b) => b.count - a.count);
    const detected = o.peaks.length > 0;
    const priorSnr = priorSignalSnr(chronological, idx);

    let constraintBand: ObservationAudit["constraintBand"];
    if (constraintPreds.length > 0) {
      constraintBand = {
        lo: Math.min(...constraintPreds) - o.matchTol,
        hi: Math.max(...constraintPreds) + o.matchTol,
      };
    }
    const coverageOnly = !detected && constraintPreds.length === 0;

    const timeLabel = `T+${formatClock(o.epoch)}`;
    let summary: string;
    if (detected) {
      const peakText = o.peaks
        .map((p) => `${p.frequency.toFixed(4)} MHz（${p.snr.toFixed(1)}σ）`)
        .join("、");
      const top = excludedClasses.slice(0, 3).map((c) => `${c.classId} ${c.count} 个`);
      summary =
        `${o.slotId} ${timeLabel} 检出峰 ${peakText}；本次观测首次排除 ${firstFailures.length} 个网格轨道` +
        (top.length ? `：${top.join("；")}。` : "。");
    } else if (constraintPreds.length > 0) {
      const top = excludedClasses
        .filter((c) => c.kind === "missing-in-coverage")
        .slice(0, 3)
        .map((c) => `${c.classId} ${c.count} 个`);
      summary =
        `${o.slotId} ${timeLabel} 未检出超过 ${o.threshold.toFixed(1)}σ 门槛的峰；` +
        `${constraintPreds.length} 个预测落在覆盖 ${bandLo.toFixed(3)}–${bandHi.toFixed(3)} MHz 内、` +
        `按既往强度 ≈${priorSnr.toFixed(1)}σ 理应可见，被本次缺失排除` +
        (top.length ? `（${top.join("；")}）` : "") +
        `。未自动补峰。`;
    } else {
      summary =
        `${o.slotId} ${timeLabel} 未检出超过 ${o.threshold.toFixed(1)}σ 门槛的峰；` +
        `所有相关轨道预测均在实际读数范围 ${bandLo.toFixed(3)}–${bandHi.toFixed(3)} MHz 之外` +
        (weakCount > 0
          ? `，另有 ${weakCount} 个轨道因门槛高于信号强度暂不能排除`
          : "") +
        `；本次仅记录实际频段与覆盖，不做轨道排除，也不补峰。`;
    }

    return {
      observationId: o.id,
      slotId: o.slotId,
      epoch: o.epoch,
      bandLo,
      bandHi,
      driftBound: o.receiver.driftBound,
      threshold: o.threshold,
      detected,
      peaks: o.peaks,
      excludedCount: firstFailures.length,
      excludedClasses,
      constraintBand,
      coverageOnly,
      summary,
    };
  });

  const auditByObs = new Map(audits.map((a) => [a.observationId, a]));

  // ---- 按轨道类聚合相容族 ----
  const observedSlotIds = new Set(observations.map((o) => o.slotId));
  const futureSlots = schedule.filter((s) => !observedSlotIds.has(s.id));

  const groupMap = new Map<string, HypothesisState[]>();
  for (const h of alive) {
    const arr = groupMap.get(h.classId);
    if (arr) arr.push(h);
    else groupMap.set(h.classId, [h]);
  }

  const groups: FamilyGroup[] = [...groupMap.entries()]
    .map(([classId, members]) => {
      const best = [...members].sort((a, b) => a.worstRatio - b.worstRatio)[0];
      const paramRange = (key: "P" | "e" | "K" | "gamma"): [number, number] => {
        const vals = members.map((m) => m.params[key]);
        return [Math.min(...vals), Math.max(...vals)];
      };
      const future = futureSlots.map((s) => {
        const fs = members.map((m) => predictedFrequency(m.params, s.t));
        return { slotId: s.id, t: s.t, lo: Math.min(...fs), hi: Math.max(...fs) };
      });
      return {
        classId,
        classLabel: members[0].classLabel,
        color: colorForClass(classId),
        count: members.length,
        P: paramRange("P"),
        e: paramRange("e"),
        K: paramRange("K"),
        gamma: paramRange("gamma"),
        memberParams: members.map((m) => m.params),
        representative: best.params,
        future,
      };
    })
    .sort((a, b) => b.count - a.count);

  // ---- 两条强调对照轨道：最佳拟合解 A 与在最近未来窗口分叉最大的异质类代表 B ----
  const highlights: HighlightTrack[] = [];
  if (alive.length > 0) {
    const primary = alive[0];
    const primaryAt = (t: number) => predictedFrequency(primary.params, t);
    highlights.push({
      id: "hl-primary",
      label: "最佳拟合解 A",
      color: PRIMARY_COLOR,
      role: "primary",
      params: primary.params,
      note: `与全部已拍频谱残差最小的相容轨道（${primary.classId}）`,
      futureF: futureSlots.map((s) => primaryAt(s.t)),
    });

    if (futureSlots.length > 0 && groups.length > 1) {
      const firstFuture = futureSlots[0];
      const p0 = primaryAt(firstFuture.t);
      let rivalGroup: FamilyGroup | undefined;
      let rivalSplit = 0.03;
      for (const g of groups) {
        if (g.classId === primary.classId) continue;
        const repF = predictedFrequency(g.representative, firstFuture.t);
        const split = Math.abs(repF - p0);
        if (split > rivalSplit) {
          rivalSplit = split;
          rivalGroup = g;
        }
      }
      if (rivalGroup) {
        highlights.push({
          id: "hl-contrast",
          label: "对照解 B · 短窗同斜线",
          color: CONTRAST_COLOR,
          role: "contrast",
          params: rivalGroup.representative,
          note: `在 W01–W03 短弧上与 A 近似同一条斜线，但在 ${firstFuture.id}（${formatClock(firstFuture.t)}）预测相差约 ${rivalSplit.toFixed(3)} MHz；属「${rivalGroup.classId}」，族内 ${rivalGroup.count} 个网格轨道`,
          futureF: futureSlots.map((s) => predictedFrequency(rivalGroup!.representative, s.t)),
        });
      }
    }
  }

  // ---- 未来窗口频率范围（全部相容网格点包络 + 误差膨胀） ----
  const futureRanges = futureSlots.map((s) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const h of alive) {
      const f = predictedFrequency(h.params, s.t);
      lo = Math.min(lo, f);
      hi = Math.max(hi, f);
    }
    if (!Number.isFinite(lo)) {
      const f = highlights[0]
        ? predictedFrequency(highlights[0].params, s.t)
        : 1420.4;
      lo = hi = f;
    }
    return {
      slotId: s.id,
      t: s.t,
      lo,
      hi,
      loTol: lo - FUTURE_MARGIN_MHZ,
      hiTol: hi + FUTURE_MARGIN_MHZ,
      memberCount: alive.length,
    };
  });

  // ---- 全日程时间轴包络（供总图） ----
  const envelope = schedule.map((s) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const h of alive) {
      const f = predictedFrequency(h.params, s.t);
      lo = Math.min(lo, f);
      hi = Math.max(hi, f);
    }
    if (!Number.isFinite(lo)) {
      const f = highlights[0] ? predictedFrequency(highlights[0].params, s.t) : 1420.4;
      return { t: s.t, lo: f, hi: f };
    }
    return { t: s.t, lo, hi };
  });

  // 收敛判据：所有相容点已落入同一分类，或最大类占比 ≥ 80% 且其下一窗口包络很窄
  const topGroup = groups[0];
  const nextFuture = topGroup?.future[0];
  const dominant =
    !!topGroup &&
    alive.length > 0 &&
    topGroup.count / alive.length >= 0.8 &&
    !!nextFuture &&
    nextFuture.hi - nextFuture.lo <= 0.06;
  const converged = groups.length === 1 || dominant;

  return {
    totalGrid,
    aliveCount: alive.length,
    excludedCount: totalGrid - alive.length,
    hypotheses,
    alive,
    groups,
    highlights,
    futureRanges,
    audits,
    auditByObs,
    envelope,
    converged,
    unresolved: !converged,
  };
}

/** 给定轨道集合，计算某未来时刻的预测区间（用于调带时的实时提示） */
export function predictionRangeAt(
  hypotheses: HypothesisState[],
  t: number,
  margin = FUTURE_MARGIN_MHZ,
): { lo: number; hi: number } | null {
  if (hypotheses.length === 0) return null;
  let lo = Infinity;
  let hi = -Infinity;
  for (const h of hypotheses) {
    const f = predictedFrequency(h.params, t);
    lo = Math.min(lo, f);
    hi = Math.max(hi, f);
  }
  return { lo: lo - margin, hi: hi + margin };
}
