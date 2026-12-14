import { analyze, LANES, median } from './engine.js';
import { createTimeline } from './timeline.js';
import { overview } from './overview.js';
import { analysis } from './analysis.js';

const el = id => document.getElementById(id);
const grades = { Perfect:'#8adbc7', Brilliant:'#cfadff', Great:'#8ebff6', Bad:'#ffd479', Miss:'#ff8983' };
const tabs = ['Overview', 'Lanes', 'Chords', 'Holds', 'Patterns', 'Events', 'Simulation'];
const sec = t => (t / 1000).toFixed(3);
const signed = d => d == null ? '—' : (d > 0 ? '+' : '') + d.toFixed(2) + ' ms';
const type = e => ({empty:'Empty', repeats:'Repeat', tails:'Hold end',partial:'Partial'}[e.category]
                    || (e.kind === 'LONG' ? 'Hold start' : 'Tap'));
const delta = e => e.category === 'tails' && e.release != null ? e.release - e.target : e.delta;
const at = e => ['empty','repeats'].includes(e.category) ? e.position : e.target;
const byTime = (a,b) => a.position - b.position;
const btn = (label, handler, cls='minor') => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = label;
  b.className = cls;
  b.onclick = handler;
  return b;
};

function openSample(data) {
  const original = analyze(data);
  const full = [data.start, data.stop];
  let report = original, range = full, lane = '', tab = 'Overview', bucket = null;
  let filter = 'All', cleanup, visibleEvents = [];
  let selected = report.tails.find(e => e.grade === 'Miss') ?? report.misses[0] ?? report.hits[0];
  const panel = el('panel');
  el('report').hidden = false;
  el('loading').hidden = true;
  const timeline = createTimeline(el('roll'), data, report, e => choose(e,false));

  function choose(entry, focus=true) {
    if (!entry) return;
    selected = entry;
    if (focus) timeline.focus(entry);
    cleanup?.focus?.(entry);
    updateInspector();
  }
  function openTab(name) {
    tab = name;
    bucket = null;
    filter = 'All';
    if (name === 'Lanes') lane = '';
    render();
  }
  function onRange(bounds) {
    const next = [Math.max(full[0],bounds[0]), Math.min(full[1],bounds[1])];
    if (!(next[1] > next[0])) return;
    range = next;
    bucket = null;
    render();
  }
  function onBucket(rows,label) {
    if (!rows.length) return;
    // Some chord and hold drill-downs intentionally include neighbours from other lanes.
    if (rows.some(e => lane && e.lane !== lane)) lane = '';
    bucket = {rows:[...rows].sort(byTime),label};
    tab = 'Events';
    filter = 'All';
    if (!rows.includes(selected)) choose(bucket.rows[0]);
    render();
    el('analysis').scrollIntoView({block:'nearest'});
  }
  function simulate(options) {
    report = options ? analyze(data,options) : original;
    bucket = null;
    filter = 'All';
    timeline.update(report);
    const events = [...report.hits, ...report.misses, ...report.tails, ...report.empty, ...report.repeats];
    selected = events.find(e => selected?.category === 'tails' ? e.category === 'tails' && e.note === selected.note
      : selected?.event != null ? selected.event === e.event : e.note === selected?.note && e.category !== 'tails')
      ?? events.sort((a,b)=>Math.abs(a.position-selected.position)-Math.abs(b.position-selected.position))[0];
    timeline.focus(selected);
    render();
  }

  for (const key of LANES) el('lane').add(new Option(key,key));
  el('lane').onchange = e => { lane = e.target.value; bucket = null; render(); };
  el('whole').onclick = () => { lane=''; range=full; bucket=null; filter='All'; render(); };
  el('restore').onclick = () => simulate(null);
  const from = el('from'), to = el('to');
  for (const field of [from,to]) {
    field.max = full[1]/1000;
    field.oninput = () => to.setCustomValidity('');
  }
  el('period').onsubmit = e => {
    e.preventDefault();
    if (from.valueAsNumber >= to.valueAsNumber) {
      to.setCustomValidity('Choose an end time later than the start.');
      return to.reportValidity();
    }
    onRange([from.valueAsNumber*1000,to.valueAsNumber*1000]);
  };
  const nav = tabs.map(name => btn(name + (name === 'Patterns' ? ' β' : ''), () => openTab(name),''));
  el('views').append(...nav);

  function render() {
    cleanup?.();
    cleanup = null;
    panel.replaceChildren();
    nav.forEach((b,i) => b.setAttribute('aria-pressed',String(tabs[i] === tab)));
    const sim = tab === 'Simulation';
    const [lo,hi] = sim ? full : range;
    const currentLane = sim ? '' : lane;
    const included = e => (!currentLane || currentLane === e.lane) && at(e) >= lo &&
      (at(e) < hi || hi === data.stop && at(e) === hi);
    const hits = report.hits.filter(included);
    const heads = [...hits, ...report.misses.filter(included)];
    const judged = [...heads, ...report.tails.filter(included)].filter(e => e.grade);
    const empty = report.empty.filter(included), repeats = report.repeats.filter(included);
    visibleEvents = [...judged,...empty,...repeats].sort(byTime);
    from.value = +(lo/1000).toFixed(6);
    to.value = +(hi/1000).toFixed(6);
    to.setCustomValidity('');
    el('lane').value = currentLane;
    el('lane').disabled = tab === 'Lanes';
    document.querySelector('.filters').hidden = sim;
    el('whole').disabled = !lane && lo===full[0] && hi===full[1] && !bucket && filter==='All';
    el('grades').replaceChildren();
    for (const [grade,tint] of Object.entries(grades)) {
      const rows = judged.filter(e => e.grade===grade);
      const b = btn(grade,()=>{if (sim){lane='';range=full;}onBucket(rows,grade);},'');
      const num = document.createElement('strong');
      num.textContent = rows.length;
      b.append(num);
      b.style.setProperty('--tint',tint);
      b.disabled = !rows.length;
      el('grades').append(b);
    }
    el('restore').hidden = report===original;
    el('status').textContent = (report===original ? 'Recorded' : 'Simulated') + ' · ' +
      (report.expert ? 'Expert' : 'Normal') + ' · ' + signed(report.tap);
    el('status').classList.toggle('simulated',report!==original);
    el('adjustment').textContent = judged.length + ' estimated judgements · ' +
      data.breaks.filter(t=>t>=lo && (t<hi || t===hi && hi===full[1])).length + ' recorded combo drops across all lanes';
    const values = hits.map(e => e.delta);
    const mean = values.length ? values.reduce((a,b)=>a+b,0)/values.length : null;
    const sd = values.length ? Math.sqrt(values.reduce((a,v)=>a+(v-mean)**2,0)/values.length) : null;
    el('stats').replaceChildren();
    function stat(label, value, rows) {
      const item = rows?.length ? btn(label,()=>onBucket(rows,label),'') : document.createElement('span');
      item.textContent = label;
      const b = document.createElement('b');
      b.textContent = value;
      item.append(b);
      el('stats').append(item);
    }
    el('stats').hidden = sim;
    stat('Matched',hits.length+' / '+heads.length,hits);
    stat('Median',signed(median(values)));
    stat('Mean',signed(mean));
    stat('SD',sd==null?'—':sd.toFixed(2)+' ms');
    stat('UR',sd==null?'—':(sd*10).toFixed(1));
    stat('Empty',empty.length,empty);
    stat('Repeat',repeats.length,repeats);

    const opts = {data,report,range:[lo,hi],lane:currentLane,tab,selected,onRange,onBucket,
      onSelect:choose,onSimulate:simulate,onReset:()=>simulate(null)};
    if (tab==='Overview') cleanup = overview(panel,opts);
    else if (tab==='Events') renderEvents();
    else cleanup = analysis(panel,opts);
    updateInspector();
  }

  let listed = new Map();
  function renderEvents() {
    const filters = {
      All:()=>true, Miss:e=>e.grade==='Miss', 'Hold ends':e=>e.category==='tails',
      'Hold starts':e=>e.kind==='LONG' && e.category!=='tails' && e.category!=='repeats',
      'Empty presses':e=>e.category==='empty', Repeats:e=>e.category==='repeats',
      Early:e=>e.delta!=null && e.delta<0, Late:e=>e.delta>0,
      'Blocked presses':e=>e.blocked!=null
    };
    const rows = (bucket?.rows ?? visibleEvents).filter(filters[filter]);
    const controls = document.createElement('div');
    controls.className = 'ev-controls';
    const title = document.createElement('strong');
    title.textContent = (bucket?.label ?? 'Events')+' · '+rows.length;
    const select = document.createElement('select');
    select.setAttribute('aria-label','Event type');
    for (const name of Object.keys(filters)) select.add(new Option(name,name));
    select.value = filter;
    select.onchange = () => { filter=select.value; render(); };
    controls.append(title,select);
    if (bucket) controls.append(btn('All events',()=>openTab('Events')));
    panel.append(controls);
    const list=document.createElement('div');
    list.className='ev-list';
    listed = new Map();
    if (rows.length) {
      if (!rows.includes(selected)) {
        selected = rows[0];
        timeline.focus(selected);
      }
      list.innerHTML='<table><thead><tr><th>Time (s)</th><th>Lane</th><th>Event</th><th>Grade</th><th>Error</th></tr></thead><tbody></tbody></table>';
      const body=list.querySelector('tbody');
      for (const e of rows) {
        const row=body.insertRow();
        const jump=btn(sec(e.position),()=>choose(e),'');
        row.insertCell().append(jump);
        for (const val of [e.lane,type(e),e.grade ?? '—',signed(delta(e))]) row.insertCell().textContent=val;
        if (e.grade==='Miss') row.className='miss';
        row.onclick=ev=>{ if (!ev.target.closest('button')) choose(e); };
        row.ondblclick=()=>el('timeline').scrollIntoView({block:'nearest'});
        listed.set(e,row);
      }
    } else {
      list.innerHTML='<p>No events match this filter. Try All or select another lane.</p>';
    }
    panel.append(list);
    const local = document.createElement('div');
    local.className='ev-micro';
    panel.append(local);
  }

  function updateInspector() {
    const e=selected, box=el('inspect');
    box.replaceChildren();
    box.hidden = !e || tab==='Simulation';
    if (box.hidden) return;
    const detail=document.createElement('b');
    detail.textContent=[sec(e.position)+' s',e.lane,type(e),e.grade,delta(e)!=null?signed(delta(e)):null].filter(Boolean).join(' · ');
    const near=btn('±2 s',()=>{
      lane='';tab='Overview';
      onRange([e.position-2000,e.position+2000]);
      el('analysis').scrollIntoView({block:'nearest'});
    });
    box.append(detail,near,btn('Show on timeline',()=>{timeline.focus(e);el('timeline').scrollIntoView({block:'nearest'});}));
    const message=document.createElement('p');
    let note='';
    if (e.blocked!=null) {
      const end=data.notes[e.blocked][2]+report.tap-data.music;
      note='This press falls inside a failed hold. The lane can accept a new note at '+sec(end)+' s.';
    } else if (e.category==='tails') {
      const hold=report.holds.find(h=>h.tail===e);
      note='Hold started at '+sec(hold.head.press)+' s ('+hold.head.grade+'). Target end '+sec(e.target)+' s. ';
      if (e.grade==='Miss') note+='The first release ended the hold early. ';
      if (hold.regrab) note+='A re-press '+hold.gap.toFixed(1)+' ms later cannot restart it. ';
    } else if (e.category==='misses') {
      const chord=report.chords.find(c=>c.entries.includes(e));
      note='No eligible press reached this note in its timing window. ';
      if (chord) note+='Chord lanes '+chord.entries.map(r=>r.lane).join(' + ')+'. ';
    } else if (e.category==='repeats') note='Another press already took the note at '+sec(e.target)+' s. ';
    else if (e.category==='empty') note='No pending note was available for this press. ';
    else note='Adjusted target '+sec(e.target)+' s. Press '+sec(e.press)+' s. ';
    const drop=data.breaks.find(t=>Math.abs(t-e.position)<=100);
    if (drop!=null) note+='A combo drop was observed at '+sec(drop)+' s across all lanes.';
    message.textContent=note;
    box.append(message);
    if (tab!=='Events') return;
    const current=listed.get(e);
    for (const row of listed.values()) row.removeAttribute('aria-current');
    if (current) {
      current.setAttribute('aria-current','true');
      const list=panel.querySelector('.ev-list');
      const y=current.getBoundingClientRect().top-list.getBoundingClientRect().top;
      if (y<35 || y>list.clientHeight-38) list.scrollTop+=y-list.clientHeight/2;
    }
    const t=e.position, x=v=>220+(v-t)*1.78, y=key=>10+LANES.indexOf(key)*18;
    let plot='<path d="M220 0v108" stroke="#ffd479" stroke-dasharray="3 3"/>';
    for (const key of LANES) {
      plot+='<text x="14" y="'+(y(key)+3)+'" fill="#b6afbd">'+key+'</text><path d="M42 '+y(key)+'h356" stroke="#39343e"/>';
    }
    for (const r of [...report.hits,...report.misses,...report.tails]) {
      if (Math.abs(r.target-t)<=100) plot+='<rect x="'+(x(r.target)-2)+'" y="'+(y(r.lane)-6)+'" width="4" height="12" fill="#cfadff"/>';
    }
    for (const [key,down,ms] of data.events) {
      if (ms==null || Math.abs(ms-t)>100) continue;
      plot+='<circle cx="'+x(ms)+'" cy="'+y(key)+'" r="3.5" stroke="#8adbc7" fill="'+(down?'#8adbc7':'#121116')+'"/>';
    }
    const local=panel.querySelector('.ev-micro');
    local.textContent='Around '+sec(t)+' s · Chart in lavender, press ● and release ○ in mint';
    local.innerHTML+='<svg role="img" aria-label="Chart and inputs within 100 milliseconds of this event" viewBox="0 0 410 128" font-family="monospace" font-size="11">'+plot+
      '<g fill="#b6afbd"><text x="42" y="123">−100 ms</text><text x="220" y="123" text-anchor="middle">0</text><text x="398" y="123" text-anchor="end">+100 ms</text></g></svg>';
  }
  render();
  timeline.focus(selected);
}

// The only data request is a same-origin GET of the curated example.
async function boot() {
  const response=await fetch('./sample.json',{credentials:'omit',mode:'same-origin'});
  if (!response.ok) throw new Error('Sample unavailable');
  openSample(await response.json());
}
boot().catch(error=>{
  el('report').hidden=true;
  el('loading').hidden=false;
  el('loading').textContent='The sample could not be opened. Reload the page to try again.';
  console.error(error);
});
