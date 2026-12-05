import type { OrbitParams } from "./types";

/** 光速 km/s */
export const C_KMS = 299792.458;
/** 固定静止频率 MHz（1420.4 MHz 附近的人工窄带信标） */
export const REST_FREQUENCY_MHZ = 1420.4;
/** 频谱 bin 数 */
export const BIN_COUNT = 128;

/** 任务时刻格式化：t（小时）→ T+HH:MM */
export function formatEpoch(t: number): string {
  const sign = t < 0 ? "-" : "+";
  const abs = Math.abs(t);
  const h = Math.floor(abs + 1e-9);
  const m = Math.round((abs - h) * 60);
  const mm = m === 60 ? 0 : m;
  const hh = m === 60 ? h + 1 : h;
  return `T${sign}${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export function formatMHz(v: number, digits = 4): string {
  return v.toFixed(digits);
}

/** 开普勒方程求解 E（弧度），牛顿迭代 */
export function solveKepler(M: number, e: number): number {
  // 归一化到 [-π, π] 附近，加快收敛
  let m = M % (2 * Math.PI);
  if (m > Math.PI) m -= 2 * Math.PI;
  if (m < -Math.PI) m += 2 * Math.PI;
  let E = e < 0.8 ? m + e * Math.sin(m) : m;
  for (let i = 0; i < 12; i++) {
    const f = E - e * Math.sin(E) - m;
    const fp = 1 - e * Math.cos(E);
    const dE = f / fp;
    E -= dE;
    if (Math.abs(dE) < 1e-10) break;
  }
  return E;
}

/**
 * 视线方向径向速度（km/s，正=远离）。
 * v_r(t) = γ + K [ cos(ν(t)+ω) + e cos ω ]
 */
export function radialVelocity(o: OrbitParams, t: number): number {
  const meanAnomaly = o.m0 + (2 * Math.PI * t) / o.P;
  const E = solveKepler(meanAnomaly, o.e);
  const sqrtTerm = Math.sqrt(Math.max(0, 1 - o.e * o.e));
  const nu =
    2 *
    Math.atan2(
      Math.sqrt(1 + o.e) * Math.sin(E / 2),
      Math.sqrt(1 - o.e) * Math.cos(E / 2),
    );
  return o.gamma + o.K * (Math.cos(nu + o.omega) + o.e * Math.cos(o.omega));
}

/** 轨道在时刻 t 预测的接收频率（MHz，非相对论多普勒） */
export function predictedFrequency(o: OrbitParams, t: number): number {
  const vr = radialVelocity(o, t);
  return o.f0 * (1 - vr / C_KMS);
}

/** bin 中心频率 */
export function frequencyAtBin(center: number, span: number, index: number): number {
  return center - span / 2 + ((index + 0.5) / BIN_COUNT) * span;
}

/** 频率对应的 bin 索引（夹取到合法范围） */
export function indexAtFrequency(center: number, span: number, frequency: number): number {
  const lo = center - span / 2;
  const idx = Math.floor(((frequency - lo) / span) * BIN_COUNT);
  return Math.max(0, Math.min(BIN_COUNT - 1, idx));
}

/** 频率测量容差：峰定位误差 + 接收器已知漂移误差（95% 匹配窗） */
export function matchTolerance(span: number, driftBound: number): number {
  const binWidth = span / BIN_COUNT;
  const peakLoc = 0.18 * binWidth; // 插值峰定位不确定度
  const sigma = Math.hypot(peakLoc, driftBound);
  return 2 * sigma;
}

/** 确定性伪随机数生成器（mulberry32） */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Box–Muller 标准正态 */
export function gaussian(rng: () => number): number {
  const u = Math.max(1e-12, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
