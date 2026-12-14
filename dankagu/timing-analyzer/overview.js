import { median } from './engine.js';
import { t as tr } from './language.js';

const early = '#8adbc7', late = '#cfadff', miss = '#ff8079', gold = '#ffd479';
const ink = '#f4f1ec', muted = '#b6afbd', grid = '#423d49';
const fixed = n => +n.toFixed(2);
const signed = n => (n > 0 ? '+' : '') + fixed(n);
const seconds = ms => (ms / 1000).toFixed(3) + tr(' s', ' 秒', ' 秒');
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const signColour = d => d === 0 ? ink : d < 0 ? early : late;
const line = (x,y,u,v,c = grid) => `<path d="M${fixed(x)},${fixed(y)}L${fixed(u)},${fixed(v)}" stroke="${c}"/>`;
const text = (x,y,t,c = muted,align = 'end') =>
  `<text x="${fixed(x)}" y="${fixed(y+3.5)}" fill="${c}" text-anchor="${align}">${t}</text>`;
const rect = (x,y,w,h,c) =>
  `<rect x="${fixed(x)}" y="${fixed(y)}" width="${fixed(w)}" height="${fixed(h)}" fill="${c}"/>`;
const dot = (x,y,r,c) => `<circle cx="${fixed(x)}" cy="${fixed(y)}" r="${r}" fill="${c}"/>`;
const triangle = (x,y,c) => `<path d="M${fixed(x)},${y-4}l4,8h-8z" fill="${c}"/>`;
const diamond = (x,y,c) => `<path d="M${fixed(x)},${y-4}l4,4-4,4-4,-4z" fill="${c}"/>`;

// Keep whole-song seconds even when a zoomed interval clips the first/last bar.
// An action counts a distinct onset. A chord retains its identity in a lane view.
function activity(data, report, lane, layer) {
  const changes = new Map(), groups = new Map();
  const shift = report.tap - data.music;
  const add = (t, n = 1) => changes.set(t, (changes.get(t) || 0) + n);
  const count = t => add(Math.floor(t / 1000) * 1000);
  if (layer === 'bpm') {
    return data.tempo.map(([t, v], i) => [i ? t + shift : Math.min(0,shift), v, data.tempo[i+1]?.[0] + shift || Infinity]);
  }
  for (const [key, raw, end] of data.notes) {
    if (layer === 'actions' || layer === 'chords') {
      if (!groups.has(raw)) groups.set(raw, new Set());
      groups.get(raw).add(key);
      continue;
    }
    if (lane && key !== lane) continue;
    const t = raw + shift;
    if (layer === 'holds') {
      if (end > raw) {
        add(t);
        add(t + (end - raw), -1);
      }
    } else {
      count(t);
      if (layer === 'combo' && end != null) count(t + (end - raw));
    }
  }
  for (const [raw, keys] of groups) {
    if ((!lane || keys.has(lane)) && (layer === 'actions' || keys.size > 1)) count(raw + shift);
  }
  const sorted = [...changes].sort(([a],[b]) => a - b);
  let active = 0;
  return sorted.map(([t,n], i) => layer === 'holds'
    ? [t, active += n, sorted[i+1]?.[0] ?? Infinity] : [t, n, t+1000]);
}

// Estimate loss instants separately from the observed, all-lane combo signal.
// Rendering all losses preserves coincident events in a zoomed-in section.
function losses(data, report) {
  const result = [];
  const fullLeft = row => row.target - 100 >= data.start - 1e-8;
  for (const row of report.hits) {
    if (row.delta < -83.34 - 1e-8) result.push([row.press, row]);
    if (row.delta > 83.34 + 1e-8 && fullLeft(row)) result.push([row.target + 83.34, row]);
  }
  for (const row of [...report.misses, ...report.partial]) {
    if (fullLeft(row) && row.target + 83.34 <= data.stop + 1e-8) result.push([row.target + 83.34, row]);
  }
  for (const row of report.tails) {
    if (row.grade === 'Miss' && row.release != null) result.push([row.release, row]);
  }
  return result.sort(([a],[b]) => a-b);
}

function describe(row, t) {
  let detail;
  switch (row.category) {
    case 'empty': detail = tr('Empty press', '空按', '空打ち'); break;
    case 'repeats': detail = tr('Repeat press', '重复按下', '重複入力'); break;
    case 'tails': detail = tr('Hold end · Miss · released at ', '长押尾 · Miss · 松手时刻 ', '長押し終点 · Miss · 離した時刻 ') + seconds(row.release); break;
    case 'partial': detail = tr('Partial window', '判定窗不完整', '判定範囲の一部のみ'); break;
    default: detail = (row.kind === 'LONG' ? tr('Hold start', '长押头', '長押し始点') : tr('Tap', '单押', '単押し')) + ' · ' + row.grade;
  }
  if (row.delta != null) detail += ' · ' + signed(row.delta) + ' ms';
  return `${seconds(t)} · ${row.lane} · ${detail}`;
}

function ticks(start, end, pixels) {
  const span = end-start, target = 68 * span / pixels;
  const base = 10 ** Math.floor(Math.log10(target));
  const step = [1,2,5,10].find(n => n*base >= target) * base;
  const places = clamp(3 - Math.floor(Math.log10(step)), 0, 3);
  const out = [];
  for (let i = Math.ceil(start/step); i <= Math.floor(end/step); i++) {
    out.push([i*step, (i*step/1000).toFixed(places)]);
  }
  return out;
}

const preferences = new WeakMap();
export function overview(element, {data, report, range, lane, selected, onSelect, onRange, onBucket}) {
  const prefs = preferences.get(data) || {layer:'heads', distribution:'2'};
  preferences.set(data, prefs);
  const [lo, hi] = range;
  const visible = t => t >= lo && (t < hi || t === hi && hi === data.stop);
  const accepts = row => !lane || lane === row.lane;
  const inView = row => accepts(row) && visible(row.target);
  const hits = report.hits.filter(inView);
  const abs = hits.map(r => Math.abs(r.delta)).sort((a,b) => a-b);
  const centre = median(hits.map(r => r.delta));
  const bands = [[100,'#2e1c25'],[83.34,'#29232a'],[report.expert ? 33.34 : 50,'#282337'],
                 [report.expert ? 16.67 : 33.34,'#192d2c']];
  const options = [
    ['heads', tr('Heads / s', '音符头 / 秒', '始点数 / 秒')],
    ['actions', tr('Actions / s', '击打组数 / 秒', '打鍵組数 / 秒')],
    ['combo', tr('Heads + ends / s', '头尾总数 / 秒', '始点＋終点 / 秒')],
    ['chords', tr('Chords / s', '同押组数 / 秒', '同時押し / 秒')],
    ['holds', tr('Active holds', '长押占用轨数', '長押し中のレーン数')]
  ];
  if (data.tempo?.length) options.push(['bpm','BPM']);
  const before = hits.filter(r => r.delta < 0).length, after = hits.filter(r => r.delta > 0).length;
  const earlyLabel = tr('Early', '偏早', '早い'), lateLabel = tr('Late', '偏晚', '遅い');
  const share = (label, n) => {
    const count = tr(`${n} of ${hits.length} matched`, `已配对 ${n} / ${hits.length} 次`, `対応した入力 ${n} / ${hits.length} 件`);
    return `${label} · ${count} · ${(n/hits.length*100).toFixed(1)}%`;
  };
  element.innerHTML = `
    <div class="ta-overview">
      <div class="ov-head">
        <strong>${tr('Timing error', '按键偏差', '打鍵のずれ')} <small>ms</small></strong>
        <span class="ov-pair"><span>${earlyLabel}</span><span>${lateLabel}</span></span>
        <select aria-label="${tr('Chart activity', '谱面密度与变速', '譜面密度と BPM')}">${options.map(([key, label]) =>
          `<option value="${key}">${label}</option>`).join('')}</select>
      </div>
      <div class="ov-scatter">
        <svg role="img" aria-label="${tr('Timing error over song time. Early presses are below zero. Late presses are above. Extra presses, misses, estimated losses and sampled combo drops are shown underneath.',
          '按键偏差随歌曲时间的变化。负值表示偏早，正值表示偏晚。下方显示额外按键、Miss、推算的断连和采样到的连击数下降。',
          '曲の進行に伴う打鍵のずれ。負の値は早い入力、正の値は遅い入力です。下部には余分な入力、Miss、推定したコンボ切れ、観測したコンボの低下を表示します。')}"></svg>
        <div class="ov-cursor" hidden></div><div class="ov-zoom" hidden></div>
      </div>
      <div class="ov-hint"></div>
      <div class="ov-head">
        <strong>${tr('Distribution', '偏差分布', 'ずれの分布')} <small>ms</small></strong>
        <span class="ov-pair"><span>${earlyLabel} ${before}</span><span>${lateLabel} ${after}</span></span>
        <select aria-label="${tr('Distribution mode and bin width', '分布类型和组距', '分布の種類と階級幅')}">
          ${[1,2,5,10].map(w => `<option value="${w}">${w} ${tr('ms bins', 'ms 一组', 'ms 刻み')}</option>`).join('')}
          <option value="ecdf">${tr('ECDF', '累计分布（ECDF）', '累積分布（ECDF）')}</option>
        </select>
      </div>
      <div class="ov-hist">
        <svg role="img"></svg>
        <div class="ov-bars"></div>
      </div>
      <div class="ov-readout"></div>
    </div>`;
  const root = element.querySelector('.ta-overview');
  const get = sel => root.querySelector(sel);
  const scatter = get('.ov-scatter'), plot = get('.ov-scatter svg'), hint = get('.ov-hint');
  const cursor = get('.ov-cursor'), zoom = get('.ov-zoom');
  const hist = get('.ov-hist'), chart = get('.ov-hist svg'), bars = get('.ov-bars'), info = get('.ov-readout');
  const [layer, mode] = root.querySelectorAll('select');
  layer.value = prefs.layer;
  mode.value = prefs.distribution;
  const left = 55, top = 12, bottom = 168, base = 208, last = 272;
  let width, right, px, points, levels, drag = null, buckets, readout, cumulative;
  const x = t => left + (t-lo)*px;
  const time = u => u <= left ? lo : u >= right ? hi : lo + (u-left)/px;
  const y = d => top + (100-d)/200 * (bottom-top);
  function drawScatter() {
    let html = '';
    points = [];
    const add = (t, v, row, label, mark) => {
      points.push({x:x(t), y:v, row, t, label});
      html += mark;
    };
    for (const [bound, colour] of bands) html += rect(left,y(bound),right-left,y(-bound)-y(bound),colour);
    for (const [t, label] of ticks(lo,hi,right-left)) {
      html += line(x(t),top,x(t),last) + text(x(t),last+15,label,muted,'middle');
    }
    html += text(left-9,last+15,tr('Time s', '时间 s', '時間 s'));
    const bound = bands[3][0];
    for (const d of [-100,-bound,0,bound,100]) {
      html += line(left,y(d),right,y(d),d ? grid : '#918797') + text(left-9,y(d),signed(d),signColour(d));
    }
    levels = activity(data,report,lane,layer.value).filter(([a,,b]) => b>lo && a<hi);
    const peak = Math.max(0,...levels.map(([,n]) => n));
    html += line(left,base,right,base) + text(left-9,bottom+14,fixed(peak));
    for (const [a,n,b] of levels) {
      const start = x(Math.max(a,lo)), size = x(Math.min(b,hi)) - start;
      const height = peak ? 30*n/peak : 0;
      if (['bpm','holds'].includes(layer.value)) {
        html += rect(start,base-height,size,height,'#293044') + line(start,base-height,start+size,base-height,'#9cb9f4');
      } else html += rect(start,base-height,Math.max(0,size-(size>3?1:0)),height,'#829aca');
    }
    for (const [v,name,c] of [[220,'Miss',miss],[236,tr('Extra','多按','余分'),'#eba5ce'],
      [252,tr('Loss','推算','推定'),gold],[268,tr('Drop','采样','観測'),'#9cb9f4']]) {
      html += text(left-9,v,name,c) + line(left,v,right,v);
    }
    for (const row of hits) {
      add(row.target,y(row.delta),row,describe(row,row.target),
          dot(x(row.target),y(row.delta),width < 480 && hits.length > 300 ? 1.65 : 2.25,signColour(row.delta)));
    }
    for (const row of [...report.misses,...report.tails]) {
      if (row.grade === 'Miss' && inView(row))
        add(row.target,220,row,describe(row,row.target),rect(x(row.target)-1.5,215,3,10,miss));
    }
    for (const row of [...report.empty,...report.repeats]) {
      const t = row.position;
      if (accepts(row) && visible(t)) add(t,236,row,describe(row,t),
        row.category === 'empty' ? dot(x(t),236,2.3,'#eba5ce') : diamond(x(t),236,ink));
    }
    for (const [t,row] of losses(data,report)) {
      if (accepts(row) && visible(t)) add(t,252,row,tr('Estimated loss', '推算断连', '推定コンボ切れ')+' · '+describe(row,t),triangle(x(t),252,gold));
    }
    for (const t of data.breaks || []) {
      if (visible(t)) add(t,268,null,seconds(t)+' · '+tr('Sampled drop across all lanes · Select to zoom',
        '全轨采样到连击数下降 · 选择以放大', '全レーンのコンボ低下を観測 · 選択して拡大'),diamond(x(t),268,'#9cb9f4'));
    }
    plot.innerHTML = html;
    focus(selected);
  }

  function focus(entry) {
    selected = entry;
    const p = entry && points?.find(point => point.row === entry);
    if (p) {
      plot.querySelector('.ov-pin')?.remove();
      plot.insertAdjacentHTML('beforeend',`<g class="ov-pin"><path d="M${p.x},${top}V${last}" stroke="#fff9" stroke-dasharray="3 4"/>
        <circle cx="${p.x}" cy="${p.y}" r="5.6" stroke="${ink}" stroke-width="1.6" fill="none"/></g>`);
    } else plot.querySelector('.ov-pin')?.remove();
    clearHover();
  }
  function clearHover() {
    cursor.hidden = zoom.hidden = true;
    hint.textContent = tr('Select a point to inspect it. Drag to zoom. Loss is estimated. Drop is sampled across all lanes.',
      '选择散点查看详情，拖选时段放大。推算表示根据按键估计的断连，采样表示全轨连击数下降。',
      '点を選ぶと詳細を表示し、ドラッグすると拡大します。推定は入力から求めたコンボ切れ、観測は全レーンのコンボ低下です。');
  }
  function position(e) {
    const box = scatter.getBoundingClientRect();
    const u = clamp(e.clientX-box.left,left,right), v = e.clientY-box.top;
    let near = null, best = e.pointerType === 'touch' ? 14*14 : 9*9;
    for (const point of points) {
      const d = (point.x-u)**2 + (point.y-v)**2;
      if (d < best) { best = d; near = point; }
    }
    return {u,near};
  }
  scatter.onpointerdown = e => {
    if (!e.isPrimary || e.button || !points || e.clientX - scatter.getBoundingClientRect().left < left-5) return;
    drag = position(e).u;
    scatter.setPointerCapture(e.pointerId);
  };
  scatter.onpointermove = e => {
    if (!e.isPrimary || !points) return;
    const {u,near} = position(e);
    if (drag != null) {
      const a = Math.min(drag,u), b = Math.max(drag,u);
      cursor.hidden = true;
      zoom.hidden = false;
      zoom.style.left = a+'px';
      zoom.style.width = (b-a)+'px';
      hint.textContent = seconds(time(a))+' – '+seconds(time(b));
    } else {
      const t = time(u);
      const value = levels.find(([a,,b]) => t>=a && t<b)?.[1] ?? 0;
      cursor.hidden = false;
      cursor.style.left = (near?.x ?? u)+'px';
      cursor.style.setProperty('--ov-y',(near?.y ?? 0)+'px');
      cursor.classList.toggle('ov-near',!!near);
      hint.textContent = near?.label ?? `${seconds(t)} · ${layer.selectedOptions[0].text}  ${fixed(value)}`;
    }
  };
  scatter.onpointerup = e => {
    if (!e.isPrimary || drag == null) return;
    const {u, near} = position(e), start = drag;
    drag = null;
    clearHover();
    if (Math.abs(u-start) >= 6) {
      const a = time(Math.min(start,u)), b = time(Math.max(start,u));
      if (b-a >= 1) onRange([a,b]);
    } else if (near?.row) {
      focus(near.row);
      hint.textContent = near.label;
      onSelect(near.row);
    } else if (near) {
      onRange([Math.max(lo,near.t-2000),Math.min(hi,near.t+2000)]);
    }
  };
  scatter.onpointerleave = () => { if (drag == null) clearHover(); };
  scatter.onpointercancel = () => { drag = null; clearHover(); };
  layer.onchange = () => { prefs.layer = layer.value; drawScatter(); };

  function drawDistribution() {
    const w = right-left, h = 96, y0 = 10, floor = y0+h;
    cumulative = mode.value === 'ecdf';
    const step = +mode.value;
    const u = d => left + w * (cumulative ? d/100 : (d+100)/200);
    let html = '';
    bars.innerHTML = '';
    chart.setAttribute('aria-label',cumulative
      ? tr('Share of hits by absolute timing error', '按绝对偏差统计的已配对按键累计占比', 'ずれの絶対値ごとに集計した入力の累積割合')
      : tr('Matched presses by signed error in milliseconds', '按偏差毫秒数统计的已配对按键次数，负值偏早，正值偏晚', '対応した入力のずれごとの件数。単位はミリ秒、負の値は早く、正の値は遅い入力です'));
    if (!hits.length) {
      info.textContent = '';
      chart.innerHTML = text(width/2,floor/2,tr('No matched presses in this range.', '此时段内没有配对的按键。', 'この区間に対応する入力はありません。'),muted,'middle');
      return;
    }
    if (!cumulative) {
      buckets = Array.from({length:200/step},()=>[]);
      for (const row of hits) buckets[clamp(Math.floor(row.delta/step)+100/step,0,buckets.length-1)].push(row);
    }
    const peak = cumulative ? 100 : Math.max(...buckets.map(b=>b.length));
    const tick = Math.ceil(peak/4), max = Math.ceil(peak/tick)*tick;
    const v = n => floor - n/max*h;
    for (const [bound,c] of bands) {
      const a = cumulative ? left : u(-bound);
      html += rect(a,y0,u(bound)-a,h,c);
    }
    for (let n=0; n<=max; n+=tick) html += text(left-9,v(n),n+(cumulative?'%':'')) + line(left,v(n),right,v(n));
    const spacing = cumulative ? (width<420 ? 50 : 20) : (width<540 ? 50 : 20);
    for (let n = cumulative?0:-100; n<=100; n+=spacing) {
      html += text(u(n),floor+16,signed(n),muted,'middle');
    }
    if (cumulative) {
      let path = `M${left},${floor}`;
      abs.forEach((d,i) => { path += `H${fixed(u(d))}V${fixed(v((i+1)*100/abs.length))}`; });
      html += `<path d="${path}H${right}" fill="none" stroke="${early}" stroke-width="2"/>`;
      readout = tr('ECDF shows the share of matched presses within each absolute error. Select a threshold to see those presses.',
        '累计分布显示绝对偏差不超过各个阈值的按键占全部已配对按键的比例。选择阈值可查看这些按键。',
        '累積分布は、対応した入力のうち、ずれの絶対値が指定値以下の割合を示します。値を選ぶと該当する入力を確認できます。');
    } else {
      const n = buckets.length;
      const dx = w/n, gap = Math.min(1.4,dx*.15);
      buckets.forEach((rows,i) => {
        if (!rows.length) return;
        const a = i*step-100, b = a+step;
        const label = `[${a}, ${b}${b===100?']':')'} ms`;
        const value = share(label, rows.length);
        const column = document.createElement('button');
        column.type = 'button';
        column.style.left = (left + i*dx)+'px';
        column.style.width = dx+'px';
        column.setAttribute('aria-label',value);
        column.onpointerenter = column.onfocus = () => { info.textContent = value; };
        column.onpointerleave = column.onblur = () => { info.textContent = readout; };
        column.onclick = () => onBucket(rows,label);
        bars.append(column);
        const count = rows.length;
        html += rect(left+i*dx+gap/2,v(count),dx-gap,Math.max(1,floor-v(count)),a<0 ? early : late);
      });
      html += line(u(0),y0,u(0),floor,ink);
      html += `<path d="M${u(centre)},${y0}V${floor}" stroke="${gold}" stroke-width="1.5" stroke-dasharray="3 3"/>`;
      html += triangle(u(centre),6,gold);
      const value = signed(centre) + ' ms';
      readout = tr(`Median ${value} (gold). Select a bar to inspect the matching presses.`,
        `金线标记中位数 ${value}。选择柱子查看对应按键。`, `金色の線は中央値 ${value} を示します。棒を選ぶと該当する入力を確認できます。`);
    }
    chart.innerHTML = html;
    info.textContent = readout;
  }
  function threshold(e,open) {
    if (!cumulative || !hits.length) return;
    const delta = Math.round(clamp((e.clientX-hist.getBoundingClientRect().left-left)/(right-left),0,1)*1000)/10;
    const rows = hits.filter(r => Math.abs(r.delta) <= delta + 1e-8);
    const label = tr(`Within ±${delta} ms`, `±${delta} ms 以内`, `±${delta} ms 以内`);
    info.textContent = share(label, rows.length);
    if (open && rows.length) onBucket(rows,label);
  }
  hist.onpointermove = e => threshold(e,false);
  hist.onpointerleave = () => { if (cumulative && hits.length) info.textContent = readout; };
  hist.onclick = e => threshold(e,true);
  mode.onchange = () => { prefs.distribution = mode.value; drawDistribution(); };

  const resize = () => {
    const nextWidth = Math.floor(scatter.getBoundingClientRect().width);
    if (nextWidth < 100 || width === nextWidth || hi<=lo) return;
    width = nextWidth;
    right = width - 21;
    px = (right-left)/(hi-lo);
    drawScatter();
    drawDistribution();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(scatter);
  resize();
  const cleanup = () => { observer.disconnect(); root.remove(); };
  cleanup.focus = focus;
  return cleanup;
}
