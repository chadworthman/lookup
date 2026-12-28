// Side views of aircraft, drawn from their real proportions: nose right, 100 units long, centred on 0,0.
// Lengths are the FAA Aircraft Characteristics Database's where it has the type, else the maker's published figure (also used
// for five FAA rows that look wrong: B773, which repeats the 777-200's, E135, C340, CN35, CVLT). Fuselage and engine sizes are per family.
// A family: kind, fuselage height (m), nacelle height (m), options; then its types as CODElength (m).
// kinds: w2/w4 jets under the wing, w3 two under + one in the tail, r2/r3 on the tail, h2/h4/h6 under a high wing,
// ph/pl turboprops or piston twins on a high/low wing (n: 4 engines), and drawn shapes (SMALL) for the small ones.
// options: T T-tail (<1: that far up the fin), wl winglets, hump upper deck from there forward, fh fin height, big a cargo bulge
const FAMILIES=[
['w2',4.1,2.1,{wl:1},'A318 31.4 A319 33.8 A320 37.6 A321 44.5'],
['w2',4.1,2.6,{wl:1},'A19N 33.8 A20N 37.6 A21N 44.5 C919 38.9'],
['w2',4,1.3,{},'B732 30.5'],
['w2',4,1.9,{},'B733 33.4 B734 36.5 B735 31 B736 31.2'],
['w2',4,2,{wl:1},'B737 33.6 B738 39.5 B739 42.1'],
['w2',4,2.3,{wl:1},'B37M 35.6 B38M 39.5 B39M 42.2 B3XM 43.8'],
['w2',4,2.6,{},'B752 47.3 B753 54.4 T204 46.1'],
['w2',5.2,2.9,{},'B762 48.5 B763 54.9 B764 61.4'],
['w2',6.2,3.8,{},'B772 63.7 B77L 63.7 B773 73.9 B77W 73.9 B778 69.8 B779 76.7'],
['w2',5.9,3.4,{},'B788 56.7 B789 62.8 B78X 68.3'],
['w2',5.6,2.9,{},'A306 54.1 A310 46.7'],
['w2',5.6,2.9,{big:1},'A3ST 56.2 A337 63.1'],
['w2',5.6,3,{wl:1},'A332 58.8 A333 63.7'],
['w2',5.6,3.5,{wl:1},'A338 58.8 A339 63.7'],
['w2',6,3.6,{wl:1},'A359 66.8 A35K 73.8'],
['w2',3.7,2.3,{},'BCS1 35 BCS3 38.7'],
['w2',3.3,1.7,{wl:1},'E170 29.9 E175 31.7 E75L 32.3 E75S 31.7 SU95 29.9'],
['w2',3.3,1.8,{wl:1},'E190 36.2 E195 38.7'],
['w2',3.3,2.2,{},'E290 36.2 E295 41.5'],
['w4',5.6,2.3,{wl:1},'A343 63.7'],['w4',5.6,2.9,{wl:1},'A345 67.9 A346 75.4'],
['w4',8.4,3.5,{fh:1.45},'A388 72.7'],
['w4',6.5,2.8,{hump:.8},'B741 70.7 B742 70.7'],['w4',6.5,2.8,{hump:.68},'B743 70.7 B74D 70.7'],['w4',6.5,2.8,{hump:.68,wl:1},'B744 70.7'],
['w4',6.5,2.8,{hump:.8},'B74R 70.7'],['w4',6.5,2.8,{hump:.62,fh:1.9},'B74S 56.3'],['w4',6.5,3.2,{hump:.6},'B748 76.3'],
['w4',6.5,2.8,{big:1},'BLCF 71.7'],
['w4',3.9,1.5,{},'B701 44.1 B703 46.6 B720 41.7 DC85 45.9 DC86 57.1 DC87 57.2 K35R 41.5'],
['w4',6,2.7,{},'IL86 59.5'],['w4',6,2.7,{wl:1},'IL96 55.3'],
['w3',6,2.9,{wl:1},'MD11 61.2'],['w3',6,2.9,{},'DC10 55.5 L101 54.2'],
['r2',2.7,1.4,{T:1},'CRJ1 26.8 CRJ2 26.8'],['r2',2.7,1.5,{T:1},'CRJ7 32.5 CRJ9 36.2 CRJX 39.1'],
['r2',2.3,1.5,{T:1},'E135 26.3 E35L 26.3 E145 29.9 ER4 29.9 E45X 29.9'],
['r2',3.6,1.9,{T:1},'B712 37.8 MD90 46.5 ARJ21 33.5'],['r2',3.6,1.7,{T:1},'MD81 45 MD82 45 MD83 45.1 MD87 39.7 MD88 45'],
['r2',3.6,1.4,{T:1},'DC91 31.8 DC93 36.4 DC94 38.3 DC95 40.7 BA11 28.5'],
['r2',3.3,1.7,{T:1},'F28 29.6 F70 30.9 F100 35.5 T134 37.1'],
['r2',3.8,2.2,{T:1},'VC10 48.4 IL62 53.1'],
['r3',4,1.4,{T:1},'B722 46.7 T154 47.9 YK42 36.4'],['r3',2.6,1.1,{T:1},'YK40 20.4'],
['r2',1.6,.8,{T:1},'C25A 14.5 C25B 15.6 C25C 16.2 C25M 13 C525 13 C526 13 C510 12.4 E50P 12.8 E55P 15.6 PRM1 14 EA50 10.1 SJ30 14.3'],
['r2',1.8,.9,{},'C500 13.3 C501 13.3 C550 14.4 C551 14.5 C560 14.9'],['r2',1.8,1,{T:.35},'C56X 16'],
['r2',1.9,1.1,{T:1},'C650 16.9 C750 22 GALX 19 G280 20.4 E545 19.7 E550 20.7 BE40 14.8 PC24 16.9'],['r2',2,1.1,{T:.4},'C680 19.4 C68A 19'],['r2',2.1,1.3,{T:1},'C700 22.3'],
['r2',1.7,.9,{T:1},'LJ23 13.2 LJ24 13.2 LJ25 14.5 LJ28 14.5 LJ31 14.8 LJ35 14.8 LJ40 16.9 LJ45 17.7 LJ55 16.8 LJ60 17.9 LJ70 17.1 LJ75 17.7'],
['r2',1.9,1,{T:.35},'H25A 15.4 H25B 15.6 H25C 16.4 ASTR 16.9 G150 17.3'],
['r2',2.4,1.2,{T:1},'CL30 21 CL35 20.9'],['r2',2.7,1.3,{T:1},'CL60 20.9 CL64 20.9'],
['r2',2.5,1.3,{T:1},'GLF2 24.4 GLF3 25.3 GLF4 26.9'],['r2',2.6,1.6,{T:1},'GLF5 29.4 GLF6 30.4 GL5T 29.5 GL6T 30.3 GLEX 30.3 GL7T 33.8'],
['r2',2.1,1,{T:.45},'FA10 13.9 FA20 17.2 F2TH 20.2'],['r2',2.7,1.3,{T:.45},'FA5X 25.2 FA6X 25.7'],
['r3',2.2,.9,{T:.5},'FA50 18.5 F900 20.2 FA7X 23.4 FA8X 24.4'],
['hj',1.7,.8,{T:1},'HDJT 12.5'],
['h4',3.6,1.3,{T:1},'B461 26.2 B462 28.6 B463 31 RJ70 26.2 RJ85 28.6 RJ1H 31'],
['h4',6.8,2.6,{T:1,fh:1},'C17 53'],['h4',4.8,1.9,{T:1},'IL76 46.6'],['h4',7.6,2.8,{fh:1},'A124 68.9'],['h6',7.6,2.8,{fh:.95},'A225 84'],
['h2',3.4,1.7,{T:1},'A148 29.1 A158 34.4'],['h2',4.2,2,{T:1},'E390 35.2'],['h2',3,1.6,{T:1},'J328 21.2 BER2 32'],
['ph',2.7,0,{T:1},'DH8A 22.3 DH8B 22.3 DH8C 25.7 DH8D 32.8 D328 21.3'],['ph',2.7,0,{T:1,n:4},'DHC7 24.5'],
['ph',2.9,0,{T:.85},'AT43 22.7 AT44 22.7 AT45 22.7 AT46 22.7 AT72 27.2 AT73 27.2 AT75 27.2 AT76 27.2'],
['ph',2.7,0,{},'F27 25.1 F50 25.2 AN24 23.5 AN26 23.8 AN30 24.3 AN32 23.7 MA60 24.7 CN35 21.4'],
['ph',2.2,0,{},'AN28 13.1 SH33 17.7 SH36 21.6 DHC4 22.1'],['ph',1.8,0,{},'D228 16.6 DHC6 15.8 Y12 14.9'],['ph',1.7,0,{},'BN2P 10.9 BN2T 10.9'],
['ph',2.6,0,{},'CL2T 19.8'],['ph',1.6,0,{},'AC50 11.2 AC90 13.5 AC95 13.1 MU2 12'],
['ph',4.4,0,{n:4},'C130 29.8 AN12 34'],['ph',5.4,0,{T:1,n:4},'A400 45.1'],
['pl',2.3,0,{},'SF34 19.7 SB20 27.3 E120 20 JS41 19.3 CVLP 24.1 CVLT 24.8 DC3 19.7'],['pl',2.6,0,{},'A748 20.4 ATP 26 C46 23.3'],
['pl',3.3,0,{n:4},'DC6 30.7 L188 31.8 IL18 35.9'],
['pl',1.8,0,{},'E110 15.3 JS31 14.4 JS32 14.4 BE99 13.6'],['pl',1.7,0,{T:1},'B190 17.6'],['pl',1.7,0,{},'SW3 12.9 SW4 18.1 SWM 18.1'],
['pl',1.6,0,{T:1},'B350 14.2 BE30 14.2 BE20 13.4 PAY3 13.2 PAY4 13.2'],['pl',1.5,0,{},'BE10 12.2 BE9L 10.8 BE9T 10.8 BE80 10.8 BE88 10.8 BE18 10.8 C425 10.9 C441 11.9 PAY1 10.6 PAY2 10.6'],
['tw',0,0,{},'C310 9.8 C340 10.5 C402 11.1 C404 12 C414 11.1 C421 11.1 BE50 9.6 BE55 8.5 BE56 8.5 BE58 9.1 BE60 10.3 PA27 9.5 PA31 9.9 PA34 8.7 DA62 9.2'],
['tt',0,0,{},'BE76 8.8 PA44 8.4 DA42 8.6'],
['hi',0,0,{},'C150 7.3 C152 7.3 C162 6.9 C172 8.3 C177 8.3 C182 8.8 C205 8.6 C206 8.6 C207 9.6 C210 8.6'],
['td',0,0,{},'C180 7.8 C185 7.8 C195 8.3 PA11 7.3 PA12 6.9 PA18 6.9 PA22 6.2 DHC2 9.2 DH2T 10.4 DHC3 12.8 PC6T 11'],
['cv',0,0,{},'C208 11.5 KODI 10.4'],['pp',0,0,{},'C337 9.1'],
['lo',0,0,{},'AA5 6.7 B36T 8.9 BE19 7.8 BE23 7.8 BE24 7.8 BE33 8.1 BE35 7.7 BE36 8.4 BT36 8.4 COL3 7.7 COL4 7.7 DR40 7 G115 7.4 LNC4 7.6 M20J 7.5 M20P 8.2 M20T 8.2 P28A 7.3 P28B 7.5 P28R 7.5 PA24 7.6 PA25 7.6 PA28 7.3 PA32 8.4 PA46 8.8 RV10 7.4 RV12 6.1 RV6 6.2 RV7 6.2 RV8 6.4 RV9 6.2 S22T 7.9 SR20 7.9 SR22 7.9 TB20 7.7 TRIN 7.7'],
['lt',0,0,{},'P28T 7.5 P32R 8.4 PA38 7 BE77 7.3 DA40 8 PC12 14.4'],
['st',0,0,{},'EPIC 11 M600 9 P46T 9 PC21 11.2 TBM7 10.6 TBM8 10.6 TBM9 10.7 L39 12.1'],
['ca',0,0,{},'P180 14.4 STAR 14.1 VELO 6'],['bi',0,0,{},'BE17 8.2'],['gl',0,0,{},'GLID 7.5 G109 8.1'],['ul',0,0,{},'ULAC 6'],
['ba',0,0,{},'BALL 18'],['gy',0,0,{},'GYRO 5'],
['hs',0,0,{},'R22 8.8 R44 11.7 R66 11.7 HUCO 9.4 B06 11.8 B06T 13'],
['hm',0,0,{},'AS50 12.9 AS55 12.9 B407 12.7 B427 13 B429 13.1 B105 11.9 B222 15 B230 15.4 B430 15.3 S76 16'],
['hf',0,0,{},'EC20 11.5 EC30 12.6 EC35 12.2 EC45 13 EC55 14.3 EC75 15.7 AS65 13.7'],
['hb',0,0,{},'B212 17.4 B412 17.1 AS32 18.7 EC25 19.5 H60 19.8 S61 22.1 S92 20.9 MI8 25.2 MI24 21.4'],
['ht',0,0,{},'H47 30.1'],
];
export const PLANES={};
for(const[k,D,e,o,types]of FAMILIES){const t=types.split(' ');for(let i=0;i<t.length;i+=2)PLANES[t[i]]={k,D,e,L:+t[i+1],...o}}
const n=v=>+v.toFixed(2);
// The small ones, drawn by hand in a 100 x 40 box (nose right), sharing their parts
const HI_BODY='<path d="M1 20L3 17 38 15 47 7H66L74 15 94 17Q98 18 98 22 98 28 92 29L52 30 3 22Z"/><path d="M1 21-2 2H5L20 17Z"/><path class="d" d="M42 7.500Q42 3 52 3L67 4Q71 5.500 69 7.500ZM-3 17H11V19.500H-3Z"/>',
 PROP='<path class="t" d="M99.500 8V37"/>',
 LO_BODY='<path d="M1 19 3 16 36 14Q46 5 57 6 66 7 72 14L93 16Q98 17 98 21 98 28 91 29L50 30 3 21Z"/>',FIN='<path d="M1 20-2 0H5L21 16Z"/>',LO_WING='<path class="d" d="M33 27H70Q68 31 60 31H38Z"/>',
 TAIL='<path class="d" d="M-3 15H12V17.500H-3Z"/>',TTAIL='<path class="d" d="M-6 -1H11L10 1.500H-5Z"/>',
 TWIN='<path d="M1 19 3 16 34 12Q44 5 60 6 70 8 77 14L94 18Q100 21 94 25 86 29 74 29L46 29 3 21Z"/>',NAC='<path class="d" d="M32 27H70L76 23Q80 22 81 25 80 30 70 30L58 32 38 30Z"/><path class="t" d="M81.500 14V37"/>',
 ROTOR='<path class="t" d="M14 3H104M59 3V9"/>',SKIDS='<path class="l" d="M46 43H90Q94 43 95 40M58 37 56 43M80 37 82 43"/>',TROT='<path class="t" d="M-4 5 8 17M8 5-4 17"/>',
 HBODY='<path d="M50 10Q58 7 72 10 91 13 96 25 97 36 84 37H56Q47 35 42 23L5 16 0 5H6L14 12 48 14Z"/><path class="d" d="M76 14Q88 16 92 25H76Z"/>';
const SMALL={
hi:HI_BODY+'<path class="l" d="M60 7 57 28M57 29 54 36M88 29V36"/><circle class="d" cx="54" cy="37" r="3.400"/><circle class="d" cx="88" cy="37" r="3"/>'+PROP,
td:HI_BODY+'<path class="l" d="M62 7 66 28M70 28 73 36M5 22 3 27"/><circle class="d" cx="73" cy="37" r="4"/><circle class="d" cx="3" cy="28" r="1.600"/>'+PROP,
cv:'<path d="M1 18 3 14 38 11 48 7H70L78 13 95 17Q98 18 98 22 98 28 92 29L48 31 3 21Z"/><path d="M1 19-2-3H6L20 13Z"/><path class="d" d="M42 7.500Q42 3 52 3L68 4Q72 5.500 70 7.500ZM-4 14H12V16.500H-4ZM46 31H82L78 36H52Z"/><path class="l" d="M60 7 58 29M56 34 54 38M90 29V37"/><circle class="d" cx="54" cy="39" r="3"/><circle class="d" cx="90" cy="38" r="2.600"/>'+PROP,
pp:'<path d="M42 14 50 7H68L76 14 94 17Q98 18 98 22 98 27 92 28L48 29 36 24 34 17Z"/><path class="d" d="M42 7.500Q42 3 52 3L67 4Q71 5.500 69 7.500ZM40 12 4 10V12.500L40 16Z"/><path d="M4 14-1-1H6L16 11Z"/><path class="t" d="M99.500 8V37M33 9V32"/>',
lo:LO_BODY+FIN+LO_WING+TAIL+PROP,
lt:LO_BODY+FIN+LO_WING+TTAIL+PROP,
st:'<path d="M1 18 3 15 38 13Q48 7 60 8L70 14 93 17Q99 20 93 25L82 28 50 29 3 20Z"/><path d="M1 19-2-1H5L23 15Z"/>'+LO_WING+TAIL+'<path class="t" d="M97.500 6V36"/>',
tw:TWIN+FIN+TAIL+NAC,tt:TWIN+FIN+TTAIL+NAC,
ca:'<path d="M4 17 20 12Q50 6 74 13L99 23Q88 27 60 27L20 25Z"/><path d="M12 16 2-3H9L26 13Z"/><path class="d" d="M8 25H46L40 28H12ZM86 23H98V24.800H86ZM-2-3H13V-1H-2Z"/><path class="t" d="M6 10V34"/>',
bi:LO_BODY+FIN+TAIL+'<path class="d" d="M46 2H76L74 5H48ZM40 29H70L68 32H42Z"/><path class="l" d="M52 4 48 30M70 4 64 30M66 31 68 37"/><circle class="d" cx="68" cy="38" r="3.400"/>'+PROP,
gl:'<path d="M0 18 40 15Q60 9 78 12 96 16 100 21 92 27 74 27 56 26 44 20L0 20Z"/><path d="M1 20-1 4H6L13 18Z"/><path class="d" d="M-4 3H11V5H-4ZM42 15H68L64 17.500H46ZM72 13Q88 14 94 19H70Z"/>',
ul:'<path class="d" d="M18 6Q50-2 82 8L80 11Q50 4 20 9Z"/><path class="l" d="M50 6 46 34M50 6 72 34M40 34H78M4 18 48 26M4 8V20"/><path d="M50 24Q62 20 74 32H50Z"/><circle class="d" cx="48" cy="37" r="3"/><circle class="d" cx="76" cy="37" r="3"/><path class="t" d="M40 14V34"/>',
ba:'<path d="M50-40C82-40 92-18 86 2 80 20 64 30 58 38H42C36 30 20 20 14 2 8-18 18-40 50-40Z"/><path class="d" d="M50-40C62-40 68-18 64 4 61 20 55 30 54 38H46C45 30 39 20 36 4 32-18 38-40 50-40ZM43 46H57L56 56H44Z"/><path class="l" d="M43 38 44 47M57 38 56 47"/>',
gy:'<path d="M34 26Q48 16 70 20 86 24 88 33H40Z"/><path class="d" d="M2 14H14L18 32H8Z"/><path class="l" d="M12 31H42M50 20 47 3M42 38H86"/><path class="t" d="M4 3H92M32 12V36"/><circle class="d" cx="46" cy="38" r="3"/><circle class="d" cx="82" cy="38" r="3"/>',
hs:'<path d="M54 14Q64 9 78 14 94 20 96 29 94 37 80 37H58Q50 32 48 22L4 15V12.500L50 15Z"/><path d="M4 20 0 4H6L12 14Z"/><path class="d" d="M74 15Q90 19 94 29H72Z"/><path class="t" d="M14 0H104M60 0V13"/>'+SKIDS,
hm:HBODY+ROTOR+TROT+SKIDS,
hf:'<path d="M50 9Q58 6 72 9 92 13 97 26 97 37 84 37H56Q47 34 42 22L16 17 48 13Z"/><path d="M0 1H9L20 14 18 25 6 26-1 17Z"/><circle class="d" cx="8" cy="17" r="6.500"/><path class="d" d="M74 13Q90 16 94 27H74Z"/>'+ROTOR+SKIDS,
hb:'<path d="M36 12Q44 5 66 6 74 7 77 12 94 16 98 27 97 35 88 35H42Q32 30 28 22L6 17-2 1H5L16 13Z"/><path class="d" d="M82 15Q92 18 95 26H82ZM40 11Q48 6 64 7L72 12Z"/><path class="t" d="M8 1H106M57 1V7M-6-4 6 8M6-4-6 8"/><path class="l" d="M76 35V39M36 28V38"/><circle class="d" cx="76" cy="40" r="3"/><circle class="d" cx="36" cy="40" r="3"/>',
ht:'<path d="M4 2H20L26 13H74L80 9H90L98 22Q100 32 90 33H14Q4 31 4 20Z"/><path class="d" d="M84 13 95 22 96 27H84ZM18 28H76V33H18Z"/><path class="t" d="M-22-1H44M54 5H118M12-1V3M86 5V9"/><circle class="d" cx="20" cy="36" r="3"/><circle class="d" cx="78" cy="36" r="3"/>'};
const HELI=/^h[smfbt]$/;
const cache={};
// type: ICAO code. One we don't have borrows the nearest thing: a helicopter if it is one, an airliner for an airline, else a Cessna
export function plane(type,{heli=false,airline=false}={}){
 const code=PLANES[type]?type:heli?'B407':airline?'A320':'C172';
 if(cache[code])return cache[code];
 const s=PLANES[code],{k,L}=s;
 if(SMALL[k])return cache[code]={L,up:k==='ba'?.6:.22,dn:k==='ba'?.36:HELI.test(k)?.24:.22,svg:`<g transform="translate(-50 -20)">${SMALL[k]}</g>`};
 const u=100/L,D=s.D*u,r=D/2,X=f=>n(f*100-50),N=n;            // everything below in 1/100ths of the length
 const e=(s.e||0)*u,prop=k[0]==='p',high=k==='ph'||k==='h4'||k==='h2'||k==='h6',rear=k==='r2'||k==='r3';
 const nl=D*(prop?1.05:1.35),tc=Math.min(36,D*3.1),fh=D*(s.fh||(s.T?1.35:prop?1.65:1.65)),cr=D*(prop?1.75:1.55),ct=D*(s.T?.85:.55),xr=-46,off=D*(prop?.05:.55);
 let o='',d='',t='';
 o+=`<path d="M-50 ${N(-r*.62)}C${N(-50+tc*.35)} ${N(-r*.9)} ${N(-50+tc*.6)} ${N(-r)} ${N(-50+tc)} ${N(-r)}H${N(50-nl)}C${N(50-nl*.5)} ${N(-r)} ${N(50-nl*.28)} ${N(-r*.42)} ${N(50-nl*.08)} ${N(-r*.05)}Q50 ${N(r*.2)} ${N(50-nl*.05)} ${N(r*.45)}C${N(50-nl*.3)} ${N(r*.95)} ${N(50-nl*.6)} ${N(r)} ${N(50-nl)} ${N(r)}H${N(-50+tc)}C${N(-50+tc*.62)} ${N(r)} ${N(-50+tc*.3)} ${N(r*.05)} -50 ${N(-r*.3)}Z"/>`;
 if(s.hump){const h=s.hump;o+=`<path d="M${X(h-.07)} ${N(-r*.98)}C${X(h-.02)} ${N(-r*1.42)} ${X(h)} ${N(-r*1.46)} ${X(h+.04)} ${N(-r*1.46)}H${X(.9)}C${X(.945)} ${N(-r*1.4)} ${X(.965)} ${N(-r*.75)} ${X(.99)} ${N(-r*.1)}L${X(.9)} 0H${X(h)}Z"/>`}
 o+=`<path d="M${N(xr+cr+(prop?D*.5:0))} ${N(-r*.95)}L${N(xr+cr*(prop?.72:.9))} ${N(-r*1.12)}L${N(xr-off+ct)} ${N(-r-fh)}H${N(xr-off)}L${N(xr+D*.08)} ${N(-r*.5)}Z"/>`;
 if(s.T){const y=s.T<1?-r-fh*s.T:-r-fh,x=xr-off-D*.35;d+=`<path d="M${N(x)} ${N(y-D*.05)}L${N(x+D*1.5)} ${N(y-D*.02)}Q${N(x+D*1.6)} ${N(y+D*.05)} ${N(x+D*1.4)} ${N(y+D*.1)}L${N(x+D*.1)} ${N(y+D*.03)}Z"/>`}
 else d+=`<path d="M${N(xr+D*1.25)} ${N(-r*.3)}L${N(xr-D*.05)} ${N(-r*.72)}H${N(xr-D*.3)}L${N(xr+D*.2)} ${N(-r*.2)}Z"/>`;
 // cargo bulge: the whole top of the fuselage, down to the cockpit
 if(s.big)o+=`<path d="M${X(.12)} ${N(-r*.8)}C${X(.2)} ${N(-r*2.1)} ${X(.28)} ${N(-r*2.3)} ${X(.4)} ${N(-r*2.3)}H${X(.72)}C${X(.83)} ${N(-r*2.3)} ${X(.86)} ${N(-r*1.3)} ${X(.9)} ${N(-r*.7)}Z"/>`;
 // wing, seen edge on: root to tip, rising with its dihedral
 const wy=high?-r*1.02:r*.62;
 if(high)d+=`<path d="M${X(.41)} ${N(wy)}Q${X(.5)} ${N(wy-D*.2)} ${X(.575)} ${N(wy-D*.02)}L${X(.56)} ${N(wy+D*.08)}H${X(.42)}Z"/>`;
 else{const a=rear?[.52,.36,.27,.3]:[.6,.42,.345,.375],ty=wy-D*(rear?.22:.38);d+=`<path d="M${X(a[0])} ${N(wy)}L${X(a[3])} ${N(ty)}H${X(a[2])}L${X(a[1])} ${N(wy+D*.12)}Z"/>`;if(s.wl||rear)d+=`<path d="M${X(a[3])} ${N(ty+D*.03)}L${N(X(a[2])+D*.02)} ${N(ty-D*(rear?.32:.5))}H${N(X(a[2])-D*.1)}L${X(a[2])} ${N(ty+D*.03)}Z"/>`}
 // nacelle: front lip at x, going back
 const pod=(x,y,h,len)=>`<path d="M${N(x)} ${N(y-h*.46)}Q${N(x+h*.09)} ${N(y)} ${N(x)} ${N(y+h*.46)}C${N(x-len*.3)} ${N(y+h*.56)} ${N(x-len*.6)} ${N(y+h*.42)} ${N(x-len)} ${N(y+h*.17)}V${N(y-h*.25)}C${N(x-len*.6)} ${N(y-h*.52)} ${N(x-len*.3)} ${N(y-h*.55)} ${N(x)} ${N(y-h*.46)}Z"/>`;
 if(k==='w2'||k==='w3')d+=pod(X(.635),r+e*.22,e,e*1.75);
 if(k==='w4')d+=pod(X(.65),r+e*.25,e,e*1.75)+pod(X(.535),r*.55+e*.3,e*.96,e*1.7);
 if(k==='h2')d+=pod(X(.6),-r*.62,e*1.1,e*2.3);
 if(k==='h6')d+=pod(X(.49),-r*.8,e,e*1.8);
 if(k==='hj')d+=pod(X(.42),-r*1.55,e*1.05,e*2.6);
 if(k==='h4'||k==='h6')d+=pod(X(.6),-r*.62,e*1.1,e*2.1)+pod(X(.525),-r*.72,e,e*1.9);
 if(rear)d+=pod(X(.33),-r*.3,e*1.08,e*2.7);
 if(k==='r3')o+=pod(xr+D*1.75,-r-e*.42,e,D*1.7);
 if(k==='w3')o+=pod(xr+D*1.3,-r-e*.62,e,D*1.35);
 if(prop){const hi=k==='ph',P=(x,y)=>{const z=(hi?3.9:2.6)*u*(s.L<18&&hi?.7:1);d+=`<path d="M${X(x)} ${N(y-D*.1)}Q${N(X(x)+D*.18)} ${N(y)} ${X(x)} ${N(y+D*.1)}L${N(X(x)-D*.4)} ${N(y+D*.24)}L${X(x-.24)} ${N(y+D*.08)}V${N(y-D*.1)}L${N(X(x)-D*.4)} ${N(y-D*.2)}Z"/>`;t+=`<path class="t" d="M${N(X(x)+D*.06)} ${N(y-z/2)}V${N(y+z/2)}"/>`};
  P(hi?.645:.72,hi?-r*.8:r*.3);if(s.n===4)P(hi?.6:.64,hi?-r*.95:r*.1)}
 const win=`<path class="w" d="M${N(-50+tc*.95)} ${N(-r*.25)}H${N(50-nl*1.15)}"/>${s.D>8?`<path class="w" d="M${N(-50+tc)} ${N(-r*.62)}H${N(50-nl*1.2)}"/>`:''}<path class="d" d="M${N(50-nl*.42)} ${N(-r*(s.hump?1.1:.6))}l${N(-nl*.2)} 0l0 ${N(r*.24)}l${N(nl*.28)} 0Z"/>`;
 return cache[code]={L,up:n((s.big?Math.max(r*2.3,r+fh):r+fh)/100),dn:n((r+(k[0]==='w'?e*.8:0))/100),svg:`${o}<g class="d">${d}</g>${t}<g class="dt">${win}</g>`};
}
