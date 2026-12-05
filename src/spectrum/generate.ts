import {
  BIN_COUNT,
  frequencyAtBin,
  gaussian,
  matchTolerance,
  mulberry32,
  predictedFrequency,
} from "../orbit/kepler";
import type { Observation, Peak, ReceiverReading, ScheduleSlot, SpectrumRow } from "../orbit/types";

/** 共加谱中窄带信号的单行列幅度（σ 单位）；16 行共加后 SNR 约 8–12 */
const ROW_SIGNAL_AMPLITUDE = 3.1;
const ROW_COUNT = 16;

/**
 * 生成一次观测的原始频谱（确定性、可复核）。
 * 信号只在真实轨道预测频率处出现；噪声与接收器漂移误差按种子合成。
 */
export function synthesizeRows(
  truth: { params: Parameters<typeof predictedFrequency>[0] },
  slot: ScheduleSlot,
  receiver: ReceiverReading,
  seed: number,
): { rows: SpectrumRow[]; driftOffset: number } {
  const rng = mulberry32(seed);
  // 接收器残余漂移误差：落在已知漂移误差界内的确定性实现（分析侧只知道误差界）
  const driftOffset = (rng() * 2 - 1) * receiver.driftBound;
  const rows: SpectrumRow[] = [];
  const rowDt = slot.duration / ROW_COUNT;
  const binWidth = receiver.span / BIN_COUNT;
  const lineSigma = Math.max(binWidth * 0.85, 0.0035);
  const tStart = slot.t - slot.duration / 2;

  for (let r = 0; r < ROW_COUNT; r++) {
    const time = tStart + (r + 0.5) * rowDt;
    // 轨道多普勒频率（行内时刻）
    const orbitF = predictedFrequency(truth.params, time);
    // 接收器漂移率导致的频率刻度随时间偏移（相对窗口中心）
    const rxDriftShift = receiver.driftRate * (time - slot.t);
    // 残余标定漂移（整次观测一个实现）
    const apparentF = orbitF + rxDriftShift + driftOffset;

    const bins: number[] = new Array(BIN_COUNT);
    for (let i = 0; i < BIN_COUNT; i++) {
      const f = frequencyAtBin(receiver.center, receiver.span, i);
      let intensity = gaussian(rng); // 噪声基底 ~ N(0,1)
      const dF = f - apparentF;
      intensity += ROW_SIGNAL_AMPLITUDE * Math.exp(-(dF * dF) / (2 * lineSigma * lineSigma));
      bins[i] = intensity;
    }
    rows.push({ time, bins });
  }
  return { rows, driftOffset };
}

/** 共加（平均）频谱 */
export function coaddSpectrum(rows: SpectrumRow[]): number[] {
  const out = new Array<number>(BIN_COUNT).fill(0);
  for (const row of rows) {
    for (let i = 0; i < BIN_COUNT; i++) out[i] += row.bins[i];
  }
  for (let i = 0; i < BIN_COUNT; i++) out[i] /= rows.length;
  return out;
}

/** 用 MAD 估计噪声 σ（对共加谱） */
export function robustNoiseSigma(spectrum: number[]): number {
  const sorted = [...spectrum].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const deviations = spectrum.map((v) => Math.abs(v - median)).sort((a, b) => a - b);
  const mad = deviations[Math.floor(deviations.length / 2)];
  return Math.max(1e-6, 1.4826 * mad);
}

/**
 * 从真实共加谱中提取超过门槛的峰（插值频率 + SNR）。
 * 只报告数据中实际存在的峰；没有峰时返回空数组——调用方不得补峰。
 */
export function extractPeaks(
  spectrum: number[],
  receiver: ReceiverReading,
  thresholdSigma: number,
): Peak[] {
  const sigma = robustNoiseSigma(spectrum);
  const baseline = spectrum.reduce((a, b) => a + b, 0) / spectrum.length;
  const peaks: Peak[] = [];
  for (let i = 1; i < BIN_COUNT - 1; i++) {
    const y0 = spectrum[i - 1];
    const y1 = spectrum[i];
    const y2 = spectrum[i + 1];
    if (!(y1 > y0 && y1 >= y2)) continue; // 局部极大
    const snr = (y1 - baseline) / sigma;
    if (snr < thresholdSigma) continue; // 门槛
    // 抛物线插值（bin 偏移）
    const denom = y0 - 2 * y1 + y2;
    let delta = 0;
    if (Math.abs(denom) > 1e-9) delta = (0.5 * (y0 - y2)) / denom;
    delta = Math.max(-1, Math.min(1, delta));
    const indexFloat = i + delta;
    const frequency =
      receiver.center -
      receiver.span / 2 +
      ((indexFloat + 0.5) / BIN_COUNT) * receiver.span;
    peaks.push({ frequency, snr, index: i });
  }
  // 相邻峰过近时只保留 SNR 最高者（窄带单信号场景；合并窗约 4 个 bin）
  peaks.sort((a, b) => b.snr - a.snr);
  const mergeWidth = (receiver.span / BIN_COUNT) * 4;
  const kept: Peak[] = [];
  for (const p of peaks) {
    if (!kept.some((k) => Math.abs(k.frequency - p.frequency) < mergeWidth)) {
      kept.push(p);
    }
  }
  return kept.sort((a, b) => a.index - b.index);
}

let observationCounter = 0;

/** 构造一次完整观测记录（玩家验证或历史回放共用） */
export function buildObservation(input: {
  slot: ScheduleSlot;
  receiver: ReceiverReading;
  threshold: number;
  truthParams: Parameters<typeof predictedFrequency>[0];
  seed: number;
  historical: boolean;
  id?: string;
}): Observation {
  const { slot, receiver, threshold, truthParams, seed, historical, id } = input;
  const { rows } = synthesizeRows({ params: truthParams }, slot, receiver, seed);
  const spectrum = coaddSpectrum(rows);
  const peaks = extractPeaks(spectrum, receiver, threshold);
  const obsId = id ?? `obs-${slot.id}-${observationCounter++}`;
  return {
    id: obsId,
    slotId: slot.id,
    start: slot.t - slot.duration / 2,
    epoch: slot.t,
    end: slot.t + slot.duration / 2,
    duration: slot.duration,
    receiver: { ...receiver },
    rows,
    peaks,
    threshold,
    matchTol: matchTolerance(receiver.span, receiver.driftBound),
    seed,
    historical,
  };
}
