// Run "node scripts/utility-design.mjs" to rebuild standalone Worker assets.
// No runtime shared host dependencies. Local SVG art only, no analytics.
import {copyFile, readFile, writeFile} from "node:fs/promises"

const apps = {
  "batch-rename":     ["#2957c1", "#9abfff", "folder", "table"],
  "borrow-log":       ["#12735c", "#79dfb7", "tag", "book"],
  "budget-split":     ["#186675", "#75d6cf", "people", "chart"],
  "business-lineup":  ["#344eb3", "#90afff", "shop"],
  "club-calendar":    ["#a14b12", "#ffbc57", "calendar", "clock"],
  "fix-log":          ["#b4472f", "#ff927a", "pencil", "tool"],
  "print-fit":        ["#7842ba", "#c8a2f8", "sliders", "tiles"],
  "repair-board":     ["#28599b", "#86b7fa", "pencil", "tool"],
  "restaurant-shift": ["#b83e3d", "#ff8a7c", "pencil", "list"],
  "store-counts":     ["#43682d", "#b4de75", "box", "list"],
  "what-changed":     ["#6749bf", "#b7a9ff", "doc", "pencil"]
}
const paths = {
  calendar:"M4 5H20V21H4Z M4 10H20 M8 3V7 M16 3V7 M8 14H10 M14 14H16 M8 17H10",
  clock:"M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12Z M12 6V12L16 15",
  share:"M9 11L16 7 M9 13L16 17 M9 12A3 3 0 1 1 3 12A3 3 0 1 1 9 12Z M21 5A3 3 0 1 1 15 5A3 3 0 1 1 21 5Z M21 19A3 3 0 1 1 15 19A3 3 0 1 1 21 19Z",
  folder:"M2 19V5Q2 4 4 4H9L12 7H20Q22 7 22 9V19Q22 20 20 20H4Q2 20 2 19Z M2 10H22",
  plus:"M12 4V20 M4 12H20",
  paper:"M5 2H14L19 7V22H5Z M13 2V8H19 M8 12H15 M8 16H13",
  people:"M14 7A4 4 0 1 1 6 7A4 4 0 1 1 14 7 M3 21V19Q3 14 10 14T17 19V21 M17 4Q22 7 17 10 M19 14Q22 15 22 20",
  table:"M3 4H21V20H3Z M3 9H21 M3 14H21 M10 9V20",
  box:"M3 7L12 2L21 7V17L12 22L3 17Z M3 7L12 12L21 7 M7 5L16 10 M12 12V22",
  download:"M12 2V15 M6 10L12 16L18 10 M3 16V21H21V16",
  upload:"M12 16V3 M6 8L12 2L18 8 M3 16V21H21V16",
  pencil:"M3 21L4 15L17 2L22 7L9 20Z M14 6L18 10",
  list:"M10 5H21 M10 12H21 M10 19H21 M2 5L4 7L7 3 M2 12L4 14L7 10 M2 19L4 21L7 17",
  chart:"M10 3A9 9 0 1 0 21 14H10Z M14 2V10H22A9 9 0 0 0 14 2Z",
  sliders:"M3 5H7 M11 5H21 M3 12H13 M17 12H21 M3 19H7 M11 19H21 M7 3H11V7H7Z M13 10H17V14H13Z M7 17H11V21H7Z",
  tag:"M3 3H12L22 13L13 22L3 12Z M9 8A1 1 0 1 1 7 8A1 1 0 1 1 9 8Z",
  book:"M6 21Q3 21 3 18V6Q3 3 6 3H20V21Z M3 18Q3 15 6 15H20 M8 7H15 M8 10H12",
  tool:"M3 17L11 9Q10 2 17 2L14 6L18 10L22 7Q22 14 15 13L7 21Q4 23 3 19Z",
  tiles:"M3 3H10V10H3Z M3 14H10V21H3Z M14 3H21V10H14Z M14 14H21V21H14Z",
  copy:"M8 8H21V21H8Z M4 16H3V3H16V4",
  arrow:"M5 19L19 5 M5 5H19V19",
  check:"M3 12L9 18L21 6",
  compare:"M3 7H21L17 3 M21 17H3L7 21",
  shop:"M4 10V21H20V10 M2 10L5 3H19L22 10Z M9 21V14H15V21",
  sun:"M17 12A5 5 0 1 1 7 12A5 5 0 1 1 17 12 M12 2V4 M12 20V22 M2 12H4 M20 12H22 M5 5L6 6 M18 18L19 19 M5 19L6 18 M18 6L19 5"
}
const icon = (name,stroke="black") => 'url("data:image/svg+xml,'+encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="none" stroke="'+stroke+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="'+paths[name === "doc"?"paper":name]+'"/></svg>'
)+'")'
const navy="#213459", cream="#fffdf3", gold="#ffca4c", mint="#66d8b6", coral="#ff8368", sky="#7eb9fa"
const rect=(x,y,w,h,c,r=6)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'"/>'
const disk=(x,y,r,c)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>'
const path=(d,c="none")=>'<path fill="'+c+'" d="'+d+'"/>'
const group=(t,s)=>'<g transform="'+t+'">'+s+'</g>'
const star=(x,y,r,c)=>group('translate('+x+' '+y+') scale('+r+')',path("M0 -13Q1 -2 12 0Q1 2 0 13Q-1 2 -12 0Q-1 -2 0 -13Z",c))
const pencil=()=>group("translate(209 17) rotate(35)",rect(0,0,20,119,gold,5)+path("M0 108H20L10 136Z",cream)+path("M6 126H14L10 136Z",navy)+rect(0,0,20,23,coral,5)+rect(-1,16,22,10,cream,1)+path("M10 26V106"))
const doc=(c)=>path("M0 0H63L87 23V108H0Z",c)+path("M63 0V23H87",cream)+path("M15 35H68 M15 48H60 M15 61H68 M15 74H49")
const coin=(x,y,r=1)=>group("translate("+x+" "+y+") scale("+r+")",disk(3,3,21,"#e69a24")+disk(0,0,21,gold)+disk(0,0,15,gold)+path("M6 -7Q-5 -12 -6 -5Q-7 -1 0 0Q7 1 6 6Q4 10 -6 7 M0 -12V12"))
const stamp=(x,y,c)=>group("translate("+x+" "+y+") rotate(10)",disk(2,4,22,navy)+disk(0,0,22,c)+'<path d="M-10 0L-3 7L10 -8" fill="none" stroke-width="4"/>')
const box=(x,y,s,c)=>group("translate("+x+" "+y+") scale("+s+")",path("M0 17L38 0L82 16V58L44 77L0 59Z",c)+path("M0 17L44 34L82 16L38 0Z",cream)+path("M44 34V77 M13 44L28 50 M13 50L22 54")+path("M20 8L62 25V39L72 34V21L30 4Z",gold))
const wrench=()=>group("translate(0 0)",path("M-7 51Q-9 65 3 65Q13 64 9 51L8 -25Q29 -38 13 -58L9 -42L-5 -41L-11 -52Q-28 -32 -7 -24Z","#a7c6f6")+disk(1,53,4,cream)+path("M1 35V-18"))
const book=(x,y,color,d)=>group("translate("+x+" "+y+") rotate("+d+")",path("M12 0H136V24H12A12 12 0 0 1 12 0Z",color)+path("M44 4H134V20H44A8 8 0 0 1 44 4Z",cream)+path("M65 12H128 M16 2V22 M22 2V22"))
const storefront=(c)=>rect(65,52,146,83,cream,3)+rect(79,80,42,55,c,2)+rect(134,80,63,38,sky,2)+path("M146 98L154 90 M146 108L164 90 M168 109L176 101")+disk(110,109,2,navy)+rect(77,17,122,19,c,4)+path("M89 26H121 M129 26H145 M174 26H185")+Array.from({length:8},(_,i)=>path('M'+(72+16.5*i)+' 36H'+(72+16.5*(i+1))+'L'+(58+20*(i+1))+' 56V61a10 10 0 0 1-20 0v-5Z',[c,cream][i%2])).join("")+path("M58 56H218")+path("M57 135H219")
const art={
  "batch-rename":c=>group("rotate(-8 130 78)",path("M50 35H98L111 46H192V133H50Z",c)+group("translate(91 22) scale(.95)",doc(cream))+path("M50 133L67 64H210L192 133Z",c)+rect(80,78,66,30,cream,4)+path("M93 89H130 M93 97H114"))+pencil(),
  "borrow-log":c=>book(54,106,c,0)+book(77,81,coral,0)+book(56,61,gold,-3)+group("translate(149 27) rotate(7)",rect(0,0,59,81,c,4)+rect(10,11,39,37,cream,3)+path("M17 25H40 M17 33H29 M15 61H43"))+path("M50 46Q63 14 112 29 M102 16L114 29L100 36")+path("M222 125Q248 110 232 79 M227 91L232 77L246 83"),
  "budget-split":c=>group("rotate(-9 120 83)",path("M121 21A57 57 0 1 0 178 78H121Z",c)+path("M133 9A57 57 0 0 1 190 66H133Z",coral)+path("M121 78L71 104 M121 78V136"))+coin(189,111,1.4)+coin(64,118,.82)+coin(223,75,.72),
  "business-lineup":c=>storefront(c)+box(189,102,.53,coral),
  "club-calendar":c=>group("rotate(-7 144 76)",rect(81,38,142,101,navy,11)+rect(70,29,145,103,cream,10)+path("M70 40Q70 29 81 29H204Q215 29 215 40V59H70Z",c)+[96,143,190].map(x=>rect(x-5,17,10,25,sky)).join("")+Array.from({length:15},(_,i)=>rect(86+(i%5)*24,70+Math.floor(i/5)*16,13,8,i===6?coral:i===9?mint:"#dce4f4",2)).join(""))+stamp(208,113,mint),
  "fix-log":c=>group("translate(172 74) rotate(25)",wrench())+group("translate(64 0) rotate(-25 60 90)",rect(15,15,16,82,gold)+rect(10,16,26,48,sky)+path("M23 24V54"))+path("M107 59V47H158V59",cream)+rect(57,60,153,78,c)+rect(51,59,165,38,c)+rect(114,82,39,28,gold,3)+rect(126,90,15,10,cream,1)+path("M72 119H97 M174 119H195"),
  "print-fit":c=>group("rotate(-6 144 80)",rect(70,26,143,109,c,5)+rect(61,18,143,109,cream,5)+rect(71,28,123,89,sky,2)+disk(158,50,13,gold)+path("M71 96L108 55L141 94L167 73L194 99V117H71Z",c)+path("M71 113L110 86L136 103L163 88L194 115V117H71Z",mint)+'<path d="M132 28V117 M71 73H194" stroke="#fffdf3" fill="none" stroke-width="5"/>')+group("translate(225 101) rotate(15)",rect(-20,-18,40,36,gold,5)+path("M-10 9V-5 M-10 -5L-15 0 M-10 -5L-5 0 M10 9V-5 M10 -5L5 0 M10 -5L15 0")),
  "repair-board":c=>group("translate(196 68) rotate(22)",wrench())+path("M45 115V88Q46 79 81 75L107 46Q112 40 131 40H158Q171 40 181 55L195 77Q224 79 226 89V114Z",c)+path("M96 75L115 50H137V75Z M145 50H161Q165 50 171 58L181 75H145Z",cream)+path("M139 79V113 M149 86H164")+rect(40,98,22,11,gold,3)+rect(210,91,17,10,coral,3)+[88,185].map(x=>disk(x,115,19,navy)+disk(x,115,9,cream)).join(""),
  "restaurant-shift":c=>path("M87 108V65M68 66Q68 46 87 46Q91 29 110 37Q133 37 130 58Q131 65 119 69V90H78V68Z",cream)+path("M86 82H110 M99 46Q100 55 93 60")+group("translate(25 0)",disk(127,43,9,gold)+path("M54 116Q59 51 127 51Q197 51 201 116Z",c)+path("M82 95Q86 81 101 74 M77 105L78 102")+rect(42,110,170,13,cream)+path("M56 123L66 133H188L199 123Z",gold))+path("M187 42Q180 36 188 29T190 17 M204 48Q199 42 207 35T210 22"),
  "store-counts":c=>box(39,65,.96,c)+box(147,63,.89,gold)+box(94,14,.9,c)+stamp(147,119,coral),
  "what-changed":c=>group("translate(61 30) rotate(-9)",doc(cream))+group("translate(148 18) rotate(9)",doc(c))+disk(77,115,19,coral)+path("M67 115H87")+disk(209,115,19,mint)+path("M199 115H219 M209 105V125")
}
function illustration(app,color) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 158" fill="none">'+
  '<ellipse cx="142" cy="133" rx="117" ry="11" fill="'+navy+'" opacity=".11"/>'+
  '<path d="M36 87C19 48 52 23 93 37S161 -7 208 26S271 107 220 126S92 129 67 121S41 102 36 87Z" fill="'+color+'" opacity=".27"/>'+
  '<g stroke="'+navy+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.7">'+
  star(42,44,.76,gold)+star(239,38,.87,color)+star(23,104,.5,mint)+star(252,119,.57,gold)+
  art[app](color)+'</g></svg>\n'
}

const mask=name=>'content:"";display:inline-block;flex:none;width:17px;height:17px;background:currentColor;mask:'+icon(name)+' center/contain no-repeat;'
const empty=':is(#empty, #totals:has(+ul:empty), .preview:has(.tiles:empty) #status, section:has(#preview:empty) #status)'
function design(app,[color,tint,input,output="list"]){
  return `/* Generated from scripts/utility-design.mjs. Screen-only to preserve print layouts. */
@font-face{font-family:Manrope;src:url("/manrope.woff2") format("woff2");font-weight:400 800;font-display:swap;unicode-range:U+0000-20FF,U+2200-FFFF}
:root.ac-tool{
  --ac-color:${color};
  --ac-tint:${tint};
  --ac-page:#f6f8fc;
  --ac-soft:color-mix(in srgb,var(--ac-tint) 15%,#fff);
  --ac-line:#dfe4ef;
  --ac-muted:#53637d;
  --ac-text:#162640;
  --ac-focus:var(--ac-color);
  --label:#354866;
  --line-input:#cdd6e4;
  --accent:var(--ac-color);
  --hover:#f1f4fc;
  --shadow:0 4px 12px -6px rgb(29 54 99 / .09),0 12px 32px -16px rgb(29 54 99 / .08);
  font:500 16px/1.5 Manrope,"DejaVu Sans",system-ui,sans-serif;
}
:root.ac-tool[data-appearance=dark]{
  --ac-page:#101722;
  --ac-soft:color-mix(in srgb,var(--ac-tint) 10%,#182234);
  --ac-text:#f6f9ff;
  --ac-muted:#b0c0d9;
  --ac-line:#334058;
  --ac-surface:#192334;
  --line-input:#455471;
  --label:#e1e9f7;
  --accent:var(--ac-tint);
  --ac-focus:var(--ac-tint);
  --hover:#233045;
  --shadow:0 6px 22px -8px #0003;
}
body,#main-content,header .ac-brand,select.ac-theme{font-family:inherit}
body{background:linear-gradient(var(--ac-surface) 73px,var(--ac-line) 73px 74px,transparent 74px);min-height:100vh}
header,main{width:min(1120px,calc(100% - 72px));margin:auto}
.ac-tool header:not(.topbar){height:74px;padding:0;justify-content:flex-start;gap:25px;border:0;flex-wrap:nowrap}
header .ac-brand{font-size:20px;letter-spacing:-.04em;gap:11px}
.ac-brand img{width:39px;height:39px;border-radius:12px}
header a:not(.ac-brand){margin-left:auto;color:var(--ac-muted);text-decoration:none;font-size:14px;font-weight:700;white-space:nowrap}
header select.ac-theme{margin:0;font-size:13px;min-height:36px;font-weight:650;padding-inline:9px;color:var(--label);border-radius:10px}
a:hover,header a:not(.ac-brand):hover{color:var(--accent)}
header select.ac-theme:hover{border-color:var(--line-input);background-color:var(--hover)}
main{padding:34px 0 48px;min-width:0}
main:has(>.intro){display:grid;grid-template-columns:minmax(0,1fr) 30%;align-items:center}
main:has(>.intro)::before{content:"";grid-column:2;grid-row:1/${["borrow-log","budget-split","club-calendar"].includes(app)?4:3};background:url(/illustration.svg) 50% center/contain no-repeat;min-height:155px;height:100%;max-height:188px}
main>*{grid-column:1/-1;min-width:0}
main:has(>.intro)>:is(h1,.intro){grid-column:1}
html.ac-tool main h1{font-size:clamp(37px,4.3vw,58px);max-width:none;line-height:1.12;letter-spacing:-.057em;font-weight:800;align-self:end;margin:6px 0 0}
html.ac-tool main .intro{font-size:16px;line-height:1.62;max-width:64ch;margin:12px 0 0;align-self:start;text-wrap:pretty}
html.ac-tool main .intro+.intro{margin:14px 0 0;font-size:14px}
.intro a,main>a,.record a{font-weight:750;color:var(--accent);text-decoration:none}
.intro a:hover,main>a:hover,.record a:hover{text-decoration:underline;text-underline-offset:3px}
.intro a{display:inline-block;margin-right:5px}
.intro a+a{margin:0 0 0 5px}
main>a{display:inline-block;margin-top:22px}
.layout{display:grid;grid-template-columns:minmax(330px, .83fr) minmax(0,1.17fr);align-items:start;gap:22px;margin-top:32px}
.layout>*{min-width:0}
html.ac-tool main section{border:1px solid var(--ac-line);border-radius:21px;box-shadow:var(--shadow);padding:clamp(20px,2.3vw,31px);min-width:0}
main section h2, .layout>section>label:only-of-type:is([for=before],[for=after]){
  display:flex;align-items:center;gap:12px;margin:0 0 21px;
  font-size:clamp(19px,1.85vw,23px);letter-spacing:-.035em;line-height:1.28;font-weight:800;
}
.layout h2::before, .layout>section>label:is([for=before],[for=after])::before{
  content:"";display:block;width:38px;height:38px;flex:none;border-radius:11px;
  background:var(--ac-soft) ${icon(input,color)} center/21px no-repeat;
}
.layout>*:nth-child(2) :is(h2,label[for=after])::before{background-image:${icon(output,color)}}
[data-appearance=dark] .layout :is(h2,label[for=before])::before{background-image:${icon(input,tint)}}
[data-appearance=dark] .layout>*:nth-child(2) :is(h2,label[for=after])::before{background-image:${icon(output,tint)}}
html.ac-tool label{display:block;line-height:1.4;font-weight:700;font-size:14px;color:var(--label);margin:0 0 7px}
html.ac-tool main :is(input:not([type=file]),textarea,select:not(.ac-theme),input[type=file]){
  display:block;min-width:0;width:100%;max-width:100%;min-height:44px;color:var(--ac-text);
  background:var(--ac-surface);border-radius:10px;border:1px solid var(--line-input);
  margin:0 0 17px;padding:9px 12px;font:550 15px/1.48 Manrope,"DejaVu Sans",system-ui,sans-serif;
  transition:box-shadow .14s,border-color .14s;
}
html.ac-tool main :is(select,input,textarea):focus{
  outline:none;border-color:var(--accent);box-shadow:0 0 0 3px color-mix(in srgb,var(--accent) 14%,transparent)
}
html.ac-tool main input[type=file]{padding:11px;font-size:13px;cursor:pointer;border:1px dashed var(--line-input);background-color:var(--ac-page)}
input::file-selector-button{border:1px solid var(--ac-line);border-radius:8px;padding:8px 12px;font:inherit;font-weight:750;margin-right:11px;background:var(--ac-surface);color:var(--accent);cursor:pointer}
html.ac-tool main button{
  display:inline-flex;align-items:center;justify-content:center;gap:8px;
  font-size:14px;line-height:1.4;font-weight:750;letter-spacing:-.01em;
  padding:10px 16px;min-height:42px;margin:3px 8px 0 0;
  border:1px solid var(--line-input);border-radius:11px;background:var(--ac-surface);color:var(--label);
  box-shadow:0 1px 2px #1522440b;transition:background .16s,box-shadow .16s,transform .16s;
}
html.ac-tool main button:not(:disabled):hover{background:var(--hover);box-shadow:0 2px 5px #17385310}
html.ac-tool main button:not(:disabled):active{transform:translateY(1px)}
html.ac-tool main :is(form button:not([type=button]),#print,#save-all,#compare){
  color:#fff;background:var(--ac-color);border-color:transparent;
  box-shadow:0 2px 5px color-mix(in srgb,var(--ac-color) 20%,transparent);min-height:45px
}
html.ac-tool main :is(form button:not([type=button]),#print,#save-all,#compare):hover:not(:disabled){
  background:color-mix(in srgb,var(--ac-color) 90%,#061d3f);
  box-shadow:0 4px 10px color-mix(in srgb,var(--ac-color) 22%,transparent)
}
html.ac-tool main form:not(:has(#people)) button:not([type=button]),html.ac-tool main #print{width:100%;margin-right:0}
html.ac-tool main #cancel{width:100%;margin:10px 0 0}
html.ac-tool main :is(#share,#add){background:var(--ac-soft);color:var(--accent);border-color:transparent}
html.ac-tool main button:disabled{opacity:.62;box-shadow:none}
html.ac-tool main button:last-child{margin-right:0}
html.ac-tool main :is(button,input,[id])[hidden]{display:none!important}
form button:not([type=button])::before,#add::before{${mask("plus")}}
form:has(#cancel:not([hidden])) button:not([type=button])::before, form:has(#people) button:not([type=button])::before{${mask("check")}}
#share::before{${mask("share")}}
#save-all::before,#download::before,#export::before{${mask("download")}}
#import::before{${mask("upload")}}
#copy::before{${mask("copy")}}
#compare::before{${mask("compare")}}
#status:empty,ul:empty{display:none}
html.ac-tool main #status,main .screen-only:not(h2),main>p:not(.intro){font-size:14px;line-height:1.6;font-weight:600;color:var(--ac-muted);overflow-wrap:anywhere;margin:14px 0}
main>p:not(.intro):not(#status)+section{margin-top:24px}
ul{padding:0;margin:16px 0;list-style:none}
html.ac-tool main .record{
  min-width:0;border-radius:13px;background:var(--ac-page);padding:17px;border:1px solid var(--ac-line);
  margin:0 0 12px;overflow-wrap:anywhere
}
.record strong{font-size:16px;font-weight:800}
.record p,.record small{font-size:14px;color:var(--ac-muted);margin:4px 0;line-height:1.6}
html.ac-tool main .record button{font-size:13px;padding:6px 12px;border-radius:9px;min-height:35px;margin-top:9px}
html.ac-tool main .record button:last-of-type{background:transparent;color:#ad343f;box-shadow:none;border-color:transparent}
html.ac-tool[data-appearance=dark] main .record button:last-of-type{color:#ff999c}
html.ac-tool main .record button:last-of-type:hover{background:#ff586218}
.record a{display:inline-block;font-size:13px}
html.ac-tool main ${empty}{
  background:var(--ac-page);color:var(--ac-muted);display:flex;flex-direction:column;align-items:center;justify-content:center;
  text-align:center;gap:13px;min-height:216px;padding:18px;margin:16px 0 19px;line-height:1.6;
  border:1px dashed var(--line-input);border-radius:14px;font-size:15px;font-weight:600
}
html.ac-tool main ${empty}::before{
  ${mask(output)}width:39px;height:39px;background:var(--accent);opacity:.7
}
@media(max-width:930px){
  header,main{width:calc(100% - 44px)}
  main{padding-top:26px}
  main:has(>.intro)::before{min-height:127px}
  .layout{gap:16px;grid-template-columns:minmax(0, .95fr) minmax(0, 1.05fr);margin-top:28px}
  html.ac-tool main .intro{font-size:15px}
}
@media(max-width:730px){
  .layout{grid-template-columns:100%}
  .ac-tool header:not(.topbar){gap:14px}
  html.ac-tool main ${empty}{min-height:164px}
  header .ac-brand{font-size:18px;gap:8px}
}
@media(max-width:580px){
  body{background:linear-gradient(var(--ac-surface) 64px,var(--ac-line) 64px 65px,transparent 65px)}
  header,main{width:calc(100% - 30px)}
  .ac-tool header:not(.topbar){height:65px;gap:9px}
  header .ac-brand{font-size:17px;gap:8px}
  .ac-brand img{width:34px;height:34px}
  header a:not(.ac-brand){display:flex;align-items:center;justify-content:center;font-size:0;width:36px;height:36px;background:var(--ac-page);border:1px solid var(--ac-line);border-radius:10px}
  header a:not(.ac-brand)::before{${mask("arrow")}}
  header select.ac-theme{max-width:115px;font-size:12px}
  main:has(>.intro){grid-template-columns:minmax(0,1fr) 31%}
  main:has(>.intro)::before{grid-row:1;min-height:70px;max-height:90px;background-position:right center}
  html.ac-tool main h1{font-size:clamp(26px,7vw,36px);align-self:center;margin:0}
  main:has(>.intro)>.intro{grid-column:1/-1}
  html.ac-tool main .intro{font-size:14px;margin-top:10px;line-height:1.55}
  html.ac-tool main .intro+.intro{font-size:13px;margin-top:10px}
  .layout{margin-top:23px;gap:15px}
  html.ac-tool main section{padding:18px;border-radius:17px}
  html.ac-tool main button{font-size:13px;padding:10px 12px}
  html.ac-tool main :is(input:not([type=file]),textarea,select:not(.ac-theme)){font-size:16px}
}
@media(max-width:440px){
  header select.ac-theme{padding:0;width:36px;height:36px;appearance:none;color:transparent;font-size:0;background:var(--ac-page) ${icon("sun","#516380")} center/19px no-repeat}
  html[data-appearance=dark] header .ac-theme{background-image:${icon("sun","#e1ebfa")}}
  header select.ac-theme option{font:15px system-ui;color:var(--ac-text);background:var(--ac-surface)}
}
@media(prefers-reduced-motion:reduce){html.ac-tool main :is(input,textarea,select,button){transition:none}}
`
}

function extras(app) {
  switch(app) {
    case "business-lineup":return `
main:has(>.intro){grid-template-columns:1fr 1fr;align-items:stretch;gap:20px}
main:has(>.intro)::before{background-position:72% center}
main:has(>.intro)>:is(h1,.intro){width:min(680px,131%);max-width:none}
html.ac-tool main .intro{margin:0}
main>section{position:relative;transition:transform .2s,box-shadow .2s}
main>section:nth-of-type(odd){grid-column:1}
main>section:nth-of-type(even){grid-column:2}
main>section:before{content:"";display:block;height:140px;border-radius:13px;margin-bottom:22px}
${["restaurant-shift","store-counts","repair-board","business-lineup"].map((site,i)=>
'main>section:nth-of-type('+(i+1)+')::before{background:color-mix(in srgb,'+apps[site][1]+' 28%,var(--ac-surface)) url(/card-'+site+'.svg) center/contain no-repeat}').join("\n")}
main>section h2{display:block;margin-bottom:8px}
main>section a{display:flex;align-items:center;gap:12px;justify-content:space-between;text-decoration:none}
main>section a::before{content:"";position:absolute;inset:0;border-radius:20px}
main>section a::after{${mask("arrow")}width:21px;height:21px}
main>section p{font-size:15px;line-height:1.65;color:var(--ac-muted);margin:0}
html.ac-tool main section:has(a:hover){box-shadow:0 6px 28px #3750a422;border-color:var(--line-input)}
@media(max-width:730px){
  main:has(>.intro){gap:15px}
  main>section:nth-of-type(n){grid-column:1/-1}
  main>section:before{height:120px}
}
@media(max-width:580px){
  main:has(>.intro){grid-template-columns:minmax(0,1fr) 33%;column-gap:0}
  main:has(>.intro)>:is(h1,.intro){width:auto}
  html.ac-tool main .intro{margin-top:0}
}
`
    case "batch-rename":return `
.layout>section:first-child{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:12px}
.layout>section:first-child>:is(h2,label[for=files],#files){grid-column:span 2}
.layout label[for=find],.layout label[for=replace]{grid-row:4}
.layout label[for=prefix],.layout label[for=suffix]{grid-row:6}
.layout label[for=letter-case],.layout label[for=numbering]{grid-row:8}
html.ac-tool main #letter-case,html.ac-tool main #numbering{margin-bottom:0;padding-inline:7px;font-size:14px}
.table-wrap th{background:var(--ac-page);font-size:13px;text-align:left;letter-spacing:.005em;color:var(--ac-muted)}
.table-wrap th:first-child{border-radius:9px 0 0 9px}
.table-wrap th:last-child{border-radius:0 9px 9px 0}
.table-wrap table{font-size:14px}
.table-wrap :is(th,td){border-color:var(--ac-line);padding:11px}
html.ac-tool main .table-wrap button{padding:6px 10px;font-size:13px;min-height:36px}
@media (max-width:440px){
  .table-wrap :is(th,td){padding:7px 5px;font-size:12px}
  .layout label[for=letter-case],.layout label[for=numbering],html.ac-tool main #letter-case,html.ac-tool main #numbering{grid-row:auto;grid-column:span 2}
  html.ac-tool main #letter-case{margin-bottom:18px}
  html.ac-tool main #save-all{width:100%;margin-right:0}
}
`
    case "club-calendar":return `
@media(max-width:450px),(min-width:731px) and (max-width:910px){
  html.ac-tool main :is(#download,#share){width:100%;margin:7px 0 0}
}
`
    case "budget-split":return `
@media(min-width:731px){.layout{grid-template-columns:minmax(0,1.01fr) minmax(0,.99fr)}}
html.ac-tool main fieldset.record{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,.85fr);column-gap:12px;position:relative;margin-top:20px;padding-block:10px 16px}
html.ac-tool main fieldset legend{font-size:14px;color:var(--accent);font-weight:800;letter-spacing:-.015em;padding:0 6px}
html.ac-tool main fieldset label{grid-row:1;align-self:end}
html.ac-tool main fieldset input{margin:0}
html.ac-tool main fieldset.record button:last-of-type{margin:0;font-size:12px;position:absolute;right:8px;top:-26px;min-height:28px;padding:4px 9px;background:var(--ac-surface);border:1px solid var(--ac-line)}
html.ac-tool main #people:has(>.record:nth-child(2):last-child) button{color:var(--ac-muted)}
html.ac-tool main fieldset.record button:last-of-type:hover{background:var(--ac-surface);border-color:currentColor}
#totals{font-size:21px;letter-spacing:-.03em;font-weight:800;padding:27px 21px;background:var(--ac-soft);color:var(--accent);border-radius:15px;margin:20px 0}
html.ac-tool main #totals:has(+ul:empty){letter-spacing:normal}
html.ac-tool main #transfers li{color:var(--label);font-weight:650}
@media(max-width:820px){html.ac-tool main fieldset.record{grid-template-columns:minmax(0,1fr) minmax(0,1fr);padding-inline:10px}}
@media(max-width:360px){
  html.ac-tool main :is(#add,#copy,#share,form>button){width:100%;margin:7px 0 0}
}
`
    case "fix-log":return `
html.ac-tool main textarea{font-size:15px;min-height:95px;height:115px}
@media(min-width:960px){
  .layout>section:nth-child(2){display:grid;grid-template-columns:minmax(120px,.78fr) minmax(0,1fr);column-gap:14px}
  .layout>section:nth-child(2)>:is(h2,p,ul){grid-column:1/-1}
  .layout>section:nth-child(2) label{grid-row:2}
  html.ac-tool main :is(#import,#export){margin:0}
}
`
    case "what-changed":return `
@media(min-width:731px){.layout{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}}
html.ac-tool main textarea{border:none;margin:0;padding:17px;background:var(--ac-page);font:14px/1.6 ui-monospace,monospace;min-height:170px}
.actions{display:flex;gap:10px;justify-content:center;margin-top:20px}
html.ac-tool main .actions button{margin:0;min-width:min(172px,45%);min-height:45px}
main #status{text-align:center}
#results pre{font:15px/1.7 ui-monospace,monospace}
#results pre span{padding:2px 12px;border-radius:4px;margin-block:2px}
[data-appearance=dark] pre .add{background:#183b36;color:#adecd2}
[data-appearance=dark] pre .remove{background:#402831;color:#ffc6cc}
`
    case "print-fit":return `
.layout .preview:has(.tiles:empty) #status{min-height:335px}
.tiles{gap:10px}
.tiles:not(:empty){padding:14px;background:var(--ac-page);border-radius:10px}
.tiles canvas{box-shadow:var(--shadow);border:1px solid var(--line-input)}
.settings .screen-only{margin-bottom:0}
@media(max-width:730px){.layout .preview:has(.tiles:empty) #status{min-height:140px}}
`
    case "restaurant-shift":
    case "store-counts":
    case "repair-board":return `
html.ac-tool main #empty{min-height:294px}
@media (max-width:730px){html.ac-tool main #empty{min-height:178px}}
`
    default: return ""
  }
}

const target = path => new URL("../"+path,import.meta.url)
for (const [app,config] of Object.entries(apps)) {
  const file = name=>target(app+"/public/"+name)
  const source = await readFile(file("index.html"),"utf-8")
  if(!source.includes('href="/design.css"')){
    const next=source.replace('<link rel="stylesheet" href="/brand.css">','$&\n<link rel="stylesheet" href="/design.css" media="screen">\n')
    if(next===source)throw Error("Brand sheet missing in "+app)
    await writeFile(file("index.html"),next)
  }
  await copyFile(target("office/public/office-manrope.woff2"),file("manrope.woff2"))
  await copyFile(target("office/public/office-manrope-license.txt"),file("manrope-license.txt"))
  await writeFile(file("illustration.svg"),illustration(app,config[1]))
  await writeFile(file("design.css"),design(app,config)+extras(app))
}
for(const app of ["restaurant-shift","store-counts","repair-board","business-lineup"]){
  await writeFile(target("business-lineup/public/card-"+app+".svg"),illustration(app,apps[app][1]))
}
