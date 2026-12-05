import { formatEpoch, formatMHz } from "../../orbit/kepler";
import type { FamilyAnalysis, LogEntry, Observation } from "../../orbit/types";

function download(filename: string, content: string, mime = "text/markdown;charset=utf-8") {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** 导出可核对的事件日志（Markdown）：逐条观测的实际时刻、频段、漂移误差、排除归因 */
export function exportMissionLog(
  entries: LogEntry[],
  observations: Observation[],
  family: FamilyAnalysis,
): void {
  const lines: string[] = [];
  lines.push("# 伴星轨道窄带信号追踪 · 事件与核对日志");
  lines.push("");
  lines.push(`导出时间：${new Date().toISOString()}`);
  lines.push(`参数假设边界：P ∈ [10,24] h；e ∈ [0,0.60]；K ∈ [30,95] km/s；γ ∈ [-25,25] km/s`);
  lines.push(
    `网格候选 ${family.totalGrid}；当前相容 ${family.aliveCount}；轨道类 ${family.groups.length} 个；` +
      (family.converged ? "已收敛为单一主导类。" : "仍存在未决解释。"),
  );
  lines.push("");
  lines.push("## 观测记录（实际时刻 / 频率读数范围 / 接收器已知漂移误差）");
  lines.push("");
  lines.push("| 窗口 | 实际时刻 | 积分窗 (h) | 读数范围 MHz | 接收机 | 漂移误差 ±MHz | 门槛 σ | 检出峰 MHz@σ |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const o of [...observations].sort((a, b) => a.epoch - b.epoch)) {
    const lo = o.receiver.center - o.receiver.span / 2;
    const hi = o.receiver.center + o.receiver.span / 2;
    const peaks = o.peaks.length
      ? o.peaks.map((p) => `${formatMHz(p.frequency)}@${p.snr.toFixed(1)}`).join("<br>")
      : "无（未自动补峰）";
    lines.push(
      `| ${o.slotId} | ${formatEpoch(o.epoch)} (${o.start.toFixed(2)}–${o.end.toFixed(2)} h) | ${o.duration.toFixed(2)} | ${formatMHz(lo, 3)}–${formatMHz(hi, 3)} | ${o.receiver.hardwareName} | ${o.receiver.driftBound.toFixed(3)} | ${o.threshold.toFixed(1)} | ${peaks} |`,
    );
  }
  lines.push("");
  lines.push("## 逐观测排除归因（哪次观测排除了哪类轨道）");
  lines.push("");
  for (const a of family.audits) {
    lines.push(`### ${a.slotId} · ${formatEpoch(a.epoch)}`);
    lines.push("");
    lines.push(`- 实际频段：${a.bandLo.toFixed(4)}–${a.bandHi.toFixed(4)} MHz；已知漂移误差 ±${a.driftBound.toFixed(3)} MHz；门槛 ${a.threshold.toFixed(1)}σ`);
    lines.push(`- 检出：${a.detected ? a.peaks.map((p) => `${p.frequency.toFixed(4)} MHz（${p.snr.toFixed(1)}σ）`).join("、") : "无超过门槛的峰"}`);
    lines.push(`- 首次排除网格轨道：${a.excludedCount} 个`);
    if (a.excludedClasses.length > 0) {
      lines.push("- 按轨道类汇总：");
      for (const c of a.excludedClasses.slice(0, 12)) {
        lines.push(
          `  - [${c.kind}] ${c.classId}：${c.count} 个；代表预测 ${c.representativeF.toFixed(4)} MHz`,
        );
      }
    } else {
      lines.push("- 本次观测未排除任何网格轨道（覆盖外或门槛不足）。");
    }
    if (a.constraintBand) {
      lines.push(`- 缺失约束带：${a.constraintBand.lo.toFixed(4)}–${a.constraintBand.hi.toFixed(4)} MHz`);
    }
    lines.push(`- 结论：${a.summary}`);
    lines.push("");
  }
  lines.push("## 当前相容轨道族与未来频率范围");
  lines.push("");
  for (const g of family.groups) {
    lines.push(
      `- ${g.classId}（${g.color}）成员 ${g.count}：P∈[${g.P[0].toFixed(1)},${g.P[1].toFixed(1)}] h，e∈[${g.e[0].toFixed(2)},${g.e[1].toFixed(2)}]，K∈[${g.K[0].toFixed(0)},${g.K[1].toFixed(0)}] km/s；代表 P=${g.representative.P.toFixed(2)}, e=${g.representative.e.toFixed(3)}, K=${g.representative.K.toFixed(1)}, γ=${g.representative.gamma.toFixed(1)}, ω=${g.representative.omega.toFixed(2)}, m0=${g.representative.m0.toFixed(3)}`,
    );
  }
  for (const h of family.highlights) {
    lines.push(
      `- 强调对照 ${h.label}：P=${h.params.P.toFixed(2)}, e=${h.params.e.toFixed(3)}, K=${h.params.K.toFixed(1)}, γ=${h.params.gamma.toFixed(1)}；${h.note}`,
    );
  }
  lines.push("");
  lines.push("| 未来窗口 | 时刻 | 族预测下限 MHz | 上限 MHz | 含误差包络 |");
  lines.push("| --- | --- | --- | --- | --- |");
  for (const r of family.futureRanges) {
    lines.push(
      `| ${r.slotId} | ${formatEpoch(r.t)} | ${r.lo.toFixed(4)} | ${r.hi.toFixed(4)} | ${r.loTol.toFixed(4)}–${r.hiTol.toFixed(4)} |`,
    );
  }
  lines.push("");
  lines.push("## 操作日志（时间顺序）");
  lines.push("");
  for (const e of [...entries].sort((a, b) => a.clock - b.clock)) {
    lines.push(`- [${formatEpoch(e.clock)}] ${e.text}`);
  }
  lines.push("");
  lines.push("> 本日志由本地确定性合成数据生成；信号缺失只记录覆盖与门槛约束，未自动填峰；未决解释与全部实际频段均保留。");

  download(`orbit-tracking-log-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.md`, lines.join("\n"));
}

export function exportMissionJson(
  entries: LogEntry[],
  observations: Observation[],
  family: FamilyAnalysis,
): void {
  const payload = {
    exportedAt: new Date().toISOString(),
    observations: observations.map((o) => ({
      id: o.id,
      slotId: o.slotId,
      epoch: o.epoch,
      start: o.start,
      end: o.end,
      receiver: o.receiver,
      threshold: o.threshold,
      matchTol: o.matchTol,
      seed: o.seed,
      peaks: o.peaks,
    })),
    audits: family.audits,
    groups: family.groups.map((g) => ({
      classId: g.classId,
      color: g.color,
      count: g.count,
      P: g.P,
      e: g.e,
      K: g.K,
      gamma: g.gamma,
      representative: g.representative,
      future: g.future,
    })),
    highlights: family.highlights,
    futureRanges: family.futureRanges,
    entries,
  };
  download(
    `orbit-tracking-data-${Date.now()}.json`,
    JSON.stringify(payload, null, 2),
    "application/json;charset=utf-8",
  );
}
