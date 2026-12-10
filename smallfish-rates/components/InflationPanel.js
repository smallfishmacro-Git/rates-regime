'use client';

import { useState, useMemo } from 'react';
import { FALLBACK_RATES } from '@/lib/constants';
import { shiftMonth } from '@/lib/fred';

const RANGE_MONTHS = { '1M': 1, '3M': 3, '6M': 6, 'YTD': null, '1Y': 12, '2Y': 24, '5Y': 60, 'ALL': null };

export default function InflationPanel({ data }) {
  const [fvTab, setFvTab] = useState('CPI');
  const [inflMetric, setInflMetric] = useState('yoy');
  const [rangeFilter, setRangeFilter] = useState('2Y');
  const [projectionType, setProjectionType] = useState('MOM_YOY');

  // Null-safe merge: an explicit null/undefined from FRED must not clobber the
  // fallback, so KEY RATES / BREAKEVEN values never render as "—".
  const rates = { ...FALLBACK_RATES };
  for (const [k, v] of Object.entries(data?.rates || {})) if (v != null) rates[k] = v;

  let fullData = data?.cpi || [];
  if (fvTab === 'CORE CPI' && data?.coreCpi?.length) fullData = data.coreCpi;
  if (fvTab === 'PCE' && data?.pce?.length) fullData = data.pce;
  if (fvTab === 'CORE PCE' && data?.corePce?.length) fullData = data.corePce;

  const latest = fullData[fullData.length - 1] || { date: '—', yoy: 0, mom: 0 };
  // The newest print can lack a YoY/MoM when its comparison month is missing
  // (no Oct-2025 CPI → BLS/FRED publish no Oct-2026 YoY). Show the latest
  // AVAILABLE value of each, as FRED does, tagged with its month if older.
  const latestYoY = lastAvailable(fullData, 'yoy') || latest;
  const latestMoM = lastAvailable(fullData, 'mom') || latest;

  const chartData = useMemo(() => {
    if (!fullData.length) return [];
    if (rangeFilter === 'ALL') return fullData;
    if (rangeFilter === 'YTD') {
      const lastDate = fullData[fullData.length - 1]?.date || '';
      const year = lastDate.slice(0, 4);
      return fullData.filter(d => d.date?.startsWith(year));
    }
    const months = RANGE_MONTHS[rangeFilter];
    return months ? fullData.slice(-months) : fullData;
  }, [fullData, rangeFilter]);

  const projections = useMemo(() => {
    if (projectionType !== 'MOM_YOY' || !fullData.length) return null;
    return computeProjections(fullData);
  }, [projectionType, fullData]);

  const momVal = Math.round((latestMoM.mom ?? 0) * 10) / 10; // round once; color matches displayed value
  const yoyVal = latestYoY.yoy ?? 0;
  const momColor = momVal >= 0.4 ? 'var(--red)' : momVal <= 0.2 ? 'var(--green)' : 'var(--amber)';

  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 4, padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, paddingBottom: 8, borderBottom: '1px solid var(--border)' }}>
        <span style={{ fontSize: 14, fontWeight: 'bold', color: 'var(--text)', letterSpacing: 2 }}>FAIR VALUE MODEL</span>
      </div>

      <div style={{ display: 'flex', gap: 4, marginBottom: 12, flexWrap: 'wrap' }}>
        {['CPI', 'PCE', 'CORE CPI', 'CORE PCE'].map(t => (
          <button key={t} className={`tab-btn ${fvTab === t ? 'active' : ''}`}
            onClick={() => setFvTab(t)} style={{ fontSize: 10, padding: '4px 10px' }}>
            {t}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 16, marginBottom: 14, fontSize: 11, flexWrap: 'wrap' }}>
        <span style={{ color: 'var(--dim)' }}>LATEST: <span style={{ color: 'var(--text)' }}>{latest.date}</span></span>
        <span style={{ color: 'var(--dim)' }}>MoM: <span style={{ color: momColor }}>
          {momVal >= 0 ? '+' : ''}{momVal.toFixed(1)}%
        </span>{latestMoM.date !== latest.date && <span style={{ fontSize: 9 }}> ({latestMoM.date})</span>}</span>
        <span style={{ color: 'var(--dim)' }}>YoY: <span style={{ color: 'var(--amber)' }}>{yoyVal.toFixed(1)}%</span>
          {latestYoY.date !== latest.date && <span style={{ fontSize: 9 }}> ({latestYoY.date})</span>}</span>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <span style={{ fontSize: 11, color: 'var(--dim)', letterSpacing: 1 }}>
          {inflMetric === 'yoy' ? 'YOY' : 'MOM'} INFLATION
        </span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 4 }}>
          {['yoy', 'mom'].map(m => (
            <button key={m} className={`tab-btn ${inflMetric === m ? 'active' : ''}`}
              onClick={() => setInflMetric(m)}
              style={{ fontSize: 9, padding: '2px 8px', textTransform: 'uppercase' }}>
              {m}
            </button>
          ))}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 2, marginBottom: 6, flexWrap: 'wrap' }}>
        {Object.keys(RANGE_MONTHS).map(r => (
          <button key={r} className={`tab-btn ${rangeFilter === r ? 'active' : ''}`}
            onClick={() => setRangeFilter(r)}
            style={{ fontSize: 8, padding: '2px 6px' }}>
            {r}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 2, marginBottom: 8, flexWrap: 'wrap' }}>
        {[
          { id: 'MOM_YOY', label: 'MOM→YOY' },
          { id: 'YOY_SPEED', label: 'YOY SPEED' },
          { id: 'FF_RATE', label: 'FF RATE' },
        ].map(p => (
          <button key={p.id} className={`tab-btn ${projectionType === p.id ? 'active' : ''}`}
            onClick={() => setProjectionType(p.id)}
            style={{ fontSize: 8, padding: '2px 6px' }}>
            {p.label}
          </button>
        ))}
      </div>

      {projectionType === 'MOM_YOY' && (
        <div style={{ fontSize: 8, color: 'var(--dim)', marginBottom: 6, fontStyle: 'italic' }}>
          Model A: Grows index at recent MoM pace (1M/2M/3M avg), computes YoY vs actual index 12mo prior
        </div>
      )}
      {projectionType === 'YOY_SPEED' && (
        <div style={{ fontSize: 8, color: 'var(--dim)', marginBottom: 6, fontStyle: 'italic' }}>
          YoY Speed: month-over-month change in YoY rate (acceleration/deceleration)
        </div>
      )}
      {projectionType === 'FF_RATE' && (
        <div style={{ fontSize: 8, color: 'var(--dim)', marginBottom: 6, fontStyle: 'italic' }}>
          FF Rate overlay: Effective Fed Funds Rate plotted against inflation
        </div>
      )}

      {chartData.length > 0 && (
        <InflationChart
          data={chartData}
          metric={inflMetric}
          projectionType={projectionType}
          projections={projections}
          effr={rates.EFFR}
        />
      )}

      <div style={{ display: 'flex', gap: 12, marginTop: 8, fontSize: 9, flexWrap: 'wrap' }}>
        {projectionType !== 'YOY_SPEED' && (
          <LegendItem color="var(--amber)" label={`${inflMetric.toUpperCase()} Actual`} />
        )}
        {inflMetric === 'yoy' && projectionType !== 'YOY_SPEED' && (
          <LegendItem color="var(--red)" label="2% Target" dashed />
        )}
        {projectionType === 'MOM_YOY' && inflMetric === 'yoy' && (
          <>
            <LegendItem color="var(--cyan)" label="1M MoM Proj" dashed />
            <LegendItem color="#ff8c00" label="2M MoM Avg" dashed />
            <LegendItem color="var(--green)" label="3M MoM Avg" dashed />
          </>
        )}
        {projectionType === 'YOY_SPEED' && (
          <LegendItem color="var(--cyan)" label="YoY Speed (Δ%)" />
        )}
        {projectionType === 'FF_RATE' && (
          <LegendItem color="var(--cyan)" label={`EFFR (${(rates.EFFR ?? 0).toFixed(2)}%)`} dashed />
        )}
      </div>

      <div style={{ marginTop: 18 }}>
        <div style={{ fontSize: 11, color: 'var(--dim)', letterSpacing: 1, marginBottom: 8 }}>KEY RATES</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          {[
            { label: 'EFFR', value: rates.EFFR, unit: '%' },
            { label: 'SOFR', value: rates.SOFR, unit: '%' },
            { label: 'UST 2Y', value: rates.DGS2, unit: '%' },
            { label: 'UST 10Y', value: rates.DGS10, unit: '%' },
            { label: 'UST 30Y', value: rates.DGS30, unit: '%' },
            { label: '2s10s', value: rates.T10Y2Y != null ? (rates.T10Y2Y * 100).toFixed(0) : '44', unit: 'bp', raw: true },
          ].map(r => (
            <div key={r.label} style={{
              display: 'flex', justifyContent: 'space-between', padding: '4px 8px',
              background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 2,
            }}>
              <span style={{ fontSize: 10, color: 'var(--dim)' }}>{r.label}</span>
              <span style={{ fontSize: 11, color: 'var(--amber)', fontWeight: 'bold' }}>
                {r.raw ? r.value : (r.value ?? 0).toFixed(2)}{r.unit}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div style={{ marginTop: 14 }}>
        <div style={{ fontSize: 11, color: 'var(--dim)', letterSpacing: 1, marginBottom: 8 }}>BREAKEVEN INFLATION</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
          {[
            { label: '5Y BE', value: rates.T5YIE },
            { label: '10Y BE', value: rates.T10YIE },
            { label: '5Y5Y FWD', value: rates.T5YIFR },
            { label: 'REAL 10Y', value: rates.DFII10 },
          ].map(r => (
            <div key={r.label} style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              padding: '4px 8px', background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 2,
            }}>
              <span style={{ fontSize: 10, color: 'var(--dim)' }}>{r.label}</span>
              <span style={{ fontSize: 11, color: 'var(--text)', fontWeight: 'bold' }}>
                {(r.value ?? 0).toFixed(2)}%
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function lastAvailable(rows, key) {
  for (let i = rows.length - 1; i >= 0; i--) if (rows[i]?.[key] != null) return rows[i];
  return null;
}

function computeProjections(data) {
  if (!data.length) return null;
  // Model A on index LEVELS keyed by calendar month, so "12mo prior" is the true
  // year-ago print even across a missing month (Oct-2025 CPI). Live rows carry
  // FRED levels; static fallback rows only carry MoM, so chain those instead.
  const levels = new Map();
  let idx = 100;
  for (const d of data) {
    if (d.value != null) idx = d.value;
    else if (d.mom != null) idx *= 1 + d.mom / 100;
    else continue;
    levels.set(d.date, idx);
  }
  const last = data[data.length - 1];
  const lastLevel = levels.get(last.date);
  if (lastLevel == null) return null;

  const projectAt = (monthsAvg) => {
    if (data.length < monthsAvg) return null;
    const recent = data.slice(-monthsAvg).map(d => d.mom).filter(v => v != null);
    if (!recent.length) return null;
    const avgMoM = recent.reduce((a, b) => a + b, 0) / recent.length;
    const projections = [];
    let projLevel = lastLevel;
    for (let i = 1; i <= 12; i++) {
      projLevel *= 1 + avgMoM / 100;
      const prior = levels.get(shiftMonth(last.date, i - 12));
      projections.push({ monthOffset: i, yoy: prior ? (projLevel / prior - 1) * 100 : null });
    }
    return { avgMoM, projections };
  };

  return { p1: projectAt(1), p2: projectAt(2), p3: projectAt(3) };
}

function InflationChart({ data, metric, projectionType, projections, effr }) {
  const w = 700, h = 220, pad = { t: 20, r: 35, b: 35, l: 45 };
  const cw = w - pad.l - pad.r;
  const ch = h - pad.t - pad.b;

  const showProjection = projectionType === 'MOM_YOY' && metric === 'yoy' && projections;
  const totalPoints = showProjection ? data.length + 12 : data.length;

  // null = no print / no comparison month (e.g. Oct-2025 CPI) → drawn as a gap, like FRED.
  const yoySpeed = data.map((d, i) =>
    i > 0 && d.yoy != null && data[i - 1].yoy != null ? d.yoy - data[i - 1].yoy : null);
  const actualVals = data.map(d => d[metric] ?? null);

  let allVals = actualVals.filter(v => v != null);
  if (metric === 'yoy' && projectionType !== 'YOY_SPEED') allVals.push(2.0);
  if (showProjection) {
    [projections.p1, projections.p2, projections.p3].forEach(p => {
      if (p?.projections) allVals.push(...p.projections.map(x => x.yoy).filter(v => v != null));
    });
  }
  if (projectionType === 'FF_RATE' && effr != null) allVals.push(effr);

  let minV, maxV;
  if (projectionType === 'YOY_SPEED') {
    const speedAbs = Math.max(0.5, ...yoySpeed.filter(v => v != null).map(Math.abs));
    minV = -speedAbs - 0.1;
    maxV = speedAbs + 0.1;
  } else if (metric === 'mom') {
    minV = Math.min(-0.2, ...allVals) - 0.1;
    maxV = Math.max(0.6, ...allVals) + 0.1;
  } else {
    minV = Math.floor(Math.min(...allVals) * 2) / 2 - 0.5;
    maxV = Math.ceil(Math.max(...allVals) * 2) / 2 + 0.5;
  }

  const scaleX = (i) => pad.l + (i / Math.max(1, totalPoints - 1)) * cw;
  const scaleY = (v) => pad.t + ch - ((v - minV) / (maxV - minV)) * ch;

  const target = metric === 'yoy' && projectionType !== 'YOY_SPEED' ? 2.0 : null;
  const gridStep = projectionType === 'YOY_SPEED' ? 0.25 : metric === 'mom' ? 0.1 : 0.5;
  const gridLines = [];
  for (let v = Math.ceil(minV / gridStep) * gridStep; v <= maxV; v += gridStep) gridLines.push(v);

  // Split a series into runs of consecutive non-null points (one polyline each).
  const runs = (vals, x0 = 0) => {
    const out = [];
    let cur = [];
    vals.forEach((v, i) => {
      if (v == null) { if (cur.length) out.push(cur); cur = []; }
      else cur.push([scaleX(x0 + i), scaleY(v)]);
    });
    if (cur.length) out.push(cur);
    return out;
  };
  const pts = (run) => run.map(([x, y]) => `${x},${y}`).join(' ');
  const actualRuns = runs(actualVals);
  const speedRuns = runs(yoySpeed);

  // Projection starts at the last actual print (if it has a value), month i at lastIdx + i.
  const projRuns = (proj) => {
    if (!proj?.projections?.length) return [];
    const lastIdx = data.length - 1;
    const vals = [actualVals[lastIdx]];
    proj.projections.forEach(p => { vals[p.monthOffset] = p.yoy; });
    return runs(Array.from(vals, v => v ?? null), lastIdx);
  };

  let lastI = actualVals.length - 1;
  while (lastI >= 0 && actualVals[lastI] == null) lastI--;

  const showEvery = data.length > 36 ? 6 : data.length > 18 ? 3 : data.length > 6 ? 2 : 1;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', display: 'block' }}>
      <defs>
        <linearGradient id="inflFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--amber)" stopOpacity="0.1" />
          <stop offset="100%" stopColor="var(--amber)" stopOpacity="0.01" />
        </linearGradient>
      </defs>
      {gridLines.map(v => (
        <g key={v}>
          <line x1={pad.l} y1={scaleY(v)} x2={w - pad.r} y2={scaleY(v)} stroke="var(--grid)" strokeWidth={0.5} />
          <text x={pad.l - 5} y={scaleY(v) + 3} fill="var(--dim)" fontSize={9} textAnchor="end" fontFamily="monospace">
            {v.toFixed(projectionType === 'YOY_SPEED' || metric === 'mom' ? 2 : 1)}
          </text>
        </g>
      ))}

      {projectionType === 'YOY_SPEED' && (
        <line x1={pad.l} y1={scaleY(0)} x2={w - pad.r} y2={scaleY(0)}
          stroke="var(--dim)" strokeWidth={1} strokeDasharray="2 2" opacity={0.6} />
      )}

      {target != null && (
        <line x1={pad.l} y1={scaleY(target)} x2={w - pad.r} y2={scaleY(target)}
          stroke="var(--red)" strokeWidth={1.2} strokeDasharray="8 4" opacity={0.7} />
      )}

      {showProjection && (
        <line x1={scaleX(data.length - 1)} y1={pad.t} x2={scaleX(data.length - 1)} y2={h - pad.b}
          stroke="var(--dim)" strokeWidth={0.5} strokeDasharray="3 3" opacity={0.5} />
      )}

      {projectionType !== 'YOY_SPEED' && actualRuns.map(run => (
        <polygon key={`a${run[0][0]}`}
          points={`${run[0][0]},${scaleY(minV)} ${pts(run)} ${run[run.length - 1][0]},${scaleY(minV)}`}
          fill="url(#inflFill)"
        />
      ))}

      {projectionType === 'YOY_SPEED' && speedRuns.map(run => (
        <polyline key={`s${run[0][0]}`} points={pts(run)} fill="none" stroke="var(--cyan)" strokeWidth={1.6} />
      ))}

      {showProjection && [
        [projections.p3, 'var(--green)'], [projections.p2, '#ff8c00'], [projections.p1, 'var(--cyan)'],
      ].map(([proj, color]) => projRuns(proj).map(run => (
        <polyline key={`${color}${run[0][0]}`} points={pts(run)} fill="none" stroke={color}
          strokeWidth={1.4} strokeDasharray="4 2" opacity={0.85} />
      )))}

      {projectionType === 'FF_RATE' && effr != null && (
        <>
          <line x1={pad.l} y1={scaleY(effr)} x2={w - pad.r} y2={scaleY(effr)}
            stroke="var(--cyan)" strokeWidth={1.4} strokeDasharray="6 3" opacity={0.85} />
          <text x={w - pad.r + 2} y={scaleY(effr) + 3} fill="var(--cyan)" fontSize={8} fontFamily="monospace" opacity={0.8}>
            EFFR
          </text>
        </>
      )}

      {projectionType !== 'YOY_SPEED' && actualRuns.map(run => (
        <polyline key={`l${run[0][0]}`} points={pts(run)} fill="none" stroke="var(--amber)" strokeWidth={1.8} />
      ))}

      {data.map((d, i) => (
        i % showEvery === 0 && (
          <text key={d.date} x={scaleX(i)} y={h - 8} fill="var(--dim)" fontSize={7} textAnchor="middle" fontFamily="monospace">
            {d.date?.slice(2) || ''}
          </text>
        )
      ))}

      {projectionType !== 'YOY_SPEED' && lastI >= 0 && (
        <>
          <circle cx={scaleX(lastI)} cy={scaleY(actualVals[lastI])} r={3} fill="var(--amber)" />
          <text x={scaleX(lastI) - 5} y={scaleY(actualVals[lastI]) - 6}
            fill="var(--amber)" fontSize={9} textAnchor="end" fontFamily="monospace" fontWeight="bold">
            {actualVals[lastI].toFixed(1)}%
          </text>
        </>
      )}
    </svg>
  );
}

function LegendItem({ color, label, dashed }) {
  return (
    <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--dim)' }}>
      <span style={{
        width: 12, height: dashed ? 0 : 2, display: 'inline-block',
        background: dashed ? 'transparent' : color,
        borderTop: dashed ? `1.5px dashed ${color}` : 'none',
      }} />
      {label}
    </span>
  );
}
