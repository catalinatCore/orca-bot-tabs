// Panel styles: Orca theme variables only, tuned for a 280–420px right sidebar.
export const CSS = `
:root { color-scheme: light dark; }
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; }
body {
  font-family: var(--orca-font-sans, system-ui, sans-serif);
  font-size: 12px; line-height: 1.45;
  color: var(--orca-foreground); background: var(--orca-background);
  -webkit-font-smoothing: antialiased;
}
button { font: inherit; color: inherit; cursor: pointer; }
input, textarea { font: inherit; color: inherit; }
#app { display: flex; flex-direction: column; height: 100%; }

.top { padding: 8px 8px 6px; border-bottom: 1px solid var(--orca-border); display: flex; flex-direction: column; gap: 6px; }
.pills { display: flex; flex-wrap: wrap; gap: 4px; }
.pill {
  position: relative; display: inline-flex; align-items: center; gap: 4px;
  padding: 2px 9px; border-radius: 999px; border: 1px solid var(--orca-border);
  background: transparent; white-space: nowrap; font-size: 11.5px;
}
.pill:hover { background: var(--orca-accent); color: var(--orca-accent-foreground); }
.pill.on { background: var(--orca-primary); color: var(--orca-primary-foreground); border-color: var(--orca-primary); }
.pill .paused { opacity: .6; }
.count { min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; font-size: 10px; line-height: 16px; text-align: center; font-weight: 600; }
.count.red { background: #e5484d; color: #fff; }
.count.orange { background: #f5a524; color: #1a1a1a; }
.dot { width: 7px; height: 7px; border-radius: 50%; background: #f5a524; display: inline-block; }

.toolbar { display: flex; gap: 4px; align-items: center; }
.search {
  flex: 1; min-width: 0; height: 24px; padding: 0 8px; border-radius: var(--orca-radius, 6px);
  border: 1px solid var(--orca-input); background: transparent; outline: none;
}
.search:focus { border-color: var(--orca-ring); }
.tbtn {
  height: 24px; padding: 0 7px; border-radius: var(--orca-radius, 6px); border: 1px solid var(--orca-border);
  background: transparent; font-size: 11px; white-space: nowrap;
}
.tbtn:hover { background: var(--orca-accent); color: var(--orca-accent-foreground); }
.tbtn.on { border-color: var(--orca-primary); color: var(--orca-primary); }
.meta { font-size: 10.5px; color: var(--orca-muted-foreground); white-space: nowrap; }
.errors { color: #e5484d; cursor: help; }
.spin { display: inline-block; animation: spin 1s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

.list { flex: 1; overflow-y: auto; padding: 4px 6px 24px; }
.section { margin-top: 6px; }
.shead {
  display: flex; align-items: center; gap: 6px; padding: 4px 4px; font-size: 10.5px; font-weight: 600;
  color: var(--orca-muted-foreground); text-transform: none; letter-spacing: .02em; user-select: none;
}
.shead.toggle { cursor: pointer; }
.shead.toggle:hover { color: var(--orca-foreground); }
.empty { padding: 18px 8px; text-align: center; color: var(--orca-muted-foreground); }

.card {
  position: relative; border: 1px solid transparent; border-radius: var(--orca-radius, 6px);
  padding: 5px 6px 5px 2px; margin: 1px 0; background: transparent;
}
.card:hover { background: var(--orca-accent); }
.card.open { border-color: var(--orca-border); background: var(--orca-card); color: var(--orca-card-foreground); }
.card.focused .title { color: var(--orca-primary); }
.card.needs { box-shadow: inset 3px 0 0 #e5484d; }
.card.unread:not(.needs) { box-shadow: inset 3px 0 0 #f5a524; }
.card.drop-before::before, .card.drop-after::after {
  content: ''; position: absolute; left: 4px; right: 4px; height: 2px; background: var(--orca-primary); border-radius: 2px;
}
.card.drop-before::before { top: -2px; }
.card.drop-after::after { bottom: -2px; }
.card.dragging { opacity: .4; }
.row1 { display: flex; align-items: center; gap: 4px; min-width: 0; }
.handle {
  flex: none; width: 14px; text-align: center; color: var(--orca-muted-foreground); cursor: grab;
  letter-spacing: -2px; user-select: none; opacity: .55;
}
.handle:hover { opacity: 1; }
.handle.off { cursor: default; opacity: .15; }
.title { flex: 1; min-width: 0; font-weight: 600; font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
.home-tag { font-size: 10px; color: var(--orca-muted-foreground); font-weight: 500; margin-left: 4px; }
.ago { flex: none; font-size: 10.5px; color: var(--orca-muted-foreground); }
.acts { flex: none; display: flex; gap: 1px; }
.ibtn {
  width: 20px; height: 20px; padding: 0; border: 0; border-radius: 4px; background: transparent;
  color: var(--orca-muted-foreground); font-size: 12px; line-height: 20px;
}
.ibtn:hover { background: var(--orca-secondary); color: var(--orca-secondary-foreground); }
.ibtn.on { color: var(--orca-primary); }
.row2 { display: flex; align-items: center; gap: 4px; margin: 2px 0 0 18px; min-width: 0; cursor: pointer; }
.badge { flex: none; font-size: 10px; padding: 0 5px; border-radius: 4px; line-height: 16px; font-weight: 600; white-space: nowrap; }
.b-needs { background: #e5484d; color: #fff; }
.b-unread { background: rgba(245,165,36,.18); color: #d48806; }
.b-fail { background: rgba(229,72,77,.15); color: #e5484d; }
.b-work { color: #12a594; display: inline-flex; align-items: center; gap: 3px; }
.b-work::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: #12a594; animation: breathe 1.6s ease-in-out infinite; }
.b-wait { background: rgba(229,72,77,.12); color: #e5484d; }
.b-workers { background: var(--orca-muted); color: var(--orca-muted-foreground); }
.b-bot { background: var(--orca-secondary); color: var(--orca-secondary-foreground); font-weight: 500; }
@keyframes breathe { 0%,100% { opacity: .35; } 50% { opacity: 1; } }
.preview { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--orca-muted-foreground); font-size: 11.5px; }

.drawer { margin: 6px 0 2px 18px; display: flex; flex-direction: column; gap: 8px; cursor: auto; }
.block { border: 1px solid var(--orca-border); border-radius: var(--orca-radius, 6px); padding: 7px 8px; background: var(--orca-background); }
.block h4 { margin: 0 0 4px; font-size: 11.5px; display: flex; gap: 6px; align-items: baseline; }
.block h4 .num { color: #e5484d; font-weight: 700; }
.blabel { font-size: 10.5px; font-weight: 600; color: var(--orca-muted-foreground); margin-bottom: 3px; display: flex; justify-content: space-between; }
.md { font-size: 12px; word-break: break-word; }
.md p { margin: 0 0 5px; }
.md ul, .md ol { margin: 0 0 5px; padding-left: 18px; }
.md li { margin: 1px 0; }
.md code { font-family: var(--orca-font-mono, monospace); font-size: 11px; background: var(--orca-muted); padding: 0 3px; border-radius: 3px; }
.md pre { font-family: var(--orca-font-mono, monospace); font-size: 11px; background: var(--orca-muted); padding: 6px; border-radius: 4px; overflow-x: auto; margin: 0 0 5px; white-space: pre-wrap; }
.md a { color: var(--orca-primary); text-decoration: underline; cursor: pointer; }
.md .h { font-weight: 700; margin: 4px 0 3px; }
.md blockquote { margin: 0 0 5px; padding-left: 8px; border-left: 2px solid var(--orca-border); color: var(--orca-muted-foreground); }
.clamp { max-height: 15em; overflow: hidden; position: relative; }
.clamp::after { content: ''; position: absolute; left: 0; right: 0; bottom: 0; height: 2.2em; background: linear-gradient(transparent, var(--orca-background)); }
.link { background: none; border: 0; padding: 0; color: var(--orca-primary); font-size: 11px; }
.links { display: flex; flex-wrap: wrap; gap: 4px 8px; margin: 2px 0 4px; }
.decision { margin-top: 6px; }
.dq { font-weight: 600; margin-bottom: 4px; }
.opts { display: flex; flex-direction: column; gap: 3px; }
.opt {
  text-align: left; padding: 4px 8px; border-radius: var(--orca-radius, 6px); border: 1px solid var(--orca-border);
  background: transparent; display: flex; gap: 6px; align-items: center;
}
.opt:hover { background: var(--orca-accent); }
.opt.rec { border-color: color-mix(in srgb, var(--orca-primary) 55%, transparent); }
.opt.sel { background: var(--orca-primary); color: var(--orca-primary-foreground); border-color: var(--orca-primary); }
.opt .tag { font-size: 9.5px; padding: 0 4px; border-radius: 3px; background: color-mix(in srgb, var(--orca-primary) 20%, transparent); }
.opt.sel .tag { background: rgba(255,255,255,.25); }
textarea.note, textarea.reply {
  width: 100%; resize: vertical; min-height: 30px; padding: 5px 7px; border-radius: var(--orca-radius, 6px);
  border: 1px solid var(--orca-input); background: transparent; outline: none; margin-top: 6px;
}
textarea:focus { border-color: var(--orca-ring); }
.btns { display: flex; gap: 6px; align-items: center; margin-top: 6px; flex-wrap: wrap; }
.btn {
  height: 26px; padding: 0 10px; border-radius: var(--orca-radius, 6px); border: 1px solid var(--orca-border);
  background: var(--orca-secondary); color: var(--orca-secondary-foreground); font-size: 11.5px;
}
.btn.primary { background: var(--orca-primary); color: var(--orca-primary-foreground); border-color: var(--orca-primary); font-weight: 600; }
.btn.danger { background: #e5484d; border-color: #e5484d; color: #fff; font-weight: 600; }
.btn:disabled { opacity: .5; cursor: default; }
.chips { display: flex; gap: 4px; flex-wrap: wrap; }
.chip { padding: 1px 8px; border-radius: 999px; border: 1px solid var(--orca-border); background: transparent; font-size: 11px; }
.chip:hover { background: var(--orca-accent); }
.receipt { font-size: 11px; }
.receipt.ok { color: #12a594; }
.receipt.err { color: #e5484d; }
details summary { cursor: pointer; font-size: 10.5px; font-weight: 600; color: var(--orca-muted-foreground); }
.hist { opacity: .9; }
`
