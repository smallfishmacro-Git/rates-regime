// The files behind the pages. Each function fetches one and throws if it is not there, so that an empty answer never takes the place of
// figures already on the screen (see useLatest in taillight/latest.js).
import { fetchAllSOFR } from '@/lib/sofrClient';

export const FRED_KEY = 'sfm_fred_key'; // where the browser keeps the key

async function read(url, good) {
  const res = await fetch(url), data = res.ok ? await res.json() : null;
  if (!data || !good(data)) throw new Error(`${url}: no figures`);
  return data;
}

/** Rates, inflation and yield curves. Without its files the service answers with figures of its own ("demo"): good enough to begin with, not to go on with. */
export function getFred(force) {
  const key = localStorage.getItem(FRED_KEY)?.trim();
  return read(key ? `/api/rates?key=${encodeURIComponent(key)}` : '/api/rates', d => !force || (d.live && d.yieldCurve?.history?.length > 0));
}

export async function getSofr() {
  const strip = await fetchAllSOFR();
  if (!strip.count) throw new Error('no SOFR futures');
  return strip;
}

export const getCurve = () => read('/api/curve', d => d.live && d.dates?.length > 0);
export const getLiquidity = () => read('/api/liquidity', d => d.dates?.length > 0);
export const getBacktest = () => read('/api/backtest', d => d.live && d.dates?.length > 0);
