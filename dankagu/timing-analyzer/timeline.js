import { LANES } from './engine.js';
import { t as tr } from './language.js';

const chartInk = '#cfadff', inputInk = '#8adbc7', missInk = '#ff8079';
const grades = ['Perfect', 'Brilliant', 'Great', 'Bad'];
const bands = ['#30584e', '#4e4069', '#62512b', '#603840'];
const header = 30;
const expiry = 100.01000016927719; // Base MISS expiry in timing_match.py.

function chartLayers(data, report) {
  const heads = [...report.hits, ...report.misses, ...report.partial];
  const byNote = new Map(heads.map(e => [e.note, e]));
  const tails = new Map(report.tails.map(e => [e.note, e]));
  const notes = data.notes.map(([lane, start, end], i) => {
    const entry = byNote.get(i);
    const time = entry?.target ?? start + report.tap - data.music;
    return {lane, time, start, end, entry, tail: tails.get(i)};
  }).sort((a, b) => a.time - b.time);

  // As in the desktop viewer, the first pending head owns any overlapping
  // window until expiry. This layer is a static guide, independent of hits.
  const previous = new Map(), chords = new Map();
  for (const note of notes) {
    const {time, lane} = note, last = previous.get(lane);
    note.windowStart = last === time ? time + 100 : Math.max(time - 100, (last ?? -Infinity) + expiry);
    previous.set(lane, time);
    if (!chords.has(time)) chords.set(time, []);
    chords.get(time).push(LANES.indexOf(lane));
  }
  return {notes, chords, heads};
}

function inputLayer(data, report, threshold) {
  const presses = [...report.hits, ...report.empty, ...report.repeats];
  const byEvent = new Map(presses.map(e => [e.event, e]));
  const tails = new Map(report.tails.map(e => [e.note, e]));
  const open = new Map(), inputs = [];
  data.events.forEach(([lane, down, time, arrival], i) => {
    const held = open.get(lane);
    open.delete(lane);
    if (down) {
      const entry = byEvent.get(i);
      if (!entry || time == null) return;
      const tail = entry.category === 'hits' ? tails.get(entry.note) : null;
      const press = {lane, time, arrival, entry, tail, end: data.stop, open: true};
      inputs.push(press);
      open.set(lane, press);
    } else if (held && time != null && time >= held.time && time <= data.stop) {
      const duration = arrival != null && held.arrival != null ? arrival - held.arrival : time - held.time;
      const long = held.entry.category === 'hits' && held.entry.kind === 'LONG';
      held.end = !long && duration >= 0 && duration <= threshold ? null : time;
      held.open = false;
    }
  });
  return inputs;
}

export function createTimeline(container, data, report, onSelect) {
  const previousEvent = tr('Previous event', '上一个事件', '前のイベント');
  const nextEvent = tr('Next event', '下一个事件', '次のイベント');
  const previousBreak = tr('Previous recorded break', '上一处断连记录', '前のコンボ切れ');
  const followingBreak = tr('Next recorded break', '下一处断连记录', '次のコンボ切れ');
  container.classList.add('timeline');
  container.innerHTML = `
    <div class="tl-layers">
      <label><input type="checkbox" name="chart" checked>${tr('Chart', '谱面', '譜面')}</label>
      <label><input type="checkbox" name="input" checked>${tr('Input', '按键', '入力')}</label>
      <label><input type="checkbox" name="windows">${tr('Windows', '判定窗', '判定範囲')}</label>
      <label><input type="checkbox" name="chords">${tr('Chords', '同押线', '同時押し')}</label>
    </div>
    <div class="tl-grades" hidden>
      ${grades.map((g, i) => `<span style="--band:${bands[i]}">${g}</span>`).join('')}
    </div>
    <div class="tl-scroll" role="region" aria-label="${tr('Play timeline. Scroll up for later notes.', '演奏时间轴。向上滚动查看后续音符。', 'プレイのタイムライン。上にスクロールすると先のノーツを表示します。')}" tabindex="0">
      <canvas role="img" aria-label="${tr('Six lanes, with time increasing upwards in seconds. Use the previous and next event buttons to inspect each note.',
        '六轨时间轴，时间从下往上递增，单位为秒。用上一个事件和下一个事件按钮逐个查看音符。',
        '6 レーンの譜面です。時間は下から上に進み、単位は秒です。前後のイベントに移動するボタンで各ノーツを確認できます。')}"></canvas>
      <div class="tl-spacer"></div>
    </div>
    <div class="tl-nav">
      <button type="button" aria-label="${previousEvent}" title="${previousEvent}">‹</button>
      <div role="status"><strong></strong><span></span></div>
      <button type="button" aria-label="${nextEvent}" title="${nextEvent}">›</button>
    </div>
    <label class="tl-zoom">${tr('Zoom', '缩放', '表示倍率')} <input type="range" min="200" max="5000" value="200" step="10"><span></span></label>
    <details>
      <summary>${tr('Jump to time &amp; tap display', '时间跳转与短按显示', '時刻の指定と短押しの表示')}</summary>
      <form>
        <label>${tr('Jump to', '跳至', '移動先')} <input type="number" name="jump" step="any" required> ${tr('s', '秒', '秒')}</label>
        <button type="submit">${tr('Go', '跳转', '移動')}</button>
      </form>
      <div class="tl-breaks" ${data.breaks?.length ? '' : 'hidden'}>
        <span>${tr('Recorded combo breaks', '断连记录', 'コンボ切れの記録')}</span>
        <button type="button" title="${previousBreak}" aria-label="${previousBreak}">‹</button>
        <button type="button" title="${followingBreak}" aria-label="${followingBreak}">›</button>
      </div>
      <label>${tr('Show taps up to', '按键时长不超过', '押下時間が')} <input type="number" name="threshold" value="160" min="0" max="1000" step="any"> ${tr('ms as marks', 'ms 时只标记按下时刻', 'ms 以下なら押した時刻だけを表示')}</label>
      <p>${tr('Matched holds always show their duration. The chart outline marks the adjusted head. Hold bodies follow the original chart.',
        '与长押配对的按键始终显示完整时长。空心框标记应用偏移后的音符起点，长押主体仍按原谱显示。',
        '長押しに対応する入力は常に押していた区間を表示します。枠は補正後の始点を示し、長押しの本体は元の譜面どおりに表示します。')}</p>
    </details>`;

  const get = selector => container.querySelector(selector);
  const field = name => get(`[name="${name}"]`);
  const scroller = get('.tl-scroll'), canvas = get('canvas'), ctx = canvas.getContext('2d');
  const zoom = get('.tl-zoom input'), jump = field('jump'), threshold = field('threshold');
  const chart = field('chart'), input = field('input'), windows = field('windows'), chords = field('chords');
  const [prev, next] = container.querySelectorAll('.tl-nav button');
  const [prevBreak, nextBreak] = container.querySelectorAll('.tl-breaks button');
  const breaks = data.breaks ?? [];
  let layers, inputs, events, selected = null, boxes = [];
  let width, height, start, end, centre, anchor;
  const scale = () => zoom.valueAsNumber / 1000;
  const span = () => (height - header) / scale();
  function bottom() {
    // Browsers quantize scrollTop to physical pixels. Retain the requested
    // centre between slider steps so small errors never accumulate as we zoom.
    if (anchor && scroller.scrollTop === anchor.top) return anchor.time;
    anchor = null;
    return start + (scroller.scrollHeight - height - scroller.scrollTop) / scale();
  }

  function seek(ms) {
    centre = ms;
    if (!height) return;
    const time = Math.max(start, Math.min(end - span(), ms - span() / 2));
    scroller.scrollTop = scroller.scrollHeight - height - (time - start) * scale();
    anchor = {top: scroller.scrollTop, time};
    draw();
  }

  // Only the empty spacer grows with zoom. The sticky drawing surface is
  // always one viewport, even at 5000 px/s on a full-length chart.
  function resize() {
    width = scroller.clientWidth;
    height = scroller.clientHeight;
    if (!width || !height) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    get('.tl-spacer').style.height = Math.max(0, (end - start - span()) * scale()) + 'px';
    get('.tl-zoom span').textContent = zoom.value + ' px/s';
    seek(centre ?? start + span() / 2);
  }

  function neighbour(direction) {
    const i = events.indexOf(selected);
    if (i >= 0 && Math.abs(selected.position - centre) <= span() / 2) return events[i + direction];
    return direction > 0 ? events.find(e => e.position >= centre) : events.findLast(e => e.position <= centre);
  }

  function draw() {
    if (!width || !height) return;
    const lo = bottom(), hi = lo + span();
    centre = (lo + hi) / 2;
    if (document.activeElement !== jump) jump.value = (centre / 1000).toFixed(3);
    prev.disabled = !neighbour(-1);
    next.disabled = !neighbour(1);
    prevBreak.disabled = !breaks.length || centre <= breaks[0] + .01;
    nextBreak.disabled = !breaks.length || centre >= breaks.at(-1) - .01;
    const left = 51, unit = (width - left) / 6;
    const x = lane => left + (LANES.indexOf(lane) + .5) * unit;
    const y = t => height - (t - lo) * scale();
    const line = (x1, y1, x2, y2, colour, weight = 1, dash = []) => {
      ctx.strokeStyle = colour;
      ctx.lineWidth = weight;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };
    boxes = [];
    ctx.fillStyle = '#121116';
    ctx.fillRect(0, 0, width, height);
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.font = 'bold 13px monospace';
    for (const lane of LANES) {
      const mid = x(lane), cool = 'DK'.includes(lane);
      ctx.fillStyle = cool ? '#201c29' : '#17161c';
      ctx.fillRect(mid - unit / 2, header, unit, height);
      line(mid - unit / 2, header, mid - unit / 2, height, '#39343e');
      ctx.fillStyle = cool ? chartInk : '#f4f1ec';
      ctx.fillText(lane, mid, header / 2);
    }
    ctx.font = '11px monospace';
    ctx.fillStyle = '#b6afbd';
    ctx.fillText(tr('↑ s', '↑ 秒', '↑ 秒'), left / 2, header / 2);
    line(0, header, width, header, '#39343e');
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, header, width, height - header);
    ctx.clip();
    const tick = [10, 20, 50, 100, 200, 250, 500].find(ms => ms * scale() >= 45);
    ctx.textAlign = 'right';
    for (let time = Math.ceil(lo / tick) * tick; time <= hi; time += tick) {
      line(left, y(time), width, y(time), '#39343e');
      if (y(time) > header + 6 && y(time) < height - 6)
        ctx.fillText((time / 1000).toFixed(2), left - 5, y(time));
    }
    if (windows.checked) {
      const limits = report.expert ? [16.67, 33.34, 83.34, 100] : [33.34, 50, 83.34, 100];
      for (const {lane, time, windowStart} of layers.notes) {
        if (time < lo - 100 || time > hi + 100) continue;
        for (let j = limits.length - 1; j >= 0; j--) {
          const from = Math.max(time - limits[j], windowStart), to = time + limits[j];
          if (to <= from) continue;
          ctx.fillStyle = bands[j];
          ctx.fillRect(x(lane) - unit / 2 + 2, y(to), unit - 4, (to - from) * scale());
        }
      }
    }
    line(left + 3 * unit, header, left + 3 * unit, height, '#82788c', 2);
    if (chart.checked && chords.checked) {
      for (const [t, cols] of layers.chords) {
        if (cols.length < 2 || t < lo || t > hi) continue;
        line(left + (Math.min(...cols) + .5) * unit, y(t), left + (Math.max(...cols) + .5) * unit, y(t), '#a98ad6', 1.5);
      }
    }
    for (const t of breaks) {
      if (t >= lo && t <= hi) line(left, y(t), width, y(t), missInk, 1.5, [4, 4]);
    }
    function glyph(item, isChart) {
      const {time, lane, end, entry, tail} = item;
      const body = isChart ? item.start : time;
      if (Math.min(time, body) > hi + 10 || Math.max(time, end ?? time) < lo - 10) return;
      const cx = x(lane), r = unit * (isChart ? .32 : .19);
      const colour = isChart ? chartInk : inputInk;
      const hitbox = (row, a, b, pad) => {
        if (row) boxes.push({row, cx, top: Math.min(a, b) - pad, bottom: Math.max(a, b) + pad});
      };
      if (end != null) {
        if (isChart) {
          line(cx, y(body), cx, y(end), chartInk, 11);
          line(cx, y(body), cx, y(end), '#513c6a', 8);
        } else {
          line(cx, y(body), cx, y(end), colour, 4, item.open ? [4, 3] : []);
        }
        hitbox(entry, y(body), y(end), 0);
        if (!item.open) {
          line(cx - r, y(end), cx + r, y(end), tail?.grade === 'Miss' ? missInk : colour, 2);
          hitbox(tail || entry, y(end), y(end), 7);
        }
      }
      ctx.setLineDash([]);
      if (isChart) {
        ctx.fillStyle = '#121116';
        ctx.fillRect(cx - r, y(time) - 4, r * 2, 8);
        ctx.strokeStyle = entry?.grade === 'Miss' ? missInk : colour;
        ctx.lineWidth = 2;
        ctx.strokeRect(cx - r, y(time) - 4, r * 2, 8);
      } else {
        ctx.fillStyle = colour;
        ctx.fillRect(cx - r, y(time) - 2.5, r * 2, 5);
      }
      hitbox(entry, y(time), y(time), 8);
    }
    if (chart.checked) for (const item of layers.notes) glyph(item, true);
    if (input.checked) for (const item of inputs) glyph(item, false);
    if (selected) {
      ctx.setLineDash([4, 2]);
      ctx.strokeStyle = '#ffe4a7';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(x(selected.lane) - unit / 2 + 2, y(selected.position) - 9, unit - 4, 18);
    }
    ctx.restore();
  }

  function describe() {
    const e = selected;
    const first = get('.tl-nav strong'), second = get('.tl-nav span');
    if (!e) {
      first.textContent = tr('Select a note', '选择一个音符', 'ノーツを選択');
      second.textContent = tr('Scroll up for later notes', '向上滚动查看后续音符', '上にスクロールして先のノーツを表示');
      return;
    }
    const name = {
      empty: tr('Empty press', '空按', '空打ち'),
      repeats: tr('Repeat', '重复按下', '重複入力'),
      tails: tr('Release', '长押尾', '長押し終点'),
      partial: tr('Partial', '判定窗不完整', '判定範囲の一部のみ')
    }[e.category] || (e.kind === 'LONG' ? tr('Hold start', '长押头', '長押し始点') : tr('Tap', '单押', '単押し'));
    first.textContent = [e.lane, name, e.grade].filter(Boolean).join(' · ');
    const error = e.category === 'tails' && e.release != null ? e.release - e.target : e.delta;
    const delta = error == null ? '' : ` · ${error > 0 ? '+' : ''}${error.toFixed(1)} ms`;
    second.textContent = `${(e.position / 1000).toFixed(3)} ${tr('s', '秒', '秒')}${delta}`;
  }

  function focus(entry) {
    selected = Number.isFinite(entry?.position) ? entry : null;
    describe();
    if (!selected) return draw();
    if (selected.target != null) chart.checked = true;
    if (selected.press != null || selected.category === 'tails') input.checked = true;
    chords.disabled = !chart.checked;
    seek(selected.position);
  }

  function update(nextReport) {
    report = nextReport;
    layers = chartLayers(data, report);
    inputs = inputLayer(data, report, threshold.valueAsNumber);
    events = [...layers.heads, ...report.tails, ...report.empty, ...report.repeats]
      .filter(e => Number.isFinite(e.position)).sort((a, b) => a.position - b.position);
    start = Math.min(0, data.start, layers.notes[0]?.time ?? 0) - 50;
    end = Math.max(data.stop, ...layers.notes.map(n => Math.max(n.time, n.end ?? n.time))) + 250;
    if (selected) {
      const old = selected;
      selected = events.find(e => old.category === 'tails'
        ? e.category === 'tails' && e.note === old.note
        : old.event != null ? e.event === old.event : e.note === old.note && e.category !== 'tails');
    }
    describe();
    resize();
  }

  scroller.addEventListener('scroll', draw);
  canvas.addEventListener('click', event => {
    const rect = canvas.getBoundingClientRect();
    const px = event.clientX - rect.left, py = event.clientY - rect.top;
    if (py < header) return;
    const box = boxes.findLast(b => Math.abs(px - b.cx) < (width - 51) / 12 && py >= b.top && py <= b.bottom);
    if (box) {
      selected = box.row;
      describe();
      draw();
      onSelect?.(selected);
    }
  });
  function step(direction) {
    const row = neighbour(direction);
    if (row) {
      focus(row);
      onSelect?.(row);
    }
  }
  prev.addEventListener('click', () => step(-1));
  next.addEventListener('click', () => step(1));
  prevBreak.addEventListener('click', () => seek(breaks.findLast(t => t < centre - .01)));
  nextBreak.addEventListener('click', () => seek(breaks.find(t => t > centre + .01)));
  get('.tl-layers').addEventListener('change', e => {
    if (!chart.checked && !input.checked) (e.target === chart ? input : chart).checked = true;
    chords.disabled = !chart.checked;
    get('.tl-grades').hidden = !windows.checked;
    draw();
  });
  zoom.addEventListener('input', resize);
  threshold.addEventListener('change', () => {
    if (!threshold.value || !threshold.checkValidity()) threshold.value = '160';
    inputs = inputLayer(data, report, threshold.valueAsNumber);
    draw();
  });
  get('form').addEventListener('submit', e => {
    e.preventDefault();
    seek(jump.valueAsNumber * 1000);
  });
  update(report);
  new ResizeObserver(resize).observe(scroller);
  return {update, focus, resize};
}
