// The stylesheet. It lives in a JS module because the page may not ship .css files.
//
// Units:   "24u" is a UI pixel: 1u = 1 px on a 1280 x 720 screen and grows or shrinks with the window (0.78 .. 2 px).
//          expand() turns it into calc(var(--u) * 24). Text that must stay readable uses the --t1 .. --t3 sizes, which have a floor.
// Colours: pine (surfaces), chalk (text), sage (quiet text), blaze (the one accent: you, the main action, danger). Metal only for augment tiers.
// Shapes:  a tag (cut corners, punched hole) is something you pick or own. A blaze (solid orange patch) marks you. Bars are notched rulers.
// Case:    capitals only when the game shouts: title, SHHH, the caption of a shot.

const CSS = `
.fg {
  --u: clamp(.78px, min(100vw / 1280, 100vh / 720), 2px);
  --pine: 13 21 16; --deep: 7 12 9; --chalk: #f2f4ed; --sage: #aab99e; --blaze: #ff5a1f; --blaze-hi: #ff7a45; --ink: #160a04;
  --cond: 'Barlow Condensed', 'Roboto Condensed', 'Avenir Next Condensed', 'Arial Narrow', 'Liberation Sans Narrow', Bahnschrift, 'Helvetica Neue', Arial, sans-serif;
  --text: Barlow, 'Avenir Next', 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
  --t1: max(12.5px, 14.5u); --t2: max(13.5px, 16.5u); --t3: max(15px, 20u);
  --px: max(18px, 44u); --py: max(16px, 34u);
  --hx: max(16px, 30u); --hy: max(12px, 24u);
  --shade: 0 1px 2px rgb(var(--deep) / .85), 0 0 7u rgb(var(--deep) / .55), 0 0 22u rgb(var(--deep) / .5);
  --edge: max(0px, calc((100vw - 235vh) / 2));   /* very wide windows: keep the HUD near the middle */
  --quick: 130ms cubic-bezier(.2, .7, .2, 1); --move: 220ms cubic-bezier(.2, .8, .2, 1);
  position: fixed; inset: 0; z-index: 10; overflow: hidden; pointer-events: none; color-scheme: dark;
  color: var(--chalk); font: 500 var(--t2)/1.4 var(--text); font-stretch: condensed; user-select: none; -webkit-user-select: none; -webkit-font-smoothing: antialiased;
}
:where(.fg *, .fg *::before, .fg *::after) { box-sizing: border-box; margin: 0; padding: 0; }
:where(.fg ul, .fg ol) { list-style: none; }
:where(.fg h1, .fg h2, .fg h3) { font: 800 56u/.95 var(--cond); }
:where(.fg b, .fg strong) { font-weight: 600; }
:where(.fg button, .fg input) { font: inherit; color: inherit; border: 0; border-radius: 0; background: none; }
:where(.fg button, .fg input, .fg label) { pointer-events: auto; }
.fg [hidden] { display: none !important; }
.fg :focus-visible { outline: 3px solid var(--chalk); outline-offset: 3px; }
.fg-i { width: 1em; height: 1em; display: block; flex: none; overflow: visible; }
.fg-num { font-variant-numeric: tabular-nums; font-feature-settings: 'tnum'; }
.fg-quiet { color: var(--sage); }
.fg-hot { color: var(--blaze); }
.fg-layer { position: absolute; inset: 0; }

/* ---------------------------------------------------------------- buttons, keys, fields */
.fg-b { display: inline-flex; align-items: center; justify-content: center; gap: 12u; min-height: max(44px, 56u); padding: 0 24u; font: 700 26u/1 var(--cond); text-align: left; white-space: nowrap; background: rgb(var(--pine) / .82); cursor: pointer; transition: background var(--quick), color var(--quick), transform var(--quick); }
.fg-b:hover { background: var(--chalk); color: rgb(var(--pine)); }
.fg-b:active { transform: translateY(2px); }
.fg-b.is-main { background: var(--blaze); color: var(--ink); }
.fg-b.is-main:hover { background: var(--blaze-hi); }
.fg-b.is-plain { background: none; padding: 0 12u; font: 600 var(--t3)/1 var(--cond); text-shadow: var(--shade); }
.fg-b.is-plain:hover { color: var(--chalk); text-decoration: underline; text-decoration-thickness: 2px; text-underline-offset: 6u; }
.fg-b[disabled] { opacity: .42; pointer-events: none; }
.fg-b .fg-i { font-size: .9em; }
.fg-k { display: inline-grid; place-items: center; min-width: 1.75em; height: 1.75em; padding: 0 .45em; font: 600 max(12px, 15u)/1 var(--cond); border: max(1.5px, 1.5u) solid currentColor; text-shadow: none; vertical-align: middle; white-space: nowrap; }
.fg-k .fg-i { font-size: 1.15em; }
.fg-k.is-bare { border: 0; min-width: 0; padding: 0; }
.fg-k.is-solid { background: var(--chalk); border-color: var(--chalk); color: rgb(var(--pine)); }
.fg-f { display: flex; flex-direction: column; gap: 5u; font-size: var(--t1); color: var(--sage); }
.fg-in { height: max(44px, 56u); padding: 0 16u; font: 600 26u/1 var(--cond); color: var(--chalk); background: rgb(var(--pine) / .82); box-shadow: inset 0 -3px var(--chalk); caret-color: var(--blaze); user-select: text; -webkit-user-select: text; }
.fg-in::placeholder { color: var(--sage); opacity: .75; }
.fg-in:focus { outline: 0; box-shadow: inset 0 -3px var(--blaze); }

/* notched ruler: --v 0..1, --n notches */
.fg-n { --v: 0; --n: 10; --gap: 34%; position: relative; display: block; height: 10u; background: rgb(242 244 237 / .22);
  -webkit-mask: repeating-linear-gradient(90deg, #000 0 calc((100% - var(--gap)) / var(--n)), transparent 0 calc(100% / var(--n))); mask: repeating-linear-gradient(90deg, #000 0 calc((100% - var(--gap)) / var(--n)), transparent 0 calc(100% / var(--n))); }
.fg-n > i { position: absolute; inset: 0; background: currentColor; transform: scaleX(var(--v)); transform-origin: 0 50%; }

/* a tag: cut corners and a punched hole */
.fg-tag { --cut: 26u; --hy: 19u; --hr: 7.5u; clip-path: polygon(var(--cut) 0, calc(100% - var(--cut)) 0, 100% var(--cut), 100% 100%, 0 100%, 0 var(--cut));
  -webkit-mask: radial-gradient(circle at 50% var(--hy), transparent calc(var(--hr) - .6px), #000 var(--hr)); mask: radial-gradient(circle at 50% var(--hy), transparent calc(var(--hr) - .6px), #000 var(--hr)); }

/* switches, choices, sliders */
.fg-opt { display: flex; align-items: center; justify-content: space-between; gap: 14u; min-height: max(34px, 42u); border-bottom: 1px solid rgb(242 244 237 / .14); font-size: var(--t2); }
.fg-opt > span:first-child { flex: 1 1 auto; }
.fg-seg { display: flex; gap: 2px; }
.fg-seg button { min-width: max(38px, 44u); min-height: max(30px, 34u); padding: 0 10u; font: 600 var(--t3)/1 var(--cond); background: rgb(242 244 237 / .1); cursor: pointer; transition: background var(--quick), color var(--quick); }
.fg-seg button:hover { background: rgb(242 244 237 / .26); }
.fg-seg button[aria-checked=true] { background: var(--chalk); color: rgb(var(--pine)); }
.fg-seg button[disabled] { cursor: default; pointer-events: none; }
.fg-seg button[disabled][aria-checked=false] { display: none; }
.fg-seg button[disabled][aria-checked=true] { background: none; color: var(--chalk); text-align: right; padding: 0; }
.fg-sw { display: inline-flex; align-items: center; gap: 10u; min-height: max(34px, 40u); font: 600 var(--t3)/1 var(--cond); cursor: pointer; }
.fg-sw i { position: relative; width: max(38px, 44u); height: max(20px, 22u); background: rgb(242 244 237 / .2); transition: background var(--quick); }
.fg-sw i::after { content: ''; position: absolute; inset: 3px auto 3px 3px; width: calc(50% - 3px); background: var(--chalk); transition: transform var(--quick), background var(--quick); }
.fg-sw[aria-checked=true] i { background: var(--chalk); }
.fg-sw[aria-checked=true] i::after { transform: translateX(100%); background: rgb(var(--pine)); }
.fg-sw[aria-checked=false] em { color: var(--sage); }
.fg-sw em { font-style: normal; min-width: 1.6em; text-align: right; }
.fg-sw[disabled] { pointer-events: none; }
.fg-sw[disabled] i { display: none; }
.fg-range { -webkit-appearance: none; appearance: none; --v: .5; width: 200u; height: max(34px, 40u); cursor: pointer; }
.fg-range::-webkit-slider-runnable-track { height: 12u; background: linear-gradient(90deg, var(--sage) calc(var(--v) * 100%), rgb(242 244 237 / .2) 0); -webkit-mask: none; }
.fg-range::-moz-range-track { height: 12u; background: linear-gradient(90deg, var(--sage) calc(var(--v) * 100%), rgb(242 244 237 / .2) 0); }
.fg-range::-webkit-slider-thumb { -webkit-appearance: none; width: 12u; height: 28u; margin-top: -8u; background: var(--chalk); }
.fg-range::-moz-range-thumb { width: 12u; height: 28u; border: 0; border-radius: 0; background: var(--chalk); }

/* microphone meter: a ruler with a threshold line */
.fg-mic { position: relative; --v: 0; --line: .5; }
.fg-mic .fg-n { --n: 32; height: 16u; }
.fg-mic::after { content: ''; position: absolute; top: -5u; bottom: -5u; left: calc(var(--line) * 100%); width: 2px; background: var(--chalk); }
.fg-mic.is-loud .fg-n { color: var(--blaze); }

/* ---------------------------------------------------------------- screens */
.fg-s { position: absolute; inset: 0; padding: var(--py) var(--px); animation: fg-in 160ms ease-out both; }
.fg-s.is-out { animation: fg-out 110ms ease-in both; }
@keyframes fg-in { from { opacity: 0; } }
@keyframes fg-out { to { opacity: 0; } }
.fg-clock { font: 800 56u/.95 var(--cond); font-variant-numeric: tabular-nums; font-feature-settings: 'tnum'; }
.fg-clock.is-late { color: var(--blaze); }

/* loading: the title sign, not painted yet */
.fg-load { display: flex; flex-direction: column; justify-content: flex-end; align-items: flex-start; gap: 18u; background: rgb(var(--pine)); }
.fg-load canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.fg-load > * { position: relative; }
.fg-sign__bare { fill: #223127; }
.fg-load__low { min-height: max(168px, 190u); display: flex; flex-direction: column; justify-content: space-between; }
.fg-load__tip { font: 700 40u/1.08 var(--cond); max-width: 21em; }
.fg-load__tip span { display: block; animation: fg-in 220ms ease-out both; }
.fg-load__what { font-size: var(--t2); color: var(--sage); }

/* title */
.fg-title { display: flex; flex-direction: column; justify-content: flex-end; align-items: flex-start; gap: 18u; background: linear-gradient(90deg, rgb(var(--deep) / .58), rgb(var(--deep) / .22) 42%, transparent 66%), linear-gradient(0deg, rgb(var(--deep) / .7), transparent 46%); }
.fg-title h1 { font-size: 0; line-height: 0; pointer-events: auto; cursor: crosshair; }
.fg-sign { display: block; height: min(392u, calc(100vh - 326u)); width: auto; margin-left: -3u; overflow: visible; }
.fg-sign text { font-family: var(--cond); font-weight: 800; }
.fg-title__line { font: 600 max(17px, 28u)/1.15 var(--cond); text-shadow: var(--shade); }
.fg-title__form { display: flex; align-items: flex-end; gap: 10u; }
.fg-title__form .fg-in { width: 230u; }
.fg-title__more { display: flex; align-items: center; gap: 6u; margin-top: -4u; font-size: var(--t2); text-shadow: var(--shade); }
.fg-title__code { display: flex; align-items: center; gap: 10u; margin-right: 18u; }
.fg-title__code .fg-in { text-transform: uppercase; width: 124u; height: max(40px, 44u); font-size: 24u; text-shadow: none; }
.fg-title__code .fg-b { min-height: max(40px, 44u); padding: 0 16u; font-size: 22u; text-shadow: none; }
.fg-note { padding: 8u 14u; background: rgb(var(--pine) / .86); border-left: 6u solid var(--blaze); font-size: var(--t2); }

/* how to play */
.fg-title.is-how > :not(.fg-how) { visibility: hidden; }
.fg-how { display: flex; flex-direction: column; justify-content: center; gap: 30u; background: rgb(var(--pine) / .9); }
.fg-how ol { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 30u; }
.fg-how__pic { width: 100%; height: auto; display: block; margin-bottom: 14u; overflow: hidden; color: var(--chalk); }
.fg-how__pic text { font-family: var(--cond); font-weight: 800; fill: currentColor; stroke: none; }
.fg-how__pic .is-hot { fill: var(--blaze); color: var(--blaze); } .fg-how__pic .is-ink { fill: rgb(var(--pine)); color: rgb(var(--pine)); } .fg-how__pic .is-sage { fill: #6f8168; color: #6f8168; }
.fg-how h3 { font: 700 28u/1 var(--cond); margin-bottom: 8u; }
.fg-how li p { font-size: var(--t2); line-height: 1.38; color: var(--sage); }
.fg-credits__list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 34u 60u; max-width: 1500u; }
.fg-credits__list p { font-size: var(--t2); line-height: 1.42; color: var(--sage); max-width: 46em; user-select: text; -webkit-user-select: text; }
.fg-how__end { display: flex; align-items: center; gap: 28u; }
.fg-how__end p { max-width: 34em; }

/* lobby */
.fg-lobby { display: grid; grid-template: auto minmax(0, 1fr) auto / minmax(0, 1.08fr) minmax(0, 1fr); gap: 18u 56u; background: linear-gradient(90deg, rgb(var(--pine) / .92), rgb(var(--pine) / .84) 55%, rgb(var(--pine) / .74)); }
.fg-code { display: flex; align-items: center; gap: 22u; }
.fg-code__tag { --cy: 50%; display: flex; flex-direction: column; justify-content: center; min-height: 112u; padding: 10u 30u 10u 62u; background: var(--chalk); color: rgb(var(--pine)); clip-path: polygon(28u 0, 100% 0, 100% 100%, 28u 100%, 0 calc(100% - 28u), 0 28u);
  -webkit-mask: radial-gradient(circle at 32u 50%, transparent 8.4u, #000 9u); mask: radial-gradient(circle at 32u 50%, transparent 8.4u, #000 9u); }
.fg-code__tag b { font: 800 74u/.86 var(--cond); user-select: text; -webkit-user-select: text; pointer-events: auto; }
.fg-code__tag small { font-size: var(--t1); font-weight: 600; }
.fg-code__do { display: flex; flex-direction: column; gap: 6u; }
.fg-code__do .fg-b { min-height: max(40px, 46u); padding: 0 16u; font-size: 21u; justify-content: flex-start; background: rgb(242 244 237 / .12); }
.fg-code__do .fg-b:hover { background: var(--chalk); }
.fg-people { overflow: auto; scrollbar-width: thin; scrollbar-color: var(--sage) transparent; pointer-events: auto; min-height: 0; }
.fg-people h2, .fg-rules h2 { font: 700 26u/1 var(--cond); padding-bottom: 8u; }
.fg-people h2 span { color: var(--sage); font-weight: 600; }
.fg-person { display: flex; align-items: center; gap: 12u; height: max(27px, 34u); padding: 0 10u 0 17u; border-top: 1px solid rgb(242 244 237 / .12); font-size: var(--t2); position: relative; }
.fg-person .fg-i { font-size: 1.25em; color: var(--sage); }
.fg-person.is-king > span:first-child .fg-i { color: #ffc83a; }
.fg-person b { font: 600 max(16px, 23u)/1 var(--cond); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fg-person em { font-style: normal; color: var(--sage); flex: 0 20 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fg-person .is-state { margin-left: auto; display: flex; align-items: center; gap: 7u; white-space: nowrap; }
.fg-person .is-state .fg-i { font-size: 1em; color: var(--chalk); }
.fg-person.is-dumb .is-state { color: var(--blaze); } .fg-person .fg-person__mic .fg-i { color: var(--sage); } .fg-person.is-dumb .fg-person__mic .fg-i { color: var(--blaze); }
.fg-person.is-me::before { content: ''; position: absolute; left: 0; top: 5u; bottom: 5u; width: 5u; background: var(--blaze); }
.fg-person.is-empty { opacity: .55; }
.fg-rules { grid-row: 1 / 4; grid-column: 2; display: flex; flex-direction: column; min-height: 0; overflow: auto; scrollbar-width: thin; scrollbar-color: var(--sage) transparent; pointer-events: auto; }
.fg-rules > h2:first-child { padding-bottom: max(12px, 14u); }
.fg-rules .fg-opt { min-height: max(31px, 40u); }
.fg-check { margin-top: 20u; display: flex; flex-direction: column; gap: 9u; }
.fg-check p { font-size: var(--t1); line-height: 1.42; color: var(--sage); max-width: 38em; }
.fg-check__row { display: flex; align-items: center; gap: 16u; }
.fg-check__row .fg-b { min-height: max(38px, 44u); padding: 0 16u; font-size: 21u; background: rgb(242 244 237 / .12); }
.fg-check__row .fg-b:hover { background: var(--chalk); }
.fg-check__row .fg-mic { flex: 1; }
.fg-lobby__go { display: flex; flex-wrap: wrap; align-items: center; gap: 12u 18u; }
.fg-lobby__go p { flex-basis: 100%; order: -1; font-size: var(--t2); color: var(--sage); }

/* choosing: tags on a cord */
.fg-pick { display: flex; flex-direction: column; justify-content: center; gap: 16u; background: linear-gradient(0deg, rgb(var(--deep) / .72), rgb(var(--deep) / .42) 60%, rgb(var(--deep) / .6)); }
.fg-pick__head { display: flex; align-items: flex-end; gap: 22u; width: 100%; max-width: 1240u; margin: 0 auto; text-shadow: var(--shade); }
.fg-pick__head h2 { flex: none; white-space: nowrap; }
.fg-pick__head p { font-size: var(--t2); padding-bottom: 4u; }
.fg-pick__head .fg-clock { min-width: 1.05em; }
.fg-pick__row { position: relative; display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 16u; width: 100%; max-width: 1240u; margin: 0 auto; }
.fg-pick__row::before { content: ''; position: absolute; top: 18u; left: -100vw; right: -100vw; height: 2.5u; background: #d8d9c4; opacity: .85; box-shadow: 0 2u 3u rgb(var(--deep) / .6); }
.fg-card { position: relative; display: block; min-width: 0; text-align: left; cursor: pointer; container-type: inline-size; transform-origin: 50% 19u; transition: transform var(--move), opacity var(--move); animation: fg-hang 420ms cubic-bezier(.3, 1.5, .5, 1) both; animation-delay: calc(var(--i) * 70ms); filter: drop-shadow(0 6u 10u rgb(var(--deep) / .5)); }
@keyframes fg-hang { from { opacity: 0; transform: rotate(-5deg) translateY(-14u); } }
.fg-card:nth-child(even) { --swing: 1; }
.fg-card__in { display: flex; flex-direction: column; height: 100%; background: rgb(var(--pine) / .95); transition: background var(--quick); }
.fg-card__top::after { content: ''; position: absolute; left: 50%; top: 19u; width: 25u; height: 25u; border: 4u solid var(--sage); border-radius: 50%; transform: translate(-50%, -50%); }
.fg-card__top { position: relative; height: 38u; display: flex; align-items: center; justify-content: space-between; padding: 0 12u 0 22u; font: 600 var(--t3)/1 var(--cond); transition: background var(--quick), color var(--quick); }
.fg-card:hover, .fg-card:focus-visible { transform: rotate(calc(.7deg - var(--swing, 0) * 1.4deg)); }
.fg-card:focus-visible { outline-offset: 5px; }
.fg-card:hover .fg-card__top, .fg-card:focus-visible .fg-card__top, .fg-card.is-mine .fg-card__top { background: var(--blaze); color: var(--ink); }
.fg-pick.is-done .fg-card, .fg-pick.is-done .fg-b { pointer-events: none; }
.fg-pick.is-done .fg-b { opacity: .4; }
.fg-pick.is-done .fg-card:not(.is-mine) { animation: fg-fall 460ms cubic-bezier(.5, 0, .9, .6) both; animation-delay: calc(var(--i) * 40ms); }
@keyframes fg-fall { 20% { transform: rotate(5deg); } to { transform: translateY(105vh) rotate(16deg); visibility: hidden; } }
.fg-card.is-mine { transform: none; }
.fg-stamp { position: absolute; left: 50%; top: 32%; padding: 6u 18u 8u; font: 800 44u/1 var(--cond); color: var(--ink); background: var(--blaze); transform: translate(-50%, -50%) rotate(-7deg); animation: fg-stamp 170ms cubic-bezier(.3, 0, .3, 1) both; }
@keyframes fg-stamp { from { transform: translate(-50%, -50%) rotate(-7deg) scale(2.2); opacity: 0; } }

.fg-pic { position: relative; display: block; overflow: hidden; background: linear-gradient(160deg, #3b4b3b, #232f26 70%); color: #cdd8c2; }
.fg-pic .fg-plate { position: absolute; inset: 0; width: 100%; height: 100%; }
.fg-pic .fg-plate text { font-family: var(--cond); font-weight: 600; }
.fg-pic img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; animation: fg-in 200ms ease-out both; } .fg-pic img:first-child:not(:last-child) { object-fit: cover; filter: blur(12px); scale: 1.25; }  /* the whole animal always fits; behind it, for the edges, the same picture out of focus */
.fg-pic small { position: absolute; left: 12u; top: 8u; font-size: var(--t1); color: var(--sage); }

.fg-animal .fg-pic { height: min(216u, 27vh); }
.fg-animal__text { display: flex; flex-direction: column; gap: 9u; flex: 1; padding: 13u 14u 14u; font-size: var(--t1); line-height: 1.35; }
.fg-animal__name { font: 800 min(44u, 15.5cqw)/.92 var(--cond); }
.fg-animal__blurb { color: var(--sage); min-height: 2.7em; }
.fg-animal__skill { border-top: 1px solid rgb(242 244 237 / .18); padding-top: 9u; min-height: 6.6em; flex: 1; }
.fg-animal__skill b { display: flex; align-items: center; gap: 8u; font: 700 max(16px, 22u)/1 var(--cond); margin-bottom: 5u; }
.fg-stats { display: grid; grid-template-columns: auto 1fr auto; gap: 5u 10u; align-items: center; line-height: 1.1; }
.fg-stats .fg-n { height: 9u; }
.fg-stats > :nth-child(3n) { text-align: right; font: 600 max(13px, 17u)/1 var(--cond); min-width: 3.4em; }

.fg-aug { height: 100%; }
.fg-aug__metal { position: relative; display: grid; place-items: center; height: min(204u, 27vh); color: var(--ink); overflow: hidden; }
.fg-aug__metal .fg-i { position: relative; font-size: min(118u, 15vh); }
.fg-aug .fg-card__in { min-height: min(392u, 55vh); }
.fg-aug__text { padding: 16u 18u 18u; display: flex; flex-direction: column; gap: 8u; }
.fg-aug__name { font: 800 min(42u, 12.5cqw)/.95 var(--cond); }
.fg-aug__text > :last-child { font-size: max(15px, 21u); line-height: 1.35; }
.is-silver .fg-aug__metal, .fg-chip.is-silver { background: linear-gradient(135deg, #8d979c, #dfe5e8 28%, #b1bbc0 46%, #eef2f4 62%, #98a3a8); }
.is-gold .fg-aug__metal, .fg-chip.is-gold { background: linear-gradient(135deg, #a8761a, #f3cf6c 28%, #cf9a2c 46%, #ffe699 62%, #b27f1d); }
.is-prism .fg-aug__metal, .fg-chip.is-prism { background: linear-gradient(118deg, #7fe9d2, #9fb2ff 16%, #eda2ec 30%, #ffd293 44%, #b4f3a4 56%, #86d3ff 70%, #c3a6ff 84%, #ffb3c8) 0 0 / 260% 100%; animation: fg-prism 6s ease-in-out infinite alternate; }
@keyframes fg-prism { to { background-position: 100% 0; } }
.is-silver .fg-card__top span:first-child { color: #d5dcdf; } .is-gold .fg-card__top span:first-child { color: #edc25c; }
.is-prism .fg-card__top span:first-child { background: linear-gradient(90deg, #8ef0dc, #a9b7ff 35%, #f0a8ea 65%, #ffd79a); -webkit-background-clip: text; background-clip: text; color: transparent; }
.fg-card:hover .fg-card__top span:first-child, .fg-card:focus-visible .fg-card__top span:first-child, .fg-card.is-mine .fg-card__top span:first-child { color: inherit; background: none; }
/* what Space does: two rows of three */
.fg-kits .fg-pick__row { grid-auto-flow: row; grid-template-columns: repeat(3, minmax(0, 1fr)); grid-auto-rows: 1fr; }
.fg-kits .fg-pick__row::after { content: ''; position: absolute; top: calc(50% + 26u); left: -100vw; right: -100vw; height: 2.5u; background: #d8d9c4; opacity: .85; box-shadow: 0 2u 3u rgb(var(--deep) / .6); }
.fg-kit { height: 100%; z-index: 1; } .fg-kit .fg-card__top span:first-child { color: var(--sage); }
.fg-kit__body { display: flex; gap: 16u; flex: 1; align-items: center; padding: 14u 18u 18u; min-height: min(176u, 22vh); }
.fg-kit__i { flex: none; display: grid; place-items: center; width: 92u; height: 92u; font-size: 58u; color: var(--ink); background: var(--blaze); clip-path: polygon(13u 0, calc(100% - 13u) 0, 100% 13u, 100% 100%, 0 100%, 0 13u); }
.fg-kit__text { display: flex; flex-direction: column; gap: 6u; min-width: 0; font-size: max(13px, 18u); line-height: 1.3; }
.fg-kit__name { font: 800 min(38u, 12cqw)/.95 var(--cond); } .fg-kit em { font: 600 max(12px, 16u)/1 var(--cond); color: var(--sage); }
.fg-pick__foot { display: flex; align-items: flex-end; justify-content: space-between; gap: 28u; width: 100%; max-width: 1240u; margin: 0 auto; }
.fg-maybe { display: flex; align-items: center; gap: 16u; font-size: var(--t2); text-shadow: var(--shade); }
.fg-maybe > p { max-width: 10em; line-height: 1.25; }
.fg-maybe ul { display: flex; gap: 8u; }
.fg-maybe li { position: relative; width: 132u; background: rgb(var(--pine) / .92); text-shadow: none; }
.fg-maybe .fg-pic { height: 74u; }
.fg-maybe.is-many ul { flex-wrap: wrap; gap: 6u; } .fg-maybe.is-many li { width: 90u; } .fg-maybe.is-many .fg-pic { height: 48u; } .fg-maybe.is-many li span { padding: 3u 6u 4u; font-size: max(11px, 15u); }
.fg-maybe li span { display: block; padding: 5u 9u 6u; font: 600 max(14px, 19u)/1 var(--cond); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* waiting, blindfold, benched: big words at the bottom left */
.fg-word { display: flex; flex-direction: column; justify-content: flex-end; align-items: flex-start; gap: 10u; background: linear-gradient(0deg, rgb(var(--deep) / .78), rgb(var(--deep) / .3) 48%, transparent 76%); }
.fg-word h2 { font-size: 84u; line-height: .9; text-shadow: var(--shade); max-width: 12em; text-wrap: balance; }
.fg-word > p { font: 500 var(--t3)/1.35 var(--text); max-width: 36em; text-shadow: var(--shade); }
.fg-word .fg-clock { font-size: 84u; }
.fg-word__row { display: flex; align-items: flex-end; gap: 26u; }
.fg-blind { background: none; gap: 16u; }
.fg-blind .fg-word__row p { font-size: var(--t3); margin-top: 16u; text-shadow: var(--shade); }
.fg-blind__n { font: 800 250u/.76 var(--cond); font-variant-numeric: tabular-nums; margin-left: -.03em; text-shadow: 0 4u 30u rgb(var(--deep) / .7); }
.fg-blind__n.is-late { color: var(--blaze); }
.fg-blind__keys { display: flex; flex-wrap: wrap; gap: 8u 30u; text-shadow: var(--shade); }
.fg-blind__who { font-size: var(--t2); color: var(--sage); text-shadow: var(--shade); }

/* dispute */
.fg-fight { background: linear-gradient(0deg, rgb(var(--deep) / .82), transparent 42%), linear-gradient(180deg, rgb(var(--deep) / .6), transparent 24%); }
.fg-fight__top { font: 700 34u/1.05 var(--cond); text-shadow: var(--shade); }
.fg-fight__top p { font: 500 var(--t2)/1.35 var(--text); margin-top: 6u; }
.fg-fight__two { position: absolute; left: var(--px); right: var(--px); bottom: var(--py); display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 40u; align-items: end; }
.fg-fight__two > :last-child { text-align: right; }
.fg-fight__two b { display: block; font: 800 min(96u, 9vw)/.9 var(--cond); text-shadow: var(--shade); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding-bottom: .06em; }
.fg-fight__two span { display: inline-block; font: 600 max(17px, 30u)/1.15 var(--cond); min-height: 1.15em; text-shadow: var(--shade); animation: fg-in 160ms ease-out both; }

/* result and podium */
.fg-result { display: flex; flex-direction: column; justify-content: center; gap: 20u; background: linear-gradient(90deg, rgb(var(--deep) / .88), rgb(var(--deep) / .74) 58%, rgb(var(--deep) / .1) 94%); }
.fg-result h2 { font-size: 78u; line-height: .9; max-width: 9.5em; text-shadow: var(--shade); text-wrap: balance; }
.fg-result__sub { font-size: var(--t3); max-width: 34em; margin-top: 10u; text-shadow: var(--shade); }
.fg-table { width: min(100%, 700u); }
.fg-line { position: relative; display: grid; grid-template-columns: 2.9em 1.4em minmax(0, 10.5em) minmax(0, 1fr) auto 4.6em; align-items: center; gap: 12u; min-height: max(27px, 38u); padding: 0 12u; border-top: 1px solid rgb(242 244 237 / .16); font-size: var(--t2); animation: fg-row 200ms ease-out both; animation-delay: calc(var(--i) * 45ms); }
@keyframes fg-row { from { opacity: 0; transform: translateX(-12u); } }
.fg-line { text-shadow: var(--shade); }
.fg-line .fg-i { font-size: 1.25em; color: var(--sage); }
.fg-line b { font: 600 max(16px, 25u)/1 var(--cond); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fg-line em { font-style: normal; color: var(--sage); font-size: var(--t1); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fg-line > i { display: flex; align-items: baseline; gap: 5u; font: 700 max(16px, 25u)/1 var(--cond); font-style: normal; } .fg-line > i small { font: 700 max(12px, 16u)/1 var(--cond); color: var(--sage); } .fg-line > i small.is-up { color: var(--blaze); }
.fg-result__race { font: 600 max(16px, 25u)/1.1 var(--cond); text-shadow: var(--shade); }
.fg-line .is-delta, .fg-line .is-total { font: 700 max(16px, 25u)/1 var(--cond); font-variant-numeric: tabular-nums; font-feature-settings: 'tnum'; text-align: right; }
.fg-line .is-delta { color: var(--blaze); }
.fg-line .is-delta.is-zero { color: var(--sage); }
.fg-line.is-me { background: linear-gradient(90deg, rgb(242 244 237 / .15), rgb(242 244 237 / .03)); }
.fg-line.is-me::before { content: ''; position: absolute; left: -7u; top: 0; bottom: 0; width: 7u; background: var(--blaze); }
.fg-next { display: flex; align-items: center; gap: 16u; font-size: var(--t3); text-shadow: var(--shade); }
.fg-next .fg-clock { font-size: 44u; min-width: 1.1em; }
.fg-podium { display: grid; grid-template: minmax(0, 1fr) auto / minmax(0, 560u) minmax(0, 250u); justify-content: space-between; align-items: end; gap: 22u 40u; background: linear-gradient(90deg, rgb(var(--deep) / .8), rgb(var(--deep) / .5) 34%, transparent 54%); }
.fg-show { display: flex; flex-direction: column; gap: 20u; min-width: 0; }
.fg-show__head { text-shadow: var(--shade); } .fg-show__head.is-in > * { animation: fg-tell 340ms cubic-bezier(.2, 1.2, .3, 1) both; } .fg-show__head.is-in > h2 { animation-delay: 90ms; } .fg-show__head.is-in > .fg-show__s { animation-delay: 220ms; }
@keyframes fg-tell { from { opacity: 0; transform: translateY(14u); } }
.fg-show__k { font: 700 max(18px, 30u)/1 var(--cond); color: var(--blaze); margin-bottom: 8u; } .fg-show__head h2 { font-size: 104u; line-height: .86; overflow-wrap: anywhere; text-wrap: balance; } .fg-show__head.is-long h2 { font-size: 74u; line-height: .9; } .fg-show__s { font-size: var(--t3); margin-top: 12u; max-width: 26em; }
.fg-podium.is-won .fg-show__head.is-in h2 { animation: fg-slam 520ms cubic-bezier(.2, 1.6, .4, 1) both; } @keyframes fg-slam { from { opacity: 0; transform: scale(1.9) rotate(-3deg); transform-origin: 0 50%; } }
.fg-places { width: min(100%, 470u); } .fg-place { position: relative; display: grid; grid-template-columns: 1.6em minmax(0, 1fr) auto auto; align-items: center; gap: 12u; min-height: max(30px, 40u); padding: 0 12u; border-top: 1px solid rgb(242 244 237 / .16); text-shadow: var(--shade); }
.fg-place i { font: 700 max(16px, 25u)/1 var(--cond); font-style: normal; color: var(--sage); } .fg-place b { font: 600 max(17px, 27u)/1 var(--cond); min-height: 1em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .fg-place .is-total { font: 700 max(16px, 26u)/1 var(--cond); font-variant-numeric: tabular-nums; } .fg-place__c { color: #ffc83a; font-size: max(18px, 28u); }
.fg-place:not(.is-open) b::before { content: ''; display: block; height: .62em; margin: .19em 0; width: 62%; background: repeating-linear-gradient(115deg, rgb(242 244 237 / .34) 0 7u, rgb(242 244 237 / .12) 7u 14u); } .fg-podium.is-duel .fg-place:nth-child(-n + 2) b::before { animation: fg-pulse 420ms ease-in-out infinite alternate; }
.fg-place.is-open b, .fg-place.is-open .is-total { animation: fg-flip 420ms cubic-bezier(.2, 1.3, .4, 1) both; } @keyframes fg-flip { from { opacity: 0; transform: rotateX(90deg); } } .fg-place.is-open.is-me { background: linear-gradient(90deg, rgb(242 244 237 / .15), rgb(242 244 237 / .03)); } .fg-place.is-open.is-me::before { content: ''; position: absolute; left: -7u; top: 0; bottom: 0; width: 7u; background: var(--blaze); } .fg-podium.is-won .fg-place:first-child { min-height: max(38px, 54u); } .fg-podium.is-won .fg-place:first-child b { font-size: max(22px, 38u); } .fg-podium.is-won .fg-place:first-child .is-total { font-size: max(20px, 34u); color: var(--blaze); }
.fg-awards { display: flex; flex-direction: column; gap: 9u; }
.fg-award { display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 10u; align-items: center; padding: 9u 14u 10u 48u; background: rgb(var(--pine) / .93); animation: fg-hang 380ms cubic-bezier(.3, 1.5, .5, 1) both; clip-path: polygon(17u 0, 100% 0, 100% 100%, 17u 100%, 0 calc(100% - 17u), 0 17u);
  -webkit-mask: radial-gradient(circle at 24u 50%, transparent 6u, #000 6.6u); mask: radial-gradient(circle at 24u 50%, transparent 6u, #000 6.6u); }
.fg-award b { font: 600 max(14px, 19u)/1.05 var(--cond); color: var(--sage); } .fg-award strong { grid-row: 2; font: 700 max(16px, 23u)/1.05 var(--cond); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .fg-award em { grid-row: 1 / 3; grid-column: 2; font: 700 max(17px, 25u)/1 var(--cond); font-style: normal; color: var(--blaze); }
.fg-podium__do { grid-column: 1 / 3; display: flex; align-items: center; gap: 12u; } .fg-show__skip { grid-column: 1 / 3; }
@media (max-aspect-ratio: 1/1) { .fg-podium { grid-template: auto minmax(0, 1fr) auto / minmax(0, 1fr); align-items: start; } .fg-podium__do, .fg-show__skip { grid-column: 1; flex-wrap: wrap; } .fg-podium .fg-places { width: 100%; } .fg-awards { align-self: end; } }

/* ---------------------------------------------------------------- armory */
.fg-armory { display: grid; grid-template-columns: minmax(0, 590u) minmax(0, 350u); justify-content: space-between; align-items: end; gap: 40u; background: linear-gradient(90deg, rgb(var(--deep) / .92), rgb(var(--deep) / .8) 38%, transparent 58%); pointer-events: auto; }
@media (min-aspect-ratio: 1001/1000) { .fg-armory.is-wide { grid-template-columns: minmax(0, 590u) minmax(0, 560u); } } @media (min-aspect-ratio: 3/2) { .is-wide .fg-ware__pros { grid-template-columns: 1fr 1fr; gap: 5u 18u; } } .fg-armory__l { display: flex; flex-direction: column; gap: 14u; height: 100%; min-height: 0; } .fg-armory__h { display: flex; align-items: center; justify-content: space-between; gap: 20u; } .fg-armory__h h2 { font-size: 72u; line-height: .9; }
.fg-purse { display: flex; align-items: center; gap: 9u; font: 800 max(24px, 40u)/1 var(--cond); } .fg-purse .fg-i { color: #e0a13a; font-size: .9em; } .fg-purse b { font-weight: 800; font-variant-numeric: tabular-nums; }
.fg-armory .fg-seg { align-self: start; } .fg-wares { flex: 1; min-height: 0; overflow: auto; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8u; align-content: start; padding: 3px 6u 3px 3px; scrollbar-width: thin; scrollbar-color: var(--sage) transparent; } .fg-wares.is-guns { grid-template-columns: minmax(0, 1fr); } .is-guns .fg-tile { grid-template: 1fr auto auto 1fr / 246u minmax(0, 1fr); column-gap: 20u; padding: 3u 9u; } .is-guns .fg-tile img { grid-row: 1 / 5; aspect-ratio: 2.1; object-fit: cover; } .is-guns .fg-tile b { grid-area: 2 / 2; } .is-guns .fg-tile__p { grid-area: 3 / 2; font-size: max(16px, 23u); } .fg-wares__slot { grid-column: 1 / -1; font: 700 max(15px, 21u)/1 var(--cond); color: var(--sage); padding: 9u 2u 0; } .fg-wares__slot:first-child { padding-top: 0; }
.fg-tile { scroll-margin: 6px; position: relative; display: grid; grid-template-rows: 1fr auto auto; gap: 3u; padding: 7u 9u 9u; text-align: left; background: rgb(var(--pine) / .9); cursor: pointer; border-bottom: 4u solid rgb(242 244 237 / .22); transition: background var(--quick); min-width: 0; } .fg-tile.is-t2 { border-color: #d9a53f; } .fg-tile.is-t3 { border-color: #b98cff; } .fg-tile:hover { background: rgb(40 58 46 / .95); }
.fg-tile img { width: 100%; height: auto; aspect-ratio: 4 / 3; object-fit: contain; display: block; } .fg-tile b { font: 600 max(14px, 19u)/1.05 var(--cond); overflow: hidden; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; text-wrap: balance; } .fg-tile__p { display: flex; align-items: center; gap: 5u; font: 700 max(14px, 19u)/1 var(--cond); color: var(--chalk); } .fg-tile__p .fg-i { color: #e0a13a; } .fg-tile.is-own .fg-tile__p { color: var(--sage); } .fg-tile.is-on .fg-tile__p, .fg-tile.is-on .fg-tile__p .fg-i { color: var(--blaze); } .fg-tile.is-dear .fg-tile__p { opacity: .55; }
.fg-tile.is-sel { background: rgb(52 74 60 / .98); box-shadow: 0 0 0 3px var(--chalk); } .fg-wares.is-guns .fg-tile b { font-size: max(20px, 34u); }
@keyframes fg-stars { to { background-position: 300% 0; } } .fg-tile.is-t4 { border-image: linear-gradient(90deg, #35d6ff, #a26bff, #ff5fb0, #ffd45e, #35d6ff) 1; } .fg-ware__rank.is-t4, .fg-person.is-cosmic b { background: linear-gradient(90deg, #35d6ff, #a26bff, #ff5fb0, #ffd45e, #35d6ff) 0 0 / 300% 100%; background-clip: text; -webkit-background-clip: text; color: transparent; animation: fg-stars 7s linear infinite; }
.fg-armory__foot { display: flex; align-items: center; gap: 12u; flex-wrap: wrap; } .fg-armory .fg-quiet { font-size: var(--t1); }
.fg-ware { background: rgb(var(--pine) / .93); padding: 20u 22u 22u; display: flex; flex-direction: column; gap: 9u; } .fg-ware h3 { font-size: max(26px, 42u); line-height: .95; text-wrap: balance; } .fg-ware__rank { font: 700 max(13px, 17u)/1 var(--cond); color: var(--sage); } .fg-ware__rank.is-t2 { color: #e8b950; } .fg-ware__rank.is-t3 { color: #c9a5ff; } .fg-ware p { font-size: var(--t2); }
.fg-ware__pros { display: grid; gap: 5u; font-size: var(--t2); } .fg-ware__pros li { padding-left: 1.4em; position: relative; } .fg-ware__pros li::before { position: absolute; left: 0; font: 800 1.25em/1 var(--cond); } .fg-ware__pros .is-plus::before { content: '+'; color: #8fd16a; } .fg-ware__pros .is-minus::before { content: '\\2212'; color: var(--blaze); } .fg-ware__do { display: flex; align-items: center; gap: 8u; flex-wrap: wrap; margin-top: 5u; } .fg-ware__why { color: var(--sage); }
.fg-armory__r { max-height: 100%; min-height: 0; display: flex; flex-direction: column; justify-content: end; } .fg-till { gap: 9u; overflow: auto; min-height: 0; scrollbar-width: thin; } .fg-till__list { display: grid; gap: 0; } .fg-till__list li { display: flex; align-items: center; justify-content: space-between; gap: 14u; padding: 6u 0; border-top: 1px solid rgb(242 244 237 / .14); } .fg-till__list .fg-b { min-height: max(34px, 42u); padding: 0 14u; font-size: max(16px, 22u); } .fg-till__list b { display: block; font: 700 max(17px, 24u)/1.05 var(--cond); } .fg-till__list span { font-size: var(--t1); color: var(--sage); } .fg-till__list .fg-b span { color: inherit; font: inherit; } .fg-till__list em { font-style: normal; color: var(--sage); } .fg-till .fg-b.is-plain { align-self: start; padding-left: 0; }
.fg-earn { display: flex; align-items: center; gap: 9u; margin-top: 12u; font-size: var(--t2); text-shadow: var(--shade); } .fg-earn .fg-i { color: #e0a13a; font-size: max(18px, 28u); } .fg-earn b { font: 800 max(20px, 32u)/1 var(--cond); } .fg-earn span { color: var(--sage); }
.fg-person__wear { display: inline-flex; align-items: center; gap: 5u; min-width: 0; } .fg-person__wear i { font: 600 max(14px, 19u)/1 var(--cond); color: #e8b950; white-space: nowrap; margin-right: 3u; } .fg-person__wear .fg-i { font-size: 1em; color: var(--sage); }
@media (max-aspect-ratio: 1/1) { .fg-armory { grid-template: minmax(0, 1fr) auto / minmax(0, 1fr); } .fg-wares { grid-template-columns: repeat(3, minmax(0, 1fr)); } }

/* ---------------------------------------------------------------- settings: a sheet from the left */
.fg-set { position: absolute; inset: 0 auto 0 0; width: min(560u, 100%); padding: var(--py) var(--px); display: flex; flex-direction: column; gap: 18u; overflow: auto; background: rgb(var(--pine)); pointer-events: auto; scrollbar-width: thin; scrollbar-color: var(--sage) transparent; animation: fg-sheet 180ms cubic-bezier(.2, .8, .2, 1) both; }
@keyframes fg-sheet { from { transform: translateX(-40u); opacity: 0; } }
.fg-set__veil { position: absolute; inset: 0; background: rgb(var(--deep) / .5); pointer-events: auto; animation: fg-in 160ms both; }
.fg-set__head { display: flex; align-items: center; gap: 12u; } .fg-set__head h2 { margin-right: auto; } .fg-set__head .fg-b { min-height: max(40px, 48u); padding: 0 15u; font-size: 22u; } .fg-set__head .fg-b:not(.is-main, :hover) { background: rgb(170 185 158 / .17); }
.fg-set h2 { font-size: 52u; }
.fg-set h3 { font: 700 26u/1 var(--cond); padding-bottom: 6u; }
.fg-set .fg-opt output { min-width: 2.9em; text-align: right; font: 600 var(--t3)/1 var(--cond); font-variant-numeric: tabular-nums; }
.fg-set .fg-mic { width: 200u; margin-right: calc(2.9em + 14u); }
.fg-keys { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 18u 28u; font-size: var(--t1); }
.fg-keys h4 { font: 600 var(--t3)/1 var(--cond); margin-bottom: 7u; }
.fg-keys dl { display: grid; grid-template-columns: auto 1fr; gap: 6u 10u; align-items: center; }
.fg-keys dt { display: flex; gap: 3u; }
.fg-keys dd { color: var(--sage); }
.fg-own { display: flex; flex-direction: column; gap: 8u; font-size: var(--t1); }
.fg-own li { display: grid; grid-template-columns: auto 1fr; gap: 2u 12u; align-items: center; }
.fg-own b { grid-area: 1 / 2; font: 600 var(--t3)/1 var(--cond); }
.fg-own li > :last-child { grid-area: 2 / 2; color: var(--sage); }
.fg-own .fg-chip { grid-area: 1 / 1 / 3 / 2; }

/* ---------------------------------------------------------------- toasts */
.fg-toasts { position: absolute; left: 50%; bottom: 24%; transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 6u; }
.fg-toasts.is-high { top: 78u; bottom: auto; }                                            /* the animal runs in the middle of the picture: keep it free */
.fg-toast { padding: 10u 18u; font: 600 max(16px, 24u)/1.1 var(--cond); background: rgb(var(--pine) / .92); animation: fg-pop 160ms cubic-bezier(.2, .8, .2, 1) both; }
.fg-toast.is-out { animation: fg-out 160ms ease-in both; }
@keyframes fg-pop { from { opacity: 0; transform: translateY(8u); } }

/* ---------------------------------------------------------------- in the game */
.fg-hud { position: absolute; inset: 0 var(--edge); text-shadow: var(--shade); transition: opacity var(--quick); }
.fg-hud > * { position: absolute; }
.fg-hud .fg-scrim { inset: auto 0 0 0; height: 240u; background: radial-gradient(90% 130% at 0 100%, rgb(var(--deep) / .72), transparent 62%), radial-gradient(70% 120% at 100% 100%, rgb(var(--deep) / .6), transparent 62%); text-shadow: none; }
.fg-tl { left: var(--hx); top: var(--hy); width: 330u; }
.fg-tl .fg-clock { font-size: 72u; line-height: .82; }
.fg-tl .fg-clock.is-late { animation: fg-beat 1s cubic-bezier(.2, .7, .2, 1) infinite; transform-origin: 0 50%; }
@keyframes fg-beat { from { transform: scale(1.09); } 30% { transform: none; } }
.fg-tl__info { margin-top: 9u; font-size: var(--t2); line-height: 1.3; }
.fg-feed { margin-top: 16u; display: flex; flex-direction: column; gap: 4u; font-size: var(--t2); line-height: 1.25; }
.fg-feed li { display: flex; align-items: flex-start; gap: 8u; animation: fg-row 160ms ease-out both; }
.fg-feed li.is-out { animation: fg-out 260ms ease-in both; }
.fg-feed .fg-i { font-size: 1.05em; margin-top: .1em; filter: drop-shadow(0 1px 2px rgb(var(--deep) / .8)); }
.fg-feed b { font: 700 1.16em/1 var(--cond); }
.fg-feed .is-pts { font: 700 1.16em/1 var(--cond); }
.fg-feed .is-me b, .fg-feed .is-pts { color: var(--blaze); }

.fg-tc { left: 50%; top: var(--hy); transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 8u; text-align: center; }
.fg-seen { display: flex; align-items: center; gap: 12u; font: 700 max(18px, 30u)/1 var(--cond); }
.fg-seen ul { display: flex; gap: 4u; color: var(--blaze); font-size: 1.05em; filter: drop-shadow(0 1px 3px rgb(var(--deep) / .9)); }
.fg-seen.is-safe { color: var(--sage); }
.fg-hide { display: flex; flex-direction: column; align-items: center; }
.fg-hide b { font: 800 150u/.8 var(--cond); font-variant-numeric: tabular-nums; }
.fg-hide b.is-late { color: var(--blaze); }
.fg-hide span { font: 700 max(18px, 32u)/1.1 var(--cond); margin-bottom: 6u; }
.fg-hide p { font-size: var(--t2); margin-top: 12u; padding: 4u 12u 5u; background: rgb(var(--pine) / .8); text-shadow: none; }
.fg-shh { position: absolute; left: 0; bottom: calc(100% + 22u); white-space: nowrap; transform-origin: 0 100%; }
.fg-shh.is-new { animation: fg-shh 190ms cubic-bezier(.3, 1.6, .5, 1) both; }
.fg-shh b { display: block; font: 800 150u/.78 var(--cond); color: var(--blaze); margin-left: -.02em; }
.fg-shh span { display: block; margin-top: 12u; font: 600 max(17px, 26u)/1 var(--cond); }
@keyframes fg-shh { from { opacity: 0; transform: scale(.7) rotate(-4deg); } }

.fg-radar { right: var(--hx); bottom: calc(var(--hy) + 88u); width: 238u; text-align: center; }
.fg-radar canvas { display: block; width: 238u; height: 238u; }
.fg-radar p { margin-top: 1u; font-size: var(--t1); color: #a5d39b; }
.fg-hud > .fg-signs { position: fixed; inset: 0; }
.fg-sign3 { position: absolute; left: 0; top: 0; translate: -50% calc(-100% - 15u); display: flex; align-items: center; gap: 5u; padding: 2u 8u 3u; font: 600 max(13px, 18u)/1.1 var(--cond); white-space: nowrap; color: #c3cfb8; opacity: .85; will-change: transform; }
.fg-sign3::after { content: ''; position: absolute; left: 50%; top: 100%; width: max(1.5px, 1.5u); height: 14u; background: currentColor; }
.fg-sign3 i { display: block; font-size: 1.05em; }
.fg-sign3.is-sees { color: var(--blaze-hi); opacity: 1; font-size: max(14px, 21u); }
.fg-sign3.is-aim { background: var(--blaze); color: var(--ink); text-shadow: none; }
.fg-sign3.is-aim::after { background: var(--blaze); }
.fg-players { right: var(--hx); top: max(66px, 66u); width: 214u; font-size: var(--t2); }
.fg-players::before { content: ''; position: absolute; top: -8u; right: calc(var(--hx) * -1); left: -40u; height: calc(var(--rows, 0) * max(19px, 26u) + 16u); background: linear-gradient(270deg, rgb(var(--deep) / .66), rgb(var(--deep) / .4) 65%, transparent); }
.fg-players li { position: absolute; left: 0; right: 0; top: 0; height: 26u; display: flex; align-items: baseline; gap: 8u; transform: translateY(calc(var(--row) * max(19px, 26u))); transition: transform var(--move), opacity var(--move); }
.fg-players b { flex: 0 1 auto; min-width: 3.4em; font: 600 max(14px, 20u)/1.2 var(--cond); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fg-players em { font-style: normal; font-size: var(--t1); color: #d3dcc9; white-space: nowrap; margin-left: auto; }
.fg-players i { font: 700 max(14px, 20u)/1.2 var(--cond); font-variant-numeric: tabular-nums; font-feature-settings: 'tnum'; min-width: 2.6em; text-align: right; }
.fg-players em[hidden] + i { margin-left: auto; }
.fg-players .is-off { opacity: .62; }
.fg-players .is-duel em { color: var(--blaze); }
.fg-players .is-me b { color: var(--blaze); }

.fg-bl { left: var(--hx); bottom: var(--hy); }
.fg-points { position: relative; font: 800 82u/.8 var(--cond); font-variant-numeric: tabular-nums; font-feature-settings: 'tnum'; transform-origin: 0 100%; }
.fg-points.is-pop { animation: fg-gain 420ms cubic-bezier(.2, .8, .2, 1); }
@keyframes fg-gain { 0% { transform: scale(1); } 18% { transform: scale(1.14); color: var(--blaze); } 70% { color: var(--blaze); } }
.fg-bl small { display: block; margin-top: 8u; font-size: var(--t2); line-height: 1.2; }
.fg-gain { position: absolute; left: 2u; bottom: calc(100% + 12u); font: 700 max(20px, 34u)/1 var(--cond); color: var(--blaze); white-space: nowrap; animation: fg-rise 1500ms cubic-bezier(.2, .8, .2, 1) both; }
@keyframes fg-rise { 0% { opacity: 0; transform: translateY(14u); } 12% { opacity: 1; transform: none; } 75% { opacity: 1; } 100% { opacity: 0; transform: translateY(16u); } }
.fg-alive { display: flex; align-items: baseline; gap: 10u; font: 800 104u/.76 var(--cond); font-variant-numeric: tabular-nums; font-feature-settings: 'tnum'; }
.fg-alive span { font: 700 max(17px, 28u)/1 var(--cond); }
.fg-alive__pts { margin-top: 12u; font: 700 max(18px, 30u)/1 var(--cond); font-variant-numeric: tabular-nums; }
.fg-alive__pts span { font: 500 var(--t2)/1 var(--text); }
.fg-voice { display: flex; align-items: center; gap: 10u; margin-bottom: 20u; font-size: var(--t2); }
.fg-voice .fg-i { font-size: max(18px, 24u); filter: drop-shadow(0 1px 3px rgb(var(--deep) / .9)); }
.fg-voice .fg-mic { width: 190u; }
.fg-voice.is-loud { color: var(--blaze); }

.fg-bc { left: 50%; bottom: var(--hy); transform: translateX(-50%); display: flex; flex-direction: column; align-items: center; gap: 12u; }
.fg-hint { display: flex; align-items: center; flex-wrap: wrap; justify-content: center; gap: 7u; font-size: max(14px, 18u); line-height: 1.5; max-width: 30em; text-align: center; }
.fg-hint .fg-k { background: rgb(var(--deep) / .5); }
.fg-optic { display: flex; align-items: flex-end; gap: 24u; }
.fg-zoom { display: flex; align-items: baseline; gap: 12u; font: 600 max(14px, 19u)/1 var(--cond); color: var(--sage); font-variant-numeric: tabular-nums; }
.fg-zoom .is-on { font: 800 max(22px, 38u)/.8 var(--cond); color: var(--chalk); }
.fg-breath { width: 210u; font-size: var(--t1); }
.fg-breath div { display: flex; justify-content: space-between; margin-bottom: 5u; line-height: 1.2; }
.fg-breath .fg-n { --n: 30; height: 13u; }
.fg-breath.is-held { color: var(--blaze); }
.fg-breath.is-out .fg-n { color: var(--blaze); }
.fg-pips { display: flex; gap: 6u; font-size: 38u; line-height: 1; filter: drop-shadow(0 1px 3px rgb(var(--deep) / .85)); }
.fg-pips .fg-i { width: .45em; }
.fg-pips.is-many { font-size: 30u; gap: 4u; }
.fg-pips .is-gone { opacity: .26; }
.fg-pips .is-lost { animation: fg-lost 480ms ease-out both; }
@keyframes fg-lost { 0% { color: var(--blaze); transform: none; opacity: 1; } 40% { color: var(--blaze); transform: translateY(-9u) rotate(24deg); opacity: 1; } 100% { transform: none; opacity: .26; } }
.fg-body { display: flex; flex-direction: column; align-items: center; gap: 12u; }
.fg-body .fg-breath { width: 250u; } .fg-body .fg-n { --n: 36; }
.fg-stance { display: flex; align-items: center; gap: 8u; font: 600 max(15px, 22u)/1 var(--cond); min-height: 1em; }
.fg-stance .fg-i { filter: drop-shadow(0 1px 3px rgb(var(--deep) / .9)); }

.fg-br { right: var(--hx); bottom: var(--hy); display: flex; flex-direction: column; align-items: flex-end; gap: 14u; text-align: right; }
.fg-curses { display: flex; align-items: center; gap: 10u; margin-top: 8u; font-size: var(--t2); } .fg-curses[hidden] { display: none; }
.fg-act { display: grid; grid-template-columns: auto auto; gap: 3u 14u; align-items: center; justify-items: end; }
.fg-act b { font: 700 max(20px, 33u)/1 var(--cond); }
.fg-act span { font-size: var(--t2); line-height: 1.2; }
.fg-act .fg-k { grid-row: 1 / 3; grid-column: 2; height: 52u; min-width: 52u; font-size: max(17px, 27u); padding: 0 .5em; }
.fg-act .fg-n { grid-column: 1 / 3; --n: 28; width: 230u; height: 9u; margin-top: 5u; }
.fg-act.is-ready .fg-k { background: var(--chalk); border-color: var(--chalk); color: rgb(var(--pine)); }
.fg-act.is-active { color: var(--blaze); }
.fg-act.is-active .fg-k { background: var(--blaze); border-color: var(--blaze); color: var(--ink); }
.fg-act.is-wait .fg-k, .fg-act.is-used .fg-k { opacity: .5; }
.fg-act.is-wait b, .fg-act.is-used b { opacity: .7; }
.fg-gear { display: flex; justify-content: flex-end; gap: 12u; }
.fg-slot { position: relative; display: grid; justify-items: center; align-content: start; gap: 5u; width: max(62px, 78u); font: 600 max(12px, 17u)/1.05 var(--cond); text-align: center; }
.fg-slot__i { position: relative; display: grid; place-items: center; width: 52u; height: 52u; font-size: 32u; background: rgb(170 185 158 / .22); clip-path: polygon(9u 0, calc(100% - 9u) 0, 100% 9u, 100% 100%, 0 100%, 0 9u); text-shadow: none; }
.fg-slot.is-silver .fg-slot__i { background: #b9c2c4; color: var(--ink); } .fg-slot.is-gold .fg-slot__i { background: #e3ad35; color: var(--ink); } .fg-slot.is-prism .fg-slot__i { background: linear-gradient(135deg, #8fd7ff, #d9a3ff 50%, #ffb38a); color: var(--ink); }
.fg-slot__i u { position: absolute; inset: 0; background: rgb(var(--deep) / .74); transform: scaleY(var(--v, 0)); transform-origin: 50% 0; }
.fg-slot .fg-k { height: 30u; min-width: 30u; font-size: max(14px, 19u); } .fg-slot.is-ready .fg-k { background: var(--chalk); border-color: var(--chalk); color: rgb(var(--pine)); }
.fg-slot em { position: absolute; top: 12u; left: 0; right: 0; font: 800 max(17px, 28u)/1 var(--cond); font-style: normal; text-shadow: var(--shade); } .fg-slot.is-ready em { top: -9u; left: auto; right: 0; padding: 2u 5u 3u; font-size: max(12px, 17u); background: rgb(var(--deep)); color: var(--chalk); text-shadow: none; } .fg-slot.is-used { opacity: .5; }
.fg-late { margin-top: 12u; width: 210u; font: 600 max(13px, 18u)/1.1 var(--cond); color: var(--sage); } .fg-late span { display: block; margin-top: 11u; }
.fg-late__bar { position: relative; height: 5u; background: rgb(170 185 158 / .34); } .fg-late__bar > i { position: absolute; inset: 0; background: var(--chalk); transform-origin: 0 50%; }
.fg-late__bar u { position: absolute; top: 50%; translate: -50% -50%; display: grid; place-items: center; width: 25u; height: 25u; font-size: 16u; background: rgb(var(--pine)); box-shadow: 0 0 0 1.5px rgb(170 185 158 / .6); border-radius: 50%; text-shadow: none; } .fg-late__bar u.is-on { background: var(--blaze); color: var(--ink); box-shadow: 0 0 0 1.5px var(--blaze); }
.fg-late.is-hot { color: var(--blaze-hi); } .fg-late.is-hot .fg-late__bar > i { background: var(--blaze); } .fg-late.is-max span { font-weight: 800; }
.fg-hpbar { width: 250u; font: 700 max(15px, 22u)/1 var(--cond); text-align: center; } .fg-hpbar .fg-n { --n: 30; display: block; height: 15u; margin-bottom: 6u; }
.fg-vol { position: fixed; right: max(12px, 18u); top: max(10px, 14u); z-index: 6; display: flex; flex-direction: row-reverse; align-items: center; gap: 8u; pointer-events: auto; font: 600 max(14px, 19u)/1 var(--cond); } .fg.is-hosted .fg-vol { right: 224px; }
.fg-vol__b { display: flex; align-items: center; gap: 7u; padding: 7u 9u; font-size: max(18px, 26u); background: rgb(var(--deep) / .42); cursor: pointer; } .fg-vol__b .fg-k { height: 22u; min-width: 22u; font-size: max(11px, 14u); opacity: .75; } .fg-vol__b:hover { background: var(--chalk); color: rgb(var(--pine)); } .fg-vol.is-quiet .fg-vol__b { color: var(--blaze-hi); } .fg-vol__b span { display: grid; } .fg-full[hidden], .fg-full__w[hidden] { display: none; } .fg-full__w { font: inherit; font-size: max(13px, 18u); letter-spacing: .01em; }
.fg-vol__box { display: none; align-items: center; gap: 12u; padding: 9u 14u; background: rgb(var(--pine) / .94); } .fg-vol.is-open .fg-vol__box { display: flex; } .fg-vol__box .fg-range { width: 170u; } .fg-vol__box output { min-width: 2.6em; text-align: right; font-variant-numeric: tabular-nums; }
.fg-vol__m { padding: 7u 11u; font: inherit; background: rgb(170 185 158 / .2); cursor: pointer; } .fg-vol__m:hover { background: var(--chalk); color: rgb(var(--pine)); } .fg.is-cine .fg-vol { visibility: hidden; }
.fg-step { display: inline-flex; align-items: center; } .fg-step button { width: max(30px, 36u); height: max(30px, 36u); font: 700 max(18px, 26u)/1 var(--cond); background: rgb(170 185 158 / .2); cursor: pointer; } .fg-step button:hover:not([disabled]) { background: var(--chalk); color: rgb(var(--pine)); } .fg-step button[disabled] { opacity: .35; cursor: default; } .fg-step b { min-width: 2.2em; text-align: center; font: 700 max(18px, 26u)/1 var(--cond); font-variant-numeric: tabular-nums; } .fg-step.is-locked b { opacity: .45; }
.fg-knock { position: fixed; inset: 0; z-index: 3; display: grid; place-items: center; background: radial-gradient(circle at 50% 46%, rgb(var(--deep) / .2), rgb(var(--deep) / .86) 75%); animation: fg-hitme 260ms ease-out both; } .fg-knock[hidden] { display: none; }
.fg-knock svg { position: absolute; inset: 0; width: 100%; height: 100%; } .fg-knock path { fill: none; stroke: rgb(235 245 240 / .72); stroke-width: 1.6; vector-effect: non-scaling-stroke; filter: drop-shadow(0 1px 0 rgb(0 0 0 / .6)); } .fg-knock.is-roar { background: radial-gradient(circle at 50% 50%, transparent 20%, rgb(60 12 4 / .7) 90%); }
.fg-bet { position: absolute; left: var(--hx); top: 47%; width: max(230px, 318u); padding: 13u 14u 12u; background: rgb(var(--pine) / .9); border-left: 5u solid var(--blaze); z-index: 2; animation: fg-in 220ms cubic-bezier(.2, .8, .2, 1) both; } .fg-bet[hidden] { display: none; }
.fg-bet__head { display: flex; align-items: center; gap: 9u; } .fg-bet__head .fg-i { font-size: max(17px, 25u); color: var(--blaze); } .fg-bet__t { font: 800 max(18px, 28u)/1 var(--cond); }
.fg-bet__bar { display: block; height: 4u; margin: 9u 0 8u; background: rgb(242 244 237 / .16); } .fg-bet__bar i { display: block; height: 100%; background: var(--blaze); transform-origin: 0 50%; transition: transform 120ms linear; }
.fg-bet__row { display: grid; grid-template-columns: auto 1fr auto auto; align-items: center; gap: 10u; width: 100%; min-height: max(38px, 48u); padding: 5u 8u 5u 0; border: 0; border-top: 1px solid rgb(242 244 237 / .12); background: none; color: var(--chalk); text-align: left; cursor: pointer; } .fg-bet__row:disabled { cursor: default; opacity: 1; color: var(--chalk); } .fg-bet.is-open .fg-bet__row:hover { background: rgb(242 244 237 / .1); }
.fg-bet__who { min-width: 0; display: grid; } .fg-bet__who b { font: 700 max(16px, 23u)/1.05 var(--cond); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .fg-bet__who small { font-size: var(--t1); color: var(--sage); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.fg-bet__row em { font: 700 max(14px, 19u)/1 var(--cond); font-style: normal; background: var(--blaze); color: var(--ink); padding: .2em .4em; white-space: nowrap; } .fg-bet__pot { font: 800 max(17px, 26u)/1 var(--cond); min-width: 1.6em; text-align: right; } .fg-bet:not(.is-open) .fg-k { opacity: .3; } .fg-bet__row.is-lost { opacity: .45; } .fg-bet__row.is-won b { color: var(--blaze); } .fg-bet p { margin-top: 7u; font-size: var(--t1); line-height: 1.3; color: var(--sage); }
.fg-bees { position: fixed; inset: 0; z-index: 3; overflow: hidden; pointer-events: none; } .fg-bees svg { position: absolute; left: 0; top: 0; width: 40px; height: 30px; margin: -15px 0 0 -20px; transform-origin: 50% 50%; overflow: visible; will-change: transform; filter: drop-shadow(0 6px 5px rgb(0 0 0 / .4)); } .fg-bees .is-wing { fill: rgb(226 240 246 / .78); animation: fg-wing 70ms steps(2) infinite; transform-box: fill-box; } @keyframes fg-wing { 50% { opacity: .35; } }
.fg-snap { position: fixed; inset: 0; z-index: 3; pointer-events: none; display: grid; place-items: center; background: rgb(255 255 255 / .16); animation: fg-shut 400ms ease-out both; } .fg-snap i { width: 46vh; height: 32vh; --c: rgb(242 244 237 / .95); background: linear-gradient(var(--c), var(--c)) 0 0 / 15% 3px, linear-gradient(var(--c), var(--c)) 0 0 / 3px 20%, linear-gradient(var(--c), var(--c)) 100% 0 / 15% 3px, linear-gradient(var(--c), var(--c)) 100% 0 / 3px 20%, linear-gradient(var(--c), var(--c)) 0 100% / 15% 3px, linear-gradient(var(--c), var(--c)) 0 100% / 3px 20%, linear-gradient(var(--c), var(--c)) 100% 100% / 15% 3px, linear-gradient(var(--c), var(--c)) 100% 100% / 3px 20%; background-repeat: no-repeat; } @keyframes fg-shut { 30% { opacity: 1; } 100% { opacity: 0; } }
.fg-knock > div { position: relative; margin-top: 22vh; text-align: center; text-shadow: var(--shade); } .fg-knock b { display: block; font: 800 max(26px, 58u)/1 var(--cond); } .fg-knock p { margin-top: 8u; font: 600 max(16px, 24u)/1.1 var(--cond); color: var(--sage); } .fg-knock i { display: block; height: 6u; margin: 16u auto 0; width: 260u; background: var(--blaze); transform-origin: 0 50%; animation: fg-drain var(--s, 3s) linear both; }
@keyframes fg-hitme { from { transform: scale(1.12) rotate(-1.5deg); opacity: .2; } } @keyframes fg-drain { to { transform: scaleX(0); } }
.fg-chips { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 5u; max-width: 300u; text-shadow: none; }
.fg-chip { position: relative; display: grid; place-items: center; width: 34u; height: 34u; font-size: 23u; color: var(--ink); clip-path: polygon(7u 0, calc(100% - 7u) 0, 100% 7u, 100% 100%, 0 100%, 0 7u); }
.fg-chip.is-tiny { width: 27u; height: 27u; font-size: 18u; }
.fg-chip.is-used { filter: grayscale(1) brightness(.6); }
.fg-chip u { position: absolute; inset: 0; background: rgb(var(--deep) / .72); transform: scaleY(var(--v, 0)); transform-origin: 50% 0; }
.fg-chip span { position: absolute; right: 2u; bottom: 0; font: 700 max(11px, 14u)/1 var(--cond); }

/* around the middle of the screen */
.fg-mid { left: 50%; top: 50%; width: 0; height: 0; }
.fg-mid > * { position: absolute; transform: translate(-50%, -50%); }
.fg-arcs { width: 100vh; height: 100vh; left: 0; top: 0; overflow: visible; filter: drop-shadow(0 0 4u rgb(var(--deep) / .8)); }
.fg-arcs circle, .fg-arcs path { fill: none; stroke: currentColor; }
.fg-arcs .is-aim { color: var(--chalk); }
.fg-arcs .is-aim.is-hot { color: var(--blaze); animation: fg-pulse 340ms ease-in-out infinite alternate; }
.fg-arcs .is-aim path { fill: currentColor; stroke: none; }
@keyframes fg-pulse { from { opacity: 1; } to { opacity: .38; } }
.fg-ring { width: 74u; height: 74u; filter: drop-shadow(0 0 3u rgb(var(--deep) / .9)); }
.fg-ring circle { fill: none; stroke: currentColor; stroke-width: 5; }
.fg-ring .is-back { opacity: .28; }
.fg-ring.is-ready { animation: fg-snap 200ms ease-out both; }
.fg-shells { position: absolute; left: 50%; top: 50%; display: flex; gap: 5u; transform: translate(30u, 26u); } .fg-shells[hidden] { display: none; } .fg-shells i { width: 7u; height: 19u; border: 1.5px solid var(--chalk); border-radius: 4u 4u 1px 1px; opacity: .55; filter: drop-shadow(0 0 2u rgb(var(--deep))); } .fg-shells i.is-full { background: #e0a13a; border-color: #ffd98a; opacity: 1; }
@keyframes fg-snap { from { color: var(--blaze); transform: translate(-50%, -50%) scale(1.22); opacity: 1; } to { color: var(--blaze); opacity: 0; } }
.fg-dot { width: 5u; height: 5u; background: var(--chalk); box-shadow: 0 0 0 1.5px rgb(var(--deep) / .55); }
.fg-cross { width: 40u; height: 40u; }
.fg-cross path { stroke: var(--chalk); stroke-width: 2.6; fill: none; filter: drop-shadow(0 0 1.5px rgb(var(--deep))); }
.fg-edge { left: 0; top: 0; transform: translate(-50%, -50%); display: flex; flex-direction: column; align-items: center; gap: 5u; padding: 10u 16u 12u; font: 600 max(15px, 22u)/1.05 var(--cond); text-align: center; white-space: nowrap; background: rgb(var(--pine) / .88); text-shadow: none; }
.fg-edge .fg-i { font-size: 30u; color: var(--blaze); transform: rotate(var(--turn)); }
.fg-ask { left: 50%; top: 62%; transform: translate(-50%, -50%); display: flex; align-items: center; gap: 12u; padding: 12u 20u; font: 700 max(18px, 28u)/1 var(--cond); background: rgb(var(--pine) / .9); text-shadow: none; }

/* gulag: everything on one band at the bottom, the middle belongs to the pistol */
.fg-duel { inset: auto 0 0 0; padding: 60u var(--px) max(16px, 28u); display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: 34u; align-items: end; background: linear-gradient(0deg, rgb(var(--deep) / .84), transparent); }
.fg-duel .fg-clock { font-size: 84u; line-height: .76; text-align: center; min-width: 1.2em; }
.fg-duel__who { min-width: 0; }
.fg-duel__who b { display: block; font: 800 min(52u, 6.4vw)/1 var(--cond); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.fg-duel__who .fg-n { --n: 25; height: 20u; margin-top: 8u; }
.fg-duel__who .fg-n i { transition: transform 160ms ease-out; }
.fg-duel__who:last-child { text-align: right; }
.fg-duel__who:last-child .fg-n i { transform-origin: 100% 50%; }
.fg-duel__who.is-low .fg-n { color: var(--blaze); }
.fg-duel__who.is-me b { color: var(--blaze); }
.fg-duel .fg-pips { font-size: 30u; margin-bottom: 8u; min-height: 30u; }
.fg-count { left: 50%; top: 40%; transform: translate(-50%, -50%); text-align: center; }
.fg-count b { display: block; font: 800 260u/.76 var(--cond); font-variant-numeric: tabular-nums; }
.fg-count b.is-new { animation: fg-num 220ms cubic-bezier(.2, .8, .2, 1) both; }
.fg-count p { font: 800 max(26px, 64u)/1 var(--cond); }
@keyframes fg-num { from { transform: scale(1.3); opacity: .2; } }

/* ---------------------------------------------------------------- caption of the bullet cam */
.fg-cap { position: absolute; left: calc(var(--edge) + var(--hx)); right: calc(var(--edge) + var(--hx)); bottom: max(18px, 36u); display: flex; flex-direction: column; align-items: flex-start; pointer-events: none; text-shadow: var(--shade); }
.fg-cap::before { content: ''; position: absolute; inset: -190u -60vw -60u calc(0px - var(--edge) - var(--hx)); z-index: -1; background: radial-gradient(75% 100% at 0 100%, rgb(var(--deep) / .85), transparent 72%); }
.fg-cap__lead { font: 800 max(26px, 60u)/.95 var(--cond); text-transform: uppercase; animation: fg-cut 170ms cubic-bezier(.2, .8, .2, 1) both; }
.fg-cap__big { font: 800 190u/.8 var(--cond); font-variant-numeric: tabular-nums; margin-left: -.03em; animation: fg-cut 170ms 50ms cubic-bezier(.2, .8, .2, 1) both; }
.fg-cap__big i { font-style: normal; font-size: .5em; margin-left: .12em; }
.fg-cap.is-long .fg-cap__lead { font-size: 96u; line-height: .88; }
.fg-cap__sub { margin-top: 14u; font: 600 max(18px, 32u)/1.15 var(--cond); animation: fg-cut 170ms 110ms cubic-bezier(.2, .8, .2, 1) both; }
.fg-cap__skip { position: absolute; right: 0; bottom: 0; display: flex; align-items: center; gap: 9u; font-size: var(--t2); }
@keyframes fg-cut { from { opacity: 0; transform: translateX(-26u); } }
.fg-cap.is-hit .fg-cap__lead, .fg-cap.is-hit .fg-cap__big { color: var(--blaze); }
.fg-cap.is-blocked .fg-cap__lead, .fg-cap.is-blocked .fg-cap__big { color: #c9d6bd; }
.fg-cap.is-final .fg-cap__lead { padding: 8u 22u 12u; background: var(--blaze); color: var(--ink); font-size: 120u; line-height: .84; text-shadow: none; }
.fg-cap.is-final .fg-cap__big { color: var(--blaze); }
.fg.is-cine .fg-bl, .fg.is-cine .fg-bc, .fg.is-cine .fg-br, .fg.is-cine .fg-mid, .fg.is-cine .fg-tc, .fg.is-cine .fg-edge, .fg.is-cine .fg-ask, .fg.is-cine .fg-players, .fg.is-cine .fg-scrim, .fg.is-cine .fg-radar, .fg.is-cine .fg-signs { visibility: hidden; }

/* ---------------------------------------------------------------- small and narrow windows */
@media (max-width: 820px) {
  .fg-how ol { gap: 16u; }
  .fg-lobby { column-gap: 30u; }
  .fg-players { width: 190u; }
  .fg-stats > :nth-child(3n) { min-width: 0; }
  .fg-pick__head { padding-right: 172px; } .fg-pick__head p { line-height: 1.2; }
  .fg-pick__foot .fg-chips { display: none; }
  .fg-maybe { flex-wrap: wrap; gap: 6u 16u; } .fg-maybe > p { max-width: none; flex-basis: 100%; }
  .fg-maybe li { width: 122u; }
  .fg-alive { font-size: 84u; }
}
@media (max-height: 580px) {
  .fg-pick { gap: 8px; padding-top: 10px; padding-bottom: 8px; }
  .fg-pick__head h2, .fg-pick__head .fg-clock { font-size: 46u; }
  .fg-animal .fg-pic { height: 19vh; }
  .fg-animal__text { gap: 6u; padding-top: 9u; padding-bottom: 9u; }
  .fg-animal__blurb { min-height: 0; } .fg-animal__skill { padding-top: 6u; }
  .fg-aug .fg-card__in { min-height: 48vh; } .fg-aug__metal { height: 22vh; }
  .fg-maybe .fg-pic { height: 58u; }
  .fg-check { margin-top: 10u; gap: 5u; }
  .fg-rules .fg-opt { min-height: 29px; } .fg-rules .fg-seg button { min-height: 27px; } .fg-rules .fg-sw { min-height: 28px; }
}
@media (max-width: 620px) {
  .fg-title__form { flex-wrap: wrap; } .fg-title__more { flex-wrap: wrap; }
  .fg-lobby { display: block; overflow: auto; pointer-events: auto; } .fg-lobby > * { margin-bottom: 20px; }
}
@media (prefers-reduced-motion: reduce) {
  .fg *, .fg *::before, .fg *::after { animation-duration: 1ms !important; animation-delay: 0ms !important; animation-iteration-count: 1 !important; transition-duration: 1ms !important; }
  .fg-arcs .is-aim.is-hot { animation: none; }
  .fg-gain { animation: none; }
}
`;

/** Turn "24u" into calc(var(--u) * 24). */
const expand = css => css.replace(/(-?\d*\.?\d+)u\b/g, 'calc(var(--u) * $1)');

/** The fonts come with the game: nothing is asked from anybody else, and the sign never waits for a stranger. */
const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD', EXT = 'U+0100-0130,U+0132-0151,U+0154-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF';
const faces = () => [['Barlow Condensed', 'cond', [600, 700, 800]], ['Barlow', 'text', [500, 600]]].flatMap(([name, file, ws]) => ws.flatMap(w => [['', LATIN], ['-ext', EXT]].map(([x, range]) => `@font-face{font-family:'${name}';font-weight:${w};font-display:swap;src:url(${new URL(`../../assets/fonts/${file}-${w}${x}.woff2`, import.meta.url)}) format('woff2');unicode-range:${range}}`))).join('');

/** Put the stylesheet and the fonts into the page, once. Without a network the fallback fonts are used. */
export function installStyles(doc = document) {
  if (doc.getElementById('fg-style')) return;
  const st = doc.createElement('style'); st.id = 'fg-style'; st.textContent = faces() + expand(CSS); doc.head.append(st);
}
