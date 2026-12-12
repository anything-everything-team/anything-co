// Individual scenes share a small set of paint swatches and decorative marks.
export const scene = name => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 260" fill="none">
  <defs>
    ${Object.entries({
      blue: ["#719dff", "#2548eb"], red: ["#ff9a79", "#ff504f"], yellow: ["#ffe575", "#ffa820"],
      green: ["#4debbc", "#0ca595"], ink: ["#344a84", "#162550"], violet: ["#bd9bff", "#7551e8"],
      paper: ["#fff", "#e3ebff"], lilac: ["#ebe1ff", "#bea6ff"]
    }).map(([id,[from,to]]) => `<linearGradient id="${id}" x1="0.25" x2=".85" y2="1"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient>`).join("\n    ")}
    <path id="glint" d="M0-17Q2-2 16 0Q2 2 0 17Q-2 2-16 0Q-2-2 0-17" fill="currentColor"/>
    <path id="burst" d="M-14 7h28M0-7v28M-10-3l20 20M-10 17 10-3" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>
    <filter id="shadow" x="-40%" y="-40%" width="190%" height="190%" color-interpolation-filters="sRGB">
      <feDropShadow dx="2" dy="7" stdDeviation="4" flood-color="#20386f" flood-opacity=".15"/>
      <feDropShadow dx="1" dy="2" stdDeviation="0.7" flood-color="#1d345a" flood-opacity=".1"/>
    </filter>
  </defs>
  <g stroke-linejoin="round" stroke-linecap="round">
    ${scenes[name]}
  </g>
</svg>\n`

const scenes = {
  "creative-studio": `
    <path d="M33 181C58 105 56 252 162 207C256 168 362 13 399 102C417 146 352 144 362 95C376 44 417 35 406 19" stroke="#ffffff" stroke-width="3" opacity=".8"/>
    <use href="#glint" x="57" y="133" color="#FF835B"/>
    <use href="#burst" transform="translate(346 33) rotate(18)" color="#3755e2"/>
    <path d="M382 163a6 6 0 1 0 .1 0M69 70a4 4 0 1 0 .1 0" fill="#ffb224"/>
    <g filter="url(#shadow)">
      <g transform="rotate(12 247 131)">
        <rect x="174" y="38" width="146" height="175" rx="12" fill="url(#violet)"/>
        <path d="M210 146 311 68M235 161 313 99M239 184 311 128M255 198 311 155" stroke="#ffdacb" stroke-width="8"/>
      </g>
      <g transform="rotate(-10 182 125)">
        <rect x="104" y="34" width="160" height="185" rx="13" fill="url(#paper)"/>
        <rect x="116" y="46" width="136" height="144" rx="6" fill="url(#yellow)"/>
        <circle cx="188" cy="97" r="32" fill="#fff9eb"/>
        <path d="M116 103C165 71 160 172 252 93V183Q252 190 245 190H123Q116 190 116 183Z" fill="url(#red)"/>
        <path d="M116 166C182 165 213 105 252 128V183Q252 190 245 190H123Q116 190 116 183Z" fill="url(#blue)"/>
        <path d="M119 203h49m61 0h19" stroke="#b5c3de" stroke-width="4"/>
        <rect x="154" y="24" width="63" height="22" fill="#fffcdb" transform="rotate(5 186 35)" opacity=".85"/>
      </g>
    </g>
    <g transform="rotate(31 302 149)" filter="url(#shadow)">
      <path d="M290 66q0-23 12-23 12 0 12 23l3 85h-30Z" fill="url(#ink)"/>
      <path d="M290 132h25" stroke="#728dff" stroke-width="6"/>
      <path d="M287 145h30l-2 28h-26Z" fill="url(#yellow)"/>
      <path d="M289 173h26c23 32 2 50-36 51 24-20-10-25 10-51" fill="url(#blue)"/>
      <path d="M284 182q5-12 18-9-10 10-10 23Z" fill="#83afff"/>
    </g>
    <g transform="translate(112 185) rotate(-16)" filter="url(#shadow)">
      <circle r="34" fill="#fff"/><circle r="30" fill="url(#green)"/>
      <path d="M-12 6q12 17 24 0M-7-10v7M7-10v7" stroke="#132957" stroke-width="4.5"/>
    </g>
    <use href="#glint" x="369" y="201" color="#fff"/>
  `,
  "data-desk": `
    <path d="M29 171Q59 79 123 114C189 149 241 21 371 65" stroke="#fff" stroke-width="3" stroke-dasharray="5 9"/>
    <use href="#glint" x="76" y="65" color="#fff"/><use href="#burst" transform="translate(374 85) rotate(14)" color="#4282fa"/>
    <g filter="url(#shadow)" transform="rotate(-6 208 125)">
      <rect x="95" y="46" width="232" height="163" rx="15" fill="url(#paper)"/>
      <path d="M95 61q0-15 15-15h202q15 0 15 15v17H95Z" fill="url(#ink)"/>
      <circle cx="114" cy="62" r="4" fill="#fa7059"/><circle cx="128" cy="62" r="4" fill="#ffcb48"/><circle cx="142" cy="62" r="4" fill="#40dab5"/>
      <path d="M117 103H305M117 129H305M117 156H305M117 183H305" stroke="#c4d7f2" stroke-width="2"/>
      <rect x="155" y="137" width="23" height="46" rx="5" fill="url(#blue)"/>
      <rect x="192" y="112" width="23" height="71" rx="5" fill="url(#blue)"/>
      <rect x="229" y="125" width="23" height="58" rx="5" fill="url(#blue)"/>
      <rect x="266" y="102" width="23" height="81" rx="5" fill="url(#blue)"/>
    </g>
    <g transform="translate(110 165) rotate(-16)" filter="url(#shadow)" stroke-width="26" stroke-linecap="butt">
      <circle r="40" stroke="url(#green)"/>
      <path d="M0 -40A40 40 0 0 1 40 0" stroke="url(#yellow)"/>
      <path d="M40 0A40 40 0 0 1 -34 21L-34 21" stroke="url(#red)"/>
      <circle r="27" fill="#fff"/>
    </g>
    <g transform="translate(323 166) rotate(12)" filter="url(#shadow)">
      <rect x="-56" y="-36" width="112" height="72" rx="14" fill="url(#violet)"/>
      <path d="M-35 13-12-8 7 5 34-18M17-18H34V-1" stroke="#fff" stroke-width="6"/>
    </g>
    <use href="#glint" x="352" y="35" color="#ffac23"/><use href="#glint" transform="translate(248 224) scale(.8)" color="#fff"/>
    <circle cx="390" cy="151" r="4" fill="#4aadce"/>
  `,
  "home-kit": `
    <circle cx="294" cy="92" r="57" fill="url(#yellow)"/>
    <path d="M274 85Q277 69 293 70C295 44 343 44 346 70Q364 67 371 85M71 83Q78 67 96 69C98 45 133 44 135 67Q151 66 158 83" fill="#fff" opacity=".94"/>
    <path d="M40 202C81 152 121 172 181 193Q303 130 403 202Z" fill="#9ee2c9"/>
    <path d="M50 204H392" stroke="#2da588" stroke-width="4"/>
    <g filter="url(#shadow)">
      <path d="M104 182q-61 2-19-78 20-32 34 0 46 80-15 78" fill="url(#green)"/>
      <path d="M102 204v-61M102 172l-16-16" stroke="#1b5a66" stroke-width="6"/>
      <path d="M150 117l63-65 55 65v87H150Z" fill="url(#paper)"/>
      <path d="M251 65V36h22v56L325 112v92H259V119Z" fill="#b7d3fa"/>
      <path d="M213 48H270L342 119H261Z" fill="url(#blue)"/>
      <path d="M136 119L205 48Q212 42 219 48L282 119H259L212 69 162 119Z" fill="url(#red)"/>
      <circle cx="212" cy="109" r="13" fill="url(#blue)"/>
      <path d="M180 204V164a21 21 0 0 1 42 0v40Z" fill="url(#ink)"/><circle cx="212" cy="177" r="3" fill="#ffb027"/>
      <rect x="277" y="140" width="30" height="32" rx="4" fill="url(#blue)"/><path d="M292 140v32m-15-16h30" stroke="#eaf3ff" stroke-width="4"/>
      <path d="M333 203q-20-41 8-48 2-57 40-31 16 14 1 34 23 23 0 45Z" fill="url(#green)"/>
      <path d="M354 200v-47M354 179l13-11" stroke="#04746f" stroke-width="5"/>
    </g>
    <g transform="translate(258 193)" filter="url(#shadow)">
      <path d="M0 0Q-50 0-47-39-9-44 0 0M0 0Q-14-62 29-69 46-27 0 0M0 0Q21-43 52-32 52 4 0 0" fill="url(#green)"/>
      <path d="M-20-7H22L15 36H-14Z" fill="url(#red)"/>
      <rect x="-24" y="-10" width="49" height="10" rx="4" fill="#ff9d72"/>
    </g>
    <use href="#glint" x="57" y="122" color="#fff"/><use href="#glint" x="171" y="38" color="#26b88e"/>
  `,
  "operations": `
    <path d="M38 135C137 74 68 184 45 158S125 32 222 56S376 157 405 71" stroke="#fff" stroke-width="3"/>
    <use href="#glint" x="99" y="63" color="#fff"/><use href="#burst" transform="translate(364 105) rotate(-18)" color="#ff9850"/>
    <g transform="rotate(9 235 123)" filter="url(#shadow)">
      <rect x="171" y="36" width="153" height="185" rx="12" fill="url(#blue)"/>
      <rect x="181" y="46" width="133" height="162" rx="6" fill="url(#paper)"/>
      <rect x="211" y="30" width="72" height="29" rx="9" fill="url(#ink)"/>
      <path d="M232 44H261" stroke="#c3d1ff" stroke-width="5"/>
      <path d="M235 85H293M235 117H286M235 149H293M235 181H276" stroke="#b6c9eb" stroke-width="7"/>
      <path d="M198 83l7 7 13-15M198 115l7 7 13-15M198 147l7 7 13-15" stroke="#03b393" stroke-width="6"/>
    </g>
    <g transform="rotate(-9 132 162)" filter="url(#shadow)">
      <path d="M69 125 138 102 196 129 124 155Z" fill="#ffdda5"/>
      <path d="M69 125 124 150V220L69 196Z" fill="url(#red)"/>
      <path d="M124 150 196 129V198L124 220Z" fill="url(#yellow)"/>
      <path d="M101 116 157 140V161L174 155V135L117 110Z" fill="#fffcdf"/>
      <path d="M83 145v17m-5-14 5-4 5 8m10 0v17m-5-14 5-4 5 8" stroke="#a54639" stroke-width="3"/>
      <rect x="137" y="182" width="26" height="16" rx="2" fill="#fff2df" transform="rotate(-17 150 190)"/>
    </g>
    <g transform="translate(333 181)" filter="url(#shadow)">
      <circle r="44" fill="url(#green)"/><circle r="34" fill="white"/>
      <path d="M0-22V0L15 11" stroke="#1f2d58" stroke-width="6"/><circle r="4" fill="#224781"/>
    </g>
    <use href="#glint" x="386" y="195" color="#fff"/><circle cx="157" cy="70" r="6" fill="#ff8b5e"/>
  `,
  "everyday": `
    <path d="M350 126q87-70 52-59-23 19-7 51 17 54-51 96M30 160q33-27 40-60" stroke="white" stroke-width="3" stroke-dasharray="6 8"/>
    <use href="#glint" x="70" y="83" color="#fff"/><use href="#burst" transform="translate(358 39) rotate(15)" color="#7d5ae7"/>
    <g transform="rotate(-7 207 150)" filter="url(#shadow)">
      <path d="M100 201 88 77q-1-16 15-16h54q12 0 17 10l7 12h122q14 0 15 14l7 104Q326 216 311 216H116Q101 216 100 201" fill="url(#ink)"/>
      <g transform="rotate(-10 164 106)">
        <rect x="137" y="43" width="112" height="116" rx="8" fill="url(#paper)"/>
        <path d="M153 63h35M153 79h62M153 95h54" stroke="#97adf0" stroke-width="7"/>
      </g>
      <g transform="rotate(20 265 103)">
        <rect x="211" y="34" width="111" height="122" rx="7" fill="#fff"/>
        <rect x="219" y="42" width="95" height="90" rx="4" fill="url(#yellow)"/>
        <circle cx="269" cy="69" r="14" fill="#fff"/>
        <path d="M219 71 263 98 314 64V129H219Z" fill="url(#red)"/>
      </g>
      <path d="M101 198 114 120Q116 104 133 104H333Q348 104 345 120L327 202Q324 216 307 216H116Q99 216 101 198Z" fill="url(#blue)"/>
      <path d="M128 105H337" stroke="#c6cbff" stroke-width="3"/>
      <rect x="141" y="130" width="53" height="12" rx="5" fill="#cedeff"/>
    </g>
    <g transform="translate(101 175) rotate(-10)" filter="url(#shadow)">
      <circle r="44" fill="url(#yellow)"/><circle r="34" fill="white"/>
      <path d="M0-22V0L16 11" stroke="#1f2d58" stroke-width="6"/><circle r="4" fill="#224781"/>
    </g>
    <g transform="translate(330 183) rotate(9)" filter="url(#shadow)">
      <rect x="-33" y="-33" width="66" height="66" rx="17" fill="url(#green)"/>
      <path d="M-16-1-5 10 16-12" stroke="white" stroke-width="7"/>
    </g>
    <use href="#glint" x="241" y="172" color="white"/>
  `,
  "club-kit": `
    <path d="M29 131C77 48 106 61 147 90C274 185 382 6 403 89" stroke="#fff" stroke-width="4"/>
    <g transform="rotate(-9 205 121)" filter="url(#shadow)">
      <rect x="109" y="55" width="200" height="151" rx="16" fill="url(#paper)"/>
      <path d="M109 71q0-16 16-16h168q16 0 16 16v29H109Z" fill="url(#blue)"/>
      <path d="M149 44v30M209 44v30M269 44v30" stroke="#192652" stroke-width="12"/>
      <path d="M138 125h142m-142 28h142m-142 28h142" stroke="#bdcef1" stroke-dasharray="2 33" stroke-width="14"/>
      <rect x="195" y="139" width="29" height="29" rx="7" fill="url(#green)"/>
      <path d="M202 154l5 5 10-11" stroke="white" stroke-width="4"/>
    </g>
    <g transform="translate(117 162) rotate(-9)" filter="url(#shadow)">
      <path d="M-30-19h-23q1 39 38 39m45-39h23q-1 39-38 39" stroke="#f79423" stroke-width="10"/>
      <path d="M-35-30H35Q35 15 6 29V53H-6V29Q-35 15-35-30Z" fill="url(#yellow)"/>
      <rect x="-29" y="49" width="58" height="14" rx="5" fill="url(#ink)"/>
      <path d="M0-19 5-9 17-8 8 0 10 12 0 6-10 12-8 0-17-8-5-9Z" fill="#fffbe7"/>
    </g>
    <g transform="translate(323 131) rotate(12)" filter="url(#shadow)">
      <path d="M-42-55V71" stroke="#26335e" stroke-width="7"/>
      <path d="M-39-54H39L17-26 39 2H-39Z" fill="url(#red)"/>
      <path d="M-17-36v20M-27-26H-7" stroke="#fff" stroke-width="6"/>
    </g>
    <use href="#glint" x="373" y="164" color="white"/><use href="#burst" transform="translate(74 53) rotate(24)" color="#369eab"/>
    <path d="M370 41l-11 11M387 108l10 10M65 99l-8-9M257 212l13 9M169 27l-5-9" stroke="#ff8056" stroke-width="6"/>
    <circle cx="59" cy="203" r="4" fill="#384be6"/><circle cx="342" cy="187" r="5" fill="#ffac1c"/>
  `
}
