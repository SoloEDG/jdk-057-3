import { useEffect, useRef } from "react";
import { BIN_COUNT, formatEpoch } from "../orbit/kepler";
import { coaddSpectrum, robustNoiseSigma } from "../spectrum/generate";
import type { FamilyAnalysis, Observation } from "../orbit/types";
import { heatColor, useCanvasWidth } from "./canvasUtils";

interface SpectrumPanelProps {
  observations: Observation[];
  selected: Observation;
  family: FamilyAnalysis;
  onSelect: (id: string) => void;
}

function WaterfallCanvas({ obs }: { obs: Observation }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const width = useCanvasWidth(wrapRef, 760);
  const H = 230;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const L = 58;
    const R = 14;
    const T = 12;
    const B = 28;
    const pw = width - L - R;
    const ph = H - T - B;
    const rows = obs.rows.length;
    const cw = pw / BIN_COUNT;
    const rh = ph / rows;
    const lo = obs.receiver.center - obs.receiver.span / 2;
    const hi = obs.receiver.center + obs.receiver.span / 2;
    const xFreq = (f: number) => L + ((f - lo) / (hi - lo)) * pw;

    ctx.fillStyle = "#0a1322";
    ctx.fillRect(0, 0, width, H);

    for (let r = 0; r < rows; r++) {
      const row = obs.rows[r];
      for (let i = 0; i < BIN_COUNT; i++) {
        const v = row.bins[i];
        const t = Math.max(0, Math.min(1, (v + 0.6) / 4.2));
        const [rr, gg, bb] = heatColor(t);
        ctx.fillStyle = `rgb(${rr},${gg},${bb})`;
        ctx.fillRect(L + i * cw, T + r * rh, Math.ceil(cw) + 0.5, Math.ceil(rh) + 0.5);
      }
    }

    // 峰位置竖线
    for (const p of obs.peaks) {
      const x = xFreq(p.frequency);
      ctx.strokeStyle = "rgba(255,212,121,0.9)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x, T);
      ctx.lineTo(x, T + ph);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#ffd479";
      ctx.font = "10px 'IBM Plex Mono', monospace";
      ctx.textAlign = "center";
      ctx.fillText(`${p.snr.toFixed(0)}σ`, x, T + 9);
    }

    // 坐标轴
    ctx.strokeStyle = "rgba(120,148,190,0.5)";
    ctx.lineWidth = 1;
    ctx.strokeRect(L, T, pw, ph);
    ctx.fillStyle = "#8fa2c0";
    ctx.font = "10px 'IBM Plex Mono', monospace";
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    for (let k = 0; k <= 4; k++) {
      const f = lo + ((hi - lo) * k) / 4;
      const x = L + (pw * k) / 4;
      ctx.fillText(f.toFixed(obs.receiver.span < 0.6 ? 4 : 3), x, H - 12);
    }
    ctx.textAlign = "right";
    const t0 = obs.rows[0]?.time ?? obs.start;
    const t1 = obs.rows[rows - 1]?.time ?? obs.end;
    ctx.fillText(formatEpoch(t0), L - 6, T + 6);
    ctx.fillText(formatEpoch(obs.epoch), L - 6, T + ph / 2);
    ctx.fillText(formatEpoch(t1), L - 6, T + ph - 6);
    ctx.save();
    ctx.translate(14, T + ph / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "center";
    ctx.fillText("行内时刻 ↓", 0, 0);
    ctx.restore();
  }, [obs, width]);

  return (
    <div ref={wrapRef} className="waterfall-wrap">
      <canvas ref={canvasRef} aria-label={`${obs.slotId} 频谱瀑布图，向下为观测内时间先后`} />
    </div>
  );
}

function ProfileCanvas({ obs }: { obs: Observation }) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const width = useCanvasWidth(wrapRef, 760);
  const H = 168;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const spec = coaddSpectrum(obs.rows);
    const sigma = robustNoiseSigma(spec);
    const baseline = spec.reduce((a, b) => a + b, 0) / spec.length;
    const thrY = baseline + obs.threshold * sigma;

    const L = 58;
    const R = 16;
    const T = 14;
    const B = 26;
    const pw = width - L - R;
    const ph = H - T - B;
    const lo = obs.receiver.center - obs.receiver.span / 2;
    const hi = obs.receiver.center + obs.receiver.span / 2;
    const xFreq = (f: number) => L + ((f - lo) / (hi - lo)) * pw;

    let yMax = thrY * 1.15;
    for (const v of spec) yMax = Math.max(yMax, v);
    yMax *= 1.08;
    const yMin = Math.min(0, baseline - 2 * sigma);
    const yScale = (v: number) => T + ph - ((v - yMin) / (yMax - yMin)) * ph;

    ctx.fillStyle = "#0a1322";
    ctx.fillRect(0, 0, width, H);
    // 网格
    ctx.strokeStyle = "rgba(96,124,168,0.15)";
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const y = T + (ph * g) / 4;
      ctx.beginPath();
      ctx.moveTo(L, y);
      ctx.lineTo(L + pw, y);
      ctx.stroke();
    }
    // 门槛线
    const ty = yScale(thrY);
    ctx.strokeStyle = "rgba(255,138,110,0.9)";
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.moveTo(L, ty);
    ctx.lineTo(L + pw, ty);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#ff9d82";
    ctx.font = "10px 'IBM Plex Mono', monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText(`门槛 ${obs.threshold.toFixed(1)}σ`, L + 6, ty - 2);

    // 频谱填充 + 线
    ctx.beginPath();
    spec.forEach((v, i) => {
      const f = lo + ((i + 0.5) / BIN_COUNT) * (hi - lo);
      const x = xFreq(f);
      const y = yScale(v);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = "#7fd4ff";
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.lineTo(L + pw, T + ph);
    ctx.lineTo(L, T + ph);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, T, 0, T + ph);
    grad.addColorStop(0, "rgba(127,212,255,0.28)");
    grad.addColorStop(1, "rgba(127,212,255,0.02)");
    ctx.fillStyle = grad;
    ctx.fill();

    // 峰标记
    for (const p of obs.peaks) {
      const x = xFreq(p.frequency);
      const y = yScale(spec[p.index] ?? baseline);
      ctx.fillStyle = "#ffd479";
      ctx.strokeStyle = "#0b1424";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffd479";
      ctx.font = "10px 'IBM Plex Mono', monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(p.frequency.toFixed(4), x, y - 7);
    }

    // x 轴
    ctx.strokeStyle = "rgba(120,148,190,0.5)";
    ctx.strokeRect(L, T, pw, ph);
    ctx.fillStyle = "#8fa2c0";
    ctx.font = "10px 'IBM Plex Mono', monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let k = 0; k <= 4; k++) {
      const f = lo + ((hi - lo) * k) / 4;
      ctx.fillText(f.toFixed(obs.receiver.span < 0.6 ? 4 : 3), L + (pw * k) / 4, H - 12);
    }
    ctx.textAlign = "right";
    ctx.fillText("共加强度（σ 归一）", L - 6, T + 8);
  }, [obs, width]);

  return (
    <div ref={wrapRef} className="profile-wrap">
      <canvas ref={canvasRef} aria-label={`${obs.slotId} 共加频谱与检出门槛`} />
    </div>
  );
}

export function SpectrumPanel({ observations, selected, family, onSelect }: SpectrumPanelProps) {
  const audit = family.auditByObs.get(selected.id);
  const lo = selected.receiver.center - selected.receiver.span / 2;
  const hi = selected.receiver.center + selected.receiver.span / 2;

  return (
    <section className="panel spectrum-panel" aria-labelledby="spectrum-title">
      <div className="panel-head">
        <h2 id="spectrum-title">
          已拍频谱 <span>{selected.slotId} · {formatEpoch(selected.epoch)}</span>
        </h2>
        <div className="obs-tabs" role="tablist" aria-label="选择观测">
          {observations.map((o) => (
            <button
              key={o.id}
              type="button"
              role="tab"
              aria-selected={o.id === selected.id}
              className={`obs-tab ${o.id === selected.id ? "active" : ""} ${o.peaks.length === 0 ? "miss" : ""}`}
              data-testid={`obs-tab-${o.slotId}`}
              onClick={() => onSelect(o.id)}
              title={`${o.slotId} ${formatEpoch(o.epoch)} · ${o.peaks.length ? "检出" : "无峰"}`}
            >
              {o.slotId}
              <i className={o.peaks.length ? "dot-ok" : "dot-miss"} />
            </button>
          ))}
        </div>
      </div>

      <dl className="obs-meta">
        <div><dt>实际时刻（中心 / 积分窗）</dt><dd>{formatEpoch(selected.epoch)} / {selected.start.toFixed(2)}–{selected.end.toFixed(2)} h（{selected.duration * 60} min）</dd></div>
        <div><dt>频率读数范围</dt><dd className="mono">{lo.toFixed(4)} – {hi.toFixed(4)} MHz（宽 {selected.receiver.span.toFixed(2)}）</dd></div>
        <div><dt>接收器 / 已知漂移误差</dt><dd>{selected.receiver.hardwareName} · ±{selected.receiver.driftBound.toFixed(3)} MHz（率 {selected.receiver.driftRate.toFixed(3)} MHz/h）</dd></div>
        <div><dt>检出门槛 / 匹配容差</dt><dd>{selected.threshold.toFixed(1)}σ / ±{selected.matchTol.toFixed(4)} MHz</dd></div>
        <div><dt>合成种子（可复现核对）</dt><dd className="mono">#{selected.seed}</dd></div>
        <div><dt>观测性质</dt><dd>{selected.historical ? "任务前历史归档" : "玩家时段验证（已占用）"}</dd></div>
      </dl>

      <WaterfallCanvas obs={selected} />
      <ProfileCanvas obs={selected} />

      {selected.peaks.length > 0 ? (
        <div className="peak-list" data-testid="peak-list">
          <h3>实际检出峰（来自本频谱，未做任何外推补峰）</h3>
          <div className="peak-chips">
            {selected.peaks.map((p) => (
              <span key={`${p.index}-${p.frequency}`} className="peak-chip" data-testid="peak-chip">
                <strong className="mono">{p.frequency.toFixed(4)} MHz</strong>
                <em>{p.snr.toFixed(1)}σ · bin #{p.index}</em>
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="no-peak" data-testid="no-peak" role="status">
          <strong>未检出超过 {selected.threshold.toFixed(1)}σ 门槛的窄带峰 —— 不自动填峰。</strong>
          <p>{audit?.summary ?? "本频谱中没有可报告的窄带峰。"}</p>
          {audit?.constraintBand && (
            <p className="warning">
              本次缺失给出的轨道约束带：{audit.constraintBand.lo.toFixed(4)}–{audit.constraintBand.hi.toFixed(4)} MHz
              （落在当次覆盖 {audit.bandLo.toFixed(3)}–{audit.bandHi.toFixed(3)} MHz 内、且预期信号高于门槛的轨道类已被排除）。
            </p>
          )}
          {audit?.coverageOnly && (
            <p>所有相容轨道的预测频率都在本次读数范围之外：本次只记录实际频段与覆盖，不据此排除轨道。</p>
          )}
        </div>
      )}
    </section>
  );
}
