// W4 app component classes. Short, predictable names so LLM-written apps
// can use them without reading this file: card, chip is-on, btn btn-primary…
// State modifiers are always `is-*` (is-on, is-soft, is-warm, is-up, is-down).
// Shared declarations are grouped first to keep the sheet small (every app
// carries it inside an encrypted Matrix event).

const BASE = `
*, *::before, *::after { box-sizing: border-box; }
body { margin: 0; background: var(--surface); color: var(--ink); font: 400 15px/1.5 var(--font); -webkit-font-smoothing: antialiased; font-variant-numeric: tabular-nums; }
h1, h2, h3, h4, p, figure, dl, dd { margin: 0; }
button, input, select, textarea { font: inherit; color: inherit; }
img, svg { display: block; max-width: 100%; }
a { color: var(--accent); text-decoration: none; }
a:hover, .link:hover { text-decoration: underline; }
:focus-visible { outline: 2px solid var(--ring); outline-offset: 2px; border-radius: 4px; }
[hidden] { display: none !important; }
.app, .stack, .stack-sm, .stack-lg, .list, .vote, .field, .option-body { display: flex; flex-direction: column; }
.app { max-width: 880px; margin: 0 auto; padding: 24px; gap: 20px; }
.stack { gap: 12px; }
.stack-sm, .vote, .field { gap: 6px; }
.stack-lg { gap: 28px; }
.row, .between, .callout, .option-actions, .option-foot, .facts, .chips, .meter, .plan, .list-row, .edition { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.between, .callout, .option-foot, .option-head, .edition { justify-content: space-between; gap: 12px; }
.btn, .chip, .badge, .link, .amount, .check, .fact, .avatars { display: inline-flex; align-items: center; }
.grow { flex: 1; min-width: 0; }
.grid, .cols-2, .cols-3, .stats, .fields { display: grid; gap: 12px; }
.grid { grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); }
.cols-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.cols-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.divider { border: 0; border-top: 1px solid var(--line); margin: 4px 0; width: 100%; }
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.icon { width: 16px; height: 16px; flex: none; stroke: currentColor; fill: none; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
`;

const TYPE = `
.eyebrow, .kicker, .stat-label, .edition, .hero-caption, .art-label.is-caps { text-transform: uppercase; letter-spacing: .14em; font-weight: 600; }
.eyebrow { font-size: 12px; color: var(--muted); }
.kicker, .stat-label { font-size: 11px; color: var(--accent); }
.h1, .h2, .h3, .display, .headline, .option-name { color: var(--ink-strong); font-weight: 600; letter-spacing: -.01em; }
.display, .headline, .serif, .art-label { font-family: var(--serif); font-weight: 450; }
.h1 { font-size: 26px; line-height: 1.2; letter-spacing: -.015em; }
.h2 { font-size: 19px; line-height: 1.3; }
.h3 { font-size: 16px; line-height: 1.35; letter-spacing: 0; }
.display { font-size: 40px; line-height: 1.08; letter-spacing: -.015em; }
.headline { font-size: 30px; line-height: 1.15; }
.lead { font-size: 15px; color: var(--muted); }
.muted, .option-blurb, .label, .check, .facts, .meter-caption, .stat-delta { color: var(--muted); }
.faint, .price small, .amount span { color: var(--faint); }
.small, .note, .specs { font-size: 13px; }
.tiny { font-size: 12px; }
.strong { font-weight: 600; }
.edition { padding-bottom: 12px; border-bottom: 1px solid var(--line-strong); font-size: 10px; font-weight: 500; letter-spacing: .22em; color: var(--faint); }
`;

const SURFACES = `
.card, .stat, .option { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r); }
.card { padding: 16px; }
.card.is-soft, .meter { background: var(--lav); border: 1px solid var(--lav-line); }
.card.is-warm, .plan { background: var(--warm); border: 1px solid var(--warm-line); color: var(--warm-ink); }
.card.is-on, .option.is-on { border-color: var(--lav-line); box-shadow: 0 0 0 1px var(--lav-line); }
.note { background: var(--note); border: 1px solid var(--line); border-radius: 8px; padding: 12px 16px; line-height: 1.6; color: var(--muted); }
.callout { gap: 16px; }
.plan { gap: 16px; flex-wrap: nowrap; padding: 18px 20px; border-radius: var(--r); }
.plan .icon { width: 28px; height: 28px; stroke-width: 1.5; }
.plan-title { font-size: 20px; font-weight: 600; letter-spacing: -.01em; }
.plan-sub { font-size: 12.5px; opacity: .85; }
.list-row { gap: 12px; flex-wrap: nowrap; padding: 12px 0; }
.list-row + .list-row { border-top: 1px solid var(--line); }
.empty { text-align: center; padding: 32px 20px; border: 1px dashed var(--line-strong); border-radius: var(--r); color: var(--muted); font-size: 14px; }
.empty-title { font-weight: 600; color: var(--ink); margin-bottom: 4px; }
.hero { position: relative; overflow: hidden; border-radius: var(--r); background: var(--hero); color: #efe6f3; }
.hero svg { width: 100%; height: auto; }
.hero-caption { position: absolute; right: 18px; bottom: 16px; font-size: 10px; letter-spacing: .3em; font-weight: 500; opacity: .6; }
.table { width: 100%; border-collapse: collapse; font-size: 14px; }
.table th, .table td { text-align: left; padding: 10px; border-bottom: 1px solid var(--line); vertical-align: top; }
.table th { font-size: 12px; font-weight: 500; color: var(--muted); }
.table thead th { padding-top: 8px; border-color: var(--line-strong); color: var(--ink); font-size: 13px; font-weight: 600; }
.table th:first-child, .table td:first-child { padding-left: 0; }
.scroll-x { overflow-x: auto; }
`;

const CONTROLS = `
.btn, .chip { justify-content: center; gap: 6px; height: 34px; padding: 0 13px; border-radius: var(--r-sm); border: 1px solid var(--line-strong); background: var(--surface); font-size: 14px; line-height: 1; cursor: pointer; white-space: nowrap; }
.btn { font-weight: 500; }
.btn:hover { background: var(--surface-2); }
.chip:hover { border-color: var(--lav-line); }
.btn:disabled { opacity: .5; }
.btn-primary { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
.btn-primary:hover { background: var(--accent-hover); border-color: var(--accent-hover); }
.btn-ghost { border-color: transparent; background: transparent; color: var(--muted); padding: 0 8px; }
.btn-ghost:hover { color: var(--ink); }
.btn-sm { height: 28px; padding: 0 10px; font-size: 13px; }
.btn.is-on, .chip.is-on { background: var(--lav-strong); border-color: var(--lav-line); color: var(--accent-ink); }
.chip.is-on::before { content: ""; width: 14px; height: 14px; background: currentColor; mask: var(--i-check) center/contain no-repeat; }
.btn .icon { width: 15px; height: 15px; }
.btn.is-on .icon { fill: currentColor; }
.link { gap: 4px; background: none; border: 0; padding: 0; color: var(--accent); font-size: 14px; font-weight: 500; cursor: pointer; }
.badge { gap: 4px; height: 22px; padding: 0 7px; border-radius: 4px; border: 1px solid var(--lav-line); background: var(--surface); color: var(--accent-ink); font-size: 11.5px; font-weight: 500; white-space: nowrap; }
.badge.is-soft { background: var(--lav-strong); border-color: transparent; color: var(--muted); }
.badge.is-warm { background: var(--warm); border-color: var(--warm-line); color: var(--warm-ink); }
.tabs { display: flex; gap: 24px; border-bottom: 1px solid var(--line); overflow-x: auto; }
.tab { background: none; border: 0; border-bottom: 2px solid transparent; margin-bottom: -1px; padding: 10px 0; color: var(--muted); font-size: 14.5px; cursor: pointer; white-space: nowrap; }
.tab:hover { color: var(--ink); }
.tab.is-on { color: var(--accent-ink); border-bottom-color: var(--accent); font-weight: 500; }
.fields { gap: 12px 16px; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); align-items: end; }
.fields .check { height: 38px; }
.field { min-width: 0; }
.label { font-size: 14px; }
.input, .select { height: 38px; width: 100%; padding: 0 12px; border-radius: var(--r-sm); border: 1px solid var(--line-strong); background: var(--surface); font-size: 14px; }
.input:focus, .select:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 3px var(--ring); }
.amount { gap: 10px; height: 34px; padding: 0 12px; border-radius: var(--r-sm); background: var(--lav); border: 1px solid var(--lav-line); }
.amount span { font-size: 12px; }
.amount input { width: 64px; border: 0; background: none; text-align: right; font-size: 17px; font-weight: 600; outline: none; }
.check { gap: 8px; font-size: 14px; cursor: pointer; }
.check input { width: 16px; height: 16px; margin: 0; accent-color: var(--accent); }
.slider { -webkit-appearance: none; appearance: none; width: 100%; height: 18px; margin: 0; background: transparent; cursor: pointer; --fill: 50%; }
.slider::-webkit-slider-runnable-track { height: 3px; border-radius: 3px; background: linear-gradient(var(--accent), var(--accent)) 0/var(--fill) 100% no-repeat, var(--line-strong); }
.slider::-webkit-slider-thumb { -webkit-appearance: none; width: 16px; height: 16px; margin-top: -6.5px; border-radius: 50%; background: var(--accent); border: 2px solid var(--surface); box-shadow: 0 0 0 1px var(--accent); }
`;

const PEOPLE_AND_DATA = `
.avatar { --av: var(--lav-strong); display: inline-grid; place-items: center; width: 24px; height: 24px; border-radius: 50%; background: var(--av); color: #2b2733; font-size: 10.5px; font-weight: 600; flex: none; }
.avatar-sm { width: 22px; height: 22px; font-size: 9.5px; }
.avatars .avatar { box-shadow: 0 0 0 2px var(--surface); }
.avatars .avatar + .avatar { margin-left: -5px; }
.vote-bar, .meter-bar, .progress { height: 6px; border-radius: 99px; background: var(--surface-2); overflow: hidden; }
.vote-fill, .meter-fill, .progress-fill { height: 100%; border-radius: inherit; background: var(--accent); }
.meter { gap: 12px 22px; padding: 14px 18px; border-radius: var(--r); }
.meter-label { font-size: 15px; }
.meter-value { font-size: 20px; font-weight: 700; color: var(--accent-ink); }
.meter-value small { font-size: 11px; font-weight: 400; color: var(--muted); margin-left: 4px; }
.meter-bar { flex: 1; min-width: 120px; height: 4px; background: var(--lav-line); }
.meter-caption { font-size: 13px; }
.stats { gap: 10px; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); }
.stat { padding: 12px 14px; }
.stat-label { color: var(--faint); }
.stat-value { font-size: 22px; font-weight: 600; letter-spacing: -.01em; margin-top: 2px; }
.stat-delta { font-size: 12.5px; }
.is-up { color: var(--good); }
.is-down { color: var(--bad); }
`;

const OPTIONS = `
.option { display: grid; grid-template-columns: 132px minmax(0, 1fr); overflow: hidden; }
.option-art { position: relative; background: var(--surface-2); min-height: 150px; }
.option-art img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.option-art .photo { position: absolute; inset: 0; }
.option-art .photo-credit { position: absolute; left: 6px; right: 6px; bottom: 6px; width: max-content; max-width: calc(100% - 12px); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; padding: 2px 6px; border-radius: 6px; background: rgba(10, 14, 22, 0.55); color: #fff; font-size: 9.5px; line-height: 14px; }
.option.is-inset { grid-template-columns: 116px minmax(0, 1fr); gap: 18px; padding: 14px; }
.option.is-inset .option-art { border-radius: var(--r-sm); overflow: hidden; min-height: 0; height: 130px; }
/* A real photo gets room: a wider column, and on a phone the top of the card. */
.option.has-photo { grid-template-columns: 200px minmax(0, 1fr); }
@media (max-width: 560px) {
  .option.has-photo, .option.is-inset.has-photo { grid-template-columns: minmax(0, 1fr); }
  .option.has-photo .option-art { min-height: 168px; height: auto; }
}
.option-body { padding: 14px 18px; gap: 6px; min-width: 0; }
.option.is-inset .option-body { padding: 0; }
.option-head { display: flex; align-items: baseline; }
.option-name { font-size: 17px; }
.option-blurb { font-size: 14px; }
.option-actions { margin-top: 4px; }
.option-foot { border-top: 1px solid var(--line); padding-top: 10px; margin-top: 6px; }
.price { font-size: 16px; font-weight: 600; white-space: nowrap; }
.price small { font-size: 10.5px; font-weight: 400; margin-left: 3px; }
.facts { gap: 4px 16px; font-size: 12.5px; }
.fact { gap: 5px; }
.fact .icon { width: 14px; height: 14px; }
.specs { display: grid; grid-template-columns: auto 1fr; gap: 4px 16px; margin-top: 4px; }
.specs dt { color: var(--faint); }
.art { --art-band: color-mix(in srgb, var(--art-bg), #fff 45%); position: absolute; inset: 0; overflow: hidden; background: var(--art-bg); color: color-mix(in srgb, var(--art-shape), #000 42%); display: grid; place-items: center; text-align: center; }
.art::before { content: ""; position: absolute; left: 12%; top: 0; bottom: 0; width: 10%; background: var(--art-band); }
.art::after { content: ""; position: absolute; left: 30%; right: -6%; bottom: -12%; height: 52%; border-radius: 999px 999px 0 0; background: var(--art-shape); }
.art.has-motif::after { left: -10%; right: -10%; height: 34%; bottom: -20%; opacity: .55; }
.art-label { position: relative; z-index: 1; padding: 0 10px; margin-bottom: 22%; font-size: 20px; line-height: 1.1; }
.art-label.is-caps { font-family: var(--font); font-size: 10.5px; letter-spacing: .2em; font-weight: 500; }
.art svg { position: relative; z-index: 1; height: 86%; width: auto; }
.art, .tone-sage { --art-bg: #e9e4d3; --art-shape: #b8bf9f; }
.tone-peach { --art-bg: #f3e6d7; --art-shape: #e3bba3; }
.tone-lav { --art-bg: #e9e3f1; --art-shape: #c6b8dc; }
.tone-sky { --art-bg: #dfe8ec; --art-shape: #a9c3cf; }
.tone-rose { --art-bg: #f1e1e1; --art-shape: #dcaeb0; }
.tone-sand { --art-bg: #efe9df; --art-shape: #d3c3a5; }
details.more > summary { cursor: pointer; padding: 12px 0; font-size: 14px; color: var(--muted); border-top: 1px solid var(--line); }
details.more[open] > summary { margin-bottom: 8px; }
`;

const RESPONSIVE = `
@media (max-width: 560px) {
  .app { padding: 16px; gap: 16px; }
  .display { font-size: 32px; }
  .headline { font-size: 25px; }
  .cols-2, .cols-3 { grid-template-columns: minmax(0, 1fr); }
  .option { grid-template-columns: 96px minmax(0, 1fr); }
  .option.is-inset { grid-template-columns: 84px minmax(0, 1fr); gap: 14px; padding: 12px; }
  .option.is-inset .option-art { height: 104px; }
  .option-body { padding: 12px 14px; }
  .art-label { font-size: 16px; }
  .tabs { gap: 18px; }
  .plan { padding: 14px 16px; }
}
`;

export const W4_COMPONENTS_CSS = BASE + TYPE + SURFACES + CONTROLS + PEOPLE_AND_DATA + OPTIONS + RESPONSIVE;
