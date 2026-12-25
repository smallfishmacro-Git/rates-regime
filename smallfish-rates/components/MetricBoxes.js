'use client';

import { Stat, Stats } from '@/taillight/ui.jsx';

export default function MetricBoxes({ effr, terminal, meetings, sofrContracts, currentSOFR }) {
  const sofr = currentSOFR || 3.56;
  const allContracts = sofrContracts || [];

  let peakContract = null;
  let peakRate = sofr;
  let peakIdx = -1;
  let isCutting = false;

  if (meetings && meetings.length > 0) {
    meetings.forEach((m, i) => {
      const rate = m.postMtg ?? m.impliedRate ?? 0;
      if (rate > peakRate) {
        peakRate = rate;
        peakIdx = i;
        peakContract = m;
      }
    });
  }

  if (peakIdx === -1 && meetings && meetings.length > 0) {
    let troughRate = sofr;
    meetings.forEach((m, i) => {
      const rate = m.postMtg ?? m.impliedRate ?? 0;
      if (rate < troughRate) {
        troughRate = rate;
        peakIdx = i;
        peakContract = m;
        peakRate = rate;
      }
    });
    isCutting = true;
  }

  const ffrToTermBp = ((peakRate - sofr) * 100).toFixed(1);
  const m6Idx = Math.min((peakIdx >= 0 ? peakIdx : 0) + 6, (meetings?.length || 1) - 1);
  const rate6m = meetings?.[m6Idx]?.postMtg ?? meetings?.[m6Idx]?.impliedRate ?? peakRate;
  const termTo6m = ((rate6m - peakRate) * 100).toFixed(1);
  const m12Idx = Math.min((peakIdx >= 0 ? peakIdx : 0) + 12, (meetings?.length || 1) - 1);
  const rate12m = meetings?.[m12Idx]?.postMtg ?? meetings?.[m12Idx]?.impliedRate ?? peakRate;
  const termTo12m = ((rate12m - peakRate) * 100).toFixed(1);

  const termMeetingsOut = peakIdx >= 0 ? peakIdx + 1 : '?';
  const peakLabel = peakContract?.contract || '—';
  const m6Label = meetings?.[m6Idx]?.contract || '—';
  const m12Label = meetings?.[m12Idx]?.contract || '—';

  const fmtBp = (v) => { const n = parseFloat(v); return `${n >= 0 ? '+' : ''}${n}bp`; };
  const tone = (v) => (Math.abs(parseFloat(v)) < 0.5 ? 'dim' : undefined);

  return (
    <Stats min={150}>
      <Stat label="Terminal rate (T)" tone="lit" value={`${peakRate.toFixed(3)}%`} sub={`${peakLabel}, M+${termMeetingsOut}, ${isCutting ? 'trough, cuts priced' : 'peak, hikes priced'}`} />
      <Stat label="SOFR to terminal" tone={tone(ffrToTermBp)} value={fmtBp(ffrToTermBp)} sub={`${sofr.toFixed(3)}% to ${peakRate.toFixed(3)}% (${peakLabel})`} />
      <Stat label="Terminal to +6 months" tone={tone(termTo6m)} value={fmtBp(termTo6m)} sub={`${peakRate.toFixed(3)}% to ${rate6m.toFixed(3)}% (${m6Label})`} />
      <Stat label="Terminal to +12 months" tone={tone(termTo12m)} value={fmtBp(termTo12m)} sub={`${peakRate.toFixed(3)}% to ${rate12m.toFixed(3)}% (${m12Label})`} />
    </Stats>
  );
}
