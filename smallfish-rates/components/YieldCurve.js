'use client';

import { useState, useMemo } from 'react';
import { Lanes, TimeChart } from '@/taillight/chart.jsx';
import { Dialog, Empty, Lamp, Picks, Range, Section, Segmented, ZoomSlider } from '@/taillight/ui.jsx';
import { RegimeName } from '@/components/Playbook';
import { TL, day } from '@/taillight/tokens.js';
import { REGIME_COLOR } from '@/lib/regimeColors';

const COLUMNS = [
  { id: 'nominal',   title: 'Nominal',         prefix: 'n' },
  { id: 'real',      title: 'Real',            prefix: 'r' },
  { id: 'inflation', title: 'Breakevens',      prefix: 'i' },
];

const TENORS = ['2Y', '5Y', '10Y', '30Y'];

const SPREADS = [
  ['2s5s',   '2Y',  '5Y'],
  ['2s10s',  '2Y',  '10Y'],
  ['2s30s',  '2Y',  '30Y'],
  ['5s10s',  '5Y',  '10Y'],
  ['5s30s',  '5Y',  '30Y'],
  ['10s30s', '10Y', '30Y'],
];

const RANGES = ['1M', '3M', '6M', 'YTD', '1Y', '2Y', 'ALL'];

// the names the classifier gives, how they are written, and their colours, the same as in the Curve regime tab
const REGIMES = [
  ['BULL STEEPENER',  'Bull steepener',  REGIME_COLOR.BULL_STEEP],
  ['BEAR STEEPENER',  'Bear steepener',  REGIME_COLOR.BEAR_STEEP],
  ['STEEPENER TWIST', 'Steepener twist', REGIME_COLOR.TWIST_STEEP],
  ['BULL FLATTENER',  'Bull flattener',  REGIME_COLOR.BULL_FLAT],
  ['BEAR FLATTENER',  'Bear flattener',  REGIME_COLOR.BEAR_FLAT],
  ['FLATTENER TWIST', 'Flattener twist', REGIME_COLOR.TWIST_FLAT],
];
const FLAT = ['FLAT', 'Flat', TL.g3];
const regime = (r) => { const [, label, color] = [...REGIMES, FLAT].find(([k]) => k === r) || [null, 'Not known', TL.off]; return { label, color }; };
const signedBp = (v, digits = 0) => `${v >= 0 ? '+' : ''}${v.toFixed(digits)}bp`;

const tenorKey = (prefix, tenor) => `${prefix}${tenor.toLowerCase()}`;

export default function YieldCurve({ data }) {
  const history = data?.yieldCurve?.history || [];
  const [range, setRange] = useState('1Y');
  const [modal, setModal] = useState(null); // { column, kind, initialId }

  return (
    <Section title="Yield curve"
      sub={history.length ? `${day(history[0].date)} to ${day(history[history.length - 1].date)}, ${history.length} days` : 'No data'}
      aside={<Range options={RANGES} value={range} onChange={setRange} />}>
      <div className="tl-cols" style={{ '--cols': 'repeat(3, minmax(0, 1fr))' }}>
        {COLUMNS.map(c => (
          <Column
            key={c.id}
            {...c}
            history={history}
            range={range}
            onExpand={(kind, initialId) => setModal({ column: c, kind, initialId })}
          />
        ))}
      </div>

      {modal && (
        <ChartExpandModal
          column={modal.column}
          kind={modal.kind}
          initialId={modal.initialId}
          history={history}
          onClose={() => setModal(null)}
        />
      )}
    </Section>
  );
}

function Column({ title, prefix, history, range, onExpand }) {
  const [tenor,  setTenor]  = useState(prefix === 'n' ? '2Y' : '5Y'); // real/BE have no 2Y
  const [spread, setSpread] = useState('2s10s');

  const getVal = (row, t) => row?.[tenorKey(prefix, t)];
  const getSpread = (row, a, b) => {
    const va = getVal(row, a), vb = getVal(row, b);
    if (va == null || vb == null) return null;
    return (vb - va) * 100;
  };

  // Last-observation-carried-forward: if the latest day is missing a tenor
  // (e.g. 30Y real/swap when DFII30 hasn't posted yet), fall back to the most
  // recent non-null value and flag it stale so the tile can show "(prev)".
  const getCarried = (t) => {
    for (let i = history.length - 1; i >= 0; i--) {
      const v = getVal(history[i], t);
      if (v != null) return { v, stale: i !== history.length - 1 };
    }
    return { v: null, stale: false };
  };

  // Walk back to the most recent day where BOTH legs exist, so 30Y real/swap
  // spreads survive DFII30's 1-2 day FRED lag behind the market-radar data.
  const getCarriedSpread = (a, b) => {
    for (let i = history.length - 1; i >= 0; i--) {
      const va = getVal(history[i], a);
      const vb = getVal(history[i], b);
      if (va != null && vb != null) {
        return { v: (vb - va) * 100, stale: i !== history.length - 1 };
      }
    }
    return { v: null, stale: false };
  };

  const validSpreads = useMemo(() => {
    return SPREADS.filter(([, a, b]) => {
      const { v } = getCarriedSpread(a, b);
      return v != null && !isNaN(v) && v !== 0;
    });
  }, [history, prefix]);

  const effectiveSpread = validSpreads.find(([sid]) => sid === spread)
    ? spread
    : validSpreads[0]?.[0];

  const [visStart, visEnd] = useMemo(() => rangeIndices(history, range), [history, range]);

  const outrightSeries = useMemo(() => {
    const points = [];
    for (let i = visStart; i <= visEnd; i++) {
      const v = getVal(history[i], tenor);
      if (v != null) points.push({ date: history[i].date, v });
    }
    return points;
  }, [history, visStart, visEnd, tenor, prefix]);

  const spreadSeries = useMemo(() => {
    if (!effectiveSpread) return [];
    const spec = SPREADS.find(s => s[0] === effectiveSpread);
    if (!spec) return [];
    const [, a, b] = spec;
    const points = [];
    for (let i = visStart; i <= visEnd; i++) {
      const v = getSpread(history[i], a, b);
      if (v != null) points.push({ date: history[i].date, v });
    }
    return points;
  }, [history, visStart, visEnd, effectiveSpread, prefix]);

  const regimeNow = useMemo(
    () => classifyRegime(history, prefix, history.length - 1),
    [history, prefix]
  );

  const fullTimeline = useMemo(() => {
    if (history.length < 21) return [];
    const out = new Array(history.length);
    for (let i = 0; i < history.length; i++) {
      out[i] = i < 20 ? null : classifyRegime(history, prefix, i);
    }
    return out;
  }, [history, prefix]);

  const visTimeline = useMemo(
    () => fullTimeline.slice(visStart, visEnd + 1),
    [fullTimeline, visStart, visEnd]
  );
  const visDates = useMemo(
    () => history.slice(visStart, visEnd + 1).map(d => d.date),
    [history, visStart, visEnd]
  );

  // Current value of selected spread (carried to most recent both-legs day)
  const selectedSpreadSpec = SPREADS.find(s => s[0] === effectiveSpread);
  const selectedSpreadVal = selectedSpreadSpec
    ? getCarriedSpread(selectedSpreadSpec[1], selectedSpreadSpec[2]).v
    : null;

  const lanes = [...REGIMES, ...(visTimeline.includes('FLAT') ? [FLAT] : [])].map(([id, name, color]) => ({ id, name, color }));
  const from = visTimeline.findIndex(t => t != null); // the first 20 days have no regime
  const now = regime(regimeNow), coded = REGIMES.some(([id]) => id === regimeNow);

  return (
    <div style={{ minWidth: 0 }}>
      <h3 className="tl-h3" style={{ marginBottom: 10 }}>{title}</h3>
      <Picks ariaLabel={`${title}, tenor`} value={tenor} onChange={setTenor} options={TENORS.map(t => {
        const { v, stale } = getCarried(t);
        return { value: t, label: t, figure: v != null ? v.toFixed(2) : '—', note: stale && v != null ? 'day before' : undefined, disabled: v == null };
      })} />

      <ChartBlock label={`${title} ${tenor}`} data={outrightSeries} unit="%" onClick={() => onExpand?.('tenor', tenor)} />

      <p className="tl-kvs spreads">
        {validSpreads.length > 0 ? <>
          <span className="tl-quiet">Spreads, bp</span>
          {validSpreads.map(([sid, a, b]) => {
            const { v, stale } = getCarriedSpread(a, b);
            return <span key={sid}>{sid} <b className="tl-num">{v >= 0 ? '+' : ''}{v.toFixed(0)}</b>{stale && ' *'}</span>;
          })}
          {validSpreads.some(([, a, b]) => getCarriedSpread(a, b).stale) && <span className="tl-quiet">* day before</span>}
        </> : <span className="tl-quiet">No spreads to show</span>}
      </p>

      <div style={{ marginTop: 18, paddingTop: 12, borderTop: '1.5px solid var(--tl-row)' }}>
        <div className="tl-sec-head">
          <h3 className="tl-h3">{title} regime</h3>
          <span className="tl-sub">20 days, {prefix === 'n' ? '2s10s' : '5s10s'}</span>
        </div>
        <p className="tl-now small" style={coded ? { color: now.color } : undefined}><Lamp kind={regimeNow ? 'on' : 'off'} style={{ background: now.color }} />{now.label}</p>
        {visTimeline.length > 0 && from >= 0 && (
          <div style={{ marginTop: 12 }}>
            <Lanes dates={visDates.slice(from)} states={visTimeline.slice(from)} current={regimeNow} lanes={lanes} laneHeight={21} label={`${title} regime of each day`} tip={i => [[<RegimeName key="r" {...regime(visTimeline[from + i])} />, '']]} />
          </div>
        )}

        {validSpreads.length > 0 && (
          <div style={{ marginTop: 14 }}>
            <Segmented ariaLabel={`${title}, spread`} options={validSpreads.map(([sid]) => sid)} value={effectiveSpread} onChange={setSpread} />
          </div>
        )}
        <ChartBlock
          label={effectiveSpread ? `${effectiveSpread} spread${selectedSpreadVal != null ? `, now ${signedBp(selectedSpreadVal)}` : ''}` : 'Spread'}
          data={spreadSeries}
          unit="bp"
          onClick={effectiveSpread ? () => onExpand?.('spread', effectiveSpread) : undefined}
        />
      </div>
    </div>
  );
}

function classifyRegime(history, prefix, idx) {
  if (idx < 20) return null;
  const cur  = history[idx];
  const past = history[idx - 20];
  const k2  = prefix === 'n' ? `${prefix}2y` : `${prefix}5y`; // real/BE curves: 5s10s (no 2Y TIPS)
  const k10 = `${prefix}10y`;
  const c2  = cur?.[k2],  c10 = cur?.[k10];
  const p2  = past?.[k2], p10 = past?.[k10];
  if (c2 == null || c10 == null || p2 == null || p10 == null) return null;
  const d2  = c2  - p2;
  const d10 = c10 - p10;
  const eps = 0.005;
  const up2 = d2 > eps, dn2 = d2 < -eps;
  const up10 = d10 > eps, dn10 = d10 < -eps;
  if (up2 && up10) return Math.abs(d10) >= Math.abs(d2) ? 'BEAR STEEPENER' : 'BEAR FLATTENER';
  if (dn2 && dn10) return Math.abs(d2)  >= Math.abs(d10) ? 'BULL STEEPENER' : 'BULL FLATTENER';
  if (dn2 && up10) return 'STEEPENER TWIST';
  if (up2 && dn10) return 'FLATTENER TWIST';
  return 'FLAT';
}

function rangeIndices(history, range) {
  if (!history.length) return [0, -1];
  const last = history.length - 1;
  if (range === 'ALL') return [0, last];
  if (range === 'YTD') {
    const year = history[last].date.slice(0, 4);
    let start = last;
    while (start > 0 && history[start - 1].date.startsWith(year)) start--;
    return [start, last];
  }
  const days = { '1M': 22, '3M': 66, '6M': 132, '1Y': 252, '2Y': 504 }[range] || history.length;
  return [Math.max(0, history.length - days), last];
}

/** A small chart that opens large. */
function ChartBlock({ label, data, unit, onClick }) {
  const clickable = typeof onClick === 'function' && data && data.length >= 2;
  return (
    <div className="chart-block">
      <div className="tl-sec-head">
        <span className="tl-pt">{label}</span>
        {clickable && <button type="button" className="tl-btn quiet" onClick={onClick} aria-label={`Enlarge ${label}`}>Enlarge</button>}
      </div>
      <div onClick={clickable ? onClick : undefined} style={{ cursor: clickable ? 'pointer' : undefined }}>
        <Chart data={data} unit={unit} height={168} label={label} />
      </div>
    </div>
  );
}

function Chart({ data, unit, height, label, name, digits }) {
  if (!data || data.length < 2) return <p className="tl-sub" style={{ padding: '26px 0 34px' }}>Not enough data for this chart.</p>;
  const vals = data.map(d => d.v);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = Math.max(0.01, max - min);
  const minV = min - span * 0.1;
  const maxV = max + span * 0.1;
  const isBp = unit === 'bp';
  const say = v => isBp ? signedBp(v, digits ? 1 : 0) : `${v.toFixed(digits || 2)}%`;
  return (
    <TimeChart dates={data.map(d => d.date)} height={height} label={label}
      panels={[{ domain: [minV, maxV], count: height > 300 ? 7 : 3, base: isBp ? 0 : undefined, format: v => isBp ? v.toFixed(0) : `${+v.toFixed(2)}%`, lines: [{ name, values: vals, tone: 'light', fish: true, area: 0.06, from: minV, end: say(vals[vals.length - 1]) }] }]}
      tip={i => ({ head: day(data[i].date), rows: [[name || label.split(',')[0], say(data[i].v), true]] })} />
  );
}

// =====================================================================
// THE LARGE CHART
// =====================================================================

function ChartExpandModal({ column, kind, initialId, history, onClose }) {
  const { title, prefix } = column;
  const [selectedId, setSelectedId] = useState(initialId);
  const [activeRange, setActiveRange] = useState('ALL');
  const [brushIdx, setBrushIdx] = useState(null); // null => use full range

  // another series starts with its full range
  const pick = (id) => { setSelectedId(id); setActiveRange('ALL'); setBrushIdx(null); };

  const getVal = (row, t) => row?.[tenorKey(prefix, t)];
  const getSpread = (row, a, b) => {
    const va = getVal(row, a), vb = getVal(row, b);
    if (va == null || vb == null) return null;
    return (vb - va) * 100;
  };
  const carriedVal = (t) => {
    for (let i = history.length - 1; i >= 0; i--) {
      const v = getVal(history[i], t);
      if (v != null) return v;
    }
    return null;
  };
  const carriedSpread = (a, b) => {
    for (let i = history.length - 1; i >= 0; i--) {
      const va = getVal(history[i], a), vb = getVal(history[i], b);
      if (va != null && vb != null) return (vb - va) * 100;
    }
    return null;
  };

  const pills = useMemo(() => {
    if (kind === 'tenor') {
      return TENORS
        .map(t => ({ id: t, value: carriedVal(t) }))
        .filter(p => p.value != null && !isNaN(p.value));
    }
    return SPREADS
      .map(([sid, a, b]) => ({ id: sid, value: carriedSpread(a, b) }))
      .filter(p => p.value != null && !isNaN(p.value) && p.value !== 0);
  }, [kind, prefix, history]);

  const fullData = useMemo(() => {
    if (kind === 'tenor') {
      const out = [];
      for (const d of history) {
        const v = getVal(d, selectedId);
        if (v != null) out.push({ date: d.date, v });
      }
      return out;
    }
    const spec = SPREADS.find(s => s[0] === selectedId);
    if (!spec) return [];
    const [, a, b] = spec;
    const out = [];
    for (const d of history) {
      const v = getSpread(d, a, b);
      if (v != null) out.push({ date: d.date, v });
    }
    return out;
  }, [kind, prefix, selectedId, history]);

  const unit = kind === 'tenor' ? '%' : 'bp';

  const onRangeClick = (r) => {
    setActiveRange(r);
    if (!fullData.length) return;
    const [s, e] = rangeIndices(fullData, r);
    setBrushIdx({ start: s, end: e });
  };

  const onBrushChange = (start, end) => {
    setBrushIdx({ start, end });
    setActiveRange(null);
  };

  const startIndex = brushIdx?.start ?? 0;
  const endIndex   = brushIdx?.end   ?? Math.max(0, fullData.length - 1);

  return (
    <Dialog title={`${title} ${selectedId}`} sub={kind === 'tenor' ? 'Yield' : 'Spread'} width={1500} onClose={onClose}>
      <div className="tl-bar" style={{ paddingTop: 2 }}>
        <Segmented ariaLabel="Series" options={pills.map(p => p.id)} value={selectedId} onChange={pick} />
        <Range options={RANGES} value={activeRange} onChange={onRangeClick} count={endIndex - startIndex + 1} className="tl-bar-end" />
      </div>
      {fullData.length >= 2 ? <>
        <Chart data={fullData.slice(startIndex, endIndex + 1)} unit={unit} height={typeof window !== 'undefined' ? Math.max(280, Math.min(640, window.innerHeight - 300)) : 480} label={`${title} ${selectedId}`} name={selectedId} digits={3} />
        <ZoomSlider totalCount={fullData.length} zoomStart={startIndex} zoomEnd={endIndex} onChange={onBrushChange} dates={fullData.map(d => d.date)} />
      </> : <Empty title="Not enough data">This series has fewer than two readings.</Empty>}
    </Dialog>
  );
}
