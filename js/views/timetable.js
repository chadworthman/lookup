// Tower's arrivals and departures, bottom left: a line to a flight, tap one to follow it. The sums are follow.js's timetable().
import { el, folding } from './sky.js';

const since = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}`);
const said = (r) => (r.state === 'ground' ? 'On the ground' : r.state === 'down' ? (r.min > 0 ? `Landed ${since(r.min)} ago` : 'Landed') : r.min == null ? '' : r.state === 'due' ? (r.min < 1 ? 'Now' : since(r.min)) : r.min < 1 ? 'Just left' : `${since(r.min)} ago`);
export function mountTimetable(onPick) {
  const box = el('div', 'tt'), list = el('div', 'ls'), f = folding(box, 'Arrivals and departures', 'lookup-table', { wall: true });
  box.append(f.button, list); box.hidden = true;
  box.onclick = (e) => { e.stopPropagation(); const k = e.target.closest('.tr')?.dataset.k; if (k) onPick(k); };
  let was = '';
  return {
    box, sync: f.sync,
    // t: timetable()'s answer, or null for none; now: the one being watched; most: lines to each list
    show(t, now, most) {
      box.hidden = !t;
      if (!t) { was = ''; return; }
      const k = JSON.stringify([t, now, most]);
      if (k === was) return;
      was = k;
      const held = list.contains(document.activeElement) ? document.activeElement.dataset.k : '';
      list.replaceChildren(...[['Arrivals', t.in, 'in'], ['Departures', t.out, 'out']].flatMap(([name, rows, c]) => [el('h3', c, name), ...(rows.length ? rows.slice(0, most).map((r) => {
        const b = el('button', `tr ${c}${r.key === now ? ' now' : ''}`);
        b.type = 'button'; b.dataset.k = r.key; b.title = `Follow ${r.flight}`;
        b.append(el('b', '', r.flight), el('span', '', r.place), el('i', '', said(r)));
        return b;
      }) : [el('p', '', 'None in range')])]));
      if (held) [...list.children].find((b) => b.dataset.k === held)?.focus();
    },
  };
}
