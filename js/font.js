// The mockup's 5x7 dot font (columns, LSB = top row; bit 7 is a descender row).
// One entry per printable ASCII character from space to "z", plus the arrows,
// middle dot, degree sign and tilde the model's words use.
const F5 = `0000000000 00005f0000 0007000700 147f147f14 242a7f2a12 2313086462 3649562050 0008070300 001c224100 0041221c00 2a1c7f1c2a 08083e0808 0080703000 0808080808 0000606000 2010080402 3e5149453e 00427f4000 7249494946 2141494d33 1814127f10 2745454539 3c4a494931 4121110907 3649494936 464949291e 0000140000 0040340000 0008142241 1414141414 0041221408 0201590906 3e415d594e 7c1211127c 7f49494936 3e41414122 7f4141413e 7f49494941 7f09090901 3e41415173 7f0808087f 00417f4100 2040413f01 7f08142241 7f40404040 7f021c027f 7f0408107f 3e4141413e 7f09090906 3e4151215e 7f09192946 2649494932 03017f0103 3f4040403f 1f2040201f 3f4038403f 6314081463 0304780403 6159494d43 007f414141 0204081020 004141417f 0402010204 4040404040 0003070800 2054547840 7f28444438 3844444428 384444287f 3854545418 00087e0902 18a4a49c78 7f08040478 00447d4000 2040403d00 7f10284400 00417f4000 7c04780478 7c08040478 3844444438 fc18242418 18242418fc 7c08040408 4854545424 04043f4424 3c4040207c 1c2040201c 3c4030403c 4428102844 4c9090907c 4464544c44`.split(/\s+/);

export const GLYPHS = {};
F5.forEach((h, i) => { GLYPHS[String.fromCharCode(32 + i)] = h.match(/../g).map((x) => parseInt(x, 16)); });
GLYPHS['↑'] = [0x04, 0x02, 0x7f, 0x02, 0x04];
GLYPHS['↓'] = [0x10, 0x20, 0x7f, 0x20, 0x10];
GLYPHS['→'] = [0x08, 0x08, 0x2a, 0x1c, 0x08];
// heading arrows: filled heads (the climb/descent ones above are open), eight directions
GLYPHS['⬆'] = [0x04, 0x06, 0x3f, 0x06, 0x04];
GLYPHS['⬇'] = [0x08, 0x18, 0x3f, 0x18, 0x08];
GLYPHS['➡'] = [0x08, 0x08, 0x3e, 0x1c, 0x08];
GLYPHS['⬅'] = [0x08, 0x1c, 0x3e, 0x08, 0x08];
GLYPHS['⬈'] = [0x20, 0x10, 0x0a, 0x06, 0x0e];
GLYPHS['⬉'] = [0x0e, 0x06, 0x0a, 0x10, 0x20];
GLYPHS['⬊'] = [0x02, 0x04, 0x28, 0x30, 0x38];
GLYPHS['⬋'] = [0x38, 0x30, 0x28, 0x04, 0x02];
GLYPHS['·'] = [0, 0, 0x08, 0, 0];
GLYPHS['°'] = [0x07, 0x05, 0x07, 0x00, 0x00];   // degree: a 3x3 ring on the cap line, one dot after the digit
GLYPHS['~'] = [0x08, 0x04, 0x08, 0x10, 0x08];   // "~2h31": a small wave at mid height

// A character's columns; anything the font lacks shows as "?".
// a letter the font lacks falls back to its plain letter (é -> e, Í -> I: city names from the route data have accents), else '?'
export const glyph = (ch) => GLYPHS[ch] || GLYPHS[String(ch).normalize('NFD').replace(/[\u0300-\u036f]/g, '')[0]] || GLYPHS['?'];
export const ADVANCE = 6;   // 5 columns + 1 gap
