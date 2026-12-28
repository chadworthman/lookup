// The clouds over the model: a handful of real volumes (heaped, sheet, high wispy and dappled mid-level), each marched through on the GPU as seen from
// where the board is seen and lit from where the sun is, then stamped about by the view. As the board turns they're drawn again,
// one a frame, so they turn with it.
// A cloud's own space: x east, y north, z up, about 1 from its middle to its side; its base is at z = 0
export const KINDS = { heap: 0, sheet: 1, high: 2, mid: 3 };
export const PER = 4;          // shapes of each kind
export const REACH = 1.3;      // a picture shows this far from the cloud's middle, each way
const MID = 0.3;               // the height at the middle of the picture
const N = 32;                  // the noise repeats after this many cells

const VS = `#version 300 es
void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); gl_Position=vec4(p,0.,1.); }`;
const FS = `#version 300 es
precision highp float; precision highp sampler3D;
uniform sampler3D no; uniform vec4 v; uniform vec4 sun; uniform float size, night, kind, seed; uniform vec4 b[8]; out vec4 o;
float ns(vec3 p){ vec3 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return texture(no,(i+f+.5)/${N}.).r; }
float fbm(vec3 p){ return ns(p)*.5+ns(p*2.03+7.1)*.27+ns(p*4.1+3.7)*.15+ns(p*8.3+1.9)*.08; }
float dens(vec3 p){
 vec3 s=vec3(seed*5.3,seed*2.7,seed*3.9);
 if(kind>2.5){
  float e=1.-length(p.xy*vec2(.9,1.05)); if(e<=0.||abs(p.z-.1)>.2) return 0.;
  vec3 w=vec3(p.x*5.+.5*sin(p.y*3.+seed),p.y*7.5,p.z*5.); float f=ns(w+s)*.62+ns(w*2.1+s)*.28+ns(w*4.3)*.1, g=ns(vec3(p.xy*1.7,0.)+s);
  return clamp((f+g*.45-.66)*3.6,0.,1.)*smoothstep(0.,.5,e)*exp(-pow((p.z-.1)/.06,2.))*.62;
 }
 if(kind>1.5){
  float e=1.-length(p.xy*vec2(.85,1.15)); if(e<=0.) return 0.;
  vec3 w=p+vec3(0.,.16*sin(p.x*2.3+seed),0.); float f=fbm(vec3(w.x*1.5,w.y*7.,p.z*3.)+s), g=ns(vec3(p.xy*2.2,0.)+s);
  return clamp((f*.75+g*.5-.52)*2.6,0.,1.)*smoothstep(0.,.45,e)*exp(-pow((p.z-.12)/.055,2.))*.5;
 }
 if(p.z<-.02||p.z>1.) return 0.;
 float d=-1.;
 for(int i=0;i<8;i++){ vec3 q=(p-vec3(b[i].xy,b[i].z*.42))/vec3(b[i].w,b[i].w,b[i].z*.62); d=max(d,1.-length(q)); }
 if(d<-.45) return 0.;
 return clamp((d+(fbm(p*3.1+s)-.5)*1.25)*5.,0.,1.)*smoothstep(-.02,.07,p.z);
}
void main(){
 vec2 h=(gl_FragCoord.xy/size*2.-1.)*${REACH.toFixed(2)};
 vec3 R=vec3(v.y,-v.x,0.), U=vec3(v.x*v.z,v.y*v.z,v.w), T=vec3(-v.x*v.w,-v.y*v.w,v.z);
 vec3 at=vec3(0.,0.,${MID.toFixed(2)})+R*h.x+U*h.y, l=normalize(vec3(sun.xy,max(sun.z,.12)));
 float low=1.-smoothstep(.05,.45,sun.z);
 vec3 lamp=mix(vec3(1.05,1.03,1.),vec3(1.12,.86,.64),low)*sun.w, sky=mix(vec3(.56,.64,.75),vec3(.72,.82,.93),.35+.65*sun.w), c=vec3(0.);
 float through=1., st=2.8/52., jit=fract(sin(dot(gl_FragCoord.xy,vec2(12.99,78.23)))*43758.5), g=.4+.6*pow(max(0.,dot(l,-T)),6.);
 for(int i=0;i<52;i++){
  vec3 p=at+T*(1.4-(float(i)+jit)*st); float d=dens(p);
  if(d>.004){
   float s=0.; for(int j=1;j<5;j++) s+=dens(p+l*(.05*float(j*j)))*.05*float(2*j-1);
   float k=exp(-d*st*(kind>1.5?17.:15.)), beam=mix(exp(-s*5.5),exp(-s*1.1)*.55,.42);
   vec3 e=lamp*beam*(.78+.3*g)+sky*(.31+.16*smoothstep(0.,.55,p.z));
   c+=through*(1.-k)*e; through*=k; if(through<.01) break;
  }
 }
 float a=1.-through; c=min(c,vec3(a)); c=mix(c,vec3(.29,.36,.49)*a,.7*night); o=vec4(c,a);
}`;

// eight lobes of a heap on one flat base, [e, n, height, half-width]: a tall middle, shorter towards the sides
export function lobes(rnd, flat) {
  return Array.from({ length: 8 }, (_, i) => {
    const a = i * 2.4 + rnd() * 1.1, d = i ? 0.2 + 0.42 * rnd() : 0.06, tall = (i ? 0.75 - d * 0.7 + rnd() * 0.25 : 0.85) * (flat ? 0.45 : 1);
    return [Math.cos(a) * d * (flat ? 1.15 : 1), Math.sin(a) * d * 0.8, tall, (flat ? 0.42 : 0.34) + rnd() * 0.12 - d * 0.12];
  });
}

// null where there's no WebGL2 (the view then has its painted tufts)
export function cloudWorks(size, random) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false });
  if (!gl) return null;
  const pr = gl.createProgram();
  for (const [k, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const s = gl.createShader(k); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; } gl.attachShader(pr, s); }
  gl.linkProgram(pr); gl.useProgram(pr); gl.viewport(0, 0, size, size);
  const rn = random(4242), grain = Uint8Array.from({ length: N ** 3 }, () => rn() * 256);
  gl.bindTexture(gl.TEXTURE_3D, gl.createTexture()); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, N, N, N, 0, gl.RED, gl.UNSIGNED_BYTE, grain);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.LINEAR);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.REPEAT);
  const u = Object.fromEntries(['v', 'sun', 'size', 'night', 'kind', 'seed', 'b'].map((n) => [n, gl.getUniformLocation(pr, n)]));
  gl.uniform1f(u.size, size);
  const made = new Map();   // kind * PER + i -> { pic, key }
  let turn = 0;
  function make(at, cam, sun, night) {
    const kind = Math.floor(at / PER);
    gl.uniform4f(u.v, cam.sy, cam.cy, cam.sp, cam.cp); gl.uniform4f(u.sun, ...sun.to, sun.k); gl.uniform1f(u.night, night); gl.uniform1f(u.kind, kind); gl.uniform1f(u.seed, at + 1);
    gl.uniform4fv(u.b, new Float32Array(lobes(random(71 + at * 131), kind === KINDS.sheet).flat()));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    let m = made.get(at);
    if (!m) { m = { pic: document.createElement('canvas') }; m.pic.width = m.pic.height = size; m.c = m.pic.getContext('2d'); made.set(at, m); }
    m.c.globalCompositeOperation = 'copy'; m.c.drawImage(cv, 0, 0);
    return m;
  }
  return {
    pic: (kind, i) => made.get(kind * PER + i)?.pic,
    // the pictures of these kinds brought up to date: all of them at first, then one a call. true while some are behind
    see(kinds, cam, sun, night) {
      if (gl.isContextLost()) return false;
      const key = [cam.sy, cam.cy, cam.sp, ...sun.to, sun.k, night].map((n) => n.toFixed(3)).join(), all = kinds.flatMap((k) => Array.from({ length: PER }, (_, i) => k * PER + i));
      for (const at of all) if (!made.has(at)) make(at, cam, sun, night).key = key;
      const old = all.filter((at) => made.get(at).key !== key);
      if (old.length) make(old[turn++ % old.length], cam, sun, night).key = key;
      return old.length > 1;
    },
    // where the middle of a cloud's picture falls above its base, in its own units
    mid: MID,
    drop() { gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  };
}
