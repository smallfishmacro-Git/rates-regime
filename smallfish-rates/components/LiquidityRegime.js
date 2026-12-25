'use client';
import { useState, useMemo } from 'react';
import { Play, Plays } from '@/components/Playbook';
import { Lanes, Scatter } from '@/taillight/chart.jsx';
import { Empty, Loading, Section, Segmented, Stat, Stats } from '@/taillight/ui.jsx';
import { day } from '@/taillight/tokens.js';

// Data: /api/liquidity -> joins data/nominal_yields.csv + data/breakevens.csv.
// Per date & tenor: infl = TIPS breakeven, real = nominal - breakeven (= TIPS real yield).
// Quadrant = signs of the 60-trading-day change in (real, infl).

// ---- tunable constants ----
const LOOKBACK = 60;       // trading days for the rolling change
const WINDOW_YEARS = 5;    // history shown in scatter + ribbon
const BP = 100;            // percent -> basis points
const TENORS = ['5Y', '10Y']; // no 2Y TIPS breakeven

const Q = {
  FED_QE:    { name: 'Fed QE, liquidity bid', sub: 'Real yields down, breakevens up: easing and reflation' },
  EXPANDING: { name: 'Expanding economy',     sub: 'Real yields up, breakevens up: growth and inflation accelerating' },
  RECESSION: { name: 'Recessionary',          sub: 'Real yields down, breakevens down: growth scare and disinflation' },
  TAPER:     { name: 'Taper, QT',             sub: 'Real yields up, breakevens down: liquidity withdrawal dominates' },
};

const PLAYBOOK = {
  FED_QE: [
    ['Rates', 'muted nominal response; 10s30s steepens as BE outpaces RY decline'],
    ['Equities', 'long S&P + EM equities · long-duration tech bid'],
    ['FX', 'short USD vs JPY / EUR / AUD · rate-diff narrows'],
    ['Commodities', 'long gold & copper · reflation drift'],
    ['Credit', 'long US IG & HY cash · spreads compress'],
    ['Volatility', 'short equity / FX / rates vol'],
  ],
  EXPANDING: [
    ['Rates', 'short US 10y · bear steepener as both real + BE rise'],
    ['Equities', 'long financials, oil/gas · stay long equities'],
    ['FX', 'short USD vs EM & commodity FX'],
    ['Commodities', 'short gold · long oil · demand-side bid'],
    ['Credit', 'long US IG/HY, EZ HY, EM credit OAS compression'],
    ['Volatility', 'short equity vol · long rates vol'],
  ],
  RECESSION: [
    ['Rates', 'long duration across G7 · bull steepener priced'],
    ['Equities', 'buy downside protection · defensives > cyclicals'],
    ['FX', 'long USDCAD, long USDJPY, long EURNOK · safe-haven'],
    ['Commodities', 'short oil, short copper · demand collapse'],
    ['Credit', 'long IG for duration exposure · short HY'],
    ['Volatility', 'long VIX · left-tail bid'],
  ],
  TAPER: [
    ['Rates', 'flatter UK30s50s, US 10s30s · real-rate squeeze'],
    ['Equities', 'buy downside protection · multiple compression'],
    ['FX', 'long USD vs high-beta (EM, AUD, NZD)'],
    ['Commodities', 'short silver, short platinum, short oil'],
    ['Credit', 'buy credit protection · IG > HY'],
    ['Volatility', 'long VIX · vol-of-vol bid'],
  ],
};

function classify(dReal, dInfl) {
  if (dReal == null || dInfl == null) return null;
  if (dReal <= 0 && dInfl > 0) return 'FED_QE';
  if (dReal > 0 && dInfl > 0) return 'EXPANDING';
  if (dReal <= 0 && dInfl <= 0) return 'RECESSION';
  return 'TAPER';
}

function seriesFor(data, tenor) {
  if (!data) return null;
  const m = {
    '2Y':  { real: data.r2y,  infl: data.i2y },
    '5Y':  { real: data.r5y,  infl: data.i5y },
    '10Y': { real: data.r10y, infl: data.i10y },
  };
  return m[tenor] || null;
}

const fmtPct = (v) => (v == null ? '—' : `${v.toFixed(2)}%`);
const fmtBp  = (v) => (v == null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(1)} bp`);
export default function LiquidityRegime({ data, loading }) {
  const [tenor, setTenor] = useState('10Y');

  const model = useMemo(() => {
    const s = seriesFor(data, tenor);
    if (!s || !data || !Array.isArray(data.dates)) return null;
    const { real, infl } = s;
    const dates = data.dates;

    const pts = [];
    for (let i = LOOKBACK; i < dates.length; i++) {
      const r0 = real[i - LOOKBACK], r1 = real[i];
      const f0 = infl[i - LOOKBACK], f1 = infl[i];
      if (r0 == null || r1 == null || f0 == null || f1 == null) continue;
      const dReal = (r1 - r0) * BP;
      const dInfl = (f1 - f0) * BP;
      pts.push({ date: dates[i], dReal, dInfl, quad: classify(dReal, dInfl) });
    }
    if (!pts.length) return null;

    // restrict to window
    const lastDate = pts[pts.length - 1].date;
    const cutoff = new Date(lastDate);
    cutoff.setFullYear(cutoff.getFullYear() - WINDOW_YEARS);
    const win = pts.filter((p) => new Date(p.date) >= cutoff);

    // latest non-null levels (independent of each other)
    let lastReal = null, lastInfl = null;
    for (let i = real.length - 1; i >= 0; i--) { if (real[i] != null) { lastReal = real[i]; break; } }
    for (let i = infl.length - 1; i >= 0; i--) { if (infl[i] != null) { lastInfl = infl[i]; break; } }

    const cur = win[win.length - 1];

    const counts = { FED_QE: 0, EXPANDING: 0, RECESSION: 0, TAPER: 0 };
    win.forEach((p) => { if (p.quad) counts[p.quad]++; });
    const total = win.length || 1;

    return { pts: win, cur, lastReal, lastInfl, counts, total, asOf: cur.date };
  }, [data, tenor]);

  const bar = (
    <div className="tl-bar">
      <Segmented label="Maturity" options={TENORS} value={tenor} onChange={setTenor} />
      <span className="tl-sub tl-num tl-bar-end">{tenor}, {LOOKBACK} days{model ? `, ${model.pts.length.toLocaleString('en-US')} readings` : ''}</span>
    </div>
  );
  if (loading) return <>{bar}<Loading>Fetching real yields and breakevens</Loading></>;
  if (!model)  return <>{bar}<Empty title="No data">There are no real yields or breakevens for {tenor}.</Empty></>;

  const { pts, cur, lastReal, lastInfl, counts, total, asOf } = model;
  const share = (k) => (100 * counts[k]) / total;

  // ---- scatter geometry ----
  const xs = pts.map((p) => p.dInfl), ys = pts.map((p) => p.dReal);
  let xmin = Math.min(0, ...xs), xmax = Math.max(0, ...xs);
  let ymin = Math.min(0, ...ys), ymax = Math.max(0, ...ys);
  const padX = (xmax - xmin) * 0.08 || 1, padY = (ymax - ymin) * 0.08 || 1;
  xmin -= padX; xmax += padX; ymin -= padY; ymax += padY;
  const corner = { FED_QE: [xmax, ymin, 'end'], EXPANDING: [xmax, ymax, 'end'], RECESSION: [xmin, ymin, 'start'], TAPER: [xmin, ymax, 'start'] };
  const inX = (xmax - xmin) * 0.02, inY = (ymax - ymin) * 0.045;

  return (
    <>
      {bar}
      <div className="tl-stack">
        <Stats min={170}>
          <Stat label={`${tenor} real yield`} value={fmtPct(lastReal)} sub={`${fmtBp(cur.dReal)} over ${LOOKBACK} days`} />
          <Stat label={`${tenor} breakeven`} value={fmtPct(lastInfl)} sub={`${fmtBp(cur.dInfl)} over ${LOOKBACK} days`} />
          <Stat label="Quadrant now" tone="lit" value={Q[cur.quad].name} sub={`as of ${day(asOf)}`} />
        </Stats>

        <div>
          <p className="tl-sub plays-axis"><span>Lower real yields</span><span>Higher breakevens above, lower breakevens below</span><span>Higher real yields</span></p>
          <Plays columns={2}>
            {['FED_QE', 'EXPANDING', 'RECESSION', 'TAPER'].map((k) => <Play key={k} name={Q[k].name} share={share(k)} when={Q[k].sub} lines={PLAYBOOK[k]} active={cur.quad === k} />)}
          </Plays>
        </div>

        <div className="tl-cols" style={{ '--cols': 'minmax(0, 1fr) minmax(0, 1fr)' }}>
          <Section title="Real yields against breakevens" sub={`Changes over ${LOOKBACK} days, last ${WINDOW_YEARS} years`}
            note="One dot for each day; the lighter dots are days in the quadrant of today. The fish is now.">
            <Scatter height={440} label={`Changes of the ${tenor} real yield and breakeven over ${LOOKBACK} days`} points={pts.map((p) => ({ x: p.dInfl, y: p.dReal, date: p.date, on: p.quad === cur.quad, quad: p.quad }))}
              now={{ x: cur.dInfl, y: cur.dReal }} xDomain={[xmin, xmax]} yDomain={[ymin, ymax]} format={(v) => v.toFixed(0)}
              xTitle="Change of the breakeven, bp" yTitle="Change of the real yield, bp"
              regions={Object.entries(corner).map(([k, [x, y, anchor]]) => ({ x: x + (anchor === 'end' ? -inX : inX), y: y + (y === ymax ? -inY : inY * 0.5), anchor, text: Q[k].name, lit: k === cur.quad }))}
              tip={(p) => [[Q[p.quad].name, ''], ['Breakeven', fmtBp(p.x)], ['Real yield', fmtBp(p.y)]]} />
          </Section>
          <Section title="Quadrant timeline" sub={`Share of days in each quadrant, last ${WINDOW_YEARS} years`}>
            <Lanes dates={pts.map((p) => p.date)} states={pts.map((p) => p.quad)} current={cur.quad} label="Quadrant of each day" laneHeight={30}
              lanes={Object.entries(Q).map(([k, q]) => ({ id: k, name: q.name, sub: `${share(k).toFixed(1)}%, ${counts[k].toLocaleString('en-US')} days` }))}
              tip={(i) => [[Q[pts[i].quad].name, ''], ['Breakeven', fmtBp(pts[i].dInfl)], ['Real yield', fmtBp(pts[i].dReal)]]} />
          </Section>
        </div>
      </div>
    </>
  );
}
