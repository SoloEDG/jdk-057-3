import type { OrbitBounds, OrbitParams } from "./types";

/** 任务允许的天体参数有限范围（假设空间边界，界面原样展示） */
export const ORBIT_BOUNDS: OrbitBounds = {
  P: [10, 24], // 轨道周期（小时）
  e: [0, 0.6], // 偏心率
  K: [30, 95], // 视向速度半振幅（km/s）
  gamma: [-25, 25], // 系统视向速度（km/s）
  omegaCount: 4,
  phaseSteps: 32,
};

/** 离散参数网格（真值取在网格节点附近/节点上，保证真实轨道落在族内） */
export const P_GRID = [10, 11, 12.5, 14, 15.5, 17, 19, 21, 24];
export const E_GRID = [0, 0.1, 0.22, 0.35, 0.48, 0.6];
export const K_GRID = [35, 45, 55, 65, 75, 85, 95];
export const GAMMA_GRID = [-20, -10, 0, 10, 20];
export const OMEGA_GRID = [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2];

/** 未来预测包络的额外不确定性膨胀（MHz，接收机漂移+模型余量） */
export const FUTURE_MARGIN_MHZ = 0.02;

export const CLUSTER_COLORS = [
  "#7fd4ff",
  "#e4c173",
  "#b49bff",
  "#7fe0b0",
  "#ff9d7a",
  "#f08fc0",
  "#8ad0c9",
];

export function periodClass(P: number): string {
  if (P <= 13.5) return "短周期";
  if (P <= 18) return "中周期";
  return "长周期";
}
export function eccentricityClass(e: number): string {
  if (e < 0.12) return "近圆";
  if (e < 0.4) return "中等偏心";
  return "高偏心";
}
export function velocityClass(K: number): string {
  if (K < 55) return "低视向速度";
  if (K < 80) return "中视向速度";
  return "高视向速度";
}
export function classIdOf(p: OrbitParams): string {
  return `${periodClass(p.P)}·${eccentricityClass(p.e)}·${velocityClass(p.K)}`;
}
export function classLabelOf(p: OrbitParams): string {
  return `${periodClass(p.P)}轨道 / ${eccentricityClass(p.e)} / ${velocityClass(p.K)}（P≈${p.P.toFixed(1)}h, e≈${p.e.toFixed(2)}, K≈${p.K}km/s）`;
}

export function* iterateGrid(f0: number): Generator<OrbitParams> {
  for (const P of P_GRID) {
    for (const e of E_GRID) {
      for (const K of K_GRID) {
        for (const gamma of GAMMA_GRID) {
          for (const omega of OMEGA_GRID) {
            for (let k = 0; k < ORBIT_BOUNDS.phaseSteps; k++) {
              yield {
                P,
                e,
                K,
                gamma,
                omega,
                m0: (2 * Math.PI * k) / ORBIT_BOUNDS.phaseSteps,
                f0,
              };
            }
          }
        }
      }
    }
  }
}

/** 网格候选总数 */
export const GRID_TOTAL =
  P_GRID.length *
  E_GRID.length *
  K_GRID.length *
  GAMMA_GRID.length *
  OMEGA_GRID.length *
  ORBIT_BOUNDS.phaseSteps;
