// Airline logos from the open Jxck-S/airline-logos collection (90x90 PNG by
// ICAO code, served with CORS). Both views use the image; the matrix samples
// it down to a 30x30 grid of coloured dots.

const N = 30;
const images = new Map();   // ICAO -> Promise<HTMLImageElement|null>
const dots = new Map();     // ICAO -> Promise<dots|null>

// PLANE: our own silhouette for flights with no airline (private jets, notable aircraft).
export const PLANE = '_plane';
// HELI: the same for a helicopter (rules.js isHeli)
export const HELI = '_heli';
// On the live site logos come through its own /logos/ (sf.jsonc proxies the collection; the edge shares them and browsers keep
// them a week); elsewhere (local dev) straight from GitHub.
const LOGOS = globalThis.location?.hostname === 'lookup.space.fast' ? '/logos/' : 'https://raw.githubusercontent.com/Jxck-S/airline-logos/main/flightaware_logos/';
// Operators the collection lacks, kept here (img/logos/<ICAO>.png, 90x90): PAL Aerospace (its own site's mark)
const LOCAL = new Set(['SPR']);
export const logoUrl = (icao) => icao === PLANE ? new URL('../img/plane.svg', import.meta.url).href
  : icao === HELI ? new URL('../img/heli.svg', import.meta.url).href
  : LOCAL.has(icao) ? new URL(`../img/logos/${icao}.png`, import.meta.url).href : `${LOGOS}${icao}.png`;

// One request per airline per page load; a 404 or network error is null
// (and stays null, so a missing logo isn't asked for again and again).
export function loadLogo(icao) {
  if (!icao) return Promise.resolve(null);
  if (!images.has(icao)) {
    images.set(icao, new Promise((resolve) => {
      const im = new Image();
      im.crossOrigin = 'anonymous';   // so the canvas can read its pixels
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = logoUrl(icao);
    }));
  }
  return images.get(icao);
}

// 30x30 dots, row-major: [r, g, b] or null for an unlit dot. Transparent and
// near-white pixels are dropped (white backgrounds would light the whole
// square) and colours are lifted toward full brightness so they read as LEDs.
export function logoDots(icao, n = N) {
  if (!icao) return Promise.resolve(null);
  const key = `${icao}:${n}`;
  if (!dots.has(key)) {
    dots.set(key, loadLogo(icao).then((im) => {
      if (!im) return null;
      try {
        const c = document.createElement('canvas');
        c.width = c.height = n;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.imageSmoothingQuality = 'high';
        x.drawImage(im, 0, 0, n, n);
        const d = x.getImageData(0, 0, n, n).data;
        const px = [];
        for (let i = 0; i < n * n; i++) {
          const a = d[i * 4 + 3] / 255;
          const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2];
          // see-through, near-white (a white background would light the whole square) and near-black (black dots blot out the panel) are unlit
          if (a < 0.35 || (R + G + B) / 3 > 235 || Math.max(R, G, B) < 40) { px.push(null); continue; }
          const k = Math.min(255 / (Math.max(R, G, B) || 1), 1.6);
          px.push([R * k | 0, G * k | 0, B * k | 0]);
        }
        return px;
      } catch { return null; }   // tainted canvas: treat as no logo
    }));
  }
  return dots.get(key);
}
