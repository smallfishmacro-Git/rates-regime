'use client';

import { useState, useEffect, useMemo } from 'react';
import { Bar, Empty, Loading, Section, Segmented } from '@/taillight/ui.jsx';
import { day } from '@/taillight/tokens.js';

// =====================================================================
// CURVE BACKTEST - per-regime %CAGR for a chosen ETF, driven by the
// classification selected above (curve pair + lookback).
// Data: /api/backtest -> data/backtest_assets.json (yfinance adj closes
// committed by GitHub Actions - same raw.githubusercontent pattern).
// Convention: regime is fixed at the prior close (signal t, return t->t+1),
// so there is no lookahead. CAGR is geometric, annualized on 252 days.
// =====================================================================

const ASSETS = ['SPY', 'QQQ', 'TLT', 'UUP', 'GLD', 'USO', 'BITO'];
const MAX_STALE_DAYS = 7; // max calendar days a regime may be forward-filled

const fmtCagr = v => (v == null ? '—' : `${v >= 0 ? '+' : ''}${v.toFixed(1)}%`);

export default function CurveBacktest({ points, regimes, order, currentRegime, curveId, lookback }) {
  const [asset, setAsset] = useState('SPY');
  const [prices, setPrices] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    fetch('/api/backtest')
      .then(r => r.json())
      .then(d => { if (alive) { setPrices(d && d.live ? d : null); setLoading(false); } })
      .catch(() => { if (alive) { setPrices(null); setLoading(false); } });
    return () => { alive = false; };
  }, []);

  const bt = useMemo(() => {
    if (!prices || !Array.isArray(points) || points.length < 10) return null;
    const px = prices[asset];
    const pdates = prices.dates;
    if (!Array.isArray(px) || !Array.isArray(pdates) || px.length !== pdates.length) return null;

    const regDates = points.map(p => p.date); // ascending
    const regVals = points.map(p => p.regime);

    let ri = 0;
    const regimeAsOf = d => { // last regime date <= d, capped staleness
      while (ri + 1 < regDates.length && regDates[ri + 1] <= d) ri++;
      if (regDates[ri] > d) return null;
      const staleDays = (new Date(d) - new Date(regDates[ri])) / 86400000;
      return staleDays <= MAX_STALE_DAYS ? regVals[ri] : null;
    };

    const acc = {};
    for (const k of order) acc[k] = { sum: 0, n: 0 };
    let allSum = 0, allN = 0, first = null, last = null;

    for (let i = 1; i < pdates.length; i++) {
      const p0 = px[i - 1], p1 = px[i];
      if (p0 == null || p1 == null || p0 <= 0 || p1 <= 0) continue;
      const reg = regimeAsOf(pdates[i - 1]);
      if (!reg || !acc[reg]) continue;
      const lr = Math.log(p1 / p0);
      acc[reg].sum += lr; acc[reg].n += 1;
      allSum += lr; allN += 1;
      if (!first) first = pdates[i - 1];
      last = pdates[i];
    }
    if (allN < 60) return null;

    const rows = order.map(k => ({
      k,
      n: acc[k].n,
      pct: (100 * acc[k].n) / allN,
      cagr: acc[k].n >= 20 ? (Math.exp((acc[k].sum / acc[k].n) * 252) - 1) * 100 : null,
    }));
    const allCagr = (Math.exp((allSum / allN) * 252) - 1) * 100;
    const maxAbs = Math.max(5, Math.abs(allCagr),
                            ...rows.filter(r => r.cagr != null).map(r => Math.abs(r.cagr)));
    return { rows, allCagr, allN, first, last, maxAbs };
  }, [prices, points, asset, order]);

  const row = (key, label, color, cagr, n, pct, lit) => (
    <tr key={key} className={`${color ? 'coded' : ''}${lit ? ' lit' : ''}`} style={color ? { '--regime': color } : undefined}>
      <th scope="row">{label}</th>
      <td className="beam"><Bar value={cagr} max={bt.maxAbs} lit={lit} /></td>
      <td className={`r ${cagr == null ? 'dim' : cagr >= 0 ? 'up' : 'down'}`}>{fmtCagr(cagr)}</td>
      <td className="r dim">{n.toLocaleString('en-US')}</td>
      <td className="r dim">{pct.toFixed(1)}%</td>
    </tr>
  );
  return (
    <Section title="Regime backtest" sub={`${curveId.replace(/S/g, 's')}, ${lookback} days`} aside={<Segmented ariaLabel="Asset" options={ASSETS} value={asset} onChange={setAsset} />}>
      {loading && <Loading>Fetching the price history</Loading>}
      {!loading && !prices && <Empty title="No price history">Run the Fetch Backtest Assets workflow to write it.</Empty>}
      {!loading && prices && !bt && <Empty title="Not enough overlap">{asset} and the regime history share too few days.</Empty>}

      {!loading && bt && (
        <>
          <div className="tl-scroll">
            <table className="tl-table">
              <thead><tr><th scope="col">Regime</th><th aria-hidden="true" /><th scope="col" className="r">Yearly return</th><th scope="col" className="r">Days</th><th scope="col" className="r">Share</th></tr></thead>
              <tbody>
                {bt.rows.map(r => row(r.k, regimes[r.k].label, regimes[r.k].color, r.cagr, r.n, r.pct, r.k === currentRegime))}
                {row('all', `Buy and hold ${asset}`, null, bt.allCagr, bt.allN, 100, false)}
              </tbody>
            </table>
          </div>
          <p className="tl-note">
            Compound yearly return of {asset} in each regime, {day(bt.first)} to {day(bt.last)}, {bt.allN.toLocaleString('en-US')} trading days, on 252 days a year. The regime is
            the one of the close before, so nothing is known in advance. Prices include dividends. A regime with fewer than 20 days shows a dash. The bold row is the regime of today.
          </p>
        </>
      )}
    </Section>
  );
}
