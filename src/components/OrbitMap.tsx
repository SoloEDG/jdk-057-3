import { useEffect, useRef, useState } from "react";
import { predictedFrequency, formatEpoch } from "../orbit/kepler";
import type { FamilyAnalysis, Observation, ScheduleSlot } from "../orbit/types";

interface OrbitMapProps {
  schedule: ScheduleSlot[];
  observations: Observation[];
  family: FamilyAnalysis;
  focusSlotId: string;
  selectedObsId: string;
  highlightClass: string | null;
  onFocusSlot: (slot: ScheduleSlot) => void;
  onSelectObservation: (id: string) => void;
}

interface HitSlot {
  id: string;
  x: number;
  y: number;
  r: number;
}
interface HitObs {
  id: string;
  x: number;
  y: number;
}

const HEIGHT = 540;
const M = { left: 70, right: 20, top: 28, bottom: 52 };
const X_MIN = 0;
const X_MAX = 22;

function niceStep(range: number, targetTicks = 7): number {
  const raw = range / targetTicks;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = norm < 1.5 ? 1 : norm < 3 ? 2 : norm < 7 ? 5 : 10;
  return step * mag;
}

function sampleCurve(params: Parameters<typeof predictedFrequency>[0], t0: number, t1: number, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i <= n; i++) out.push(predictedFrequency(params, t0 + ((t1 - t0) * i) / n));
  return out;
}

export function OrbitMap(props: OrbitMapProps) {
  const { schedule, observations, family, focusSlotId, selectedObsId, highlightClass } = props;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const hitsRef = useRef<{ slots: HitSlot[]; obs: HitObs[] }>({ slots: [], obs: [] });
  const [width, setWidth] = useState(980);
  const [showFans, setShowFans] = useState(true);
  const [showFuture, setShowFuture] = useState(true);
  const [showHighlights, setShowHighlights] = useState(true);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0].contentRect.width;
      if (w > 0) setWidth(Math.max(360, Math.floor(w)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = width;
    const H = HEIGHT;
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width = `${W}px`;
    canvas.style.height = `${H}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const plotW = W - M.left - M.right;
    const plotH = H - M.top - M.bottom;
    const xScale = (t: number) => M.left + ((t - X_MIN) / (X_MAX - X_MIN)) * plotW;

    // ---- 频率域：所有实际频段 + 峰 + 强调轨道 + 未来范围 ----
    let yLo = Infinity;
    let yHi = -Infinity;
    const consider = (f: number) => {
      if (Number.isFinite(f)) {
        yLo = Math.min(yLo, f);
        yHi = Math.max(yHi, f);
      }
    };
    for (const o of observations) {
      consider(o.receiver.center - o.receiver.span / 2);
      consider(o.receiver.center + o.receiver.span / 2);
      for (const p of o.peaks) consider(p.frequency);
    }
    for (const h of family.highlights) for (const f of sampleCurve(h.params, X_MIN, X_MAX, 80)) consider(f);
    for (const r of family.futureRanges) {
      consider(r.loTol);
      consider(r.hiTol);
    }
    if (!Number.isFinite(yLo)) {
      yLo = 1419.8;
      yHi = 1421.0;
    }
    const yPad = Math.max(0.02, (yHi - yLo) * 0.04);
    yLo -= yPad;
    yHi += yPad;
    const step = niceStep(yHi - yLo, 7);
    yLo = Math.floor(yLo / step) * step;
    yHi = Math.ceil(yHi / step) * step;
    const yScale = (f: number) => M.top + ((yHi - f) / (yHi - yLo)) * plotH;

    // ---- 背景 ----
    ctx.fillStyle = "#0b1424";
    ctx.fillRect(0, 0, W, H);
    const bgGrad = ctx.createLinearGradient(0, M.top, 0, M.top + plotH);
    bgGrad.addColorStop(0, "rgba(30,48,80,0.35)");
    bgGrad.addColorStop(1, "rgba(12,22,40,0.1)");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(M.left, M.top, plotW, plotH);

    // ---- 网格与坐标 ----
    ctx.font = "10px 'IBM Plex Mono', Consolas, monospace";
    ctx.textBaseline = "middle";
    // 横向频率网格
    const firstY = Math.ceil(yLo / step) * step;
    for (let f = firstY; f <= yHi + 1e-9; f += step) {
      const y = yScale(f);
      ctx.strokeStyle = "rgba(96,124,168,0.16)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(M.left, y);
      ctx.lineTo(M.left + plotW, y);
      ctx.stroke();
      ctx.fillStyle = "#8fa2c0";
      ctx.textAlign = "right";
      const digits = step < 0.1 ? 3 : 2;
      ctx.fillText(f.toFixed(digits), M.left - 8, y);
    }
    // 纵向时间网格（每 2 小时）
    for (let t = 0; t <= X_MAX; t += 2) {
      const x = xScale(t);
      ctx.strokeStyle = "rgba(96,124,168,0.13)";
      ctx.beginPath();
      ctx.moveTo(x, M.top);
      ctx.lineTo(x, M.top + plotH);
      ctx.stroke();
      ctx.fillStyle = "#8fa2c0";
      ctx.textAlign = "center";
      ctx.fillText(formatEpoch(t), x, M.top + plotH + 18);
    }
    // 轴边框
    ctx.strokeStyle = "rgba(120,148,190,0.5)";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(M.left, M.top, plotW, plotH);
    ctx.fillStyle = "#9fb2d0";
    ctx.font = "11px 'PingFang SC', system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("任务时刻 t（T+HH:MM，小时）", M.left + plotW / 2, H - 8);
    ctx.save();
    ctx.translate(16, M.top + plotH / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillText("接收频率 f（MHz）", 0, 0);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(M.left, M.top, plotW, plotH);
    ctx.clip();

    // ---- 未来频率范围竖条 ----
    if (showFuture) {
      for (const r of family.futureRanges) {
        const x = xScale(r.t);
        const y0 = yScale(r.hiTol);
        const y1 = yScale(r.loTol);
        const bw = 16;
        ctx.fillStyle = "rgba(228,193,115,0.10)";
        ctx.strokeStyle = "rgba(228,193,115,0.55)";
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.rect(x - bw / 2, y0, bw, Math.max(2, y1 - y0));
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = "rgba(228,193,115,0.8)";
        ctx.beginPath();
        ctx.moveTo(x - 9, y0);
        ctx.lineTo(x + 9, y0);
        ctx.moveTo(x - 9, y1);
        ctx.lineTo(x + 9, y1);
        ctx.stroke();
      }
    }

    // ---- 每次观测的实际频率读数范围（竖直频段条） ----
    const obsHits: HitObs[] = [];
    for (const o of observations) {
      const xc = xScale(o.epoch);
      const x0 = xScale(o.start);
      const x1 = xScale(o.end);
      const bw = Math.max(10, Math.min(30, x1 - x0));
      const yHi = yScale(o.receiver.center + o.receiver.span / 2);
      const yLo = yScale(o.receiver.center - o.receiver.span / 2);
      const selected = o.id === selectedObsId;
      const player = !o.historical;
      ctx.fillStyle = selected
        ? "rgba(228,193,115,0.20)"
        : player
          ? "rgba(228,193,115,0.10)"
          : "rgba(155,178,214,0.09)";
      ctx.strokeStyle = selected
        ? "rgba(255,212,121,0.95)"
        : player
          ? "rgba(228,193,115,0.55)"
          : "rgba(155,178,214,0.45)";
      ctx.lineWidth = selected ? 1.8 : 1;
      ctx.beginPath();
      ctx.rect(xc - bw / 2, yHi, bw, Math.max(2, yLo - yHi));
      ctx.fill();
      ctx.stroke();
      obsHits.push({ id: o.id, x: xc, y: (yHi + yLo) / 2 });

      // 缺失观测的约束带（红色强调）
      const audit = family.auditByObs.get(o.id);
      if (selected && audit?.constraintBand) {
        const cy0 = yScale(audit.constraintBand.hi);
        const cy1 = yScale(audit.constraintBand.lo);
        ctx.fillStyle = "rgba(255,138,110,0.16)";
        ctx.strokeStyle = "rgba(255,138,110,0.8)";
        ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.rect(xc - bw / 2 - 3, cy0, bw + 6, Math.max(2, cy1 - cy0));
        ctx.fill();
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // ---- 相容轨道族曲线束（按类着色） ----
    if (showFans) {
      for (const g of family.groups) {
        const dimmed = highlightClass !== null && g.classId !== highlightClass;
        const members = g.memberParams;
        const MAX_FAN = 90;
        const step = Math.max(1, Math.ceil(members.length / MAX_FAN));
        ctx.lineWidth = 1;
        for (let i = 0; i < members.length; i += step) {
          const p = members[i];
          const ys = sampleCurve(p, X_MIN, X_MAX, 120);
          ctx.strokeStyle = g.color;
          ctx.globalAlpha = dimmed ? 0.03 : highlightClass === g.classId ? 0.42 : 0.10;
          ctx.beginPath();
          ys.forEach((f, j) => {
            const x = M.left + (j / 120) * plotW;
            const y = yScale(f);
            if (j === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          });
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
        // 类代表曲线
        const repYs = sampleCurve(g.representative, X_MIN, X_MAX, 160);
        ctx.strokeStyle = g.color;
        ctx.globalAlpha = dimmed ? 0.12 : 0.6;
        ctx.lineWidth = highlightClass === g.classId ? 2 : 1.3;
        ctx.beginPath();
        repYs.forEach((f, j) => {
          const x = M.left + (j / 160) * plotW;
          const y = yScale(f);
          if (j === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }

    // ---- 实测峰连线（已观测到的窄带轨迹） ----
    const trackPoints = observations
      .map((o) => {
        if (o.peaks.length === 0) return null;
        const peak = [...o.peaks].sort((a, b) => b.snr - a.snr)[0];
        return { o, f: peak.frequency };
      })
      .filter((p): p is { o: Observation; f: number } => p !== null)
      .sort((a, b) => a.o.epoch - b.o.epoch);
    if (trackPoints.length > 1) {
      ctx.strokeStyle = "rgba(240,244,255,0.5)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      trackPoints.forEach((p, i) => {
        const x = xScale(p.o.epoch);
        const y = yScale(p.f);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // ---- 强调对照轨道 A / B ----
    if (showHighlights) {
      for (const h of family.highlights) {
        const ys = sampleCurve(h.params, X_MIN, X_MAX, 200);
        ctx.save();
        ctx.shadowColor = h.color;
        ctx.shadowBlur = 10;
        ctx.strokeStyle = h.color;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ys.forEach((f, j) => {
          const x = M.left + (j / 200) * plotW;
          const y = yScale(f);
          if (j === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.restore();
        // 末端字母徽章（最后一个窗口附近）
        const lastSlot = schedule[schedule.length - 1];
        const endF = predictedFrequency(h.params, lastSlot.t);
        const bx = xScale(lastSlot.t) + 2;
        const by = yScale(endF);
        ctx.fillStyle = h.color;
        ctx.beginPath();
        ctx.arc(bx, by, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#0b1424";
        ctx.font = "bold 11px 'IBM Plex Mono', monospace";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(h.role === "primary" ? "A" : "B", bx, by + 0.5);
      }
    }

    // ---- 实测峰标记 + 漂移误差棒 ----
    for (const o of observations) {
      const x = xScale(o.epoch);
      const selected = o.id === selectedObsId;
      for (const p of o.peaks) {
        const y = yScale(p.frequency);
        ctx.strokeStyle = selected ? "rgba(255,212,121,0.85)" : "rgba(232,236,244,0.4)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, yScale(p.frequency + o.matchTol));
        ctx.lineTo(x, yScale(p.frequency - o.matchTol));
        ctx.moveTo(x - 4, yScale(p.frequency + o.matchTol));
        ctx.lineTo(x + 4, yScale(p.frequency + o.matchTol));
        ctx.moveTo(x - 4, yScale(p.frequency - o.matchTol));
        ctx.lineTo(x + 4, yScale(p.frequency - o.matchTol));
        ctx.stroke();
        ctx.fillStyle = selected ? "#ffd479" : "#f2f5fb";
        ctx.strokeStyle = "#0b1424";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(x, y - 5);
        ctx.lineTo(x + 5, y);
        ctx.lineTo(x, y + 5);
        ctx.lineTo(x - 5, y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
    }

    ctx.restore(); // 解除裁剪

    // ---- 日程窗口标记（坐标轴上） ----
    const slotHits: HitSlot[] = [];
    const baseY = M.top + plotH;
    for (const s of schedule) {
      const x = xScale(s.t);
      const observed = observations.some((o) => o.slotId === s.id);
      const focused = s.id === focusSlotId;
      slotHits.push({ id: s.id, x, y: baseY, r: 13 });
      if (focused) {
        ctx.strokeStyle = "rgba(255,212,121,0.9)";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(x, baseY, 8, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (observed) {
        ctx.fillStyle = s.role === "history" ? "#9fb2d0" : "#7fe0b0";
        ctx.beginPath();
        ctx.arc(x, baseY, 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = "#0b1424";
        ctx.strokeStyle = "#e4c173";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(x, baseY, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = focused ? "#ffd479" : "#7f93b4";
      ctx.font = "9px 'IBM Plex Mono', Consolas, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(s.id, x, baseY + 9);
    }

    hitsRef.current = { slots: slotHits, obs: obsHits };
  }, [width, family, observations, schedule, focusSlotId, selectedObsId, highlightClass, showFans, showFuture, showHighlights]);

  function handleClick(event: React.MouseEvent<HTMLCanvasElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const hits = hitsRef.current;
    for (const h of hits.slots) {
      if (Math.hypot(x - h.x, y - h.y) <= h.r + 4 || (y > HEIGHT - M.bottom - 6 && Math.abs(x - h.x) <= 16)) {
        const slot = schedule.find((s) => s.id === h.id);
        if (slot) props.onFocusSlot(slot);
        return;
      }
    }
    let bestObs: HitObs | null = null;
    let bestD = 16;
    for (const h of hits.obs) {
      const d = Math.hypot(x - h.x, y - h.y);
      if (d < bestD) {
        bestD = d;
        bestObs = h;
      }
    }
    if (bestObs) props.onSelectObservation(bestObs.id);
  }

  return (
    <div className="orbit-map-wrap" ref={wrapRef}>
      <div className="map-toolbar">
        <div className="map-legend">
          <span><i className="lg-line" style={{ background: "#ffd479" }} />最佳拟合解 A</span>
          <span><i className="lg-line" style={{ background: "#6fe3ff" }} />对照解 B（短窗同斜线）</span>
          <span><i className="lg-band" style={{ background: "rgba(155,178,214,.35)" }} />实际读数频段</span>
          <span><i className="lg-diamond" />实测峰 ±漂移容差</span>
        </div>
        <div className="map-toggles">
          <button type="button" aria-pressed={showFans} onClick={() => setShowFans((v) => !v)}>族曲线束</button>
          <button type="button" aria-pressed={showFuture} onClick={() => setShowFuture((v) => !v)}>未来范围</button>
          <button type="button" aria-pressed={showHighlights} onClick={() => setShowHighlights((v) => !v)}>A/B 对照</button>
        </div>
      </div>
      <canvas
        ref={canvasRef}
        className="orbit-map-canvas"
        onClick={handleClick}
        role="img"
        aria-label="轨道频率总图：横轴任务时刻，纵轴频率，显示已拍频段、实测峰、相容轨道族曲线与未来频率范围"
      />
      <p className="map-hint">点击底部窗口标记可定位时段；点击频段可查看该次频谱。细线为全部相容网格轨道（按轨道类着色），粗线为 A/B 对照解。</p>
    </div>
  );
}
