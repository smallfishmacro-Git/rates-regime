'use client';

import { useState, useMemo } from 'react';
import { FALLBACK_RATES } from '@/lib/constants';
import { shiftMonth } from '@/lib/fred';
import { TimeChart } from '@/taillight/chart.jsx';
import { KV, Note, Range, Section, Segmented } from '@/taillight/ui.jsx';
import { month } from '@/taillight/tokens.js';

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
  const older = (d) => d.date !== latest.date && <span className="tl-quiet"> ({month(d.date)})</span>;
  const explain = {
    MOM_YOY: 'Grows the index at its recent monthly pace (average of the last 1, 2 or 3 months) and compares it with the real index 12 months earlier.',
    YOY_SPEED: 'Change of the yearly rate from one month to the next: inflation speeding up or slowing down.',
    FF_RATE: 'The effective fed funds rate against inflation.',
  }[projectionType];

  return (
    <Section title="Fair value model" sub="Inflation" aside={<Segmented ariaLabel="Index" options={[['CPI', 'CPI'], ['PCE', 'PCE'], ['CORE CPI', 'Core CPI'], ['CORE PCE', 'Core PCE']]} value={fvTab} onChange={setFvTab} />}>
      <div className="tl-kvs" style={{ marginBottom: 14 }}>
        <span>Latest <b>{month(latest.date)}</b></span>
        <span>Month <b className="tl-num">{momVal >= 0 ? '+' : ''}{momVal.toFixed(1)}%</b>{older(latestMoM)}</span>
        <span>Year <b className="tl-num">{yoyVal.toFixed(1)}%</b>{older(latestYoY)}</span>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 22px', marginBottom: 6 }}>
        <Segmented label="Rate" options={[['yoy', 'YoY'], ['mom', 'MoM']]} value={inflMetric} onChange={setInflMetric} />
        <Segmented label="Overlay" options={[['MOM_YOY', 'MoM to YoY'], ['YOY_SPEED', 'YoY speed'], ['FF_RATE', 'Fed funds']]} value={projectionType} onChange={setProjectionType} />
        <Range options={Object.keys(RANGE_MONTHS)} value={rangeFilter} onChange={setRangeFilter} />
      </div>

      {chartData.length > 0 && (
        <InflationChart
          data={chartData}
          metric={inflMetric}
          projectionType={projectionType}
          projections={projections}
          effr={rates.EFFR}
          name={{ CPI: 'CPI', PCE: 'PCE', 'CORE CPI': 'Core CPI', 'CORE PCE': 'Core PCE' }[fvTab]}
        />
      )}
      <Note>{explain}</Note>

      <div className="tl-pair" style={{ marginTop: 22 }}>
        <div>
          <h3 className="tl-h3" style={{ marginBottom: 5 }}>Key rates</h3>
          {[
            { label: 'EFFR', value: rates.EFFR, unit: '%' },
            { label: 'SOFR', value: rates.SOFR, unit: '%' },
            { label: 'UST 2Y', value: rates.DGS2, unit: '%' },
            { label: 'UST 10Y', value: rates.DGS10, unit: '%' },
            { label: 'UST 30Y', value: rates.DGS30, unit: '%' },
            { label: '2s10s', value: rates.T10Y2Y != null ? (rates.T10Y2Y * 100).toFixed(0) : '44', unit: 'bp', raw: true },
          ].map(r => <KV key={r.label} label={r.label}>{r.raw ? r.value : (r.value ?? 0).toFixed(2)}{r.unit}</KV>)}
        </div>
        <div>
          <h3 className="tl-h3" style={{ marginBottom: 5 }}>Breakeven inflation</h3>
          {[
            { label: '5Y breakeven', value: rates.T5YIE },
            { label: '10Y breakeven', value: rates.T10YIE },
            { label: '5Y5Y forward', value: rates.T5YIFR },
            { label: 'Real 10Y', value: rates.DFII10 },
          ].map(r => <KV key={r.label} label={r.label}>{(r.value ?? 0).toFixed(2)}%</KV>)}
        </div>
      </div>
    </Section>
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

function InflationChart({ data, metric, projectionType, projections, effr, name }) {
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

  const speed = projectionType === 'YOY_SPEED', bars = speed || metric === 'mom', digits = bars ? 2 : 1;
  const dates = [...data.map(d => d.date), ...(showProjection ? Array.from({ length: 12 }, (_, k) => shiftMonth(data[data.length - 1].date, k + 1)) : [])];
  const pad = (a) => [...a, ...Array(totalPoints - a.length).fill(null)];
  const main = pad(speed ? yoySpeed : actualVals);
  let lastI = -1; main.forEach((v, i) => { if (v != null) lastI = i; });
  if (dates.length < 2) return <p className="tl-sub" style={{ padding: '18px 0' }}>One reading only in this period. Pick a longer one.</p>;

  // the projections start at the last print: 12 months at the pace of the last 1, 2 and 3 months
  const paths = showProjection ? [[projections.p3, '3-month pace', 'g3'], [projections.p2, '2-month pace', 'g2'], [projections.p1, '1-month pace', 'text']].filter(([p]) => p?.projections).map(([p, name, tone]) => {
    const vals = pad([]); p.projections.forEach((x) => { vals[data.length - 1 + x.monthOffset] = x.yoy; }); if (lastI === data.length - 1) vals[lastI] = main[lastI];
    let e = null; vals.forEach((v) => { if (v != null) e = v; });
    return { name, values: vals, tone, gaps: true, dots: true, end: e == null ? undefined : `${e.toFixed(1)}%` };
  }) : [];
  const says = lastI >= 0 ? `${main[lastI] >= 0 && bars ? '+' : ''}${main[lastI].toFixed(speed ? 2 : 1)}%` : '';
  const target = metric === 'yoy' && !speed;
  return (
    <TimeChart dates={dates} height={270} label={`${name} inflation`}
      keyItems={[{ name: speed ? 'Change of the yearly rate' : `${name}, ${metric === 'yoy' ? 'year on year' : 'month on month'}`, tone: 'light', shape: bars ? 'bar' : 'line', value: says, lit: true }, ...[...paths].reverse().map(p => ({ name: p.name, tone: p.tone, shape: 'dots' }))]}
      events={showProjection ? [{ i: data.length - 1 }] : []}
      panels={[{
        domain: [minV, maxV], format: v => `${+v.toFixed(2)}%`, count: 5,
        rules: [target && { y: 2, label: 'Target 2%', at: showProjection ? undefined : 'end', below: true }, projectionType === 'FF_RATE' && effr != null && { y: effr, label: `Fed funds ${effr.toFixed(2)}%`, tone: 'text' }].filter(Boolean),
        bars: bars ? [{ values: main, base: 0, fill: 0.62, tone: (v, i) => (i === lastI ? 'light' : v >= 0 ? 'g2' : 'off') }] : [],
        lines: [...paths, !bars && { name, values: main, tone: 'light', gaps: true, fish: true, end: showProjection ? '' : says }].filter(Boolean),
      }]}
      tip={i => ({ head: month(dates[i]), rows: [
        main[i] != null && [speed ? 'Change' : name, `${main[i].toFixed(speed ? 2 : 1)}%`, true],
        ...(i >= data.length ? [...paths].reverse().map(p => p.values[i] != null && [p.name, `${p.values[i].toFixed(1)}%`]) : []),
        main[i] == null && i < data.length && ['No print', ''],
      ] })} />
  );
}
