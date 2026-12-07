// The browser's location, once. Our own timer backs up the browser's timeout
// because some browsers never call back while their permission prompt sits
// unanswered. The position stays on the page: only model.cell() is ever sent.
export function locate(timeoutMs = 10000, geo = globalThis.navigator?.geolocation) {
  return new Promise((resolve) => {
    if (!geo) { resolve({ err: 'unavailable' }); return; }
    const t = setTimeout(() => resolve({ err: 'timeout' }), timeoutMs);
    const done = (v) => { clearTimeout(t); resolve(v); };
    geo.getCurrentPosition(
      (p) => done({ lat: p.coords.latitude, lon: p.coords.longitude }),
      (e) => done({ err: e && e.code === 1 ? 'denied' : e && e.code === 3 ? 'timeout' : 'unavailable' }),
      { timeout: timeoutMs, maximumAge: 10 * 60e3 },
    );
  });
}
