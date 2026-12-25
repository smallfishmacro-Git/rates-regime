'use client';

import { FALLBACK_RATES } from '@/lib/constants';
import { Tail, niceTicks, useWidth } from '@/taillight/chart.jsx';
import { Stat, Stats } from '@/taillight/ui.jsx';
import { TL } from '@/taillight/tokens.js';

export default function SpreadsView({ rates }) {
  // Null-safe merge: an explicit null/undefined from FRED (e.g. a tenor missing
  // for the latest day) must not clobber the fallback, so nothing renders as "—".
  const r = { ...FALLBACK_RATES };
  for (const [k, v] of Object.entries(rates || {})) if (v != null) r[k] = v;

  const spreads = [
    { label: '2s10s', value: Math.round((r.DGS10 - r.DGS2) * 100), desc: 'DGS10 less DGS2' },
    { label: '3m10y', value: Math.round((r.DGS10 - r.DGS3MO) * 100), desc: 'DGS10 less DGS3MO' },
    { label: '2s5s', value: Math.round((r.DGS5 - r.DGS2) * 100), desc: 'DGS5 less DGS2' },
    { label: '5s30s', value: Math.round((r.DGS30 - r.DGS5) * 100), desc: 'DGS30 less DGS5' },
    { label: '2s30s', value: Math.round((r.DGS30 - r.DGS2) * 100), desc: 'DGS30 less DGS2' },
    { label: 'FF less SOFR', value: Math.round(((r.EFFR || 3.58) - (r.SOFR || 3.56)) * 100), desc: 'EFFR less SOFR' },
  ];

  const curve = [
    { tenor: '1M', rate: r.DGS1MO },
    { tenor: '3M', rate: r.DGS3MO },
    { tenor: '6M', rate: r.DGS6MO },
    { tenor: '1Y', rate: r.DGS1 },
    { tenor: '2Y', rate: r.DGS2 },
    { tenor: '3Y', rate: r.DGS3 },
    { tenor: '5Y', rate: r.DGS5 },
    { tenor: '7Y', rate: r.DGS7 },
    { tenor: '10Y', rate: r.DGS10 },
    { tenor: '20Y', rate: r.DGS20 },
    { tenor: '30Y', rate: r.DGS30 },
  ];

  return (
    <div>
      <h3 className="tl-h3" style={{ marginBottom: 12 }}>Yield curve spreads <span className="tl-sub">bp</span></h3>
      <Stats min={130}>
        {spreads.map(s => <Stat key={s.label} label={s.label} tone={s.value > 0 ? undefined : 'dim'} value={`${s.value > 0 ? '+' : ''}${s.value}`} sub={s.desc} />)}
      </Stats>

      <h3 className="tl-h3" style={{ margin: '26px 0 6px' }}>Treasury yield curve</h3>
      <YieldCurveChart data={curve} />

      <h3 className="tl-h3" style={{ margin: '22px 0 12px' }}>Real and nominal</h3>
      <Stats min={130}>
        {[['10Y nominal', r.DGS10], ['10Y real', r.DFII10], ['10Y breakeven', r.T10YIE]].map(([label, value]) => <Stat key={label} label={label} size="small" value={`${value?.toFixed(2)}%`} />)}
      </Stats>
    </div>
  );
}

function YieldCurveChart({ data }) {
  const [ref, W] = useWidth(), h = 230, narrow = W < 480;
  const rates = data.map(d => d.rate);
  const minR = Math.floor(Math.min(...rates) * 4) / 4 - 0.25;
  const maxR = Math.ceil(Math.max(...rates) * 4) / 4 + 0.25;
  const x0 = 52, x1 = W - 44, y0 = 14, y1 = h - 28, first = x0 + 20;
  const X = i => first + (i / (data.length - 1)) * (x1 - first), Y = v => y1 - ((v - minR) / (maxR - minR)) * (y1 - y0);
  const end = data.length - 1;
  return (
    <div className="tl-chart" ref={ref} role="img" aria-label={`Treasury yields: ${data.map(d => `${d.tenor} ${d.rate?.toFixed(2)}%`).join(', ')}`}>
      <svg width={W} height={h}>
        {niceTicks(minR, maxR, 5).map(v => <g key={v}><line x1={x0} x2={x1} y1={Math.round(Y(v)) + 0.5} y2={Math.round(Y(v)) + 0.5} stroke={TL.grid} /><text className="tl-ax" x={x0 - 9} y={Y(v) + 4} textAnchor="end">{v.toFixed(2)}%</text></g>)}
        <path d={data.map((d, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(d.rate).toFixed(1)}`).join('')} fill="none" stroke={TL.light} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {data.map((d, i) => (
          <g key={d.tenor}>
            {i < end && <circle cx={X(i)} cy={Y(d.rate)} r="4" fill={TL.light} stroke={TL.page} strokeWidth="1.5" />}
            <text className="tl-ax" x={X(i)} y={h - 7} textAnchor="middle">{d.tenor}</text>
            {(!narrow || i % 2 === 0) && <text x={i === end ? X(i) + 8 : X(i)} y={Y(d.rate) - (i === end ? 17 : 12)} textAnchor="middle" style={{ fontSize: 12.5, fontWeight: 680, fill: i === end ? TL.light : TL.text }}>{d.rate?.toFixed(2)}</text>}
          </g>
        ))}
        <Tail x={X(end)} y={Y(data[end].rate)} height={21} />
      </svg>
    </div>
  );
}
