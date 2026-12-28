// The cache's endpoints. Lists are joined with "~" and cells use "_":
// Spacefast's edge rate-limits query strings with commas. Every call resolves
// (never throws): a failed fetch, an error status or a body that isn't JSON
// comes back as {err}, which the model ignores, so the grid keeps its last
// answer and the poller backs off.
const TIMEOUT_MS = 15e3;   // a hung request gives up and counts as failed

export const baseFor = (host) => (host === 'lookup.space.fast' ? 'https://lookup-cache.space.fast' : 'http://localhost:8786');

export function createApi(base = baseFor(globalThis.location?.hostname), fetchFn = globalThis.fetch) {
  async function get(path) {
    try {
      const signal = globalThis.AbortSignal?.timeout ? AbortSignal.timeout(TIMEOUT_MS) : undefined;
      const res = await fetchFn(base + path, { signal });
      if (!res.ok) return { err: `http ${res.status}` };
      return await res.json();
    } catch (e) {
      return { err: e && e.name === 'SyntaxError' ? 'not json' : 'network' };
    }
  }
  return {
    near: (cell, fs = false) => get(`/api/near?cell=${cell}${fs ? '&fs=1' : ''}`),
    route: (cs) => get(`/api/routes?cs=${cs}`),
    aircraft: (hex) => get(`/api/aircraft?hex=${hex}`),
    wx: (cell) => get(`/api/wx?cell=${cell}`),
    winds: (cell) => get(`/api/winds?cell=${cell}`),
    live: (hex) => get(`/api/flight?hex=${hex}&live=1`),   // one aircraft, followed close in
    flights({ cs = [], hex = [] }) {
      const q = [cs.length && `cs=${cs.join('~')}`, hex.length && `hex=${hex.join('~')}`].filter(Boolean);
      return get(`/api/flight?${q.join('&')}`);
    },
  };
}

// How often to ask for nearby aircraft: quicker full-screen (someone is
// watching one card), slower once nobody has touched the page for 10 min.
export function pollMs({ fullscreen = false, idleMs = 0 } = {}) {
  if (fullscreen) return 30e3;
  return idleMs >= 10 * 60e3 ? 120e3 : 60e3;
}

// The line under the empty-sky clock: SKIES CLEAR once the cache has answered for this cell; BLOCKED when the edge
// refused us (a 403: Spacefast's bot challenge or the cache's firewall), which retrying won't fix; else NO SIGNAL.
export const skyLabel = (answered, err) => (answered ? 'SKIES CLEAR' : err === 'http 403' ? 'BLOCKED' : 'NO SIGNAL');
