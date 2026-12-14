/**
 * Offline replay of the curated Timing Analyzer sample. All times are in ms
 * except the game's tap dial (tenths of a millisecond). The sample contains
 * only chart tuples [lane, start, end] and lane edges [lane, down, game, host]
 * plus public display data. Host timestamps are relative, used only for spreads.
 */
export const LANES = 'SDFJKL';
const EPS = 1e-8;
const BAD = 100;
const GREAT = 83.34;
// KeyDown acceptance ends before auto-expiry. Keep the native float32 gap.
const EXPIRY = 100.01000016927719;
const categories = ['hits', 'misses', 'tails', 'empty', 'repeats', 'partial', 'excluded'];

export function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const i = sorted.length >> 1;
  return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2;
}

function gradeOf(error, expert) {
  if (typeof expert !== 'boolean') return null;
  if (error <= (expert ? 16.67 : 33.34) + EPS) return 'Perfect';
  if (error <= (expert ? 33.34 : 50) + EPS) return 'Brilliant';
  return error <= GREAT + EPS ? 'Great' : 'Bad';
}

function entry(category, lane, fields) {
  const row = {
    category, lane, event: null, press: null, note: null, target: null, kind: null,
    grade: null, release: null, blocked: null, delta: null, ...fields,
  };
  row.position = category === 'tails' && row.grade === 'Miss'
    ? row.release : row.press ?? row.target;
  return row;
}

function prepare(data) {
  const {notes, events, start, stop} = data;
  const lanes = new Map([...LANES].map(lane => [lane, {lane, heads: [], downs: []}]));
  const excluded = [];
  notes.forEach(([lane, raw, end], note) => {
    lanes.get(lane).heads.push({note, raw, duration: end === null ? null : end - raw,
                                kind: end === null ? 'TAP' : 'LONG'});
  });

  // Pair a down with its immediately following same-lane edge in recording
  // order. Sorting before this step would bridge ambiguous or broken holds.
  const next = new Map();
  const following = [];
  for (let i = events.length - 1; i >= 0; i--) {
    const lane = events[i][0];
    following[i] = next.get(lane);
    next.set(lane, i);
  }
  events.forEach(([lane, down, press], event) => {
    if (!down) return;
    if (press === null || press < start - EPS || press > stop + EPS) {
      excluded.push(entry('excluded', lane, {event}));
      return;
    }
    const i = following[event];
    const edge = events[i];
    const valid = edge && !edge[1] && edge[2] !== null &&
      edge[2] >= press - EPS && edge[2] <= stop + EPS;
    lanes.get(lane).downs.push({
      event, press, last: !edge, release: valid ? edge[2] : null, up: valid ? i : null,
    });
  });
  for (const {heads, downs} of lanes.values()) {
    heads.sort((a, b) => a.raw - b.raw);
    downs.sort((a, b) => a.press - b.press);
  }
  return {lanes: [...lanes.values()], excluded, following, start, stop, music: data.music};
}

// Both the detailed report and the full dial sweep use this queue. The sweep
// skips allocating report rows and only counts Perfect heads, never hold ends.
function route(prepared, tap, expert, report) {
  const {lanes, start, stop, music} = prepared;
  const perfectWindow = expert === true ? 16.67 : expert === false ? 33.34 : 0;
  let perfectCount = 0;
  for (const {lane, heads, downs} of lanes) {
    let cursor = 0;
    let consumed = null, consumedAt = 0, consumedUntil = 0;
    let blockStart = -Infinity, blockEnd = -Infinity, failed = null;
    const target = h => h.raw + tap - music;
    while (cursor < heads.length && target(heads[cursor]) + EXPIRY < start) cursor++;

    function unpaired(h, t) {
      const full = t - BAD >= start - EPS && t + BAD <= stop + EPS;
      if (full && h.duration !== null && t + h.duration >= blockEnd) {
        blockStart = t;
        blockEnd = t + h.duration;
        failed = h.note;
      }
      if (report) {
        const category = full ? 'misses' : 'partial';
        report[category].push(entry(category, lane, {
          note: h.note, target: t, kind: h.kind, grade: full ? 'Miss' : null,
        }));
      }
    }

    for (const input of downs) {
      const {press, event, release} = input;
      while (cursor < heads.length && press >= target(heads[cursor]) + EXPIRY - EPS) {
        const h = heads[cursor++];
        unpaired(h, target(h));
      }
      // A failed hold consumes the lane up to, but excluding, its tail.
      const blocked = press >= blockStart - EPS && press < blockEnd - EPS ? failed : null;
      const h = heads[cursor];
      const t = h ? target(h) : Infinity;
      const error = Math.abs(press - t);
      if (blocked !== null || t - BAD > stop + EPS || error > BAD + EPS) {
        if (!report) continue;
        if (consumed && press < consumedUntil - EPS && Math.abs(press - consumedAt) <= BAD + EPS) {
          report.repeats.push(entry('repeats', lane, {
            event, press, blocked, note: consumed.note, target: consumedAt, kind: consumed.kind,
          }));
        } else {
          report.empty.push(entry('empty', lane, {event, press, blocked}));
        }
        continue;
      }

      cursor++;
      consumed = h;
      consumedAt = t;
      consumedUntil = h.duration === null ? Infinity : t + h.duration;
      if (error <= perfectWindow + EPS) perfectCount++;
      if (report) report.hits.push(entry('hits', lane, {
        event, press, note: h.note, target: t, kind: h.kind,
        grade: gradeOf(error, expert), delta: press - t,
      }));
      if (h.duration === null) continue;

      const rejected = error > GREAT + EPS;
      const early = release !== null && release < consumedUntil - BAD - EPS;
      if ((rejected || early) && consumedUntil >= blockEnd) {
        blockStart = rejected ? t : Math.max(t, release);
        blockEnd = consumedUntil;
        failed = h.note;
      }
      // Bad or missed heads never activate a hold. An ambiguous sequence
      // leaves the tail ungraded, even if another up arrives later.
      if (report && !rejected) {
        const held = input.last && stop >= consumedUntil - perfectWindow - EPS;
        const grade = early ? 'Miss' : (release !== null || held) ? 'Perfect' : null;
        report.tails.push(entry('tails', lane, {
          event: input.up, note: h.note, target: consumedUntil, kind: 'LONG', grade, release,
        }));
      }
    }
    if (report) {
      for (; cursor < heads.length; cursor++) {
        const h = heads[cursor], t = target(h);
        if (t - BAD > stop + EPS) break;
        unpaired(h, t);
      }
    }
  }
  return perfectCount;
}

function chords(data, report) {
  const groups = new Map();
  for (const row of [...report.hits, ...report.misses, ...report.partial]) {
    const onset = data.notes[row.note][1];
    if (!groups.has(onset)) groups.set(onset, []);
    groups.get(onset).push(row);
  }
  const result = [];
  for (const entries of groups.values()) {
    if (entries.length < 2 || new Set(entries.map(r => r.lane)).size !== entries.length) continue;
    entries.sort((a, b) => LANES.indexOf(a.lane) - LANES.indexOf(b.lane));
    const complete = entries.every(r => r.delta !== null);
    const centre = complete ? median(entries.map(r => r.delta)) : null;
    let spread = null, side = null;
    if (complete) {
      const times = entries.map(r => data.events[r.event][3]);
      if (times.every(Number.isFinite)) {
        spread = Math.max(...times) - Math.min(...times);
        const left = times.filter((_, i) => LANES.indexOf(entries[i].lane) < 3);
        const right = times.slice(left.length);
        if (left.length && right.length) side = median(right) - median(left);
      }
    }
    result.push({target: entries[0].target, entries, centre, spread, side, complete});
  }
  return result.sort((a, b) => a.target - b.target);
}

function holds(report, following) {
  const heads = new Map(report.hits.map(r => [r.note, r]));
  const presses = new Map([...report.hits, ...report.empty, ...report.repeats].map(r => [r.event, r]));
  return report.tails.map(tail => {
    const {release, target} = tail;
    const candidate = release === null ? null : presses.get(following[tail.event]);
    const next = candidate && candidate.press >= release ? candidate : null;
    return {
      head: heads.get(tail.note), tail, next,
      delta: release === null ? null : release - target,
      gap: next ? next.press - release : null,
      regrab: !!next && next.category !== 'hits' && next.press < target,
    };
  });
}

export function analyze(data, {dial, expert = data.expert} = {}) {
  const prepared = prepare(data);
  const tap = dial == null ? data.tap ?? data.dial / 10 : dial / 10;
  const report = {
    dial: dial ?? data.dial, expert, tap, hits: [], misses: [], tails: [], empty: [],
    repeats: [], partial: [], excluded: prepared.excluded,
  };
  route(prepared, tap, expert, report);
  for (const name of categories) {
    report[name].sort((a, b) => a.position - b.position || (a.event ?? a.note) - (b.event ?? b.note));
  }
  report.chords = chords(data, report);
  report.holds = holds(report, prepared.following);
  return report;
}

/** Perfect head counts by absolute game dial. Array index = dial + 1000. */
const curves = new WeakMap();
export function sweep(data, expert = data.expert) {
  if (!curves.has(data)) curves.set(data, new Map());
  const cache = curves.get(data);
  if (!cache.has(expert)) {
    const prepared = prepare(data);
    cache.set(expert, Array.from({length: 2001}, (_, i) => route(prepared, (i - 1000) / 10, expert)));
  }
  return cache.get(expert);
}
