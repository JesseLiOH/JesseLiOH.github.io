import { analyze, LANES, median, sweep } from './engine.js';
import { t } from './language.js';

const num = n => n == null ? '—' : n.toFixed(2);
const signed = n => n == null ? '—' : (n > 0 ? '+' : '') + num(n);
const stamp = ms => +(ms / 1000).toFixed(3) + t(' s', ' 秒', ' 秒');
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
  if (!rows.length) return `<p class="ad-note">${t('No events match this selection.', '当前筛选条件下没有事件。', 'この条件に一致するイベントはありません。')}</p>`;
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
  return `<svg class="ad-profile" viewBox="0 0 204 34" role="img" aria-label="${t(
    `Q1 ${signed(q1)}, median ${signed(q(.5))}, Q3 ${signed(q3)} milliseconds`,
    `第一四分位数 ${signed(q1)}、中位数 ${signed(q(.5))}、第三四分位数 ${signed(q3)}，单位为毫秒`,
    `第1四分位数 ${signed(q1)}、中央値 ${signed(q(.5))}、第3四分位数 ${signed(q3)}。単位はミリ秒です`)}">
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
  return table([t('Chart gap (ms)', '谱面间隔 (ms)', '譜面上の間隔 (ms)'),t('Hits', '已配对', '対応あり'),'Perfect','Miss',t('Pairs', '连续命中对', '連続ヒット数'),t('Gap error (ms)', '间隔偏差中位数 (ms)', '間隔のずれの中央値 (ms)')],groups.map(({label,rows,errors})=>{
    const {hits,misses}=stats(rows);
    const key = t('Chart gap ', '谱面间隔 ', '譜面上の間隔 ')+label.replace('&lt;','<')+' ms';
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
    const laneName=t('Lane '+lane, lane+' 轨', lane+' レーン');
    profiles.push([bucket(laneHeads,laneName,lane), hits.length,
      bucket(misses,laneName+' · Miss',misses.length,'ad-miss'), rate(laneHeads), signed(centre), num(sd), profile(values)]);
    const tiles = edges.slice(1).map((end,i) => {
      const start=edges[i];
      const entries=laneHeads.filter(r => r.target>=start && (r.target<end || end===hi && r.target===hi));
      const ms=stats(entries), n=ms.misses.length;
      const label = lane+' · '+stamp(start)+' – '+stamp(end);
      const detail = label+' · '+t(
        `${entries.length} heads · ${signed(ms.centre)} ms · ${rate(entries)} Perfect · ${n} Miss`,
        `${entries.length} 个音符头 · 中位数 ${signed(ms.centre)} ms · Perfect 率 ${rate(entries)} · Miss ${n} 次`,
        `始点 ${entries.length} 個 · 中央値 ${signed(ms.centre)} ms · Perfect 率 ${rate(entries)} · Miss ${n} 回`);
      cells.push({detail,n,centre:ms.centre,p:entries.length ? count(entries,'Perfect')/entries.length : null});
      const action=bind(e=>e.shiftKey ? onRange([start,end]) : onBucket(entries,label));
      return `<button type="button" ${entries.length ? action:'disabled'} class="ad-cell${n?' ad-corner':''}" aria-label="${detail}"></button>`;
    });
    return '<b>'+lane+'</b>'+tiles.join('');
  });
  const sizes=edges.slice(1).map((t,i)=>(t-edges[i])/span+'fr').join(' ');
  root.innerHTML=`
    <div class="ad-line"><strong>${t('Timing by lane', '分轨打键时机', 'レーン別の打鍵タイミング')}</strong><select aria-label="${t('Heatmap measure', '热图指标', 'ヒートマップの指標')}">
      <option value="median">${t('Median error', '偏差中位数', 'ずれの中央値')}</option><option value="perfect">${t('Perfect rate', 'Perfect 率', 'Perfect 率')}</option><option value="miss">${t('Miss count', 'Miss 次数', 'Miss 数')}</option></select></div>
    <div class="ad-map" style="grid-template-columns:1.3rem ${sizes}">${rows.join('')}</div>
    <div class="ad-scale">${[0,.25,.5,.75,1].map(p=>`<span>${stamp(lo+(hi-lo)*p)}</span>`).join('')}</div>
    <p class="ad-note ad-key"></p>
    <p class="ad-note ad-status"></p>
    <h3>${t('Head timing across all lanes', '各轨音符头的打键偏差', '各レーンの始点のずれ')}</h3>
    ${table([t('Lane', '轨道', 'レーン'),t('Hits', '已配对', '対応あり'),'Miss','Perfect',t('Median', '中位数', '中央値'),t('SD', '标准差', '標準偏差'),t('−100 to +100 ms', '−100 至 +100 ms', '−100 ～ +100 ms')],profiles)}
    <p class="ad-note">${t('Each bar covers 5 ms. The box spans the middle half of hits. Red dots are outliers beyond 1.5 times the interquartile range.', '每根柱子对应 5 ms。箱体覆盖中间 50% 的打键偏差。红点表示落在箱体外、与最近箱边相距超过 1.5 倍四分位距的离群值。', '棒は 5 ms 刻みで、箱は打鍵のずれの中央 50% を示します。第1四分位数より下、または第3四分位数より上に四分位範囲の 1.5 倍を超えて離れた値を赤い点で示します。')}</p>
    <h3>${t('Successive notes in the same lane', '同轨相邻音符', '同一レーンの連続ノーツ')}</h3>
    ${intervals(report,heads,bucket)}
    <p class="ad-note">${t('The second note determines the time range. A negative median gap error means two presses landed closer together than their chart targets.', '按后一颗音符的目标时刻筛选。间隔偏差为负时，两次按键比谱面要求的更密。', '後のノーツの目標時刻で絞り込みます。間隔のずれが負なら、実際の打鍵間隔が譜面より短いことを示します。')}</p>`;
  const select=root.querySelector('select'), status=root.querySelector('.ad-status');
  const bound=report.expert ? 16.67 : 33.34;
  const legend={
    median:t(`Mint is early, lavender is late. Colour peaks at ±${bound} ms.`,
      `薄荷绿表示偏早，淡紫色表示偏晚。偏差达到 ±${bound} ms 时颜色最亮。`,
      `ミント色は早め、薄紫色は遅めの打鍵です。±${bound} ms で最も明るくなります。`),
    perfect:t('Brighter mint means more Perfect hits per head, including misses in the denominator.', '薄荷绿越亮，Perfect 率越高。漏按也计入分母。', 'ミント色が明るいほど Perfect 率が高くなります。押し漏れも分母に含みます。'),
    miss:t('Brighter red means more missed heads.', '红色越亮，漏按的音符头越多。', '赤が明るいほど始点の押し漏れが多くなります。')
  };
  const clear=()=>{ status.textContent=t('Select a cell to see events. Shift-click to zoom in on that section.', '点击色块查看事件，按住 Shift 点击可放大该时段。', 'セルをクリックするとイベントを表示し、Shift を押しながらクリックするとその区間を拡大します。'); };
  clear();
  const tiles=root.querySelectorAll('.ad-cell');
  tiles.forEach((el,i)=>{
    el.onpointerenter=el.onfocus=()=>{status.textContent=cells[i].detail;};
    el.onpointerleave=el.onblur=clear;
  });
  select.onchange=()=>{
    root.querySelector('.ad-key').textContent=legend[select.value]+t(' Red corners mark misses.', '红色角标表示有漏按。', '赤い角印は押し漏れを示します。');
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
  const names = {
    single:t('Single onset','独立起点','単独の始点'),
    ...Object.fromEntries([2,3,4,5,6].map(n => ['chord'+n,t(n+'-key chord',n+' 键同押',n+' 個同時押し')])),
    jack:t('Jack','同轨纵连','縦連'), trill:t('Trill','交互','トリル'),
    stairs_right:t('Stairs →','右向楼梯 →','右向き階段 →'), stairs_left:t('Stairs ←','左向楼梯 ←','左向き階段 ←'),
    chordjack:t('Chordjack','同押纵连','同時押し縦連'), stream:t('Dense stream','密集段','高密度区間'),
    hold:t('Hold head','长押起点','長押しの始点'), hold_tap:t('Tap during hold','长押中单押','長押し中の単押し'),
    switch:t('Hold switch','长押交接','長押しの持ち替え'),
    before_bpm:t('Before BPM change','变速前','BPM 変化前'), after_bpm:t('After BPM change','变速后','BPM 変化後')
  };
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
  root.innerHTML=`<strong>${t('Patterns β', '谱型 β', '譜面パターン β')}</strong>
    <p class="ad-note">${t('Select a pattern for matched presses or its Miss count for missing heads. A note can belong to several patterns.', '点击谱型名称查看已配对的按键，点击 Miss 次数查看漏按。同一音符可以属于多个谱型。', 'パターン名を選ぶと対応する打鍵、Miss 数を選ぶと押し漏れを確認できます。1 個のノーツが複数のパターンに含まれることがあります。')}</p>
    ${table([t('Pattern', '谱型', 'パターン'),t('Heads', '音符头', '始点数'),'Perfect','Miss',t('Median', '中位数', '中央値'),t('SD', '标准差', '標準偏差'),'|Δ| P95',t('Early / Late', '偏早 / 偏晚', '早い / 遅い'),'P / Br / G / Bad'],rows)}
    <p class="ad-note">${t('Timing is in milliseconds. The Perfect rate includes missed heads. Hold ends and partial windows are excluded.', '时间单位为毫秒。Perfect 率的分母包含漏按。长押尾和判定窗口不完整的音符不计入统计。', '時間の単位はミリ秒です。Perfect 率の分母には押し漏れも含めます。長押しの終点と判定範囲を最後まで確認できなかったノーツは除きます。')}</p>
    <details><summary>${t('How the sample was classified', '示例谱面如何分类', 'サンプル譜面の分類方法')}</summary>
      <p class="ad-note">${t('Notes that start at the same time form a chord. A trill is a sequence of four notes alternating between two lanes (ABAB). Stairs move through three adjacent lanes in one direction. Each step in a trill or staircase is at most 200 ms apart.', '起点相同的音符组成同押。交互指两条轨道上的四个音符按 ABAB 顺序出现。楼梯指沿同一方向依次经过三条相邻轨道。交互和楼梯中相邻音符的间隔均不超过 200 ms。', '同じ時刻に始まるノーツを同時押しとします。トリルは 2 レーンに交互に並ぶ 4 個のノーツ（ABAB）、階段は隣り合う 3 レーンを一方向に移動する配置です。いずれも隣り合うノーツの間隔は 200 ms 以内です。')}</p>
      <p class="ad-note">${t('A tap during a hold starts while another lane has a charted hold. A hold switch starts within 100 ms of another lane’s hold ending. All tags come from the full chart and stay the same during simulation.', '长押中单押指在另一轨的长押期间出现的单押。长押交接指在另一轨长押结束前后 100 ms 内开始的新长押。所有标签均由完整谱面确定，试算时保持不变。', '長押し中の単押しは、他のレーンの長押し区間にある単押しです。持ち替えは、他のレーンの長押しが終わる前後 100 ms 以内に次の長押しが始まる配置です。分類は譜面全体から決まり、試算中も変わりません。')}</p>
    </details>`;
}

// Chord timing uses the input clock for the vertical axis. Hold duration
// and release errors use game time. These views share only a plotting frame.
function scatter(box, points, [x0,x1], [y0,y1], xLabel, yLabel, onSelect, mark=null) {
  if (!points.length) {
    box.innerHTML=`<p class="ad-note">${t('No measured inputs to plot here.', '当前范围内没有可绘制的实测输入。', 'この範囲にはグラフに表示できる入力データがありません。')}</p>`;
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
    status.textContent=i>=0 ? points[i].label : t('Select a point to locate it on the play timeline.', '点击散点可在演奏时间轴上定位。', '点を選ぶと演奏タイムライン上の該当箇所に移動します。');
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
  const chordSize=n=>t(n+' keys',n+' 键',n+' 個同時押し');
  const colours=['','','#8adbc7','#cfadff','#ffd479','#90c5ff','#ff8079'];
  root.innerHTML=`<div class="ad-line"><strong>${t('Chord synchronisation', '同押同步性', '同時押しの精度')}</strong>
    <select aria-label="${t('Chord size', '同押键数', '同時押しの数')}"><option value="0">${t('All sizes', '全部键数', 'すべての同時押し')}</option>
      ${sizes.map(n=>`<option value="${n}">${chordSize(n)} · ${groups.filter(c=>c.entries.length===n).length}</option>`).join('')}
    </select></div><div class="ad-chords"></div>
    <h3>${t('Left and right sides', '左右分侧统计', '左右別の集計')}</h3>
    ${table([t('Side', '分侧', '左右'),t('Hits', '已配对', '対応あり'),t('Median (ms)', '中位数 (ms)', '中央値 (ms)'),t('SD (ms)', '标准差 (ms)', '標準偏差 (ms)'),t('Early', '偏早', '早い'),t('Late', '偏晚', '遅い'),'Miss'],['SDF','JKL'].map(side=>{
      const {hits,centre,sd,early,late,misses}=stats(heads.filter(r=>side.includes(r.lane)));
      return [side,bucket(hits,side+t(' hits', ' 已配对', ' 対応あり')),signed(centre),num(sd),early,late,bucket(misses,side+t(' missed', ' 漏按', ' 押し漏れ'),misses.length,'ad-miss')];
    }))}
    <p class="ad-note">${t('Side totals include all heads in the time range, regardless of the lane or chord size filter.', '左右分侧统计包含选区内的全部音符头，不受轨道或同押键数筛选影响。', '左右別の集計には、レーンや同時押しの数による絞り込みにかかわらず、選択区間内のすべての始点を含めます。')}</p>`;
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
        t(' ms · Span ', ' ms · 首尾时差 ', ' ms · 打鍵の幅 ')+num(c.spread)+t(' ms · R − L ', ' ms · 右 − 左 ', ' ms · 右 − 左 ')+signed(c.side)+' ms'
    }));
    panel.innerHTML=metrics([
      [t('Complete / total', '完整组 / 总组数', '全押し / 全組'),complete.length+' / '+shown.length],[t('Median span (ms)', '首尾时差中位数 (ms)', '打鍵幅の中央値 (ms)'),num(median(spreads))],
      [t('P95 span (ms)', '首尾时差 P95 (ms)', '打鍵幅の P95 (ms)'),num(p95(spreads))],[t('R − L median (ms)', '右减左中位数 (ms)', '右 − 左の中央値 (ms)'),signed(median(sides))]
    ])+links([[t('Complete hits', '完整组按键', '全押しの打鍵'),complete.flatMap(c=>c.entries)],[t('Missing heads', '缺键', '押し漏れ'),entries.filter(r=>r.category==='misses')],
      [t('Partial windows', '不完整判定窗', '判定範囲の一部のみ記録'),entries.filter(r=>r.category==='partial')]])+`
      <div class="ad-legend">${sizes.filter(n=>!size||n===size).map(n=>`<span style="color:${colours[n]}">● ${chordSize(n)}</span>`).join('')}</div>
      <div class="ad-plot"></div>
      <p class="ad-note">${t('A chord keeps all its notes when you select one lane. The centre uses game time. Span measures the time between the first and last input in a complete chord.', '选中一条轨道时，同押组内的其他音符也会保留。组内偏差中位数以游戏时钟为准。首尾时差指完整同押中最早和最晚按下的时间差。', 'レーンを絞り込んでも同時押しは組全体で集計します。ずれの中央値にはゲーム内時刻を使います。打鍵幅は、全キーを押した組の最初と最後の打鍵の時間差です。')}</p>
      ${sides.length ? `<p class="ad-note">${t(sides.length+' cross-side chords','跨侧同押 '+sides.length+' 组','左右にまたがる同時押し '+sides.length+' 組')} · ${t('Left first','左侧先按','左が先')} ${sides.filter(v=>v>0).length} · ${t('Right first','右侧先按','右が先')} ${sides.filter(v=>v<0).length} · ${t('Tied','同时','同時')} ${sides.filter(v=>v===0).length}</p>` : ''}
      <details><summary>${t('Inspect chords', '查看同押明细', '同時押しの詳細')} (${shown.length})</summary>
      ${table([t('Target', '目标时刻', '目標時刻'),t('Lanes','轨道','レーン'),t('Centre (ms)','偏差中位数 (ms)','ずれの中央値 (ms)'),t('Span (ms)', '首尾时差 (ms)', '打鍵幅 (ms)'),t('R − L (ms)', '右 − 左 (ms)', '右 − 左 (ms)')],shown.map(c=>[
        button(stamp(c.target),()=>onSelect(c.entries.find(accepts)),'ad-link'),
        bucket(c.entries,t('Chord at ', '同押 · ', '同時押し · ')+stamp(c.target),c.entries.map(r=>r.lane).join(' ')),
        signed(c.centre),num(c.spread),signed(c.side)]))}
      </details>`;
    scatter(panel.querySelector('.ad-plot'),points,[-100,100],[0,Math.max(10,Math.ceil(Math.max(...spreads)/10)*10)],
      t('Median timing error per chord (ms)', '组内打键偏差中位数 (ms)', '各組の打鍵のずれの中央値 (ms)'),t('Last input minus first input (ms)', '最晚与最早按下的时间差 (ms)', '最初と最後の打鍵の時間差 (ms)'),onSelect);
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
  const groups=[[t('All active holds', '全部有效起押', '始点が成立した長押し'),active],[t('Early release', '提前松手', '早離し'),early],[t('Tail Miss', '尾判 Miss', '終点 Miss'),failed],[t('Overhold', '延迟松手', '遅離し'),late],[t('Possible re-press', '疑似补按', '押し直し候補'),again]];
  root.innerHTML=`<div class="ad-line"><strong>${t('Hold heads and releases', '长押起点与松手', '長押しの始点と離し')}</strong>
    <select aria-label="${t('Hold filter', '长押筛选', '長押しの絞り込み')}">${groups.map(([title,g],i)=>`<option value="${i}">${title} · ${g.length}</option>`).join('')}</select></div>`+
    metrics([[t('Head median (ms)', '起点偏差中位数 (ms)', '始点のずれの中央値 (ms)'),signed(centre)],[t('Release median (ms)', '松手偏差中位数 (ms)', '離すタイミングの中央値 (ms)'),signed(median(measured.map(h=>h.delta)))],
      [t('Overhold median (ms)', '晚放中位数 (ms)', '遅離しの中央値 (ms)'),num(median(late.map(h=>h.delta)))],[t('Median gap (ms)', '再按间隔中位数 (ms)', '再入力間隔の中央値 (ms)'),num(median(gaps.map(h=>h.gap)))]])+
    links([[t('Matched heads', '已配对的长押头', '対応する始点の打鍵'),hits],[t('Missed heads', '长押头漏按', '始点の押し漏れ'),misses],[t('Perfect ends', '尾判 Perfect', '終点 Perfect'),active.filter(h=>h.tail.grade==='Perfect').map(h=>h.tail)],
      [t('Missed ends', '尾判 Miss', '終点 Miss'),failed.map(h=>h.tail)],[t('Early releases', '提前松手', '早離し'),early.map(h=>h.tail)],[t('Possible re-presses', '疑似补按', '押し直し候補'),again.map(h=>h.next)]])+`
    <div class="ad-line"><strong>${t('Release timing', '松手时机', '離すタイミング')}</strong>
      <select aria-label="${t('Hold measure', '长押统计指标', '長押しの集計項目')}"><option value="release">${t('Release error','松手偏差','離すタイミングのずれ')}</option><option value="gap">${t('Gap to next press','松手到下次按键的间隔','次の打鍵までの間隔')}</option></select></div>
    <div class="ad-plot"></div>
    <p class="ad-note">${t('Early releases can still earn Perfect. More than 100 ms early gives a Miss. Pressing again before a failed hold ends cannot recover it or hit the next note.', '提前松手仍可能获得 Perfect。提前超过 100 ms 松手会判为 Miss。长押失败后，在尾音之前重新按下既不能补救，也不会命中下一颗音符。', '早めに離しても Perfect になる場合があります。終点より 100 ms を超えて早く離すと Miss です。長押しに失敗した後、終点より前に押し直しても挽回できず、次のノーツにもヒットしません。')}</p>
    <div class="ad-list"></div>
    <p class="ad-note">${t('Select a time to see the release, or a re-press to locate that input. Heads and ends use their own target times. The next press in a lane can fall outside the time range.', '点击结束时刻查看松手位置，点击补按时刻定位该次按键。长押头尾分别按各自的目标时刻筛选。同轨下一次按下可能在选区外。', '終点時刻を選ぶと離した位置に、押し直しの時刻を選ぶとその入力に移動します。始点と終点はそれぞれの目標時刻で絞り込みます。同じレーンの次の打鍵は選択区間外にある場合があります。')}</p>`;
  const [filter,measure]=root.querySelectorAll('select');
  const clearLinks=checkpoint();
  filter.onchange=measure.onchange=()=>{
    clearLinks();
    const shown=groups[+filter.value][1], gap=measure.selectedIndex===1;
    const points=shown.filter(h=>h.delta!=null && (!gap || h.gap!=null)).map(h=>({
      x:h.tail.target/1000,y:gap?h.gap:h.delta,entry:h.tail,
      colour:h.tail.grade==='Miss'?'#ff8079':h.delta<0?'#cfadff':'#8adbc7',
      label:`${stamp(h.tail.target)} · ${h.tail.lane} · ${h.tail.grade || t('Unknown','未确定','未確定')} · ${t('Release','松手偏差','離しのずれ')} ${signed(h.delta)} ms · ${t('Gap','再按间隔','再入力間隔')} ${num(h.gap)} ms`
    }));
    const xs=points.map(p=>p.x), ys=points.map(p=>p.y);
    const pad=Math.max(.01,(Math.max(...xs)-Math.min(...xs))*.04);
    const floor=Math.floor(Math.min(gap?0:-100,...ys)/20)*20, ceil=Math.ceil(Math.max(20,...ys)/20)*20;
    scatter(root.querySelector('.ad-plot'),points,[Math.min(...xs)-pad,Math.max(...xs)+pad],[floor,ceil],
      t('Adjusted hold end (s)', '调整后的长押结束时刻 (秒)', '補正後の長押し終点 (秒)'),gap?t('Gap to next press (ms)', '到下次按键的间隔 (ms)', '次の打鍵までの間隔 (ms)'):t('Release error (ms) · Red marks a Miss', '松手偏差 (ms) · 红色表示 Miss', '離すタイミングのずれ (ms) · 赤は Miss'),onSelect,gap?null:-100);
    root.querySelector('.ad-list').innerHTML=table([t('End', '结束时刻', '終点'),t('Lane', '轨道', 'レーン'),t('Head (ms)', '起点偏差 (ms)', '始点のずれ (ms)'),t('Release (ms)', '松手偏差 (ms)', '離しのずれ (ms)'),t('Result', '判定', '判定'),t('Gap (ms)', '再按间隔 (ms)', '再入力間隔 (ms)'),t('Re-press', '补按', '押し直し')],shown.map(h=>[
      button(stamp(h.tail.target),()=>onSelect(h.tail),'ad-link'),h.tail.lane,
      button(signed(h.head.delta),()=>onSelect(h.head),'ad-link'),signed(h.delta),
      h.tail.grade==='Miss'?'<span class="ad-miss">Miss</span>':h.tail.grade||t('Unknown','未确定','未確定'),num(h.gap),
      h.regrab?button(stamp(h.next.position),()=>onSelect(h.next),'ad-link ad-miss'):'—'
    ]));
  };
  filter.onchange();
}

function simulation(root, {data, report, onSimulate, onReset}) {
  const original = analyze(data);
  const curves = [sweep(data, false), sweep(data, true)];
  const modes = [t('Normal', '通常', '通常'), 'Expert'];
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
    [t('Recorded · ', '原始 · ', '記録時 · ') + describe(original), ...first],
    [t('Active · ', '当前 · ', '適用中 · ') + describe(report), ...active],
    [t('Change', '变化', '差分'), ...active.map((n,i) => sign(n - first[i]))]
  ];
  root.innerHTML = `
    <div class="ad-box ad-sim">
      <strong>${t('Perfect heads by tap dial', '各打键偏移刻度下的音符头 Perfect 数', 'タップ調整値ごとの始点 Perfect 数')}</strong>
      <p class="ad-note">${t(
        `Preview the whole song by dragging on the graph. Each dial step shifts the targets by 0.1 ms. The music offset stays at ${sign(data.music)} ms.`,
        `在图上拖动即可预览全曲的试算结果。每格调整 0.1 ms，音乐偏移固定为 ${sign(data.music)} ms。`,
        `グラフをドラッグすると全曲の試算結果をプレビューできます。1 目盛りは 0.1 ms で、楽曲の補正値は ${sign(data.music)} ms に固定されます。`)}</p>
      <div class="ad-line ad-keys">
        <span style="color:#8adbc7">● ${modes[0]} ±33.34 ms</span>
        <span style="color:#cfadff">● Expert ±16.67 ms</span>
        <span>┆ ${t('Recorded','原始','記録時')}</span><span style="color:#ffd479">│ ${t('Preview','预览','プレビュー')}</span>
      </div>
      <canvas role="img" aria-label="${t('Perfect head counts from dial minus 1000 to plus 1000. Use the slider to inspect the counts.', '打键偏移从 −1000 到 +1000 时的音符头 Perfect 数。拖动滑块查看各刻度的数量。', '調整値 −1000 から +1000 までの始点 Perfect 数です。スライダーで各値の個数を確認できます。')}"></canvas>
      <form>
        <div class="ad-line">
          <input type="range" aria-label="${t('Tap dial', '打键偏移刻度', 'タップ調整値')}" min="-1000" max="1000" step="1" value="${report.dial}">
          <input type="number" aria-label="${t('Exact tap dial', '精确输入打键偏移刻度', 'タップ調整値の数値入力')}" required min="-1000" max="1000" step="1" value="${report.dial}">
          <select aria-label="${t('Judgement mode', '判定模式', '判定モード')}"><option value="normal">${modes[0]}</option><option value="expert">Expert</option></select>
        </div>
        <output></output>
        <div class="ad-line">
          <button type="submit" class="ad-primary">${t('Apply simulation', '应用试算', '試算を適用')}</button>
          <button type="button" class="ad-restore">${t('Restore original', '恢复原始', '元に戻す')}</button>
        </div>
      </form>
      <div class="ad-line ad-targets">${t('Preview peak', '预览 Perfect 数最多的刻度', 'Perfect 数が最大になる値をプレビュー')}</div>
    </div>
    <div class="ad-box">
      <strong>${t('Whole song with active hold ends', '全曲统计（含有效长押尾）', '全曲の集計（有効な長押し終点を含む）')}</strong>
      <div class="ad-table"><table><thead><tr>
        ${[t('Settings', '设置', '設定'),t('Total', '总计', '合計'), ...grades].map(t=>`<th>${t}</th>`).join('')}
      </tr></thead><tbody>
        ${comparison.map(row=>`<tr>${row.map(v=>`<td>${v}</td>`).join('')}</tr>`).join('')}
      </tbody></table></div>
      <p class="ad-note">${t('Apply to recalculate all tabs with the same inputs. The graph counts heads only. The table includes valid hold ends, so totals can change when a hold fails to start.', '应用试算后，所有页面都会使用同一组按键重新计算。曲线只统计音符头，表格还计入有效的长押尾，因此长押起点失败时总数可能变化。', '試算を適用すると、同じ入力で全タブを再計算します。グラフは始点のみ、表は有効な長押しの終点も含めて集計します。長押しが成立しない場合、合計数が変わることがあります。')}</p>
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
      ? `${sign(d)} (${d>0?'+':''}${(d/10).toFixed(1)} ms) · ${t('Matched','已配对','対応あり')} ${analyze(data,{dial:d}).hits.length} · ${modes[0]} ${curves[0][d+1000]} · Expert ${curves[1][d+1000]}`
      : t('Enter an integer between −1000 and +1000.', '请输入 −1000 至 +1000 之间的整数。', '−1000 から +1000 までの整数を入力してください。');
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
