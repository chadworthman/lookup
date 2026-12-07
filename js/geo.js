// Geo helpers shared by every part of the page.
const R = 6371;                       // mean Earth radius, km
const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

// Great-circle distance in km (haversine). Handles the antimeridian for free.
export function km(lat1, lon1, lat2, lon2) {
  const dLat = rad(lat2 - lat1);
  const dLon = rad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}

// Key of the 0.5-degree cell containing a point: the cell centre as
// "lat_lon" (underscore, never a comma), matching what the cache accepts.
// Centres land on .25/.75, which are exact in floating point.
export function cellOf(lat, lon) {
  const c = (v) => Math.floor(v / 0.5) * 0.5 + 0.25;
  return `${c(lat)}_${c(lon)}`;
}

// Where a plane probably is now, given its last report dtSec ago.
// gs in knots, vr in ft/min, trk in degrees true. Altitude floors at 0 and
// longitude wraps to +/-180 so planes crossing the date line stay valid.
export function deadReckon({ lat, lon, alt, gs, vr, trk }, dtSec) {
  const dist = (gs * 1.852 * dtSec) / 3600;          // km travelled
  const d = dist / R;                                 // angular distance
  const t = rad(trk);
  const la1 = rad(lat);
  const la2 = Math.asin(Math.sin(la1) * Math.cos(d) + Math.cos(la1) * Math.sin(d) * Math.cos(t));
  const lo2 = rad(lon) + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(la1),
    Math.cos(d) - Math.sin(la1) * Math.sin(la2));
  return {
    lat: deg(la2),
    lon: ((deg(lo2) + 540) % 360) - 180,
    alt: Math.max(0, alt + (vr * dtSec) / 60),
  };
}

// Initial great-circle bearing from point 1 to point 2, degrees 0-360 (0 = north).
export function bearing(lat1, lon1, lat2, lon2) {
  const p1 = rad(lat1), p2 = rad(lat2), dl = rad(lon2 - lon1);
  const y = Math.sin(dl) * Math.cos(p2);
  const x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
  return (deg(Math.atan2(y, x)) + 360) % 360;
}
