// The colours of the futures, in every view of the US STIR section.
// One per calendar year, so that a contract keeps its colour while the strip rolls on: 2027, 2028, 2029, 2030 and 2031 (or 2026),
// then again from the start. The strip never reaches further than five years. None of them is near the plus or the minus.
const YEARS = ['#f0b800', '#66dcff', '#3f8cff', '#bb9ef9', '#cf57c6'];
export const yearColor = (year) => YEARS[(((year - 2027) % 5) + 5) % 5];
/** Differences in bp: a plus is green, a minus red. The same values as --plus and --minus in rates.css. */
export const PLUS = '#47c86e', MINUS = '#ff6b6b';
/** Class of a difference: plus, minus, or dim when it rounds to nothing. */
export const sign = (v, least = 0) => (v == null || Number.isNaN(+v) || Math.abs(+v) < least || +v === 0 ? 'dim' : +v > 0 ? 'plus' : 'minus');
