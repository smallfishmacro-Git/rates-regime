'use client';

import { Fragment, useState } from 'react';
import { TimeChart } from '@/taillight/chart.jsx';
import { Chevron, Dialog, Empty, Loading, Note, Signal } from '@/taillight/ui.jsx';
import { alpha, day } from '@/taillight/tokens.js';
import { MINUS, PLUS, sign, yearColor } from '@/lib/futures';

function fb(bp){if(bp==null)return'—';if(Math.abs(bp)<0.05)return'0.0';return`${bp>0?'+':''}${bp.toFixed(1)}`;}
function fv(v){if(!v)return'—';if(v>=1e6)return`${(v/1e6).toFixed(1)}M`;if(v>=1e3)return`${Math.round(v/1e3)}K`;return String(v);}
/** The larger the move, the stronger the ground: green for a plus, red for a minus. */
function ground(bp,mx){return bp==null||Math.abs(bp)<0.3?undefined:alpha(bp>0?PLUS:MINUS,0.04+0.17*Math.min(Math.abs(bp)/(mx||1),1));}

function ChartPopup({c, onClose, sofr}) {
  const h1y = c.history1y || c.history;
  if (!h1y || h1y.length < 5) return null;
  const pr=h1y.map(p=>p.close);
  const mn=Math.floor(Math.min(...pr)*4)/4-.125,mx=Math.ceil(Math.max(...pr)*4)/4+.125;
  const spot=sofr||3.63;
  const last=h1y[h1y.length-1];
  const ir=(100-last.close).toFixed(3);
  // drawn as a rate, so that hikes point up; the price is in the reading and at the top
  const levels=[[-.75,'75bp cut'],[-.5,'50bp cut'],[-.25,'25bp cut'],[0,`SOFR spot ${spot.toFixed(2)}%`],[.25,'25bp hike'],[.5,'50bp hike'],[.75,'75bp hike']]
    .map(([d,label])=>({y:spot+d,label,tone:d===0?'text':'g3'})).filter(l=>l.y>=100-mx&&l.y<=100-mn);
  return(
    <Dialog title={c.ticker} sub={`${c.label}, settles ${day(c.settlementDate)}`} width={820} onClose={onClose} aside={<span className="tl-sub">Price <b className="tl-num">{last.close.toFixed(3)}</b>, rate <b className="tl-num">{ir}%</b></span>}>
      <TimeChart dates={h1y.map(p=>p.date)} height={400} label={`${c.ticker}, implied rate over one year`}
        panels={[{domain:[100-mx,100-mn],format:v=>`${v.toFixed(2)}%`,count:6,rules:levels,lines:[{name:'Rate',values:h1y.map(p=>100-p.close),tone:'light',fish:true,area:.06,from:100-mx,end:`${ir}%`}]}]}
        tip={i=>({head:day(h1y[i].date),rows:[['Rate',`${(100-h1y[i].close).toFixed(3)}%`,true],['Price',h1y[i].close.toFixed(3)]]})} />
      <Note>The dashed lines are the moves of the Fed counted from the SOFR spot, in steps of 25bp.</Note>
    </Dialog>
  );
}

export default function StripTable({strip,sofrLive,sofrLoading,currentSOFR}) {
  const [chartT,setChartT]=useState(null); // the ticker of the open chart, so that it follows the strip when that is read again
  if(!strip?.length)return sofrLoading?<Loading>Fetching the SOFR futures from Yahoo Finance</Loading>:<Empty title="No futures to show">Yahoo Finance sent no contracts.</Empty>;

  const all=strip.flatMap(g=>g.contracts);
  const colorOf=c=>yearColor(strip.find(g=>g.contracts.includes(c))?.year);
  const chartC=all.find(c=>c.ticker===chartT);
  const sofr0=currentSOFR||all[0]?.impRate||3.63;
  const termC=all.reduce((b,c)=>(!b||c.impRate>b.impRate?c:b),null);
  const terminal=termC?.impRate||sofr0;
  const termSp=((terminal-sofr0)*100).toFixed(1);
  const m1d=Math.max(1,...all.map(c=>Math.abs(c.bp1d??0)));
  const m5d=Math.max(3,...all.map(c=>Math.abs(c.bp5d??0)));
  const m1m=Math.max(5,...all.map(c=>Math.abs(c.bp1m??0)));
  const mCut=Math.max(1,...all.map(c=>Math.abs((sofr0-c.impRate)*100)));
  const mVol=Math.max(1,...all.map(c=>c.volume||0));
  const cell=(bp,mx)=><td className={`r move ${sign(bp,0.3)}`}><span style={{background:ground(bp,mx)}}>{fb(bp)}</span></td>;

  return(
    <div>
      {chartC&&<div className="of-year" style={{'--code':colorOf(chartC)}}><ChartPopup c={chartC} onClose={()=>setChartT(null)} sofr={sofr0}/></div>}
      <div className="tl-sec-head">
        <h3 className="tl-h3">SOFR strip <span className="tl-sub">{all.length} contracts</span></h3>
        <Signal kind={sofrLoading?'busy':sofrLive?'on':'ring'}>{sofrLoading?'Loading':sofrLive?'Live from Yahoo':'Fallback figures'}</Signal>
      </div>
      <p className="tl-body" style={{marginBottom:10}}>Terminal <b className="tl-num">{terminal.toFixed(3)}%</b> in <b style={{color:colorOf(termC)}}>{termC?.ticker}</b>{termC?.label?`, ${termC.label}`:''}: <b className={`tl-num ${sign(termSp)}`}>{parseFloat(termSp)>0?'+':''}{termSp}bp</b> from the spot.</p>
      <div className="tl-scroll" style={{maxHeight:470}}>
        <table className="tl-table stick tight strip">
          <thead><tr>
            {['Contract','Last price','Implied rate','To spot','1 day','5 days','1 month','Volume'].map((h,i)=><th key={h} scope="col" className={i>0?'r':undefined}>{h}</th>)}<th aria-label="Chart" />
          </tr></thead>
          <tbody>
            {strip.map(group=>(
              <Fragment key={group.year}>
                <tr className="group of-year" style={{'--code':yearColor(group.year)}}><th colSpan={9} scope="colgroup">{group.year}</th></tr>
                {group.contracts.map(c=>{
                  const bps=(c.impRate-sofr0)*100;
                  const hasChart=(c.history1y||c.history)&&(c.history1y||c.history).length>5;
                  const volPct=mVol>0?((c.volume||0)/mVol)*100:0;
                  return(
                    <tr key={c.ticker} className={`rail of-year ${hasChart?'pick':''} ${c===termC?'lit':''}`} style={{'--code':yearColor(group.year)}} onClick={()=>hasChart&&setChartT(c.ticker)}>
                      <th scope="row" style={{whiteSpace:'nowrap'}}>{hasChart?<button type="button" style={{fontWeight:'inherit'}} aria-label={`${c.ticker}, one-year chart`}>{c.ticker}</button>:c.ticker}<span className="tl-sub month">{c.label||c.month}</span></th>
                      <td className="r">{c.lastPx?.toFixed(3)||'—'}</td>
                      <td className="r up">{c.impRate?.toFixed(3)||'—'}</td>
                      {cell(bps,mCut)}{cell(c.bp1d,m1d)}{cell(c.bp5d,m5d)}{cell(c.bp1m,m1m)}
                      <td className="r dim volume"><span style={{width:`${volPct}%`}}/><b>{fv(c.volume)}</b></td>
                      <td>{hasChart&&<Chevron/>}</td>
                    </tr>
                  );
                })}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <Note><b>To spot</b> is the implied rate of the contract minus the SOFR spot, in bp: a plus means hikes are priced, a minus cuts. The spot includes FOMC moves that are not in the SOFR fixing yet. The other three columns are the change of the rate in bp: a plus is hawkish, a minus dovish. The lit contract is the terminal rate. Open a row for one year of history.</Note>
    </div>
  );
}
