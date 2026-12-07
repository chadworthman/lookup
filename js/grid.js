// What the grid shows, in what order: pure, so it can be tested without a page.
// Cards keep their places between re-sorts (at most one every 30 s) so nothing
// jumps under your eye; newcomers join the end, except a new alert, which
// re-sorts at once (the model sorts alerts first). A leaving card stays 1 s to
// fade, then goes. The count is the flights that aren't leaving.
const RESORT_MS = 30e3;
const FADE_MS = 1000;   // CSS fades over .8 s
const LEVEL = { maybe: 1, diverting: 2, emergency: 3 };

export function createGrid() {
  let rank = new Map(), sortedAt = 0, alerted = new Map();   // key -> alert level shown
  const leftAt = new Map();   // key -> when its card started leaving
  const g = {
    force: true,    // re-sort at the next lay-out (centre, filter or follow changed)
    settle: true,   // first routes still arriving: the timed re-sort waits for them (90 s cap)
    leaving: (key) => leftAt.has(key),
    lay(fl, now) {
      let order;
      // a new or changed alert (emergency, diversion) goes to the top at once
      // (the model latches alerts, so a new one is real): a plane newly alerted, or raised
      // (maybe -> diverting -> emergency); one easing off or ending waits for the timed re-sort
      const lv = new Map(fl.filter((f) => f.alert && !f.leaving).map((f) => [f.key, LEVEL[f.alert] || 0]));
      const newAlert = [...lv].some(([k, v]) => v > (alerted.get(k) || 0));
      alerted = lv;
      if (g.force || newAlert || now - sortedAt >= (g.settle ? 3 : 1) * RESORT_MS) {
        g.force = false;
        sortedAt = now;
        rank = new Map(fl.map((f, i) => [f.key, i]));
        order = fl;
      } else {
        const known = [], fresh = [];
        for (const f of fl) (rank.has(f.key) ? known : fresh).push(f);
        known.sort((a, b) => rank.get(a.key) - rank.get(b.key));
        for (const f of fresh) rank.set(f.key, rank.size);
        order = known.concat(fresh);
      }
      const list = [], seen = new Set();
      let count = 0;
      for (const f of order) {
        seen.add(f.key);
        if (f.leaving) {
          if (!leftAt.has(f.key)) leftAt.set(f.key, now);
          if (now - leftAt.get(f.key) > FADE_MS) continue;
        } else {
          leftAt.delete(f.key);
          count++;
        }
        list.push(f);
      }
      for (const k of leftAt.keys()) if (!seen.has(k)) leftAt.delete(k);
      return { list, count };
    },
  };
  return g;
}

// How the grid fills the space: pure, so it can be tested. width x height is
// the room for cards (inside the padding, below the header). Cards keep 2:1
// and are at least MIN wide, so the width sets the most columns; fewer cards
// than that take one column each and grow to fill (1 = full width, 2 =
// halves, 3 = thirds). The visible rows (all of them, at most ROWS) must fit
// the height: if they don't, cards shrink to fit (the page centres them);
// further rows scroll. Phones: one column, full width.
const MIN = { matrix: 340, flap: 470 }, ROWS = { matrix: 4, flap: 3 }, GAP = 16, PHONE = 620, WALL_GAP = 10;
export function columnsFor(count, width, height, mode) {
  const W = Math.max(0, width);
  if (W < PHONE) return { cols: 1, cardW: Math.floor(W) };
  const fit = Math.max(1, Math.floor((W + GAP) / (MIN[mode] + GAP)));
  const cols = Math.max(1, Math.min(count, fit));
  const need = Math.ceil(count / cols);
  const byW = (W - (cols - 1) * GAP) / cols;
  // more than one row: cards take the full width and the board scrolls (never shrunk into gutters)
  if (need > 1) return { cols, cardW: Math.floor(Math.max(1, byW)) };
  // one row (1-3 cards): they grow to fill, but stay on screen
  const byH = (2 * (height - (need - 1) * GAP)) / need;
  return { cols, cardW: Math.floor(Math.max(1, Math.min(byW, byH))) };
}

// Applies columnsFor to the grid element: room = its content box below the
// (sticky) header. Writes only when the answer changes, so it never jitters.
// bottom: px kept clear below (the ticker).
// Wall mode (F): every card on screen, as big as it can be — the column count that gives the
// largest card with all the rows fitting the height (a wall display never scrolls). A card is 2:1, or
// between TALL:1 and WIDE:1 when the rows leave room over (six cards on a landscape iPad: 2 x 3 with ~15% of the
// width spare): the boards draw wider tiles / dot spacing, the letters keep their shape. ar: width / height.
const WIDE = 2.4, TALL = 1.6;   // seven on a landscape iPad: 3 x 3 at ~1.6:1 beats 2 x 4 with gutters
export function wallColumnsFor(count, width, height) {
  const n = Math.max(1, count), W = Math.max(1, width), H = Math.max(1, height);
  let best = { cols: 1, cardW: 1, ar: 2 }, area = 0;
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const byW = (W - (cols - 1) * WALL_GAP) / cols, rowH = (H - (rows - 1) * WALL_GAP) / rows;
    const h = Math.min(byW / TALL, rowH), w = Math.floor(Math.min(byW, h * WIDE));
    if (w * h > area) { area = w * h; best = { cols, cardW: w, ar: Math.ceil((w / h) * 1000) / 1000 }; }
  }
  return best;
}

export function fitGrid(main, count, mode, header = null, bottom = 0) {
  const cs = getComputedStyle(main);
  const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
  const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
  const top = header && getComputedStyle(header).position === 'sticky' ? header.offsetHeight : 0;
  const room = [main.clientWidth - padX, innerHeight - top - padY - bottom];
  const { cols, cardW, ar } = document.body.classList.contains('wall') ? wallColumnsFor(count, ...room) : columnsFor(count, ...room, mode);
  const v = `repeat(${cols},${cardW}px)`;
  const a = ar && ar !== 2 ? String(ar) : '';   // the boards' shape (--ar, 2 by default)
  if (main.style.getPropertyValue('--ar') !== a) { if (a) main.style.setProperty('--ar', a); else main.style.removeProperty('--ar'); }
  if (main.style.gridTemplateColumns !== v) main.style.gridTemplateColumns = v;
}
