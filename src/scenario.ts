import { predictedFrequency, REST_FREQUENCY_MHZ } from "./orbit/kepler";
import type {
  Observation,
  OrbitParams,
  ReceiverHardware,
  ReceiverReading,
  ScheduleSlot,
} from "./orbit/types";
import { buildObservation } from "./spectrum/generate";

/**
 * 固定任务场景（本地合成，确定性可复核）。
 *
 * 时间轴单位为任务小时（T+HH:MM）。10 个预定观测窗口：
 * W01–W03 为任务开始前已拍频谱（短弧上近似同一条斜线）；
 * W04 是玩家可选择的第一个未发生窗口——两条候选轨道族在此预测分叉；
 * W05–W10 为后续可选验证窗口。每次验证实际占用一个剩余窗口。
 */
export const MISSION = {
  name: "伴星多普勒窄带追踪",
  f0: REST_FREQUENCY_MHZ,
  integrationHours: 0.1, // 每次积分 6 分钟（16 个频谱行）
  initialThreshold: 5.0,
  defaultCenter: 1420.4,
  defaultSpan: 1.6,
};

export const SCHEDULE: ScheduleSlot[] = [
  { id: "W01", label: "窗口 01", t: 1.0, duration: MISSION.integrationHours, role: "history" },
  { id: "W02", label: "窗口 02", t: 2.6, duration: MISSION.integrationHours, role: "history" },
  { id: "W03", label: "窗口 03", t: 4.2, duration: MISSION.integrationHours, role: "history" },
  { id: "W04", label: "窗口 04", t: 6.0, duration: MISSION.integrationHours, role: "next" },
  { id: "W05", label: "窗口 05", t: 8.0, duration: MISSION.integrationHours, role: "future" },
  { id: "W06", label: "窗口 06", t: 10.5, duration: MISSION.integrationHours, role: "future" },
  { id: "W07", label: "窗口 07", t: 13.0, duration: MISSION.integrationHours, role: "future" },
  { id: "W08", label: "窗口 08", t: 15.5, duration: MISSION.integrationHours, role: "future" },
  { id: "W09", label: "窗口 09", t: 18.0, duration: MISSION.integrationHours, role: "future" },
  { id: "W10", label: "窗口 10", t: 21.0, duration: MISSION.integrationHours, role: "future" },
];

/** 接收器硬件预设：漂移误差为已知标定值（界面与容差计算使用） */
export const RECEIVER_HARDWARE: ReceiverHardware[] = [
  {
    id: "hx",
    name: "高稳窄带 RX-H",
    driftRate: 0.002,
    driftBound: 0.004,
    note: "本振高稳，漂移误差 ±0.004 MHz；窄带读数，覆盖小、定位精。",
  },
  {
    id: "std",
    name: "标准 RX-S",
    driftRate: 0.006,
    driftBound: 0.012,
    note: "任务主力接收机，已知漂移误差 ±0.012 MHz（漂移率 0.006 MHz/h）。",
  },
  {
    id: "wide",
    name: "宽域 RX-W",
    driftRate: 0.012,
    driftBound: 0.03,
    note: "宽频普查接收机，漂移误差 ±0.030 MHz；覆盖大、容差宽。",
  },
];

export const SLOT_SEEDS: Record<string, number> = {
  W01: 101,
  W02: 202,
  W03: 303,
  W04: 404,
  W05: 505,
  W06: 606,
  W07: 707,
  W08: 808,
  W09: 909,
  W10: 1010,
};

/**
 * 隐藏真值：一颗带伴星的窄带信标，其频率随伴星视向速度按开普勒轨道弯曲漂移。
 * 选定参数（离线脚本 /workspace/scratch/verify-final.mjs 全流程验证）：
 * P=14h、e=0.35、K=65km/s、γ=0、ω=0、m0=π/8（网格节点）。
 * 该轨道在 W01–W03 短弧上近似直线；与「短周期·高偏心·低视向速度」对照解
 * 在 W04 预测相差约 0.285 MHz；默认宽带验证 W04 即检出并排除 491 个网格候选，
 * 连续验证至 W07 后相容网格点收敛为唯一轨道类。
 */
export const TRUTH: OrbitParams = {
  P: 14,
  e: 0.35,
  K: 65,
  gamma: 0,
  omega: 0,
  m0: (2 * Math.PI * 2) / 32,
  f0: MISSION.f0,
};

export interface ReceiverDraft {
  hardwareId: string;
  center: number;
  span: number;
  threshold: number;
}

export const DEFAULT_DRAFT: ReceiverDraft = {
  hardwareId: "std",
  center: MISSION.defaultCenter,
  span: MISSION.defaultSpan,
  threshold: MISSION.initialThreshold,
};

export function hardwareById(id: string): ReceiverHardware {
  return RECEIVER_HARDWARE.find((h) => h.id === id) ?? RECEIVER_HARDWARE[1];
}

/** 由硬件预设与读数配置构造不可变接收机读数记录 */
export function makeReading(hardwareId: string, center: number, span: number): ReceiverReading {
  const hw = hardwareById(hardwareId);
  return {
    hardwareId: hw.id,
    hardwareName: hw.name,
    center,
    span,
    driftRate: hw.driftRate,
    driftBound: hw.driftBound,
  };
}

/** 把玩家草稿落成一次观测的不可变接收机读数记录 */
export function readingFromDraft(draft: ReceiverDraft): ReceiverReading {
  return makeReading(draft.hardwareId, draft.center, draft.span);
}

/**
 * 任务开始时已拍的三次历史频谱。
 * 读数范围按当时操作员对轨道的初步对准设置（各不相同），
 * 漂移误差分别来自所用接收机；数据由给定真值确定性合成。
 */
export function createInitialObservations(truth: OrbitParams = TRUTH): Observation[] {
  const f1 = predictedFrequency(truth, SCHEDULE[0].t);
  const f3 = predictedFrequency(truth, SCHEDULE[2].t);
  const r1 = makeReading("std", Math.round(f1 * 100) / 100, 1.0);
  const r2 = makeReading("wide", MISSION.defaultCenter, 2.0);
  const r3 = makeReading("std", Math.round(f3 * 100) / 100, 1.0);
  return [
    buildObservation({
      slot: SCHEDULE[0],
      receiver: r1,
      threshold: MISSION.initialThreshold,
      truthParams: truth,
      seed: SLOT_SEEDS.W01,
      historical: true,
      id: "obs-W01",
    }),
    buildObservation({
      slot: SCHEDULE[1],
      receiver: r2,
      threshold: MISSION.initialThreshold,
      truthParams: truth,
      seed: SLOT_SEEDS.W02,
      historical: true,
      id: "obs-W02",
    }),
    buildObservation({
      slot: SCHEDULE[2],
      receiver: r3,
      threshold: MISSION.initialThreshold,
      truthParams: truth,
      seed: SLOT_SEEDS.W03,
      historical: true,
      id: "obs-W03",
    }),
  ];
}
