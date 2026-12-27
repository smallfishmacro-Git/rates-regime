'use client';

import { Fragment } from 'react';
import { TimeChart } from '@/taillight/chart.jsx';
import { Loading } from '@/taillight/ui.jsx';
import { day, slate } from '@/taillight/tokens.js';
import { yearColor } from '@/lib/futures';

export default function MeetingsView({ meetings, dotPlot, effr }) {
  if (!meetings.length) return <Loading>Fetching the futures path</Loading>;

  return (
    <div>
      <h3 className="tl-h3">Fed funds implied path <span className="tl-sub">{meetings.length} meetings</span></h3>
      <ImpliedPathChart meetings={meetings} effr={effr} dotPlot={dotPlot} />
      <div style={{ marginTop: 18 }}>
        <ProbabilityTable meetings={meetings} />
      </div>
    </div>
  );
}

function ImpliedPathChart({ meetings, effr, dotPlot }) {
  const currentRate = effr || 3.58;
  const allRates = [currentRate, ...meetings.map(m => m.postMtg || m.impliedRate)];
  const minR = Math.floor(Math.min(...allRates) * 8) / 8 - 0.1;
  const maxR = Math.ceil(Math.max(...allRates) * 8) / 8 + 0.1;
  const dotMedian = dotPlot?.['2026'] || 3.40;
  const last = allRates[allRates.length - 1];

  // today, then one step at every meeting
  const dates = [new Date(Date.parse(`${meetings[0].date}T12:00:00Z`) - 42 * 864e5).toISOString().slice(0, 10), ...meetings.map(m => m.date)];

  return (
    <TimeChart dates={dates} height={250} label={`Fed funds implied path over ${meetings.length} meetings`}
      panels={[{
        domain: [minR, maxR], format: v => `${v.toFixed(2)}%`, count: 4,
        rules: [{ y: currentRate, label: `Now ${currentRate.toFixed(3)}%`, at: 'end', below: true, tone: 'off' }, { y: dotMedian, label: 'Median dot, 2026' }].filter(u => u.y > minR && u.y < maxR),
        lines: [{ name: 'Last meeting', values: allRates, tone: 'light', step: true, fish: true, area: 0.06, from: minR, end: `${last.toFixed(3)}%` }],
      }]}
      tip={i => (i === 0
        ? { head: 'Now', rows: [['EFFR', `${currentRate.toFixed(3)}%`, true]] }
        : { head: `Meeting of ${day(meetings[i - 1].date)}`, rows: [['Rate after it', `${allRates[i].toFixed(3)}%`, true], ['Contract', meetings[i - 1].contract, yearColor(+meetings[i - 1].date.slice(0, 4))]] })} />
  );
}

const MOVES = [['cut75', '-75'], ['cut50', '-50'], ['cut25', '-25'], ['hold', 'Hold'], ['hike25', '+25'], ['hike50', '+50'], ['hike75', '+75']];

function ProbabilityTable({ meetings }) {
  // the most likely outcome of the next meeting is the one that is lit
  const next = meetings[0], top = MOVES.reduce((b, [k]) => ((next[k] || 0) > (next[b] || 0) ? k : b), 'hold');
  return (
    <>
      <div className="tl-scroll" style={{ maxHeight: 440 }}>
        <table className="tl-table stick tight">
          <thead>
            <tr>
              <th scope="col">Meeting</th><th scope="col">Contract</th><th scope="col" className="r">Rate</th><th scope="col" className="r">After it</th>
              {MOVES.map(([k, label]) => <th key={k} scope="col" className="c odds">{label}</th>)}
              <th scope="col" className="r">Moves</th>
            </tr>
          </thead>
          <tbody>
            {meetings.map((m, idx) => {
              const isYearBreak = idx > 0 && m.date.slice(0, 4) !== meetings[idx - 1].date.slice(0, 4);
              const color = yearColor(+m.date.slice(0, 4)); // the same as in the strip
              const cum = m.cumMoves || 0;
              const postMtgChanged = Math.abs(((m.postMtg ?? 0) - (m.rate ?? 0)) * 100) > 0.5;

              return (
                <Fragment key={m.meeting + m.date}>
                  {isYearBreak && <tr className="group of-year" style={{ '--code': color }}><th colSpan={12} scope="colgroup">{m.date.slice(0, 4)}</th></tr>}
                  <tr>
                    <th scope="row" style={{ whiteSpace: 'nowrap' }}>{m.meeting}</th>
                    <td style={{ color, fontWeight: 620 }}>{m.contract}</td>
                    {/* Rate going in, and after the meeting (bright if it moves) */}
                    <td className="r">{(m.rate ?? m.impliedRate ?? 0).toFixed(3)}</td>
                    <td className={`r ${postMtgChanged ? 'up' : ''}`}>{(m.postMtg ?? m.impliedRate ?? 0).toFixed(3)}</td>
                    {MOVES.map(([k]) => <ProbCell key={k} value={m[k]} lit={idx === 0 && k === top} />)}
                    {/* Cumulative moves (positive = hikes, negative = cuts) */}
                    <td className={`r ${cum > 0.05 ? 'up' : cum < -0.05 ? 'down' : 'dim'}`}>{cum > 0 ? '+' : ''}{cum.toFixed(1)}</td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="tl-note">Chance of each move at each meeting, in %. <b>Moves</b> is the number of 25bp steps priced by then: a plus for hikes, a minus for cuts. The lit cell is the likeliest outcome of the next meeting.</p>
    </>
  );
}

function ProbCell({ value, lit }) {
  const v = value || 0;
  if (v <= 0) return <td className="c dim">–</td>;
  return <td className="odds"><div className={`tl-heat${lit ? ' lit' : ''}`} style={{ background: slate(0.06 + (v / 100) * 0.6), fontWeight: v > 30 ? 700 : 540 }}>{v}%</div></td>;
}
