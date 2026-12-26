'use client';

import { Lamp } from '@/taillight/ui.jsx';

// The research notes keep their own words; only the separators are written out.
const say = (t) => t.replace(/ · /g, ', ').replace(/ \+ /g, ' and ');

/** The regimes next to each other. The one that holds today is lit. */
export function Plays({ columns, children }) {
  return <div className="plays" style={{ '--columns': columns }}>{children}</div>;
}

/** color: for the curve regimes, whose colour is their code. */
export function Play({ name, color, share, when, story, lines, active }) {
  return (
    <section className={`play${active ? ' now' : ''}${color ? ' coded' : ''}`} style={color ? { '--regime': color } : undefined} aria-current={active ? 'true' : undefined}>
      <div className="play-head"><h3 className="tl-h3">{active && <Lamp kind="on" />}{name}</h3><b className="tl-num">{Math.round(share)}%</b></div>
      <p className="tl-sub">{when}</p>
      {story && <p className="play-story">{say(story)}</p>}
      <dl>{lines.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{say(v)}</dd></div>)}</dl>
    </section>
  );
}

/** A curve regime in a reading: a dot in its colour, then the name. */
export function RegimeName({ label, color }) {
  return <><i className="regime-dot" style={{ background: color }} />{label}</>;
}
