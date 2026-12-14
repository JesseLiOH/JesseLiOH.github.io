import { LANES } from './engine.js';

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
  container.classList.add('timeline');
  container.innerHTML = `
    <div class="tl-layers">
      <label><input type="checkbox" name="chart" checked>Chart</label>
      <label><input type="checkbox" name="input" checked>Input</label>
      <label><input type="checkbox" name="windows">Windows</label>
      <label><input type="checkbox" name="chords">Chords</label>
    </div>
    <div class="tl-grades" hidden>
      ${grades.map((g, i) => `<span style="--band:${bands[i]}">${g}</span>`).join('')}
    </div>
    <div class="tl-scroll" role="region" aria-label="Play timeline. Scroll up for later notes." tabindex="0">
      <canvas role="img" aria-label="Six lanes, with time increasing upwards in seconds. Use the previous and next event buttons to inspect each note."></canvas>
      <div class="tl-spacer"></div>
    </div>
    <div class="tl-nav">
      <button type="button" aria-label="Previous event" title="Previous event">‹</button>
      <div role="status"><strong></strong><span></span></div>
      <button type="button" aria-label="Next event" title="Next event">›</button>
    </div>
    <label class="tl-zoom">Zoom <input type="range" min="200" max="5000" value="200" step="10"><span></span></label>
    <details>
      <summary>Jump to time &amp; tap display</summary>
      <form>
        <label>Jump to <input type="number" name="jump" step="any" required> s</label>
        <button type="submit">Go</button>
      </form>
      <div class="tl-breaks" ${data.breaks?.length ? '' : 'hidden'}>
        <span>Recorded combo breaks</span>
        <button type="button" title="Previous recorded break" aria-label="Previous recorded break">‹</button>
        <button type="button" title="Next recorded break" aria-label="Next recorded break">›</button>
      </div>
      <label>Show taps up to <input type="number" name="threshold" value="160" min="0" max="1000" step="any"> ms as marks</label>
      <p>Matched holds always show their duration. The chart outline marks the adjusted head. Hold bodies follow the original chart.</p>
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
    ctx.fillText('↑ s', left / 2, header / 2);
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
      first.textContent = 'Select a note';
      second.textContent = 'Scroll up for later notes';
      return;
    }
    const name = {empty: 'Empty press', repeats: 'Repeat', tails: 'Release', partial: 'Partial'}[e.category]
      || (e.kind === 'LONG' ? 'Hold start' : 'Tap');
    first.textContent = [e.lane, name, e.grade].filter(Boolean).join(' · ');
    const error = e.category === 'tails' && e.release != null ? e.release - e.target : e.delta;
    const delta = error == null ? '' : ` · ${error > 0 ? '+' : ''}${error.toFixed(1)} ms`;
    second.textContent = `${(e.position / 1000).toFixed(3)} s${delta}`;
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
