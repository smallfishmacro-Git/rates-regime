'use client';

import { useState, useMemo } from 'react';
import CurveBacktest from '@/components/CurveBacktest';
import { Play, Plays, RegimeName } from '@/components/Playbook';
import { Lanes, Scatter } from '@/taillight/chart.jsx';
import { Empty, Loading, Section, Segmented, Stat, Stats } from '@/taillight/ui.jsx';
import { day } from '@/taillight/tokens.js';
import { REGIME_COLOR } from '@/lib/regimeColors';

// =====================================================================
// CURVE REGIME — yield-curve regime classifier
// (Δshort vs Δlong over a lookback) with playbook cards, scatter & timeline.
// Data: /api/curve -> data/curve_regime.json  { dates[], y3m, y2, y5, y10, y30 }
// =====================================================================

// ---- tunable constants ------------------------------------------------------
const DEFAULT_CURVE = '2S10S';
const DEFAULT_LOOKBACK = 60;     // trading days
const WINDOW_YEARS = 20;          // history shown in scatter / timeline / dist
const PATH_DAYS = 252;           // trailing 12M path overlaid on the scatter
// ----------------------------------------------------------------------------

const CURVES = [
  { id: '2S10S',  short: 'y2',  long: 'y10', sName: '2Y',  lName: '10Y' },
  { id: '2S5S',   short: 'y2',  long: 'y5',  sName: '2Y',  lName: '5Y'  },
  { id: '5S10S',  short: 'y5',  long: 'y10', sName: '5Y',  lName: '10Y' },
  { id: '2S30S',  short: 'y2',  long: 'y30', sName: '2Y',  lName: '30Y' },
  { id: '5S30S',  short: 'y5',  long: 'y30', sName: '5Y',  lName: '30Y' },
  { id: '10S30S', short: 'y10', long: 'y30', sName: '10Y', lName: '30Y' },
  { id: '3M-2Y',  short: 'y3m', long: 'y2',  sName: '3M',  lName: '2Y'  },
  { id: '3M-10Y', short: 'y3m', long: 'y10', sName: '3M',  lName: '10Y' },
];

// color: the code of the regimes. It names the regime, so it stays out of everything else.
const REGIME = {
  BULL_STEEP: {
    label: 'Bull steepening', color: REGIME_COLOR.BULL_STEEP,
    cond: (s, l) => `${s} and ${l} fall, ${s} faster`,
    narrative: 'Recession / cut cycle setup. Fed cutting aggressively (or expected to); both yields fall, short faster. Bond bull.',
    play: [
      ['Rates', 'long duration · bull bid'],
      ['Equities', 'tactical caution · cuts driven by stress'],
      ['Credit', 'IG bid · HY softer'],
      ['FX', 'USD weaker as Fed cuts'],
      ['Commodities', 'gold up · oil regime-dependent'],
    ],
  },
  BULL_FLAT: {
    label: 'Bull flattening', color: REGIME_COLOR.BULL_FLAT,
    cond: (s, l) => `${s} and ${l} fall, ${l} faster`,
    narrative: 'Growth scare. Long yields rally hardest as market prices weak future growth; short stays low-anchored.',
    play: [
      ['Rates', 'long bonds bid · curve flattens'],
      ['Equities', 'defensives · growth scare regime'],
      ['Credit', 'IG bid · HY widens'],
      ['FX', 'USD/JPY/CHF haven bid'],
      ['Commodities', 'gold up · oil down'],
    ],
  },
  TWIST_STEEP: {
    label: 'Twist steepening', color: REGIME_COLOR.TWIST_STEEP,
    cond: (s, l) => `${s} falls, ${l} rises`,
    narrative: 'Short falls / long rises. Often signals fiscal-deficit + dovish Fed combo. Long-end vigilantes wake up.',
    play: [
      ['Rates', 'long-end steepeners · short the long end'],
      ['Equities', 'value over growth (long-duration hit)'],
      ['Credit', 'long-duration credit at risk'],
      ['FX', 'fiscal-stress currencies underperform'],
      ['Commodities', 'commodities bid on fiscal/inflation'],
    ],
  },
  BEAR_STEEP: {
    label: 'Bear steepening', color: REGIME_COLOR.BEAR_STEEP,
    cond: (s, l) => `${s} and ${l} rise, ${l} faster`,
    narrative: 'Inflation scare. Long yields rise hardest; market doubts CB is ahead of inflation. Bear bond regime.',
    play: [
      ['Rates', 'short duration · pay long / receive short'],
      ['Equities', 'cyclical value · short long-duration tech'],
      ['Credit', 'short long-dated credit'],
      ['FX', 'USD mixed · EM under pressure'],
      ['Commodities', 'commodities bid · TIPS over nominals'],
    ],
  },
  BEAR_FLAT: {
    label: 'Bear flattening', color: REGIME_COLOR.BEAR_FLAT,
    cond: (s, l) => `${s} and ${l} rise, ${s} faster`,
    narrative: 'Classic Fed tightening cycle. Front-end repricing higher faster than long; late-cycle warning.',
    play: [
      ['Rates', 'short bonds + steepeners (longer term)'],
      ['Equities', 'late-cycle caution · watch for inversion'],
      ['Credit', 'short HY · IG floating rate'],
      ['FX', 'USD bid on rate-diff'],
      ['Commodities', 'mixed · oil ↑ on demand · gold pressured'],
    ],
  },
  TWIST_FLAT: {
    label: 'Twist flattening', color: REGIME_COLOR.TWIST_FLAT,
    cond: (s, l) => `${s} rises, ${l} falls`,
    narrative: 'Short rises / long falls. Late-cycle Fed last hike + recession-fear bid for long bonds.',
    play: [
      ['Rates', 'long bonds bid + short front-end'],
      ['Equities', 'late-cycle defensive rotation'],
      ['Credit', 'high-quality only · avoid lower-tier'],
      ['FX', 'USD haven bid'],
      ['Commodities', 'gold ↑ · industrial commodities ↓'],
    ],
  },
};

// grid order (matches the source layout), and stats/legend order
const CARD_ORDER = ['BULL_STEEP', 'BULL_FLAT', 'TWIST_STEEP', 'BEAR_STEEP', 'BEAR_FLAT', 'TWIST_FLAT'];
const STAT_ORDER = ['BULL_STEEP', 'BULL_FLAT', 'BEAR_STEEP', 'BEAR_FLAT', 'TWIST_STEEP', 'TWIST_FLAT'];

// Steepening <=> curve spread (long-short) widens <=> (dL - dS) > 0.
function classify(dS, dL) {
  if (dS < 0 && dL < 0) return (dL - dS) > 0 ? 'BULL_STEEP' : 'BULL_FLAT';
  if (dS > 0 && dL > 0) return (dL - dS) > 0 ? 'BEAR_STEEP' : 'BEAR_FLAT';
  if (dS < 0 && dL > 0) return 'TWIST_STEEP';
  if (dS > 0 && dL < 0) return 'TWIST_FLAT';
  const dc = dL - dS; // exact-zero edge: assign by curve direction + level
  if (dc > 0) return (dS + dL) >= 0 ? 'BEAR_STEEP' : 'BULL_STEEP';
  return (dS + dL) >= 0 ? 'BEAR_FLAT' : 'BULL_FLAT';
}

const fmtBp = v => `${v >= 0 ? '+' : ''}${Math.round(v)} bp`;

function niceBounds(min, max) {
  let lo = Math.min(0, min), hi = Math.max(0, max);
  const pad = Math.max(1, hi - lo) * 0.08;
  lo -= pad; hi += pad;
  const raw = (hi - lo) / 6;
  const steps = [5, 10, 20, 25, 50, 100, 200, 500, 1000];
  const step = steps.find(s => s >= raw) ?? steps[steps.length - 1];
  return { lo: Math.floor(lo / step) * step, hi: Math.ceil(hi / step) * step, step };
}

export default function CurveRegime({ data, loading, backtest }) {
  const [curveId, setCurveId] = useState(DEFAULT_CURVE);
  const [lkInput, setLkInput] = useState(String(DEFAULT_LOOKBACK));
  const [lookback, setLookback] = useState(DEFAULT_LOOKBACK);

  const curve = CURVES.find(c => c.id === curveId) || CURVES[0];

  const model = useMemo(() => {
    const dates = data?.dates;
    if (!Array.isArray(dates) || dates.length < lookback + 5) return null;
    const s = data[curve.short], l = data[curve.long];
    if (!Array.isArray(s) || !Array.isArray(l)) return null;

    const L = Math.max(2, Math.min(lookback, dates.length - 2));

    // build points for every day with a full lookback window
    const points = [];
    for (let i = L; i < dates.length; i++) {
      if (s[i] == null || l[i] == null || s[i - L] == null || l[i - L] == null) continue;
      const dS = (s[i] - s[i - L]) * 100;
      const dL = (l[i] - l[i - L]) * 100;
      points.push({
        i, date: dates[i], dS, dL,
        regime: classify(dS, dL),
        curve: (l[i] - s[i]) * 100,
        sLvl: s[i], lLvl: l[i],
      });
    }
    if (!points.length) return null;

    // window = trailing WINDOW_YEARS by calendar date
    const lastDate = new Date(points[points.length - 1].date);
    const cutoff = new Date(lastDate);
    cutoff.setFullYear(cutoff.getFullYear() - WINDOW_YEARS);
    const cutISO = cutoff.toISOString().slice(0, 10);
    let w0 = points.findIndex(p => p.date >= cutISO);
    if (w0 < 0) w0 = 0;
    const win = points.slice(w0);

    // distribution over the window
    const counts = {};
    for (const k of STAT_ORDER) counts[k] = 0;
    for (const p of win) counts[p.regime] = (counts[p.regime] || 0) + 1;
    const total = win.length || 1;
    const dist = {};
    for (const k of STAT_ORDER) dist[k] = { n: counts[k], pct: (100 * counts[k]) / total };

    // axis bounds from the window
    const xs = win.map(p => p.dS), ys = win.map(p => p.dL);
    const bx = niceBounds(Math.min(...xs), Math.max(...xs));
    const by = niceBounds(Math.min(...ys), Math.max(...ys));

    const path = win.slice(Math.max(0, win.length - PATH_DAYS));
    const current = points[points.length - 1];

    return { points, win, dist, total, bx, by, path, current,
             asOf: data.as_of || current.date };
  }, [data, curve, lookback]);

  const runGo = () => {
    const n = parseInt(lkInput, 10);
    if (Number.isFinite(n) && n >= 2 && n <= 750) setLookback(n);
    else setLkInput(String(lookback));
  };

  const name = `${curve.sName} and ${curve.lName}`;
  const controlBar = (
    <div className="tl-bar">
      <Segmented label="Curve" options={CURVES.map(c => [c.id, c.id.replace(/S/g, 's')])} value={curveId} onChange={setCurveId} />
      <form style={{ display: 'flex', alignItems: 'center', gap: 9 }} onSubmit={e => { e.preventDefault(); runGo(); }}>
        <label className="tl-seg-label" htmlFor="lookback" style={{ margin: 0, fontSize: 13 }}>Lookback, days</label>
        <input id="lookback" className="tl-input" inputMode="numeric" value={lkInput} onChange={e => setLkInput(e.target.value)} style={{ width: 68, padding: '5px 10px', textAlign: 'center' }} />
        <button type="submit" className="tl-btn">Go</button>
      </form>
      <span className="tl-sub tl-num tl-bar-end">{name}, {lookback} days{model ? `, ${model.win.length.toLocaleString('en-US')} readings` : ''}</span>
    </div>
  );

  if (loading || !data) {
    return <>{controlBar}{loading ? <Loading>Fetching the history of the curve</Loading> : <Empty title="No curve history">The data service sent nothing. Refresh to try again.</Empty>}</>;
  }
  if (!model) {
    return <>{controlBar}<Empty title="Not enough history">There are too few days for {name} with a lookback of {lookback} days.</Empty></>;
  }

  const cur = model.current;
  const curveDelta = cur.dL - cur.dS;
  const { bx, by, dist, win } = model;
  // each name sits in its own part of the plane
  const names = [
    ['BEAR_STEEP', { x: bx.hi * 0.32, y: by.hi * 0.93 }], ['BEAR_FLAT', { x: bx.hi * 0.8, y: by.hi * 0.07 }], ['TWIST_FLAT', { x: bx.hi * 0.55, y: by.lo * 0.5 }],
    ['BULL_STEEP', { x: bx.lo * 0.8, y: by.lo * 0.1 }], ['BULL_FLAT', { x: bx.lo * 0.32, y: by.lo * 0.93 }], ['TWIST_STEEP', { x: bx.lo * 0.55, y: by.hi * 0.5 }],
  ];

  return (
    <>
      {controlBar}

      <div className="tl-stack">
        <Stats min={170}>
          <Stat label="Regime" value={<span style={{ color: REGIME[cur.regime].color }}>{REGIME[cur.regime].label}</span>} sub={`as of ${day(model.asOf)}`} />
          <Stat label={`${curve.sName}, change over ${lookback} days`} value={fmtBp(cur.dS)} sub={`${curve.sName} at ${cur.sLvl.toFixed(2)}%`} />
          <Stat label={`${curve.lName}, change over ${lookback} days`} value={fmtBp(cur.dL)} sub={`${curve.lName} at ${cur.lLvl.toFixed(2)}%`} />
          <Stat label={`Curve (${curve.lName} less ${curve.sName}), change`} value={fmtBp(curveDelta)} sub={`curve at ${Math.round(cur.curve)}bp`} />
        </Stats>

        <Plays columns={3}>
          {CARD_ORDER.map(rk => (
            <Play key={rk} name={REGIME[rk].label} color={REGIME[rk].color} share={dist[rk].pct} when={REGIME[rk].cond(curve.sName, curve.lName)}
              story={REGIME[rk].narrative} lines={REGIME[rk].play} active={rk === cur.regime} />
          ))}
        </Plays>

        <div className="tl-cols" style={{ '--cols': 'minmax(0, 1fr) minmax(0, 1fr)' }}>
          <Section title={`${curve.sName} against ${curve.lName}`} sub={`Changes over ${lookback} days, last ${WINDOW_YEARS} years`}
            note="One dot for each day, in the colour of its regime. The white line is the way over the last 12 months, the fish is now. The dashed diagonal parts steepening from flattening.">
            <Scatter height={450} label={`Changes of ${curve.sName} and ${curve.lName} over ${lookback} days`} points={win.map(p => ({ x: p.dS, y: p.dL, date: p.date, color: REGIME[p.regime].color, regime: p.regime }))}
              path={model.path.map(p => ({ x: p.dS, y: p.dL }))} now={{ x: cur.dS, y: cur.dL }} xDomain={[bx.lo, bx.hi]} yDomain={[by.lo, by.hi]} diagonal
              xTitle={`Change of ${curve.sName}, bp`} yTitle={`Change of ${curve.lName}, bp`}
              regions={names.map(([k, p]) => ({ ...p, text: REGIME[k].label, lit: k === cur.regime, color: REGIME[k].color }))}
              tip={p => [[<RegimeName key="r" {...REGIME[p.regime]} />, ''], [curve.sName, fmtBp(p.x)], [curve.lName, fmtBp(p.y)]]} />
          </Section>
          <Section title="Regime timeline" sub={`Share of days in each regime, last ${WINDOW_YEARS} years`}>
            <Lanes dates={win.map(p => p.date)} states={win.map(p => p.regime)} current={cur.regime} label="Curve regime of each day" laneHeight={30}
              lanes={STAT_ORDER.map(k => ({ id: k, name: REGIME[k].label, color: REGIME[k].color, sub: `${dist[k].pct.toFixed(1)}%, ${dist[k].n.toLocaleString('en-US')} days` }))}
              tip={i => [[<RegimeName key="r" {...REGIME[win[i].regime]} />, ''], [curve.sName, fmtBp(win[i].dS)], [curve.lName, fmtBp(win[i].dL)]]} />
          </Section>
        </div>

        <CurveBacktest points={model.points} regimes={REGIME} order={STAT_ORDER}
                       currentRegime={cur.regime} curveId={curveId} lookback={lookback} prices={backtest.data} loading={backtest.loading} />
      </div>
    </>
  );
}
