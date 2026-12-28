// Following one aircraft down to the runway: the sums, no DOM (tested).
const RAD = Math.PI / 180, KM = 111.32, FT = 3280.84;
const local = (at, to) => [(((to[1] - at[1] + 540) % 360) - 180) * KM * Math.cos(at[0] * RAD), (to[0] - at[0]) * KM];
const turn = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

// How close in: pixels to a kilometre by its height above the ground, near enough that the ground can be seen going by (some 150 pixels a
// second over the threshold), and how much taller than life the heights are drawn
export const closeness = (ft, phone = false) => (phone ? 0.6 : 1) * Math.max(170, 2200 / (1 + 4 * Math.max(0, ft) / FT));
export const taller = (ft) => 1 + Math.min(1.5, Math.max(0, ft) / FT / 7);

// The airport whose ground it wants: its destination or origin when that's near, else the nearest. airports: [[code, lat, lon], ...]
export function fieldFor(f, airports, near = 45, any = 20) {
  let best = null, least = Infinity;
  for (const [code, lat, lon] of airports) {
    const d = Math.hypot(...local([f.lat, f.lon], [lat, lon])), own = f.ends?.some((e) => e.code === code);
    if (d <= (own ? near : any) && (own ? d - near : d) < least) { best = [code, lat, lon]; least = own ? d - near : d; }
  }
  return best;
}

// The runway it's lined up to land on: {km: to the threshold (less than 0 past it), at: the threshold, long: its length, km, way: its
// heading} or null. runways: data/runways' [lat, lon, lat, lon, width, ...]
export function onFinal(f, runways, reach = 14) {
  if (!runways || f.trk == null || f.trend === 'up') return null;
  let best = null, least = Infinity;
  for (const r of runways) for (const [a, b] of [[[r[0], r[1]], [r[2], r[3]]], [[r[2], r[3]], [r[0], r[1]]]]) {
    const d = local(a, b), long = Math.hypot(...d), u = [d[0] / long, d[1] / long], p = local(a, [f.lat, f.lon]), along = p[0] * u[0] + p[1] * u[1], off = Math.abs(p[0] * u[1] - p[1] * u[0]), way = (Math.atan2(u[0], u[1]) / RAD + 360) % 360;
    if (along < -reach || along > long || turn(f.trk, way) > 20 || off > 0.2 + Math.max(0, -along) * 0.1 || off >= least) continue;
    least = off; best = { km: -along, at: a, end: b, long, way };
  }
  return best;
}
// The usual three degrees down to a touchdown 300 m in: feet above the runway at km before the threshold
export const slope = (km) => Math.max(0, km + 0.3) * Math.tan(3 * RAD) * FT;
// Its height above the ground as drawn. Reported heights assume a standard day, so they can be hundreds of feet out: close in and lined
// up, it's kept near the slope, and so it touches down on the runway and not above it or under it
export function settle(ft, final) {
  if (!final || final.km > 8 || ft > slope(final.km) * 2 + 500) return Math.max(0, ft);
  const s = slope(final.km), k = Math.min(1, (8 - final.km) / 4), kept = Math.min(s * 1.3, Math.max(s * 0.7, ft));
  return Math.max(0, ft + (kept - ft) * k);
}

// Tower: every landing and takeoff at one airport, each shown as it happens. Landings from two minutes out, takeoffs for two minutes.
// step() is told what's about every second or so and answers {now: {key, what: 'land' | 'off', eta}, next: {key, eta}}, either null.
// When there's more than one at once the touchdowns come first, a takeoff is given at least 40 seconds, and what's landed 15 to slow down.
export function watchTower({ ahead = 120, after = 120, hold = 40, roll = 15 } = {}) {
  const seen = new Map();
  let on = null;   // {key, what, from}
  return {
    step(flights, runways, { apt, at, elevation = 0 }, now) {
      const s = now / 1000 + 1, live = new Map(); let next = null;
      for (const f of flights) {
        const gs = f.fix?.gs || 0, d = Math.hypot(...local(at, [f.lat, f.lon])), up = (f.altFt || 0) - elevation, m = seen.get(f.key) || {};
        if (f.vehicle || d > 60) continue;
        seen.set(f.key, m); m.s = s;
        if (f.gnd) {
          if (m.air && d < 7) { m.air = false; m.off = null; m.down = s; }
          else if (!m.down && !m.off && gs > 50 && d < 7) m.off = s;   // on its way down the runway
        } else {
          if (f.trend === 'up' && !m.off && d < 10 && up < 4000) { m.off = s; m.down = null; }   // just off, or going round
          m.air = true;
        }
        if (m.down && s - m.down < roll) live.set(f.key, { key: f.key, what: 'land', eta: 0, down: true });
        else if (m.off && s - m.off < after) live.set(f.key, { key: f.key, what: 'off', since: s - m.off });
        else if (!f.gnd && gs > 40 && f.trend !== 'up') {
          const fin = up < 6000 ? onFinal(f, runways) : null, bound = f.ends?.[1]?.code === apt, kms = gs * 1.852 / 3600;
          const eta = fin ? Math.max(0, fin.km) / kms : bound && f.trend === 'down' && up < 9000 ? d * 1.25 / kms : null;
          if (eta != null && eta <= ahead) live.set(f.key, { key: f.key, what: 'land', eta });
          else if (bound) { const e = eta ?? (f.times ? f.times.left * 60 : null); if (e != null && (!next || e < next.eta)) next = { key: f.key, eta: Math.max(ahead, e) }; }
        }
      }
      for (const [k, m] of seen) if (s - m.s > 600) seen.delete(k);
      const all = [...live.values()], lands = all.filter((e) => e.what === 'land' && !e.down).sort((a, b) => a.eta - b.eta), fresh = all.filter((e) => e.what === 'off' && !seen.get(e.key).shown).sort((a, b) => a.since - b.since);
      const c = on && live.get(on.key), soon = lands.find((e) => e.eta <= 45);
      let to = c;
      if (!c) to = soon || fresh[0] || lands[0] || all.find((e) => e.what === 'off') || null;
      else if (c.what === 'off' && s - on.from >= hold) to = soon || fresh.find((e) => e.key !== c.key) || c;
      else if (c.what === 'land' && !c.down && c.eta > hold + 45 && fresh[0]) to = fresh[0];   // time to see it off and be back
      if (to && to.key !== on?.key) on = { key: to.key, from: s };
      if (!to) on = null;
      if (to?.what === 'off') seen.get(to.key).shown = true;
      return { now: to, next };
    },
  };
}

// Tower's arrivals and departures: what's in range on its way to or from the airport, from the flights as they are now. log (a Map, kept
// from one call to the next) remembers when each was seen to land or leave, so one that's parked and gone quiet stays up a while.
// {in: [{key, flight, place, min, state: 'due' | 'down'}], out: [{..., state: 'off' | 'ground'}]}: soonest due first, under the last
// one down; latest off first. min: minutes to go, or since; null when it isn't known (times.up counts from the gate, so less the taxi)
export function timetable(flights, apt, now, log, keep = 15) {
  const ins = [], outs = [];
  for (const f of flights) {
    const [o, d] = f.ends || [], to = d?.code === apt, from = o?.code === apt;
    if (f.vehicle || to === from) continue;
    let m = log.get(f.key);
    if (!m || m.to !== to) log.set(f.key, m = { to });
    Object.assign(m, { key: f.key, flight: f.flightNo || f.cs, place: (to ? o : d).city || (to ? o : d).code, seen: now, gnd: !!f.gnd, times: f.times });
    if (f.gnd) { if (to && m.air) m.at ??= now; } else { if (from && m.was) m.at ??= now; if (to) m.at = null; m.air = true; }
    m.was = !!f.gnd;
  }
  for (const [k, m] of log) {
    const { key, flight, place } = m, ago = m.at == null ? null : Math.floor((now - m.at) / 60e3), row = { key, flight, place };
    if (now - m.seen > (m.at != null && m.to ? keep * 60e3 : 90e3) || (m.to && ago > keep)) { log.delete(k); continue; }
    if (m.to) ins.push(m.gnd ? { ...row, min: ago, state: 'down' } : { ...row, min: m.times ? m.times.left : null, state: 'due' });
    else outs.push(m.gnd ? { ...row, min: null, state: 'ground' } : { ...row, min: ago ?? (m.times ? Math.max(0, m.times.up - 14) : null), state: 'off' });
  }
  const by = (a, b) => (a.min ?? 1e6) - (b.min ?? 1e6), down = ins.filter((r) => r.state === 'down').sort(by), due = ins.filter((r) => r.state === 'due').sort(by);
  return { in: [...down.slice(0, 1), ...due, ...down.slice(1)], out: [...outs.filter((r) => r.state === 'ground'), ...outs.filter((r) => r.state === 'off').sort(by)] };
}
