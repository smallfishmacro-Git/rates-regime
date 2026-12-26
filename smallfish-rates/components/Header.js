'use client';

import { useState } from 'react';
import { Header as TopRows } from '@/taillight/ui.jsx';

const SUB_TABS = [
  ['DASHBOARD', 'Dashboard'], ['CURVE REGIME', 'Curve regime'], ['LIQUIDITY REGIME', 'Liquidity regime'], ['REGIME MAP', 'Regime map'],
  ['CROSS-ASSET', 'Cross-asset'], ['EQUITIES', 'Equities'], ['NEWS', 'News'], ['BRIEFING', 'Briefing'],
];

export default function Header({ onTabChange, state, updated, onRefresh, refreshing }) {
  const [activeSub, setActiveSub] = useState('DASHBOARD');
  return (
    <TopRows
      title="Rates regime" state={state}
      tabs={SUB_TABS} tab={activeSub} onTab={(tab) => { setActiveSub(tab); onTabChange?.(tab); }}
      updated={updated} onRefresh={onRefresh} refreshing={refreshing}
    />
  );
}
