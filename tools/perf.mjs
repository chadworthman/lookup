// Flap view timing probe, in real time over the Chrome DevTools protocol:
//   node tools/perf.mjs 'http://localhost:8785/?demo=1'
// Uses Chrome on port 9333 if one is running, else starts headless Chrome
// (2x, 1400x900) for the run. Not --virtual-time-budget: it doesn't run
// canvas rAF animation faithfully, so frames are counted as they happen.
//
// Opens the demo in the matrix view, switches to flap and asserts:
//  - the switch (unmount matrix, mount flap, first frame) is under 100 ms;
//  - with 8+ boards flipping, >= 140 frames in 2.5 s and no frame over 34 ms;
// then switches back to matrix and asserts nothing of the flap view remains:
// no .flapc canvases, flapActive() === 0 (no queued tiles, no frame, no timer).
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const url = process.argv[2] || 'http://localhost:8785/?demo=1';
const PORT = 9333;
const up = () => fetch(`http://127.0.0.1:${PORT}/json/version`).then(() => true, () => false);

let chrome = null, dir = null;
if (!(await up())) {
  dir = mkdtempSync(join(tmpdir(), 'lookup-perf-'));
  const bin = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
  chrome = spawn(bin, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${dir}`,
    '--window-size=1400,900', '--force-device-scale-factor=2', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  for (let i = 0; !(await up()); i++) {
    if (i > 50) throw new Error("chrome didn't start");
    await new Promise((r) => setTimeout(r, 100));
  }
}
const done = (code) => {
  if (chrome) { chrome.kill(); setTimeout(() => { try { rmSync(dir, { recursive: true, force: true }); } catch {} process.exit(code); }, 300); }
  else process.exit(code);
};

const t = await (await fetch(`http://127.0.0.1:${PORT}/json/new?` + encodeURIComponent(url), { method: 'PUT' })).json();
const ws = new WebSocket(t.webSocketDebuggerUrl);
let id = 0;
const pend = {};
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
ws.onmessage = (e) => { const d = JSON.parse(e.data); if (d.id && pend[d.id]) pend[d.id](d.result); };
await new Promise((r) => (ws.onopen = r));
const run = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result.value;
};

// wait for the demo to be up (and its matrix type-in to have settled)
for (let i = 0; !(await run('!!globalThis.__demo?.view')); i++) {
  if (i > 100) throw new Error('demo did not start');
  await new Promise((r) => setTimeout(r, 100));
}
await new Promise((r) => setTimeout(r, 2500));

// Switch to flap, then count frames for 2.5 s from the switch.
const m = await run(`new Promise((done) => {
  const t0 = performance.now();
  __demo.setMode('flap');
  const mountMs = performance.now() - t0;
  const times = [];
  let switchMs = 0, peak = 0;
  const tick = () => {
    const now = performance.now();
    if (!switchMs) switchMs = now - t0;
    times.push(now);
    peak = Math.max(peak, __demo.flapActive());
    if (now - t0 < 2500) requestAnimationFrame(tick);
    else {
      let worst = 0;
      for (let i = 1; i < times.length; i++) worst = Math.max(worst, times[i] - times[i - 1]);
      done({ mountMs, switchMs, frames: times.length, worst, peak, boards: document.querySelectorAll('.flapc').length });
    }
  };
  requestAnimationFrame(tick);
})`);

// Switch back; give it two frames, then look for leftovers.
const after = await run(`new Promise((done) => {
  __demo.setMode('matrix');
  requestAnimationFrame(() => requestAnimationFrame(() => done({
    flapc: document.querySelectorAll('.flapc').length, active: __demo.flapActive(),
  })));
})`);
// and once more a second later, in case anything was still scheduled
await new Promise((r) => setTimeout(r, 1000));
const later = await run('__demo.flapActive()');

const f1 = (x) => x.toFixed(1);
console.log(`boards            ${m.boards}  (peak ${m.peak} tiles queued)`);
console.log(`switch to flap    ${f1(m.switchMs)} ms  (mount + update ${f1(m.mountMs)} ms)`);
console.log(`frames in 2.5 s   ${m.frames}`);
console.log(`worst frame       ${f1(m.worst)} ms`);
console.log(`after unmount     .flapc ${after.flapc}, flapActive ${after.active} (1 s later: ${later})`);

const checks = [
  [m.boards >= 8, 'at least 8 boards'],
  [m.peak >= 8 * 20, 'boards were flipping'],
  [m.frames >= 140, '>= 140 frames in 2.5 s'],
  [m.worst <= 34, 'no frame over 34 ms'],
  [m.switchMs < 100, 'switch to flap under 100 ms'],
  [after.flapc === 0, 'no .flapc canvases after unmount'],
  [after.active === 0 && later === 0, 'flapActive() is 0 after unmount'],
];
let bad = 0;
for (const [ok, what] of checks) { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) bad++; }
await send('Target.closeTarget', { targetId: t.id }).catch(() => {});
done(bad ? 1 : 0);
