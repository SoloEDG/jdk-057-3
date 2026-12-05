// 轨道追踪任务的共享类型定义

/** 一个开普勒轨道假设（径向速度多普勒模型） */
export interface OrbitParams {
  /** 轨道周期 P（小时） */
  P: number;
  /** 偏心率 e ∈ [0, 0.6] */
  e: number;
  /** 视向速度半振幅 K（km/s） */
  K: number;
  /** 系统视向速度 γ（km/s） */
  gamma: number;
  /** 近星点经度 ω（弧度） */
  omega: number;
  /** t = 0 时刻的平近点角 m0（弧度） */
  m0: number;
  /** 静止频率 f0（MHz） */
  f0: number;
}

/** 允许的天体参数有限范围（任务假设空间边界） */
export interface OrbitBounds {
  P: [number, number];
  e: [number, number];
  K: [number, number];
  gamma: [number, number];
  omegaCount: number;
  phaseSteps: number;
}

/** 接收机硬件预设：频率读数范围可调，漂移误差为已知标定值 */
export interface ReceiverHardware {
  id: string;
  name: string;
  /** 已知线性漂移率（MHz/h，接收频率刻度漂移） */
  driftRate: number;
  /** 已知漂移/标定误差界（MHz，1σ 等效或最大残差包络） */
  driftBound: number;
  /** 说明 */
  note: string;
}

/** 一次观测实际使用的接收机读数配置（不可变记录） */
export interface ReceiverReading {
  hardwareId: string;
  hardwareName: string;
  center: number; // MHz 读数中心
  span: number; // MHz 读数总宽
  driftRate: number; // MHz/h
  driftBound: number; // MHz 已知漂移误差
}

export interface Peak {
  /** 插值后的峰频率（MHz，接收机读数坐标） */
  frequency: number;
  /** 峰的标准化信噪比（相对共加谱噪声 MAD） */
  snr: number;
  /** 峰所在 bin 索引 */
  index: number;
}

export interface SpectrumRow {
  /** 该行对应的实际时刻（任务小时） */
  time: number;
  /** 128 个 bin 的强度（已标准化为 σ 单位的噪声 + 信号） */
  bins: number[];
}

/** 一次已拍频谱（观测记录） */
export interface Observation {
  id: string;
  /** 对应日程窗口 id */
  slotId: string;
  /** 实际积分开始/中心/结束时刻（任务小时） */
  start: number;
  epoch: number;
  end: number;
  duration: number;
  /** 实际频率读数范围 */
  receiver: ReceiverReading;
  /** 该行频谱（瀑布） */
  rows: SpectrumRow[];
  /** 共加谱上按当次门槛检出的峰（真实数据；缺失时为空数组，绝不补峰） */
  peaks: Peak[];
  /** 本次观测使用的检出门槛（σ） */
  threshold: number;
  /** 频率匹配容差（MHz，含峰定位与已知漂移误差） */
  matchTol: number;
  /** 本次数据使用的随机种子（可复核复现） */
  seed: number;
  /** 是否为任务开始前的历史观测 */
  historical: boolean;
}

export interface ScheduleSlot {
  id: string;
  /** 窗口中心实际时刻（任务小时） */
  t: number;
  /** 积分时长（小时） */
  duration: number;
  /** 窗口编号（人类可读） */
  label: string;
  /** 任务简报中的角色 */
  role: "history" | "next" | "future";
}

export type ExclusionKind = "detection-mismatch" | "missing-in-coverage" | "below-threshold";

/** 单个网格轨道假设的分析状态 */
export interface HypothesisState {
  params: OrbitParams;
  /** 各次观测的预测频率（与 observations 同序） */
  predicted: number[];
  /** 最大归一化残差（相对匹配容差） */
  worstRatio: number;
  alive: boolean;
  /** 首次排除它的观测 id（归因） */
  excludedBy?: string;
  exclusionKind?: ExclusionKind;
  /** 排除时的细节 */
  exclusionDetail?: string;
  /** 分类标签（用于“哪类轨道”核对） */
  classId: string;
  classLabel: string;
}

export interface ClassExclusion {
  classId: string;
  classLabel: string;
  count: number;
  /** 该类被本次观测排除的代表预测频率 */
  representativeF: number;
  kind: ExclusionKind;
}

/** 一次观测的事件审计（哪次观测排除了哪类轨道） */
export interface ObservationAudit {
  observationId: string;
  slotId: string;
  epoch: number;
  bandLo: number;
  bandHi: number;
  driftBound: number;
  threshold: number;
  detected: boolean;
  peaks: Peak[];
  /** 本次观测首次排除的网格假设数 */
  excludedCount: number;
  /** 因本次观测而仍存活/被排除的分类汇总 */
  excludedClasses: ClassExclusion[];
  /** 非检出时：落在覆盖内却应可见的预测区间（约束带） */
  constraintBand?: { lo: number; hi: number };
  /** 非检出且所有预测都在覆盖外 → 仅覆盖记录、无轨道约束 */
  coverageOnly: boolean;
  /** 人读摘要 */
  summary: string;
}

export interface OrbitCluster {
  id: string;
  label: string;
  color: string;
  memberCount: number;
  /** 簇内参数范围 */
  P: [number, number];
  e: [number, number];
  K: [number, number];
  gamma: [number, number];
  /** 簇代表轨道（连续精修后的最佳拟合） */
  representative: OrbitParams;
  /** 归属于该簇的全部相容网格轨道（族曲线束） */
  memberParams: OrbitParams[];
  /** 代表轨道在各未来窗口的预测频率 */
  futureF: number[];
  /** 该簇在某时刻的预测频率（代表轨道） */
  predictAt: (t: number) => number;
  /** 连续精修后的拟合卡方（越小越好） */
  fitChi2?: number;
}

/** 按轨道分类（周期/偏心/视向速度档位）聚合的相容族 */
export interface FamilyGroup {
  classId: string;
  classLabel: string;
  color: string;
  count: number;
  P: [number, number];
  e: [number, number];
  K: [number, number];
  gamma: [number, number];
  /** 该类全部相容网格轨道（用于绘制曲线束） */
  memberParams: OrbitParams[];
  /** 类内残差最小的代表轨道 */
  representative: OrbitParams;
  /** 各未来窗口上该类的预测包络 */
  future: { slotId: string; t: number; lo: number; hi: number }[];
}

/** 总图上加粗强调的对照轨道（最佳拟合解 / 最大分叉对照解） */
export interface HighlightTrack {
  id: string;
  label: string;
  color: string;
  role: "primary" | "contrast";
  params: OrbitParams;
  note: string;
  /** 该强调轨道在各未来窗口的预测频率 */
  futureF: number[];
}

export interface FutureRange {
  slotId: string;
  t: number;
  lo: number;
  hi: number;
  /** 容差膨胀后的范围 */
  loTol: number;
  hiTol: number;
  memberCount: number;
}

export interface FamilyAnalysis {
  totalGrid: number;
  aliveCount: number;
  excludedCount: number;
  hypotheses: HypothesisState[];
  alive: HypothesisState[];
  /** 按轨道类聚合的相容族（稳定分类，供面板与审计核对） */
  groups: FamilyGroup[];
  /** 总图加粗的两条对照轨道（最佳拟合 + 最大分叉对照） */
  highlights: HighlightTrack[];
  futureRanges: FutureRange[];
  audits: ObservationAudit[];
  /** 每个观测 id → 审计 */
  auditByObs: Map<string, ObservationAudit>;
  /** 存活族在全部日程时刻的包络（含历史与未来） */
  envelope: { t: number; lo: number; hi: number }[];
  converged: boolean;
  unresolved: boolean;
}

export interface LogEntry {
  id: string;
  /** 任务时钟（小时） */
  clock: number;
  /** 展示用时刻 */
  epochLabel: string;
  kind: "capture" | "constraint" | "resolve" | "system" | "tuning" | "reset" | "export";
  text: string;
  observationId?: string;
  slotId?: string;
  /** 结构化审计摘要，供事件面板/导出核对 */
  audit?: ObservationAudit;
  /** 结果语义色 */
  tone?: "info" | "good" | "warn" | "bad";
}
