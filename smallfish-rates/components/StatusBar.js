'use client';

import { useState, useEffect } from 'react';
import { Footer, Signal } from '@/taillight/ui.jsx';
import { moment } from '@/taillight/tokens.js';

/** Where the figures come from, the time here, and the two sister pages. */
export default function StatusBar({ data, loading, sofrLoading }) {
  // Clock is set after mount: the page is prerendered at build time, so a time
  // rendered there never matches the browser's and React discarded the server
  // HTML on every load (hydration errors #425/#418/#423). Ticks every 30s.
  const [now, setNow] = useState(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);
  return (
    <Footer links={<>
      <a href="https://smallfish-btd.vercel.app/" target="_blank" rel="noopener noreferrer">Buy the dip</a>
      <a href="https://smallfish-market-risk.vercel.app/" target="_blank" rel="noopener noreferrer">Market risk</a>
    </>}>
      <span style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 22px' }}>
        <Signal kind={data?.live ? 'on' : loading ? 'busy' : 'ring'}>FRED {data?.live ? 'live' : loading ? 'loading' : 'demo figures'}</Signal>
        <Signal kind={sofrLoading ? 'busy' : data?.sofrLive ? 'on' : 'ring'}>SOFR futures {sofrLoading ? 'loading' : data?.sofrLive ? `from Yahoo, ${data?.sofrCount || 0} contracts` : 'fallback figures'}</Signal>
        <span>US, nominal, real and breakevens</span>
        <span className="tl-num">{now ? moment(now) : ''}</span>
      </span>
    </Footer>
  );
}
