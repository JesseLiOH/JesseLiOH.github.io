import { t } from './language.js';
import { analyze, LANES, median } from './engine.js';
import { createTimeline } from './timeline.js?v=0.10.4';
import { overview } from './overview.js?v=0.10.4';
import { analysis } from './analysis.js?v=0.10.4';

const el = id => document.getElementById(id);
const grades = { Perfect:'#8adbc7', Brilliant:'#cfadff', Great:'#8ebff6', Bad:'#ffd479', Miss:'#ff8983' };
// Keep tab and event-filter keys stable across display languages.
const tabLabels = {
  Overview: t('Overview', '总览', '概要'),
  Lanes: t('Lanes', '分轨统计', 'レーン別'),
  Chords: t('Chords', '同押', '同時押し'),
  Holds: t('Holds', '长押', '長押し'),
  Patterns: t('Patterns β', '谱型 β', '譜面傾向 β'),
  Events: t('Events', '事件', 'イベント'),
  Simulation: t('Simulation', '模拟', 'シミュレーション'),
};
const tabs = Object.keys(tabLabels);
const eventNames = {
  empty: t('Empty', '空按', '空打ち'),
  repeats: t('Repeat', '重复按下', '重複入力'),
  tails: t('Hold end', '长押尾', '長押し終点'),
  partial: t('Partial', '窗口不全', '範囲外あり'),
  hold: t('Hold start', '长押头', '長押し始点'),
  tap: t('Tap', '单押', '単押し'),
};
const filterLabels = {
  All: t('All', '全部', 'すべて'),
  Miss: 'Miss',
  'Hold ends': t('Hold ends', '长押尾', '長押し終点'),
  'Hold starts': t('Hold starts', '长押头', '長押し始点'),
  'Empty presses': t('Empty presses', '空按', '空打ち'),
  Repeats: t('Repeats', '重复按下', '重複入力'),
  Early: t('Early', '偏早', '早い'),
  Late: t('Late', '偏晚', '遅い'),
  'Blocked presses': t('Blocked presses', '长押内无效重按', '長押し失敗後の再入力'),
};
const sec = t => (t / 1000).toFixed(3);
const signed = d => d == null ? '—' : (d > 0 ? '+' : '') + d.toFixed(2) + ' ms';
const type = e => eventNames[e.category] ?? (e.kind === 'LONG' ? eventNames.hold : eventNames.tap);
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
    // renderEvents selects and focuses the first row before the inspector reads its plot.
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
      to.setCustomValidity(t('Choose an end time later than the start.',
        '结束时间必须晚于开始时间。', '終了時刻は開始時刻より後に設定してください。'));
      return to.reportValidity();
    }
    onRange([from.valueAsNumber*1000,to.valueAsNumber*1000]);
  };
  const nav = tabs.map(name => btn(tabLabels[name], () => openTab(name),''));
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
    el('status').textContent = [
      report===original ? t('Recorded', '原始记录', '記録') : t('Simulated', '模拟结果', 'シミュレーション'),
      report.expert ? 'Expert' : t('Normal', '普通', '通常'),
      signed(report.tap),
    ].join(' · ');
    el('status').classList.toggle('simulated',report!==original);
    const drops = data.breaks.filter(ms=>ms>=lo && (ms<hi || ms===hi && hi===full[1])).length;
    el('adjustment').textContent = t(
      `${judged.length} estimated judgement${judged.length===1?'':'s'} · ${drops} recorded combo drop${drops===1?'':'s'} across all lanes`,
      `估算判定 ${judged.length} 次 · 全轨共记录到 ${drops} 次断连`,
      `推定判定 ${judged.length} 件 · 全レーンで記録されたコンボ切れ ${drops} 回`
    );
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
    stat(t('Matched', '已配对', '対応あり'),hits.length+' / '+heads.length,hits);
    stat(t('Median', '中位数', '中央値'),signed(median(values)));
    stat(t('Mean', '平均偏差', '平均のずれ'),signed(mean));
    stat(t('SD', '标准差', '標準偏差'),sd==null?'—':sd.toFixed(2)+' ms');
    stat('UR',sd==null?'—':(sd*10).toFixed(1));
    stat(eventNames.empty,empty.length,empty);
    stat(eventNames.repeats,repeats.length,repeats);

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
    title.textContent = (bucket?.label ?? tabLabels.Events)+' · '+rows.length;
    const select = document.createElement('select');
    select.setAttribute('aria-label',t('Event type', '事件类型', 'イベントの種類'));
    for (const name of Object.keys(filters)) select.add(new Option(filterLabels[name],name));
    select.value = filter;
    select.onchange = () => { filter=select.value; render(); };
    controls.append(title,select);
    if (bucket) controls.append(btn(t('All events', '全部事件', '全イベント'),()=>openTab('Events')));
    panel.append(controls);
    const list=document.createElement('div');
    list.className='ev-list';
    listed = new Map();
    if (rows.length) {
      if (!rows.includes(selected)) {
        selected = rows[0];
        timeline.focus(selected);
      }
      const headings = [t('Time (s)', '时间（秒）', '時刻（秒）'), t('Lane', '轨道', 'レーン'),
        t('Event', '事件', 'イベント'), t('Grade', '判定', '判定'), t('Error', '偏差', 'ずれ')];
      list.innerHTML='<table><thead><tr><th>'+headings.join('</th><th>')+'</th></tr></thead><tbody></tbody></table>';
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
      const message = document.createElement('p');
      message.textContent=t('No events match this filter. Try All or select another lane.',
        '没有符合条件的事件。请选择“全部”或切换轨道。', '条件に一致するイベントがありません。「すべて」を選ぶか、レーンを変更してください。');
      list.append(message);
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
    const near=btn(t('±2 s', '前后 2 秒', '前後 2 秒'),()=>{
      lane='';tab='Overview';
      onRange([e.position-2000,e.position+2000]);
      el('analysis').scrollIntoView({block:'nearest'});
    });
    box.append(detail,near,btn(t('Show on timeline', '在时间轴中定位', '譜面で確認'),()=>{timeline.focus(e);el('timeline').scrollIntoView({block:'nearest'});}));
    const message=document.createElement('p');
    const notes=[];
    if (e.blocked!=null) {
      const end=sec(data.notes[e.blocked][2]+report.tap-data.music);
      notes.push(t(
        `This press falls inside a failed hold. The lane can accept a new note at ${end} s.`,
        `这次按下发生在已失败的长押范围内。该轨从 ${end} 秒起才能判定新的音符。`,
        `長押し失敗後、終点より前に押し直した入力です。このレーンでは ${end} 秒から次のノーツを判定できます。`
      ));
    } else if (e.category==='tails') {
      const hold=report.holds.find(h=>h.tail===e);
      const start=sec(hold.head.press), grade=hold.head.grade, end=sec(e.target);
      notes.push(t(
        `Hold started at ${start} s (${grade}). Target end ${end} s.`,
        `长押开始于 ${start} 秒（${grade}），目标结束时间为 ${end} 秒。`,
        `${start} 秒に長押しを開始（${grade}）。終点の目標時刻は ${end} 秒です。`
      ));
      if (e.grade==='Miss') notes.push(t('The first release ended the hold early.',
        '第一次松手过早，长押中断。', '最初にキーを離すのが早すぎたため、長押しが途切れました。'));
      if (hold.regrab) {
        const gap=hold.gap.toFixed(1);
        notes.push(t(
          `A re-press ${gap} ms later cannot restart it.`,
          `${gap} ms 后再次按下也无法恢复这条长押。`,
          `${gap} ms 後に押し直しても、この長押しは再開できません。`
        ));
      }
    } else if (e.category==='misses') {
      const chord=report.chords.find(c=>c.entries.includes(e));
      notes.push(t('No eligible press reached this note in its timing window.',
        '判定窗口内没有匹配到有效按下。', '判定範囲内に有効な打鍵がありませんでした。'));
      if (chord) {
        const lanes=chord.entries.map(r=>r.lane).join(' + ');
        notes.push(t(`Chord lanes ${lanes}.`, `同押轨道为 ${lanes}。`, `同時押しのレーンは ${lanes} です。`));
      }
    } else if (e.category==='repeats') {
      const time=sec(e.target);
      notes.push(t(`Another press already took the note at ${time} s.`,
        `${time} 秒处的音符已匹配到此前的按下。`, `${time} 秒のノーツはすでに別の打鍵で判定されています。`));
    } else if (e.category==='empty') {
      notes.push(t('No pending note was available for this press.',
        '该轨没有可接收此次按下的音符。', 'このレーンに判定できるノーツがありませんでした。'));
    } else {
      const target=sec(e.target), press=sec(e.press);
      notes.push(t(`Adjusted target ${target} s. Press ${press} s.`,
        `调整后的目标时间为 ${target} 秒，实际按下时间为 ${press} 秒。`,
        `補正後の目標時刻は ${target} 秒、打鍵時刻は ${press} 秒です。`));
    }
    const drop=data.breaks.find(ms=>Math.abs(ms-e.position)<=100);
    if (drop!=null) {
      const time=sec(drop);
      notes.push(t(`A combo drop was observed at ${time} s across all lanes.`,
        `全轨记录显示 ${time} 秒处发生断连。`, `全レーンの記録で ${time} 秒にコンボ切れを確認しました。`));
    }
    message.textContent=notes.join(t(' ', '', ''));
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
    const time=e.position, x=v=>220+(v-time)*1.78, y=key=>10+LANES.indexOf(key)*18;
    let plot='<path d="M220 0v108" stroke="#ffd479" stroke-dasharray="3 3"/>';
    for (const key of LANES) {
      plot+='<text x="14" y="'+(y(key)+3)+'" fill="#b6afbd">'+key+'</text><path d="M42 '+y(key)+'h356" stroke="#39343e"/>';
    }
    for (const r of [...report.hits,...report.misses,...report.tails]) {
      if (Math.abs(r.target-time)<=100) plot+='<rect x="'+(x(r.target)-2)+'" y="'+(y(r.lane)-6)+'" width="4" height="12" fill="#cfadff"/>';
    }
    for (const [key,down,ms] of data.events) {
      if (ms==null || Math.abs(ms-time)>100) continue;
      plot+='<circle cx="'+x(ms)+'" cy="'+y(key)+'" r="3.5" stroke="#8adbc7" fill="'+(down?'#8adbc7':'#121116')+'"/>';
    }
    const local=panel.querySelector('.ev-micro');
    local.textContent=t(
      `Around ${sec(time)} s · Chart in lavender, press ● and release ○ in mint`,
      `${sec(time)} 秒附近 · 淡紫色为谱面，薄荷绿 ● 为按下、○ 为松开`,
      `${sec(time)} 秒付近 · 薄紫は譜面、ミント色の ● は打鍵、○ はキーを離した位置`
    );
    const alt=t('Chart and inputs within 100 milliseconds of this event',
      '该事件前后各 100 毫秒内的谱面和输入', 'このイベントの前後 100 ミリ秒の譜面と入力');
    local.innerHTML+='<svg role="img" aria-label="'+alt+'" viewBox="0 0 410 128" font-family="monospace" font-size="11">'+plot+
      '<g fill="#b6afbd"><text x="42" y="123">−100 ms</text><text x="220" y="123" text-anchor="middle">0</text><text x="398" y="123" text-anchor="end">+100 ms</text></g></svg>';
  }
  render();
  timeline.focus(selected);
}

// The only data request is a same-origin GET of the curated example.
async function boot() {
  const response=await fetch('./sample.json',{credentials:'omit',mode:'same-origin'});
  if (!response.ok) throw new Error(t('Sample unavailable', '示例暂时无法访问', 'サンプルを取得できません'));
  openSample(await response.json());
}
boot().catch(error=>{
  el('report').hidden=true;
  el('loading').hidden=false;
  el('loading').textContent=t('The sample could not be opened. Reload the page to try again.',
    '无法打开示例报告，请刷新页面重试。', 'サンプルレポートを開けませんでした。ページを再読み込みしてください。');
  console.error(error);
});
