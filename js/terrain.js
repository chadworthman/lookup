// The ground for the model view: real relief, and a satellite picture to drape over it.
// Relief: AWS Terrain Tiles (terrarium PNGs). Picture: EOxCloudless 2020 (Sentinel-2, CC BY-NC-SA 4.0: non-commercial use only. 2016, layer s2cloudless_3857, is CC BY 4.0
// but has clouds and seams baked in; 2017 lacks most of the world).
// Straight from them: the site's own route kept no copies and refused bursts (429). Fetched only when the model is open (the picture
// only when it's chosen)
export const RELIEF = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
export const PHOTO = (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2020_3857/default/g/${z}/${y}/${x}.jpg`;
export const PHOTO_CREDIT = 'EOxCloudless by EOX (Contains modified Copernicus Sentinel data 2020)';
const LIFT = [0.66, 1.12];   // the picture is dark: how the shader lifts it (power, gain)
const KM_PER_DEG = 111.32, RAD = Math.PI / 180, FT = 3.28084;

// Web Mercator, in whole worlds (0..1)
export const mercX = (lon) => (lon + 180) / 360;
export const mercY = (lat) => (1 - Math.asinh(Math.tan(Math.max(-85, Math.min(85, lat)) * RAD)) / Math.PI) / 2;
// the zoom whose tiles have about `px` pixels across `km` there, and the tiles covering the square around a point
export function cover(lat, lon, km, px, most) {
  const span = 2 * km / (KM_PER_DEG * 360 * Math.cos(lat * RAD)), z = Math.max(1, Math.min(most, Math.ceil(Math.log2(px / 256 / span) - 0.25))), n = 2 ** z;
  const dLat = km / KM_PER_DEG, dLon = dLat / Math.cos(lat * RAD);
  const x0 = Math.floor(mercX(lon - dLon) * n), x1 = Math.floor(mercX(lon + dLon) * n), y0 = Math.max(0, Math.floor(mercY(lat + dLat) * n)), y1 = Math.min(n - 1, Math.floor(mercY(lat - dLat) * n));
  return { z, n, x0, x1, y0, y1 };
}
export const feet = (r, g, b) => (r * 256 + g + b / 256 - 32768) * FT;   // terrarium colours

// A tile's bytes. Tiles never change, so the browser keeps them itself: the newest KEEP or so.
// null when it can't be had; one refused for asking too often (429) waits and asks again
const KEEP = 2500, AT_ONCE = 16, WAITS = [0, 700, 1500, 3000, 5000];
let shelf = null;
const store = () => (shelf ??= (async () => {
  try {
    const c = await caches.open('ground-2020'), had = await c.keys();
    for (const k of had.slice(0, Math.max(0, had.length - KEEP))) c.delete(k).catch(() => {});
    return c;
  } catch { return null; }
})());
async function tile(url) {
  const c = await store(), had = await c?.match(url).catch(() => null);
  if (had) return had.blob();
  for (let go = 0, most = 2; go < most; go++) {
    if (go) await new Promise((r) => setTimeout(r, WAITS[go]));
    try {
      const res = await fetch(url, { referrerPolicy: 'no-referrer', signal: AbortSignal.timeout?.(15e3) });
      if (res.status === 429) most = WAITS.length;
      if (!res.ok || !/^image\//.test(res.headers.get('content-type') || '')) continue;
      c?.put(url, res.clone()).catch(() => {});
      return await res.blob();
    } catch { /* again */ }
  }
  return null;
}
async function stitch(url, c) {
  const cv = document.createElement('canvas'), want = [];
  cv.width = (c.x1 - c.x0 + 1) * 256; cv.height = (c.y1 - c.y0 + 1) * 256;
  const q = cv.getContext('2d', { willReadFrequently: true });
  let bad = false;
  for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) want.push([x, y]);
  const draw = (blob, x, y) => new Promise((done) => {
    const im = new Image(), src = URL.createObjectURL(blob), end = (ok) => { URL.revokeObjectURL(src); done(ok); };
    im.onload = () => { q.drawImage(im, (x - c.x0) * 256, (y - c.y0) * 256); end(true); };
    im.onerror = () => end(false);
    im.src = src;
  });
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let w; !bad && (w = want.shift());) {
      const blob = await tile(url(c.z, ((w[0] % c.n) + c.n) % c.n, w[1]));
      if (!blob || !await draw(blob, ...w)) bad = true;
    }
  }));
  return bad ? null : [cv, q];
}
// The data has the odd false needle: a point far off the middle of those around it, by their own spread, takes that middle
export function despike(h, M) {
  const was = h.slice(), near = [];
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    near.length = 0;
    for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) if ((a || b) && i + a >= 0 && j + b >= 0 && i + a < M && j + b < M) near.push(was[(j + b) * M + i + a]);
    const v = was[j * M + i], first = near[0];
    if (Math.abs(v - first) < 200 && Math.abs(v - near[near.length - 1]) < 200) continue;   // quick way out for most
    near.sort((a, b) => a - b);
    const q = near.length, mid = near[q >> 1];
    if (Math.abs(v - mid) > Math.max(350, 3 * (near[(q * 3) >> 2] - near[q >> 2]))) h[j * M + i] = mid;
  }
}
// Heights in feet above the sea on an M x M grid over the square around the point; at(e, n) with -1..1 across. null: no relief to be had
export async function relief(lat, lon, km, M = 321) {
  const c = cover(lat, lon, km, 560, 12), got = await stitch(RELIEF, c);
  if (!got) return null;
  const w = got[0].width, hgt = got[0].height, d = got[1].getImageData(0, 0, w, hgt).data, h = new Float32Array(M * M), deep = new Float32Array(M * M), cos = Math.cos(lat * RAD);
  const px = (x, y) => { const i = (Math.min(hgt - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4; return feet(d[i], d[i + 1], d[i + 2]); };
  let base = Infinity;
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const e = i / (M - 1) * 2 - 1, n = j / (M - 1) * 2 - 1, x = (mercX(lon + e * km / KM_PER_DEG / cos) * c.n - c.x0) * 256 - 0.5, y = (mercY(lat + n * km / KM_PER_DEG) * c.n - c.y0) * 256 - 0.5;
    const a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b;
    const f = (px(a, b) * (1 - u) + px(a + 1, b) * u) * (1 - v) + (px(a, b + 1) * (1 - u) + px(a + 1, b + 1) * u) * v;
    deep[j * M + i] = f; h[j * M + i] = Math.max(0, f);
  }
  despike(h, M);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) if ((i / (M - 1) * 2 - 1) ** 2 + (j / (M - 1) * 2 - 1) ** 2 <= 1) base = Math.min(base, h[j * M + i]);
  const at = (e, n, h1 = h) => {
    const x = Math.max(0, Math.min(M - 1.001, (e + 1) / 2 * (M - 1))), y = Math.max(0, Math.min(M - 1.001, (n + 1) / 2 * (M - 1))), i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, k = j * M + i;
    return (h1[k] * (1 - u) + h1[k + 1] * u) * (1 - v) + (h1[k + M] * (1 - u) + h1[k + M + 1] * u) * v;
  };
  return { M, h, deep, base, at };
}
// The middle of a relief, k of the way out, on a finer grid of its own
export function middle(rel, k, M = 193) {
  const h = new Float32Array(M * M), deep = new Float32Array(M * M), at = (e, n, h1 = h) => rel.at(e * k, n * k, h1 === h ? rel.h : rel.deep);
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const e = i / (M - 1) * 2 - 1, n = j / (M - 1) * 2 - 1; h[j * M + i] = at(e, n); deep[j * M + i] = at(e, n, deep); }
  return { M, h, deep, base: rel.base, at };
}
// The picture, laid out as the model's ground is (N across the map's square)
export async function photo(lat, lon, km, N, rel) {
  const c = cover(lat, lon, km, N * 0.8, 14), got = await stitch(PHOTO, c);
  if (!got) return null;
  const cv = document.createElement('canvas'), q = cv.getContext('2d', { willReadFrequently: true }), cos = Math.cos(lat * RAD), X = (e) => (mercX(lon + e * km / KM_PER_DEG / cos) * c.n - c.x0) * 256, Y = (n) => (mercY(lat + n * km / KM_PER_DEG) * c.n - c.y0) * 256;
  cv.width = cv.height = N;
  q.imageSmoothingQuality = 'high';
  for (let y = 0; y < N; y += 8) { const a = Y(1 - 2 * y / N), b = Y(1 - 2 * (y + 8) / N); q.drawImage(got[0], X(-1), a, X(1) - X(-1), b - a, 0, y, N, 8.5); }   // Mercator stretches a little north to south
  // the sea in the picture is a patchwork of passes, haze and blank blue: ours instead, by its real depth. Land is where the
  // ground is above the sea, or where the picture plainly shows it (a coast finer than the relief knows, a polder)
  const im = q.getImageData(0, 0, N, N), d = im.data, M = rel.M, raw = (c) => c.map((v) => 255 * Math.min(1, (v / 255 / LIFT[1]) ** (1 / LIFT[0]))), shoal = raw([84, 152, 170]), deepest = raw([30, 84, 122]);
  for (let y = 0; y < N; y++) {
    const gy = (1 - (y + 0.5) / N) * (M - 1), j = Math.min(M - 2, Math.floor(gy)), v = gy - j;
    for (let x = 0; x < N; x++) {
      const gx = (x + 0.5) / N * (M - 1), i = Math.min(M - 2, Math.floor(gx)), u = gx - i, k = j * M + i, D = rel.deep, f = (D[k] * (1 - u) + D[k + 1] * u) * (1 - v) + (D[k + M] * (1 - u) + D[k + M + 1] * u) * v;
      if (f > 3) continue;
      const o = (y * N + x) * 4, green = d[o + 1] - d[o + 2];
      if (f > -60 && green > 7) continue;
      const wet = Math.min(1, (3 - f) / 5) * (f > -60 ? 1 - Math.max(0, green) / 8 : 1), s = Math.min(1, Math.sqrt(Math.max(0, -f) / 700));
      for (let c = 0; c < 3; c++) d[o + c] += (shoal[c] + (deepest[c] - shoal[c]) * s - d[o + c]) * wet;
    }
  }
  q.putImageData(im, 0, 0);
  return cv;
}

// ---- drawing it: WebGL meshes, cut round like the board, its sides showing the profile. null where there's no WebGL2
// All the ground goes through one context, so there's one picture to copy into the view a frame: a second one made that copy take half a second
const VS = `#version 300 es
in vec3 p; in vec3 g; uniform vec4 v; uniform vec4 w; uniform vec2 res; uniform float tall; out vec3 q; out vec3 nn; out float ft;
void main(){ float u=max(0.,p.z)*tall; float d=p.x*v.x+p.y*v.y;
 float X=p.x*v.y-p.y*v.x, Y=-(d*v.z+u*v.w), Z=u*v.z-d*v.w;
 gl_Position=vec4((w.x+X*w.z)/res.x*2.-1., 1.-(w.y+Y*w.z)/res.y*2., -Z*.3, 1.); q=vec3(p.xy,p.z<-0.5?0.:p.z); nn=g; ft=p.z; }`;
const FS = `#version 300 es
precision highp float; float hash(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float grain(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y)-.5; }
in vec3 q; in vec3 nn; in float ft; uniform sampler2D t; uniform vec4 sun; uniform float boost, night, snow, base, ringA; uniform vec3 rim; uniform float rings[6]; uniform vec3 look; out vec4 o;
void main(){ float r=length(q.xy); vec3 c; float a; if(rim.y>.5&&nn.z<-.5) discard;
 if(nn.z<-.5){ float k=.70+.4*sun.w*max(0.,dot(normalize(vec3(q.xy,0.)),sun.xyz)); float s=.5+.5*sin(ft*.018+sin(q.x*9.)*.7); c=mix(vec3(.47,.36,.26),vec3(.56,.44,.32),s)*k; a=1.; }
 else { float e=fwidth(r); a=1.-smoothstep(1.-e,1.,r); if(a<=0.) discard;
  c=texture(t,vec2(q.x*.5+.5,.5-q.y*.5)).rgb; if(look.x>.5) c=pow(c,vec3(${LIFT[0]}))*${LIFT[1]}; if(c.g>c.b){ vec2 s=(q.xy+2.)*look.y*87.5; float f=fwidth(s.x)+fwidth(s.y), k=1.-smoothstep(.3,1.2,f), k0=1.-smoothstep(.3,1.2,f*.13); if(k0>0.) c*=1.+(1.-.4*look.x)*(.26*k0*grain(s*.13)+.24*k*grain(s)+.14*k*grain(s*2.7)); } vec3 n=normalize(vec3(nn.xy*boost,1.));
  if(snow>.5&&c.g>c.b){ float H=ft+base; c=mix(c,vec3(.56,.52,.46),smoothstep(5000.,8500.,H+n.x*900.)); c=mix(c,vec3(.95,.96,.98),smoothstep(9000.,11500.,H+n.y*900.)); }
  vec3 l=normalize(mix(vec3(-.5,.5,.8),vec3(sun.xy,max(sun.z,.35)),sun.w)); float lit=dot(n,l)/l.z; c*=clamp(.4+.6*lit,.45,1.35);
  for(int i=0;i<6;i++) if(rings[i]>0.) c=mix(c,vec3(1.),(1.-smoothstep(.5,1.4,abs(r-rings[i])/e))*.45*ringA); }
 c=mix(c,vec3(.10,.157,.26),.58*night*look.x); if(rim.x>0.) a*=1.-smoothstep(rim.x,1.,r); a*=rim.z; o=vec4(c*a,a); }`;
export function stage() {
  const cv = document.createElement('canvas'), gl = cv.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true });
  if (!gl) return null;
  const pr = gl.createProgram();
  for (const [k, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; } gl.attachShader(pr, s); }
  gl.bindAttribLocation(pr, 0, 'p'); gl.bindAttribLocation(pr, 1, 'g'); gl.linkProgram(pr); gl.useProgram(pr);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.clearColor(0, 0, 0, 0); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const u = Object.fromEntries(['v', 'w', 'res', 'tall', 'sun', 'boost', 'night', 'snow', 'base', 'ringA', 'rings', 'look', 'rim'].map((n) => [n, gl.getUniformLocation(pr, n)])), aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  let size = [1, 1], layers = 0;
  return {
    canvas: cv, add: (rel) => drape(gl, u, aniso, rel, () => size, () => layers++),
    begin(W, H, dpr) {   // then each layer's draw, the furthest first
      if (gl.isContextLost()) return false;
      const w = Math.round(W * dpr), h = Math.round(H * dpr);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); size = [W, H]; layers = 0;
      return true;
    },
    drop() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
function drape(gl, u, aniso, rel, size, layer) {
  const vao = gl.createVertexArray(), bufs = [gl.createBuffer(), gl.createBuffer()];
  gl.bindVertexArray(vao);
  const M = rel.M, edge = 720, v = new Float32Array((M * M + (edge + 1) * 2) * 6), idx = [], step = 2 / (M - 1), slopes = [];
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const k = j * M + i, H = (a, b) => rel.h[Math.min(M - 1, Math.max(0, b)) * M + Math.min(M - 1, Math.max(0, a))], gx = (H(i - 1, j) - H(i + 1, j)) / (2 * step), gy = (H(i, j - 1) - H(i, j + 1)) / (2 * step);
    v.set([i * step - 1, j * step - 1, rel.h[k] - rel.base, gx, gy, 0], k * 6);
    if (k % 7 === 0) slopes.push(Math.hypot(gx, gy));
    if (i < M - 1 && j < M - 1) { const e = Math.min(Math.abs(i * step - 1), Math.abs((i + 1) * step - 1)), n = Math.min(Math.abs(j * step - 1), Math.abs((j + 1) * step - 1)); if (Math.hypot(e, n) < 1.01) idx.push(k, k + 1, k + M, k + 1, k + M + 1, k + M); }
  }
  for (let i = 0; i <= edge; i++) { const a = i / edge * 2 * Math.PI, e = Math.sin(a), n = Math.cos(a), k = M * M + i * 2; v.set([e, n, rel.at(e, n) - rel.base, 0, 0, -1, e, n, -1, 0, 0, -1], k * 6); if (i < edge) idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  slopes.sort((a, b) => a - b);
  const boost = 0.55 / Math.max(12000, slopes[Math.floor(slopes.length * 0.93)]);   // gentle country is lit as if steeper, so its shape still shows
  gl.bindBuffer(gl.ARRAY_BUFFER, bufs[0]); gl.bufferData(gl.ARRAY_BUFFER, v, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bufs[1]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
  let tex = null;
  let ready = false;
  return {
    boost,
    skin(img) {
      if (tex) gl.deleteTexture(tex);   // a new one each time: re-filling the old one sometimes left black strips
      tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
      for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
      ready = true;
    },
    // cam from solid.js; K, ox, oy as the view's, in CSS pixels; sun {to, k}
    // km: the board's radius, for the texture of the ground close to; fade: thins out from there to the edge; bare: no sides; a: how solid
    draw({ cam, K, ox, oy, tall, sun, night, rings, ringA, real, lift = boost, fade = 0, bare = false, a = 1, km = 0 }) {
      if (!ready) return false;
      const [W, H] = size(), n = layer();
      if (n) { gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.BLEND); } else gl.disable(gl.BLEND);   // laid over what's there
      gl.bindVertexArray(vao); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform4f(u.v, cam.sy, cam.cy, cam.sp, cam.cp); gl.uniform4f(u.w, ox, oy, K, 0); gl.uniform2f(u.res, W, H); gl.uniform1f(u.tall, tall);
      gl.uniform4f(u.sun, ...sun.to, sun.k); gl.uniform1f(u.boost, lift * (real ? 0.6 : 1)); gl.uniform1f(u.night, night); gl.uniform1f(u.snow, real ? 0 : 1); gl.uniform1f(u.base, rel.base); gl.uniform1f(u.ringA, ringA); gl.uniform3f(u.rim, fade, bare ? 1 : 0, a);
      gl.uniform3f(u.look, real ? 1 : 0, km, 0);   // the painted ground is already night-coloured
      gl.uniform1fv(u.rings, Float32Array.from({ length: 6 }, (_, i) => rings[i] || 0));
      gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_INT, 0);
      return true;
    },
    drop() { ready = false; gl.deleteVertexArray(vao); for (const b of bufs) gl.deleteBuffer(b); if (tex) gl.deleteTexture(tex); },
  };
}
