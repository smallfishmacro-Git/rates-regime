// Policy-adjusted "spot" for the STIR views (STRIP / MEETINGS / metric boxes).
//
// FRED publishes SOFR and EFFR with a 1-business-day lag, so right after an
// FOMC move the latest fixing still reflects the OLD target range. Example:
// the Dec-9-2026 hike took effect Dec-10, but the latest SOFR print was Dec-8
// at 3.91% — so SFRH7 (4.595%) read +68.5bp / ~3 hikes instead of +43.5bp.
//
// Fix: roll each fixing forward by the change in the target-range midpoint
// between its print date and today. The range comes from FRED DFEDTARU/L;
// FOMC_DECISIONS (lib/constants.js) bridges the day(s) before FRED posts it.
// Once the fixing itself catches up the adjustment is 0 — nothing to undo.

const mid = (r) => (r.lower + r.upper) / 2;

/** Join FRED DFEDTARU / DFEDTARL observations into [{ date, lower, upper }]. */
export function fredRanges(upperObs, lowerObs) {
  const lo = new Map((lowerObs || []).map(o => [o.date, o.value]));
  return (upperObs || [])
    .filter(o => o.value != null && lo.get(o.date) != null)
    .map(o => ({ date: o.date, lower: lo.get(o.date), upper: o.value }));
}

/** Target range in effect on `date` ('YYYY-MM-DD'): the latest of FRED and the decision log (FRED wins ties). */
export function rangeOn(date, ranges, decisions) {
  let best = null;
  for (const r of ranges) {
    if (r.date <= date && (!best || r.date >= best.date)) best = { ...r, source: 'FRED' };
  }
  for (const d of decisions || []) {
    if (d.effective <= date && (!best || d.effective > best.date)) {
      best = { date: d.effective, lower: d.lower, upper: d.upper, source: `FOMC ${d.date}` };
    }
  }
  return best;
}

/** Roll a fixing { date, value } forward to `today` by the range-midpoint change since its print date. */
export function rollFixing(fix, today, ranges, decisions) {
  if (!fix || fix.value == null) return null;
  const then = rangeOn(fix.date, ranges, decisions);
  const now = rangeOn(today, ranges, decisions);
  const adjBp = then && now ? Math.round((mid(now) - mid(then)) * 1e4) / 100 : 0;
  return {
    print: fix.value,
    date: fix.date,
    adjBp,
    spot: parseFloat((fix.value + adjBp / 100).toFixed(4)),
  };
}

/** Policy block for /api/rates: current target range + rolled SOFR / EFFR spot. */
export function policySpot(series, decisions, today = new Date().toISOString().slice(0, 10)) {
  const ranges = fredRanges(series?.DFEDTARU, series?.DFEDTARL);
  return {
    asOf: today,
    range: rangeOn(today, ranges, decisions),
    sofr: rollFixing(series?.SOFR?.at(-1), today, ranges, decisions),
    effr: rollFixing(series?.EFFR?.at(-1), today, ranges, decisions),
  };
}
