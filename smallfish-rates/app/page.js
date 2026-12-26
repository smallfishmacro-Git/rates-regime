'use client';

import { useState, useEffect } from 'react';
import Header from '@/components/Header';
import MetricBoxes from '@/components/MetricBoxes';
import MeetingsView from '@/components/MeetingsView';
import StripTable from '@/components/StripTable';
import SpreadsView from '@/components/SpreadsView';
import InflationPanel from '@/components/InflationPanel';
import YieldCurve from '@/components/YieldCurve';
import StatusBar from '@/components/StatusBar';
import CurveRegime from '@/components/CurveRegime';
import LiquidityRegime from '@/components/LiquidityRegime';
import { computeMeetingProbs } from '@/lib/sofrClient';
import { FRED_KEY, getBacktest, getCurve, getFred, getLiquidity, getSofr } from '@/lib/sources';
import { FALLBACK_MEETINGS, FALLBACK_STRIP } from '@/lib/constants';
import { Pill, Section, Segmented, Signal } from '@/taillight/ui.jsx';
import { useLatest } from '@/taillight/latest.js';

export default function Home() {
  const [stirTab, setStirTab] = useState('MEETINGS');
  const [inputKey, setInputKey] = useState('');
  const [view, setView] = useState('DASHBOARD');

  // The files of the Curve regime and Liquidity regime tabs are fetched when the tab is opened, and stay while other tabs are open.
  const fred = useLatest(getFred), sofr = useLatest(getSofr);
  const curve = useLatest(getCurve, view === 'CURVE REGIME'), backtest = useLatest(getBacktest, view === 'CURVE REGIME'), liquidity = useLatest(getLiquidity, view === 'LIQUIDITY REGIME');
  const shown = [fred, sofr, ...(view === 'CURVE REGIME' ? [curve, backtest] : view === 'LIQUIDITY REGIME' ? [liquidity] : [])]; // what Refresh fetches
  const fredData = fred.data, fredLoading = fred.loading, sofrResult = sofr.data, sofrLoading = sofr.loading;

  useEffect(() => { const saved = localStorage.getItem(FRED_KEY)?.trim(); if (saved) setInputKey(saved); }, []);

  const handleConnect = () => {
    if (inputKey) { localStorage.setItem(FRED_KEY, inputKey); fred.load(); }
  };

  const rates = fredData?.rates || {};
  // Spot for STRIP / MEETINGS / metric boxes = last fixing rolled for any FOMC
  // move it doesn't include yet (FRED fixings lag 1 day) — see lib/policy.js.
  const policy = fredData?.policy;
  const currentEFFR = policy?.effr?.spot || rates.EFFR || 3.58;
  const currentSOFR = policy?.sofr?.spot || rates.SOFR || 3.56;
  const sofrRoll = policy?.sofr?.adjBp ? policy.sofr : null;
  const sofrLive = (sofrResult?.count || 0) > 0;
  const sofrContracts = sofrResult?.contracts || [];
  const strip = sofrResult?.strip?.length ? sofrResult.strip : FALLBACK_STRIP;
  const meetings = sofrLive ? computeMeetingProbs(sofrContracts, currentSOFR) : FALLBACK_MEETINGS;
  const terminalRate = meetings[meetings.length - 1]?.impliedRate ?? meetings[meetings.length - 1]?.postMtg ?? 3.27;
  const data = { ...fredData, meetings, strip, sofrLive, sofrCount: sofrResult?.count || 0 };

  const demo = !fredLoading && !fredData?.live;

  return (
    <div className="tl-app">
      <Header onTabChange={setView} updated={data?.lastUpdate} onRefresh={() => shown.forEach(f => f.load(true))} refreshing={shown.some(f => f.loading || f.refreshing)} state={<>
        {demo && <Pill kind="ring">Demo figures, FRED is not connected</Pill>}
        {fredData && <span>SOFR <b className="tl-num">{currentSOFR.toFixed(2)}%</b></span>}
        {rates.DGS2 != null && <span>2Y <b className="tl-num">{rates.DGS2.toFixed(2)}%</b></span>}
        {rates.DGS10 != null && <span>10Y <b className="tl-num">{rates.DGS10.toFixed(2)}%</b></span>}
      </>} />
      <main className="tl-main">
        {view === 'CURVE REGIME' ? (
          <CurveRegime data={curve.data} loading={curve.loading} backtest={backtest} />
        ) : view === 'LIQUIDITY REGIME' ? (
          <LiquidityRegime data={liquidity.data} loading={liquidity.loading} />
        ) : (
          <div className="tl-stack tl-first">
            <div className="tl-cols" style={{ '--cols': 'minmax(0, 1.22fr) minmax(0, 1fr)' }}>
              <Section title="US STIR" sub={<>SOFR {currentSOFR.toFixed(2)}{sofrRoll && (
                <span title={`Last SOFR fixing ${sofrRoll.print.toFixed(2)}% (${sofrRoll.date}) rolled for the FOMC move not yet in it. The target range is now ${policy.range?.lower.toFixed(2)} to ${policy.range?.upper.toFixed(2)}%.`}>
                  , from the {sofrRoll.print.toFixed(2)} fixing of {sofrRoll.date.slice(5)}, {sofrRoll.adjBp > 0 ? '+' : ''}{sofrRoll.adjBp}bp FOMC
                </span>
              )}</>} aside={<Segmented ariaLabel="View" options={[['MEETINGS', 'Meetings'], ['STRIP', 'Strip'], ['SPREADS', 'Spreads']]} value={stirTab} onChange={setStirTab} />}>
                <MetricBoxes effr={currentEFFR} terminal={terminalRate} meetings={meetings} sofrContracts={sofrContracts} currentSOFR={currentSOFR} />
                <div style={{ marginTop: 22 }}>
                  {stirTab === 'MEETINGS' && <MeetingsView meetings={meetings} dotPlot={data?.dotPlot} effr={currentEFFR} />}
                  {stirTab === 'STRIP' && <StripTable strip={strip} sofrLive={sofrLive} sofrLoading={sofrLoading} currentSOFR={currentSOFR} />}
                  {stirTab === 'SPREADS' && <SpreadsView rates={rates} />}
                </div>
              </Section>
              <InflationPanel data={data} />
            </div>

            <YieldCurve data={data} />

            <Section title="FRED connection" aside={<Signal kind={fredLoading ? 'busy' : fredData?.live ? 'on' : 'ring'}>{fredLoading ? 'Connecting' : fredData?.live ? 'Live' : 'Demo figures'}</Signal>}
              note={<>The key is free: <a href="https://fred.stlouisfed.org/docs/api/api_key.html" target="_blank" rel="noopener noreferrer">fred.stlouisfed.org</a></>}>
              <div className="fred-key">
                <input className="tl-input" value={inputKey} onChange={e => setInputKey(e.target.value)} onKeyDown={e => e.key === 'Enter' && handleConnect()} placeholder="Enter a FRED API key" aria-label="FRED API key" autoComplete="off" />
                <button type="button" onClick={handleConnect} className="tl-btn primary">Connect</button>
              </div>
            </Section>
          </div>
        )}
      </main>
      <StatusBar data={data} loading={fredLoading || sofrLoading} sofrLoading={sofrLoading} />
    </div>
  );
}
