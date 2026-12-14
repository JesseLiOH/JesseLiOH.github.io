import { analyze, LANES, median, sweep } from './engine.js';

const num = n => n == null ? '—' : n.toFixed(2);
const signed = n => n == null ? '—' : (n > 0 ? '+' : '') + num(n);
const stamp = t => +(t / 1000).toFixed(3) + ' s';
const count = (rows,grade) => rows.filter(r => r.grade === grade).length;
const rate = rows => rows.length ? (100 * count(rows,'Perfect') / rows.length).toFixed(1) + '%' : '—';
const p95 = v => [...v].sort((a,b) => a-b)[Math.ceil(v.length*.95)-1];
const headOrder = (a,b) => a.target - b.target || a.note - b.note;

function stats(rows) {
  const hits = rows.filter(r => r.category === 'hits'), misses = rows.filter(r => r.category === 'misses');
  const values = hits.map(r => r.delta);
  const mean = values.reduce((sum,v) => sum+v,0) / values.length;
  const sd = values.length ? Math.sqrt(values.reduce((s,v) => s + (v-mean)**2,0)/values.length) : null;
  const early = values.filter(v => v<0).length, late = values.filter(v => v>0).length;
  return {hits, misses, values, sd, centre:median(values), early, late};
}
function table(titles, rows) {
  if (!rows.length) return '<p class="ad-note">No events match this selection.</p>';
  return `<div class="ad-table"><table><thead><tr>${titles.map(t => `<th scope="col">${t}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(row => `<tr>${row.map(v => `<td>${v}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
const metrics = items => `<div class="ad-metrics">${items.map(([title,v]) =>
  `<div><span>${title}</span><strong>${v}</strong></div>`).join('')}</div>`;

// The chart itself is fixed. Only entries from the current full-song pass
// go into the drill-downs, even when a tap adjustment changes note ownership.
export function analysis(element, options) {
  const {tab,data,report,range,lane,onSelect,onRange,onBucket} = options;
  const [lo,hi] = range;
  const within = t => t >= lo && (t < hi || t === hi && hi === data.stop);
  const accepts = r => !lane || r.lane === lane;
  const heads = [...report.hits,...report.misses].filter(r => within(r.target)).sort(headOrder);
  const root = document.createElement('div');
  root.className = 'ta-detail';
  element.replaceChildren(root);
  let stop;
  if (tab === 'Simulation') {
    stop = simulation(root,options);
  } else {
    const actions = [];
    const bind = callback => `data-ad="${actions.push(callback)-1}"`;
    const button = (title,callback,cls='') => `<button type="button" class="${cls}" ${bind(callback)}>${title}</button>`;
    const bucket = (rows,label,title=rows.length,cls='') =>
      rows.length ? button(title,() => onBucket(rows,label),'ad-link '+cls) : title;
    const links = groups => `<div class="ad-links">${groups.map(([name,rows]) =>
      rows.length ? button(name+' · '+rows.length,() => onBucket(rows,name)) : '').join('')}</div>`;
    root.onclick = e => {
      const target = e.target.closest('[data-ad]');
      if (target) actions[target.dataset.ad](e);
    };
    // Re-rendering a filter replaces its entire list of dynamic links.
    const checkpoint = () => {
      const n = actions.length;
      return () => { actions.length=n; };
    };
    const ctx = {root,data,report,lo,hi,lane,within,accepts,heads,onSelect,onRange,onBucket,bind,button,bucket,links,checkpoint};
    ({Lanes:lanes, Chords:chords, Holds:holds, Patterns:patterns})[tab](ctx);
  }
  return () => { stop?.(); root.remove(); };
}

function profile(values) {
  if (!values.length) return '—';
  const sorted = [...values].sort((a,b) => a-b);
  const q = p => {
    const i = (sorted.length-1)*p, v = sorted[Math.floor(i)];
    return v + (sorted[Math.ceil(i)]-v)*(i%1);
  };
  const q1=q(.25), q3=q(.75), w=(q3-q1)*1.5;
  const low=sorted.find(v => v>=q1-w), high=sorted.findLast(v => v<=q3+w);
  const bins=Array(40).fill(0);
  for (const v of values) bins[Math.max(0,Math.min(39,20+Math.floor(v/5)))]++;
  const peak=Math.max(...bins);
  return `<svg class="ad-profile" viewBox="0 0 204 34" role="img" aria-label="Q1 ${signed(q1)}, median ${signed(q(.5))}, Q3 ${signed(q3)} milliseconds">
    ${bins.map((n,i) => n ? `<rect x="${2+i*5}" y="${18-17*n/peak}" width="4" height="${17*n/peak}" fill="${i<20?'#8adbc7':'#cfadff'}"/>` : '').join('')}
    <path d="M102 0V34" stroke="#736d7a"/>
    <path d="M${102+low} 27h${high-low}" stroke="#b6afbd"/>
    <rect x="${102+q1}" y="22" width="${q3-q1}" height="10" fill="#5e4d78" stroke="#cfadff"/>
    <path d="M${102+q(.5)} 21V33" stroke="white"/>
    ${sorted.filter(v => v<low || v>high).map(v=>`<circle cx="${102+v}" cy="27" r="1.5" fill="#ff8079"/>`).join('')}
    </svg>`;
}

function intervals(report, heads, bucket) {
  // Keep neighbours from outside the selection. A miss interrupts a hit pair.
  const selected = new Set(heads), previous = new Map();
  const groups = ['&lt;100','[100, 150)','[150, 200)','[200, 300)','≥300'].map(label=>({label,rows:[],errors:[]}));
  for (const row of [...report.hits,...report.misses,...report.partial].sort(headOrder)) {
    const prior = previous.get(row.lane);
    previous.set(row.lane,row);
    if (!prior || !selected.has(row)) continue;
    const gap = row.target-prior.target+1e-8;
    const g = groups[[100,150,200,300,Infinity].findIndex(v=>v>gap)];
    g.rows.push(row);
    if (row.delta!=null && prior.delta!=null) g.errors.push(row.delta-prior.delta);
  }
  return table(['Chart gap (ms)','Hits','Perfect','Miss','Pairs','Gap error (ms)'],groups.map(({label,rows,errors})=>{
    const {hits,misses}=stats(rows);
    const key = 'Chart gap '+label.replace('&lt;','<')+' ms';
    return [label,bucket(hits,key),rate(rows),bucket(misses,key+' · Miss',misses.length,'ad-miss'),errors.length,signed(median(errors))];
  }));
}

function lanes({root,report,heads,lo,hi,bind,bucket,onBucket,onRange}) {
  const span=Math.max(hi-lo,.001);
  const unit=10**Math.floor(Math.log10(span/30));
  const step=unit*[1,2,5,10].find(n=>unit*n*30>=span);
  const edges=[lo];
  for(let i=1; i<30 && step*(i+.3)<span;i++) edges.push(lo+step*i);
  edges.push(hi);
  const cells = [], profiles=[];
  const rows = [...LANES].map(lane => {
    const laneHeads = heads.filter(r=>r.lane===lane);
    const {hits,misses,centre,sd,values}=stats(laneHeads);
    profiles.push([bucket(laneHeads,'Lane '+lane,lane), hits.length,
      bucket(misses,'Lane '+lane+' · Miss',misses.length,'ad-miss'), rate(laneHeads), signed(centre), num(sd), profile(values)]);
    const tiles = edges.slice(1).map((end,i) => {
      const start=edges[i];
      const entries=laneHeads.filter(r => r.target>=start && (r.target<end || end===hi && r.target===hi));
      const ms=stats(entries), n=ms.misses.length;
      const label = lane+' · '+stamp(start)+' – '+stamp(end);
      const detail = label+' · '+entries.length+' heads · '+signed(ms.centre)+' ms · '+rate(entries)+' Perfect · '+n+' Miss';
      cells.push({detail,n,centre:ms.centre,p:entries.length ? count(entries,'Perfect')/entries.length : null});
      const action=bind(e=>e.shiftKey ? onRange([start,end]) : onBucket(entries,label));
      return `<button type="button" ${entries.length ? action:'disabled'} class="ad-cell${n?' ad-corner':''}" aria-label="${detail}"></button>`;
    });
    return '<b>'+lane+'</b>'+tiles.join('');
  });
  const sizes=edges.slice(1).map((t,i)=>(t-edges[i])/span+'fr').join(' ');
  root.innerHTML=`
    <div class="ad-line"><strong>Timing by lane</strong><select aria-label="Heatmap measure">
      <option value="median">Median error</option><option value="perfect">Perfect rate</option><option value="miss">Miss count</option></select></div>
    <div class="ad-map" style="grid-template-columns:1.3rem ${sizes}">${rows.join('')}</div>
    <div class="ad-scale">${[0,.25,.5,.75,1].map(p=>`<span>${stamp(lo+(hi-lo)*p)}</span>`).join('')}</div>
    <p class="ad-note ad-key"></p>
    <p class="ad-note ad-status"></p>
    <h3>Head timing across all lanes</h3>
    ${table(['Lane','Hits','Miss','Perfect','Median','SD','−100 to +100 ms'],profiles)}
    <p class="ad-note">Each bar covers 5 ms. The box spans the middle half of hits. Red dots are outliers beyond 1.5 times the interquartile range.</p>
    <h3>Successive notes in the same lane</h3>
    ${intervals(report,heads,bucket)}
    <p class="ad-note">The second note determines the time range. A negative median gap error means two presses landed closer together than their chart targets.</p>`;
  const select=root.querySelector('select'), status=root.querySelector('.ad-status');
  const bound=report.expert ? 16.67 : 33.34;
  const legend={median:`Mint is early, lavender is late. Colour peaks at ±${bound} ms.`,perfect:'Brighter mint means more Perfect hits per head, including misses in the denominator.',miss:'Brighter red means more missed heads.'};
  const clear=()=>{ status.textContent='Select a cell to see events. Shift-click to zoom in on that section.'; };
  clear();
  const tiles=root.querySelectorAll('.ad-cell');
  tiles.forEach((el,i)=>{
    el.onpointerenter=el.onfocus=()=>{status.textContent=cells[i].detail;};
    el.onpointerleave=el.onblur=clear;
  });
  select.onchange=()=>{
    root.querySelector('.ad-key').textContent=legend[select.value]+' Red corners mark misses.';
    tiles.forEach((el,i)=>{
      const {p,centre,n}=cells[i];
      let colour='#17151c';
      if (p!=null) {
        if (select.value==='miss') colour=['#25423e','#9a4c52','#d66366','#ff8079'][Math.min(n,3)];
        else if (select.value==='perfect') colour=['#69373f','#835a6b','#6c6971','#367971','#79ccb8'][Math.floor(4*p)];
        else {
          const amount=Math.min(1,Math.abs(centre)/bound)**.75;
          const target=centre<0?[138,219,199]:[207,173,255];
          colour='rgb('+[49,46,58].map((v,j)=>Math.round(v+(target[j]-v)*amount)).join(',')+')';
        }
      }
      el.style.backgroundColor=colour;
    });
  };
  select.onchange();
}

function patterns({root,data,heads,accepts,bucket}) {
  const names = {single:'Single onset', chord2:'2-key chord', chord3:'3-key chord', chord4:'4-key chord',
    chord5:'5-key chord', chord6:'6-key chord', jack:'Jack', trill:'Trill', stairs_right:'Stairs →', stairs_left:'Stairs ←',
    chordjack:'Chordjack', stream:'Dense stream', hold:'Hold head', hold_tap:'Tap during hold', switch:'Hold switch',
    before_bpm:'Before BPM change', after_bpm:'After BPM change'};
  const rows=[];
  for(const [key,title] of Object.entries(names)) {
    const ids = new Set(data.patterns[key]);
    const entries = heads.filter(r=>accepts(r) && ids.has(r.note));
    if (!entries.length) continue;
    const {hits,misses,centre,values,sd,early,late} = stats(entries);
    const grades = ['Perfect','Brilliant','Great','Bad'].map(g=>count(entries,g)).join(' / ');
    rows.push([bucket(hits.length?hits:misses,title,title),entries.length,
      `<span class="ad-rate" style="--p:${rate(entries)}">${rate(entries)}</span>`,
      bucket(misses,title+' · Miss',misses.length,'ad-miss'), signed(centre),num(sd),
      num(p95(values.map(Math.abs))), early+' / '+late, grades]);
  }
  root.innerHTML=`<strong>Patterns β</strong>
    <p class="ad-note">Select a pattern for matched presses or its Miss count for missing heads. A note can belong to several patterns.</p>
    ${table(['Pattern','Heads','Perfect','Miss','Median','SD','|Δ| P95','Early / Late','P / Br / G / Bad'],rows)}
    <p class="ad-note">Timing is in milliseconds. The Perfect rate includes missed heads. Hold ends and partial windows are excluded.</p>
    <details><summary>How the sample was classified</summary>
      <p class="ad-note">Notes that start at the same time form a chord. A trill is a sequence of four notes alternating between two lanes (ABAB). Stairs move through three adjacent lanes in one direction. Each step in a trill or staircase is at most 200 ms apart.</p>
      <p class="ad-note">A tap during a hold starts while another lane has a charted hold. A hold switch starts within 100 ms of another lane’s hold ending. All tags come from the full chart and stay the same during simulation.</p>
    </details>`;
}

// Chord timing uses the input clock for the vertical axis. Hold duration
// and release errors use game time. These views share only a plotting frame.
function scatter(box, points, [x0,x1], [y0,y1], xLabel, yLabel, onSelect, mark=null) {
  if (!points.length) {
    box.innerHTML='<p class="ad-note">No measured inputs to plot here.</p>';
    return;
  }
  const x=t=>(t-x0)*100/(x1-x0), y=v=>100-(v-y0)*100/(y1-y0);
  const ticks=[0,.25,.5,.75,1], label=v=>+(v.toFixed(2));
  box.innerHTML=`<div class="ad-note">${yLabel}</div>
    <div class="ad-graph">
      ${ticks.map(i=>`<span class="ad-y" style="top:${i*100}%">${label(y1-i*(y1-y0))}</span>
        <span class="ad-x" style="left:${i*100}%">${label(x0+i*(x1-x0))}</span>`).join('')}
      ${mark!=null && mark>=y0 && mark<=y1 ? `<i style="top:${y(mark)}%"></i>` : ''}
      ${points.map(p=>`<span class="ad-dot" style="left:${x(p.x)}%;top:${y(p.y)}%;background:${p.colour}"></span>`).join('')}
    </div><div class="ad-axis">${xLabel}</div><div class="ad-read ad-note"></div>`;
  const graph=box.querySelector('.ad-graph'), dots=box.querySelectorAll('.ad-dot'), status=box.querySelector('.ad-read');
  const show=i=>{
    graph.querySelector('.is-current')?.classList.remove('is-current');
    if(i>=0) dots[i].classList.add('is-current');
    status.textContent=i>=0 ? points[i].label : 'Select a point to locate it on the play timeline.';
  };
  let pinned=-1;
  const pick=e=>{
    const rect=graph.getBoundingClientRect();
    let index=-1, best=14**2;
    points.forEach((p,i)=>{
      const d=(rect.left+x(p.x)*rect.width/100-e.clientX)**2+(rect.top+y(p.y)*rect.height/100-e.clientY)**2;
      if(d<best) {best=d;index=i;}
    });
    return index;
  };
  graph.onpointermove=e=>show(pick(e));
  graph.onpointerleave=()=>show(pinned);
  graph.onclick=e=>{
    pinned=pick(e); show(pinned);
    if(pinned>=0) onSelect(points[pinned].entry);
  };
  show(-1);
}

function chords({root,report,within,accepts,heads,onSelect,button,links,bucket,checkpoint}) {
  const groups=report.chords.filter(c=>within(c.target) && c.entries.some(accepts));
  const sizes=[...new Set(groups.map(c=>c.entries.length))].sort();
  const colours=['','','#8adbc7','#cfadff','#ffd479','#90c5ff','#ff8079'];
  root.innerHTML=`<div class="ad-line"><strong>Chord synchronisation</strong>
    <select aria-label="Chord size"><option value="0">All sizes</option>
      ${sizes.map(n=>`<option value="${n}">${n} keys · ${groups.filter(c=>c.entries.length===n).length}</option>`).join('')}
    </select></div><div class="ad-chords"></div>
    <h3>Left and right sides</h3>
    ${table(['Side','Hits','Median (ms)','SD (ms)','Early','Late','Miss'],['SDF','JKL'].map(side=>{
      const {hits,centre,sd,early,late,misses}=stats(heads.filter(r=>side.includes(r.lane)));
      return [side,bucket(hits,side+' hits'),signed(centre),num(sd),early,late,bucket(misses,side+' missed',misses.length,'ad-miss')];
    }))}
    <p class="ad-note">Side totals include all heads in the time range, regardless of the lane or chord size filter.</p>`;
  const select=root.querySelector('select'), panel=root.querySelector('.ad-chords');
  const clearLinks=checkpoint();
  select.onchange=()=>{
    clearLinks();
    const size=+select.value;
    const shown=groups.filter(c=>!size || c.entries.length===size);
    const complete=shown.filter(c=>c.complete), measured=complete.filter(c=>c.spread!=null);
    const spreads=measured.map(c=>c.spread), sides=measured.map(c=>c.side).filter(v=>v!=null);
    const entries=shown.flatMap(c=>c.entries);
    const points=measured.map(c=>({
      x:c.centre,y:c.spread,colour:colours[c.entries.length],entry:c.entries.find(accepts),
      label:stamp(c.target)+' · '+c.entries.map(r=>r.lane+' '+signed(r.delta)).join(' / ')+
        ' ms · Span '+num(c.spread)+' ms · R − L '+signed(c.side)+' ms'
    }));
    panel.innerHTML=metrics([
      ['Complete / total',complete.length+' / '+shown.length],['Median span (ms)',num(median(spreads))],
      ['P95 span (ms)',num(p95(spreads))],['R − L median (ms)',signed(median(sides))]
    ])+links([['Complete hits',complete.flatMap(c=>c.entries)],['Missing heads',entries.filter(r=>r.category==='misses')],
      ['Partial windows',entries.filter(r=>r.category==='partial')]])+`
      <div class="ad-legend">${sizes.filter(n=>!size||n===size).map(n=>`<span style="color:${colours[n]}">● ${n} keys</span>`).join('')}</div>
      <div class="ad-plot"></div>
      <p class="ad-note">A chord keeps all its notes when you select one lane. The centre uses game time. Span measures the time between the first and last input in a complete chord.</p>
      ${sides.length ? `<p class="ad-note">${sides.length} cross-side chords · Left first ${sides.filter(v=>v>0).length} · Right first ${sides.filter(v=>v<0).length} · Tied ${sides.filter(v=>v===0).length}</p>` : ''}
      <details><summary>Inspect chords (${shown.length})</summary>
      ${table(['Target','Lanes','Centre (ms)','Span (ms)','R − L (ms)'],shown.map(c=>[
        button(stamp(c.target),()=>onSelect(c.entries.find(accepts)),'ad-link'),
        bucket(c.entries,'Chord at '+stamp(c.target),c.entries.map(r=>r.lane).join(' ')),
        signed(c.centre),num(c.spread),signed(c.side)]))}
      </details>`;
    scatter(panel.querySelector('.ad-plot'),points,[-100,100],[0,Math.max(10,Math.ceil(Math.max(...spreads)/10)*10)],
      'Median timing error per chord (ms)','Last input minus first input (ms)',onSelect);
  };
  select.onchange();
}

function holds({root,report,within,accepts,heads,links,button,onSelect,checkpoint}) {
  const starts=heads.filter(r=>r.kind==='LONG' && accepts(r));
  const {hits,misses,centre}=stats(starts);
  const active=report.holds.filter(h=>accepts(h.tail) && within(h.tail.target));
  const measured=active.filter(h=>h.delta!=null);
  const early=measured.filter(h=>h.delta<0), late=measured.filter(h=>h.delta>0);
  const failed=active.filter(h=>h.tail.grade==='Miss'), again=active.filter(h=>h.regrab);
  const gaps=measured.filter(h=>h.gap!=null);
  const groups=[['All active holds',active],['Early release',early],['Tail Miss',failed],['Overhold',late],['Possible re-press',again]];
  root.innerHTML=`<div class="ad-line"><strong>Hold heads and releases</strong>
    <select aria-label="Hold filter">${groups.map(([title,g],i)=>`<option value="${i}">${title} · ${g.length}</option>`).join('')}</select></div>`+
    metrics([['Head median (ms)',signed(centre)],['Release median (ms)',signed(median(measured.map(h=>h.delta)))],
      ['Overhold median (ms)',num(median(late.map(h=>h.delta)))],['Median gap (ms)',num(median(gaps.map(h=>h.gap)))]])+
    links([['Matched heads',hits],['Missed heads',misses],['Perfect ends',active.filter(h=>h.tail.grade==='Perfect').map(h=>h.tail)],
      ['Missed ends',failed.map(h=>h.tail)],['Early releases',early.map(h=>h.tail)],['Possible re-presses',again.map(h=>h.next)]])+`
    <div class="ad-line"><strong>Release timing</strong>
      <select aria-label="Hold measure"><option>Release error</option><option>Gap to next press</option></select></div>
    <div class="ad-plot"></div>
    <p class="ad-note">Early releases can still earn Perfect. More than 100 ms early gives a Miss. Pressing again before a failed hold ends cannot recover it or hit the next note.</p>
    <div class="ad-list"></div>
    <p class="ad-note">Select a time to see the release, or a re-press to locate that input. Heads and ends use their own target times. The next press in a lane can fall outside the time range.</p>`;
  const [filter,measure]=root.querySelectorAll('select');
  const clearLinks=checkpoint();
  filter.onchange=measure.onchange=()=>{
    clearLinks();
    const shown=groups[+filter.value][1], gap=measure.selectedIndex===1;
    const points=shown.filter(h=>h.delta!=null && (!gap || h.gap!=null)).map(h=>({
      x:h.tail.target/1000,y:gap?h.gap:h.delta,entry:h.tail,
      colour:h.tail.grade==='Miss'?'#ff8079':h.delta<0?'#cfadff':'#8adbc7',
      label:`${stamp(h.tail.target)} · ${h.tail.lane} · ${h.tail.grade} · Release ${signed(h.delta)} ms · Gap ${num(h.gap)} ms`
    }));
    const xs=points.map(p=>p.x), ys=points.map(p=>p.y);
    const pad=Math.max(.01,(Math.max(...xs)-Math.min(...xs))*.04);
    const floor=Math.floor(Math.min(gap?0:-100,...ys)/20)*20, ceil=Math.ceil(Math.max(20,...ys)/20)*20;
    scatter(root.querySelector('.ad-plot'),points,[Math.min(...xs)-pad,Math.max(...xs)+pad],[floor,ceil],
      'Adjusted hold end (s)',gap?'Gap to next press (ms)':'Release error (ms) · Red marks a Miss',onSelect,gap?null:-100);
    root.querySelector('.ad-list').innerHTML=table(['End','Lane','Head (ms)','Release (ms)','Result','Gap (ms)','Re-press'],shown.map(h=>[
      button(stamp(h.tail.target),()=>onSelect(h.tail),'ad-link'),h.tail.lane,
      button(signed(h.head.delta),()=>onSelect(h.head),'ad-link'),signed(h.delta),
      h.tail.grade==='Miss'?'<span class="ad-miss">Miss</span>':h.tail.grade||'Unknown',num(h.gap),
      h.regrab?button(stamp(h.next.position),()=>onSelect(h.next),'ad-link ad-miss'):'—'
    ]));
  };
  filter.onchange();
}

function simulation(root, {data, report, onSimulate, onReset}) {
  const original = analyze(data);
  const curves = [sweep(data, false), sweep(data, true)];
  const modes = ['Normal', 'Expert'];
  const colours = ['#8adbc7', '#cfadff'];
  const sign = n => (n > 0 ? '+' : '') + n;
  const describe = r => modes[+r.expert] + ' ' + sign(r.dial);
  const grades = ['Perfect', 'Brilliant', 'Great', 'Bad', 'Miss'];
  function counts(r) {
    const rows = [...r.hits, ...r.misses, ...r.tails].filter(e => e.grade);
    return [rows.length, ...grades.map(g => rows.filter(e => e.grade === g).length)];
  }
  const first = counts(original), active = counts(report);
  const comparison = [
    ['Recorded · ' + describe(original), ...first],
    ['Active · ' + describe(report), ...active],
    ['Change', ...active.map((n,i) => sign(n - first[i]))]
  ];
  root.innerHTML = `
    <div class="ad-box ad-sim">
      <strong>Perfect heads by tap dial</strong>
      <p class="ad-note">Preview the whole song by dragging on the graph. Each dial step shifts the targets by 0.1 ms. The music offset stays at ${sign(data.music)} ms.</p>
      <div class="ad-line ad-keys">
        <span style="color:#8adbc7">● Normal ±33.34 ms</span>
        <span style="color:#cfadff">● Expert ±16.67 ms</span>
        <span>┆ Recorded</span><span style="color:#ffd479">│ Preview</span>
      </div>
      <canvas role="img" aria-label="Perfect head counts from dial minus 1000 to plus 1000. Use the slider to inspect the counts."></canvas>
      <form>
        <div class="ad-line">
          <input type="range" aria-label="Tap dial" min="-1000" max="1000" step="1" value="${report.dial}">
          <input type="number" aria-label="Exact tap dial" required min="-1000" max="1000" step="1" value="${report.dial}">
          <select aria-label="Judgement mode"><option>Normal</option><option>Expert</option></select>
        </div>
        <output></output>
        <div class="ad-line">
          <button type="submit" class="ad-primary">Apply simulation</button>
          <button type="button" class="ad-restore">Restore original</button>
        </div>
      </form>
      <div class="ad-line ad-targets">Preview peak</div>
    </div>
    <div class="ad-box">
      <strong>Whole song with active hold ends</strong>
      <div class="ad-table"><table><thead><tr>
        ${['Settings','Total', ...grades].map(t=>`<th>${t}</th>`).join('')}
      </tr></thead><tbody>
        ${comparison.map(row=>`<tr>${row.map(v=>`<td>${v}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div>
      <p class="ad-note">Apply to recalculate all tabs with the same inputs. The graph counts heads only. The table includes valid hold ends, so totals can change when a hold fails to start.</p>
    </div>`;

  const get = selector => root.querySelector(selector);
  const canvas = get('canvas'), ctx = canvas.getContext('2d');
  const slider = get('[type=range]'), field = get('[type=number]'), mode = get('select');
  mode.selectedIndex = +report.expert;
  const left = 38, top = 12, bottom = 168;
  const tick = Math.max(1, Math.ceil(Math.max(...curves[0])/4));
  let span;
  const x = dial => left + span*(dial+1000)/2000;
  const y = n => bottom - (bottom-top)*n/(4*tick);
  function draw() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (width <= 80) return;
    span = width-left-23;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width*ratio);
    canvas.height = Math.round(height*ratio);
    ctx.scale(ratio,ratio);
    ctx.font = '11px monospace';
    ctx.fillStyle = '#b6afbd';
    ctx.textAlign = 'right';
    for (let i=0; i<=4; i++) {
      ctx.fillText(i*tick, left-6, y(i*tick)+3);
      ctx.strokeStyle = '#39343e';
      ctx.beginPath();
      ctx.moveTo(left, y(i*tick));
      ctx.lineTo(x(1000), y(i*tick));
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    for (let d=-1000; d<=1000; d+=width<280 ? 1000 : width<500 ? 500 : 250)
      ctx.fillText(d, x(d), bottom+17);
    curves.forEach((curve,i) => {
      ctx.lineWidth = mode.selectedIndex===i ? 2 : 1.25;
      ctx.strokeStyle = colours[i];
      ctx.beginPath();
      curve.forEach((n,index) => ctx.lineTo(x(index-1000), y(n)));
      ctx.stroke();
    });
    function mark(value, colour, dash) {
      ctx.lineWidth = 1.5;
      ctx.setLineDash(dash);
      ctx.strokeStyle = colour;
      ctx.beginPath();
      ctx.moveTo(x(value), top);
      ctx.lineTo(x(value), bottom);
      ctx.stroke();
    }
    mark(data.dial, '#b6afbd', [3,3]);
    if (field.validity.valid) mark(field.valueAsNumber, '#ffd479', []);
  }

  function update() {
    const ok = field.validity.valid, d = field.valueAsNumber;
    get('[type=submit]').disabled = !ok;
    if (ok) slider.value = d;
    get('output').textContent = ok
      ? `${sign(d)} (${d>0?'+':''}${(d/10).toFixed(1)} ms) · Matched ${analyze(data,{dial:d}).hits.length} · Normal ${curves[0][d+1000]} · Expert ${curves[1][d+1000]}`
      : 'Enter an integer between −1000 and +1000.';
    draw();
  }
  function choose(dial) {
    field.value = dial;
    update();
  }
  field.oninput = mode.onchange = update;
  slider.oninput = () => choose(slider.valueAsNumber);
  get('form').onsubmit = e => {
    e.preventDefault();
    if (field.validity.valid) onSimulate({dial:field.valueAsNumber, expert:mode.selectedIndex===1});
  };
  get('.ad-restore').onclick = () => onReset();
  function inspect(e) {
    const pos = (e.clientX - canvas.getBoundingClientRect().left - left) / (x(1000)-left);
    choose(Math.max(-1000, Math.min(1000, Math.round(pos*2000-1000))));
  }
  canvas.onpointerdown = e => {
    if (!e.isPrimary || e.button) return;
    canvas.setPointerCapture(e.pointerId);
    inspect(e);
  };
  canvas.onpointermove = e => { if (canvas.hasPointerCapture(e.pointerId)) inspect(e); };

  // At an equal peak, prefer more matched notes, then the nearest recorded dial.
  curves.forEach((curve,i) => {
    const best = Math.max(...curve);
    if (!best) return;
    const candidates = [];
    curve.forEach((n,j) => {
      if (n===best) candidates.push(analyze(data,{dial:j-1000,expert:!!i}));
    });
    candidates.sort((a,b) => b.hits.length-a.hits.length ||
      Math.abs(a.dial-data.dial) - Math.abs(b.dial-data.dial));
    const dial = candidates[0].dial;
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = modes[i] + ' ' + sign(dial);
    button.onclick = () => { mode.selectedIndex = i; choose(dial); };
    get('.ad-targets').append(button);
  });
  const observer = new ResizeObserver(draw);
  observer.observe(canvas);
  update();
  return () => observer.disconnect();
}
