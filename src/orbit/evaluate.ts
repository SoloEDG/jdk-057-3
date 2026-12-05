import { predictedFrequency } from "./kepler";
import type { ExclusionKind, Observation, OrbitParams } from "./types";

/** 既往检出峰的最强 SNR 中位数（用于缺失观测的预期可见性判断） */
export function priorSignalSnr(observations: Observation[], index: number): number {
  const snrs: number[] = [];
  for (let i = 0; i < index; i++) {
    if (observations[i].peaks.length > 0) {
      snrs.push(Math.max(...observations[i].peaks.map((p) => p.snr)));
    }
  }
  if (snrs.length === 0) return 6.5; // 无既往检出时的保守默认
  snrs.sort((a, b) => a - b);
  return snrs[Math.floor(snrs.length / 2)];
}

export function bandOf(o: Observation): [number, number] {
  return [o.receiver.center - o.receiver.span / 2, o.receiver.center + o.receiver.span / 2];
}

export interface EvalResult {
  pass: boolean;
  fPred: number;
  kind?: ExclusionKind;
  detail?: string;
}

/** 评估单个轨道假设对单次观测的相容性（检出→峰匹配；缺失→覆盖+门槛约束） */
export function evaluateObservation(
  p: OrbitParams,
  o: Observation,
  priorSnr: number,
): EvalResult {
  const fPred = predictedFrequency(p, o.epoch);
  const tol = o.matchTol;
  const [lo, hi] = bandOf(o);

  if (o.peaks.length > 0) {
    let nearest = Infinity;
    for (const peak of o.peaks) nearest = Math.min(nearest, Math.abs(peak.frequency - fPred));
    const matched = o.peaks.some((peak) => Math.abs(peak.frequency - fPred) <= tol);
    if (matched) return { pass: true, fPred };
    const peakDesc = o.peaks.map((pk) => pk.frequency.toFixed(4)).join(" / ");
    return {
      pass: false,
      fPred,
      kind: "detection-mismatch",
      detail: `预测 ${fPred.toFixed(4)} MHz 与实测峰 ${peakDesc} MHz 最近偏差 ${nearest.toFixed(4)} MHz > 容差 ±${tol.toFixed(4)}`,
    };
  }

  // 无检出：先看预测是否落在本次实际覆盖（含容差）内
  if (fPred + tol < lo || fPred - tol > hi) {
    return { pass: true, fPred }; // 覆盖之外，本次观测无约束
  }
  // 落在覆盖内：按当次门槛与既往信号强度判断是否“理应可见”
  if (priorSnr >= o.threshold) {
    return {
      pass: false,
      fPred,
      kind: "missing-in-coverage",
      detail: `预测 ${fPred.toFixed(4)} MHz 位于读数范围 ${lo.toFixed(3)}–${hi.toFixed(3)} MHz 内；既往信号强度 ≈${priorSnr.toFixed(1)}σ ≥ 本次门槛 ${o.threshold.toFixed(1)}σ，却无峰`,
    };
  }
  return {
    pass: true,
    fPred,
    kind: "below-threshold",
    detail: `预测在覆盖内，但本次门槛 ${o.threshold.toFixed(1)}σ 高于既往信号强度 ≈${priorSnr.toFixed(1)}σ，缺失不能排除`,
  };
}

/** 连续参数轨道对全部观测是否硬相容（用于精修解复验） */
export function isCompatibleWithAll(p: OrbitParams, observations: Observation[]): boolean {
  const chronological = [...observations].sort((a, b) => a.epoch - b.epoch);
  for (let k = 0; k < chronological.length; k++) {
    const o = chronological[k];
    const result = evaluateObservation(p, o, priorSignalSnr(chronological, k));
    if (!result.pass) return false;
  }
  return true;
}

/** 单次观测频率不确定度 σ（MHz，峰定位 + 已知漂移误差） */
export function observationSigma(o: Observation): number {
  const binWidth = o.receiver.span / 128;
  return Math.hypot(0.18 * binWidth, o.receiver.driftBound);
}
