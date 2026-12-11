// Quiet monochrome styles tuned for a 280–420px Orca right sidebar.
// Never uses --orca-primary so theme accent colors (e.g. GitHub green) never turn pills loud.
export const CSS = `
:root {
  color-scheme: light dark;
  --bt-bg: var(--orca-background, #141517);
  --bt-elev: var(--orca-card, color-mix(in srgb, var(--orca-foreground, #fff) 4%, var(--orca-background, #141517)));
  --bt-hover: color-mix(in srgb, var(--orca-foreground, #fff) 5%, transparent);
  --bt-active: color-mix(in srgb, var(--orca-foreground, #fff) 8.5%, transparent);
  --bt-line: var(--orca-border, color-mix(in srgb, var(--orca-foreground, #fff) 9%, transparent));
  --bt-line-soft: color-mix(in srgb, var(--orca-foreground, #fff) 6%, transparent);
  --bt-line-strong: color-mix(in srgb, var(--orca-foreground, #fff) 17%, transparent);
  --bt-fg: var(--orca-foreground, #ededee);
  --bt-fg-2: color-mix(in srgb, var(--orca-foreground, #ededee) 72%, transparent);
  --bt-muted: var(--orca-muted-foreground, color-mix(in srgb, var(--orca-foreground, #ededee) 48%, transparent));
  --bt-faint: color-mix(in srgb, var(--orca-foreground, #ededee) 28%, transparent);
  --bt-inv-bg: var(--orca-foreground, #ededee);
  --bt-inv-fg: var(--orca-background, #141517);
  --bt-radius: var(--orca-radius, 7px);
}
*, *::before, *::after { box-sizing: border-box; }
html, body { margin: 0; height: 100%; }
body {
  font-family: var(--orca-font-sans, -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", system-ui, sans-serif);
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--bt-fg);
  background: var(--bt-bg);
  -webkit-font-smoothing: antialiased;
}
button { font: inherit; color: inherit; cursor: pointer; }
input, textarea { font: inherit; color: inherit; }
#app { display: flex; flex-direction: column; height: 100%; }

/* Top chrome */
.top {
  padding: 10px 10px 6px;
  border-bottom: 1px solid var(--bt-line-soft);
  display: flex;
  flex-direction: column;
  gap: 7px;
  flex-shrink: 0;
}
.bot-nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 3px;
  padding-bottom: 2px;
}
.bot-tab {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--bt-muted);
  font-size: 11.5px;
  font-weight: 500;
  padding: 3.5px 6.5px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
  transition: color .12s ease, background .12s ease;
}
.bot-tab:hover { color: var(--bt-fg); background: var(--bt-hover); }
.bot-tab.active { color: var(--bt-fg); background: var(--bt-active); }
.bot-tab .paused { opacity: 0.55; }
.bot-tab .dot-num {
  font-size: 10px;
  font-weight: 600;
  min-width: 15px;
  height: 15px;
  padding: 0 4px;
  border-radius: 99px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--bt-inv-bg);
  color: var(--bt-inv-fg);
  line-height: 1;
}
.bot-tab .dot-soft {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--bt-muted);
}
.bot-tab .active-cnt {
  font-size: 10px;
  color: var(--bt-muted);
  font-variant-numeric: tabular-nums;
}
.bot-sep {
  width: 1px;
  height: 13px;
  background: var(--bt-line);
  flex-shrink: 0;
  margin: 0 2px;
}

/* Search & actions toolbar */
.toolbar { display: flex; align-items: center; gap: 5px; }
.search-wrap { flex: 1; min-width: 0; position: relative; display: flex; align-items: center; }
.search-icon {
  position: absolute;
  left: 8px;
  width: 13px;
  height: 13px;
  color: var(--bt-muted);
  pointer-events: none;
  display: flex;
}
.search-input {
  width: 100%;
  height: 27px;
  padding: 0 8px 0 26px;
  border-radius: 7px;
  border: 1px solid var(--bt-line-soft);
  background: color-mix(in srgb, var(--bt-fg) 3%, transparent);
  color: var(--bt-fg);
  font-size: 12px;
  outline: none;
  transition: border-color .12s ease, background .12s ease;
}
.search-input::placeholder { color: var(--bt-muted); }
.search-input:focus { border-color: var(--bt-line-strong); background: color-mix(in srgb, var(--bt-fg) 5%, transparent); }

.tool-btn {
  appearance: none;
  height: 27px;
  padding: 0 7px;
  border-radius: 7px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--bt-muted);
  font-size: 11.5px;
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
  transition: color .12s ease, background .12s ease, border-color .12s ease;
}
.tool-btn:hover { color: var(--bt-fg); background: var(--bt-hover); }
.tool-btn.on { color: var(--bt-fg); background: var(--bt-active); border-color: var(--bt-line); }
.tool-btn svg { width: 13px; height: 13px; }
.meta { font-size: 10.5px; color: var(--bt-faint); white-space: nowrap; font-variant-numeric: tabular-nums; }
.meta.errors { color: var(--bt-fg-2); cursor: help; }
.spin { display: inline-flex; animation: spin 0.9s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

/* Segmented filter + density bar */
.subbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  font-size: 11px;
  color: var(--bt-muted);
}
.seg {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  background: color-mix(in srgb, var(--bt-fg) 3.5%, transparent);
  padding: 2px;
  border-radius: 6px;
}
.seg button {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--bt-muted);
  font-size: 11px;
  padding: 2.5px 7px;
  border-radius: 4.5px;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 3px;
  transition: all .12s ease;
}
.seg button:hover { color: var(--bt-fg-2); }
.seg button.on {
  background: var(--bt-elev);
  color: var(--bt-fg);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.22);
}
.seg .cnt { font-size: 10px; opacity: 0.65; font-variant-numeric: tabular-nums; }

/* Recent-active window strip */
.recent-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 4px 8px;
  border-radius: 7px;
  background: color-mix(in srgb, var(--bt-fg) 3%, transparent);
  border: 1px solid var(--bt-line-soft);
  font-size: 11px;
  color: var(--bt-muted);
}
.win-btns { display: inline-flex; gap: 2px; }
.win-btn {
  appearance: none;
  border: 1px solid transparent;
  background: transparent;
  color: var(--bt-muted);
  font-size: 10.5px;
  padding: 1px 6px;
  border-radius: 4px;
}
.win-btn:hover { color: var(--bt-fg); }
.win-btn.on { color: var(--bt-fg); background: var(--bt-elev); border-color: var(--bt-line); }

.flash {
  font-size: 11px;
  padding: 4px 8px;
  border-radius: 6px;
  background: var(--bt-active);
  color: var(--bt-fg);
}
.flash.err { border: 1px solid var(--bt-line-strong); }

/* Scrollable body */
.list { flex: 1; overflow-y: auto; padding: 4px 10px 28px; }
.empty { padding: 24px 10px; text-align: center; color: var(--bt-muted); font-size: 12px; }

/* Group inline editor */
.group-editor {
  background: var(--bt-elev);
  border: 1px solid var(--bt-line-strong);
  border-radius: 9px;
  padding: 10px;
  margin: 5px 0 8px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.22);
}
.ge-row { display: flex; align-items: center; gap: 7px; }
.ge-preview {
  width: 26px;
  height: 26px;
  border-radius: 6px;
  border: 1px solid var(--bt-line);
  background: color-mix(in srgb, var(--bt-fg) 3%, transparent);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  font-size: 10px;
}
.ge-preview svg { width: 14px; height: 14px; }
.ge-input {
  flex: 1;
  min-width: 0;
  height: 26px;
  padding: 0 8px;
  border-radius: 6px;
  border: 1px solid var(--bt-line);
  background: var(--bt-bg);
  color: var(--bt-fg);
  font-size: 12px;
  outline: none;
}
.ge-input:focus { border-color: var(--bt-line-strong); }
.ge-label {
  font-size: 10.5px;
  color: var(--bt-muted);
  margin-bottom: 4px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.color-grid { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.swatch {
  appearance: none;
  width: 19px;
  height: 19px;
  border-radius: 50%;
  border: 1.5px solid transparent;
  padding: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: transform .1s ease, border-color .12s ease;
}
.swatch:hover { transform: scale(1.1); }
.swatch.on { border-color: var(--bt-fg); box-shadow: 0 0 0 2px var(--bt-elev) inset; }
.swatch.none { background: color-mix(in srgb, var(--bt-fg) 10%, transparent); color: var(--bt-muted); font-size: 10px; }
.icon-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; }
.ipick {
  appearance: none;
  height: 25px;
  border-radius: 6px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--bt-muted);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 10.5px;
  transition: all .12s ease;
}
.ipick svg { width: 13.5px; height: 13.5px; }
.ipick:hover { background: var(--bt-hover); color: var(--bt-fg); }
.ipick.on { background: var(--bt-active); border-color: var(--bt-line-strong); color: var(--bt-fg); }
.ge-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--bt-line-soft);
}
.ge-move { display: inline-flex; gap: 4px; align-items: center; }

/* Groups with clean hairline dividers */
.groups { display: flex; flex-direction: column; gap: 2px; }
.group { padding-top: 7px; }
.group + .group { margin-top: 4px; border-top: 1px solid var(--bt-line-soft); }
.group.drop-group { background: color-mix(in srgb, var(--bt-fg) 4%, transparent); border-radius: 8px; }
.group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 3px 5px 5px;
  user-select: none;
  border-radius: 6px;
  transition: background .12s ease;
}
.group-head:hover { background: var(--bt-hover); }
.group-left { display: flex; align-items: center; gap: 6px; min-width: 0; cursor: pointer; flex: 1; }
.chev { width: 11px; height: 11px; color: var(--bt-faint); transition: transform .15s ease; flex-shrink: 0; }
.group.collapsed .chev { transform: rotate(-90deg); }
.g-ico {
  width: 13px;
  height: 13px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  color: var(--g-color, var(--bt-muted));
}
.g-ico svg { width: 13px; height: 13px; }
.group-name {
  font-size: 11.5px;
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--g-color, var(--bt-muted));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.group-count { font-size: 10.5px; color: var(--bt-faint); font-variant-numeric: tabular-nums; }
.group-pending {
  font-size: 10px;
  color: var(--bt-fg-2);
  background: var(--bt-active);
  padding: 0 5px;
  border-radius: 99px;
  line-height: 16px;
}
.group-ops { display: flex; align-items: center; gap: 2px; opacity: 0; transition: opacity .12s ease; }
.group-head:hover .group-ops, .group.editing .group-ops { opacity: 1; }
.icon-xs {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--bt-muted);
  width: 21px;
  height: 21px;
  border-radius: 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11.5px;
}
.icon-xs svg { width: 12px; height: 12px; }
.icon-xs:hover { color: var(--bt-fg); background: var(--bt-active); }
.icon-xs:disabled { opacity: 0.35; cursor: default; }

.group-list { display: flex; flex-direction: column; gap: 1px; min-height: 6px; }
.group.collapsed .group-list { display: none; }
.group-empty {
  padding: 7px 10px;
  font-size: 11px;
  color: var(--bt-faint);
  border: 1px dashed var(--bt-line-soft);
  border-radius: 7px;
  text-align: center;
  margin: 2px 2px 4px;
}

/* Tab items — pure monochrome, zero left colored bars, hover-only chrome */
.tab-wrap { position: relative; border-radius: 8px; transition: background .12s ease; }
.tab-wrap.drop-before::before, .tab-wrap.drop-after::after {
  content: "";
  position: absolute;
  left: 10px;
  right: 10px;
  height: 2px;
  background: var(--bt-fg);
  border-radius: 2px;
  z-index: 5;
}
.tab-wrap.drop-before::before { top: -1px; }
.tab-wrap.drop-after::after { bottom: -1px; }
.tab-wrap.dragging { opacity: 0.35; }
.tab-wrap.open { background: color-mix(in srgb, var(--bt-fg) 4%, transparent); }
.tab-wrap.hist { opacity: 0.82; }

.tab-row {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 7px 8px 7px 5px;
  border-radius: 8px;
  cursor: pointer;
  transition: background .12s ease;
}
.tab-row:hover { background: var(--bt-hover); }
.tab-wrap.open .tab-row:hover { background: transparent; }

.left-slot {
  width: 16px;
  height: 18px;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  position: relative;
  margin-top: 1px;
}
.status-dot { width: 6px; height: 6px; border-radius: 50%; transition: opacity .12s ease; }
.status-dot.needs {
  background: var(--bt-fg);
  box-shadow: 0 0 0 2.5px color-mix(in srgb, var(--bt-fg) 16%, transparent);
}
.status-dot.working { background: var(--bt-fg-2); animation: pulse 1.6s ease-in-out infinite; }
.status-dot.unread { background: var(--bt-muted); }
.status-dot.quiet { background: transparent; }
@keyframes pulse { 0%, 100% { opacity: 0.32; transform: scale(0.88); } 50% { opacity: 1; transform: scale(1.15); } }

.drag-grip {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--bt-muted);
  font-size: 11px;
  letter-spacing: -1px;
  cursor: grab;
  opacity: 0;
  transition: opacity .12s ease;
}
.drag-grip:active { cursor: grabbing; }
.tab-row:hover .drag-grip { opacity: 1; }
.tab-row:hover .status-dot { opacity: 0; }
.no-drag .drag-grip { display: none; }
.no-drag .tab-row:hover .status-dot { opacity: 1; }

.tab-body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.tab-line1 { display: flex; align-items: center; gap: 6px; min-width: 0; height: 20px; }
.tab-title {
  font-size: 12.5px;
  font-weight: 450;
  color: var(--bt-fg-2);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
  min-width: 0;
}
.tab-wrap.is-unread .tab-title,
.tab-wrap.is-needs .tab-title,
.tab-wrap.is-focused .tab-title {
  color: var(--bt-fg);
  font-weight: 560;
}

.pill-needs {
  appearance: none;
  border: 0;
  font-size: 10px;
  font-weight: 600;
  padding: 1px 6px;
  border-radius: 99px;
  background: var(--bt-inv-bg);
  color: var(--bt-inv-fg);
  white-space: nowrap;
  flex-shrink: 0;
  line-height: 15px;
}
.pill-needs:hover { opacity: 0.85; }
.pill-tag {
  font-size: 10px;
  font-weight: 500;
  padding: 0 5px;
  border-radius: 4px;
  border: 1px solid var(--bt-line);
  color: var(--bt-muted);
  white-space: nowrap;
  flex-shrink: 0;
  line-height: 15px;
}
.pill-bot {
  font-size: 10px;
  color: var(--bt-muted);
  background: color-mix(in srgb, var(--bt-fg) 5%, transparent);
  padding: 0 5px;
  border-radius: 4px;
  white-space: nowrap;
  flex-shrink: 0;
  line-height: 15px;
}

.tab-right {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  min-width: 30px;
  height: 20px;
  flex-shrink: 0;
}
.tab-time {
  font-size: 11px;
  color: var(--bt-faint);
  font-variant-numeric: tabular-nums;
  padding-right: 2px;
  transition: opacity .12s ease;
}
.tab-time.hot { color: var(--bt-fg-2); }
.row-actions {
  position: absolute;
  right: 0;
  top: 50%;
  transform: translateY(-50%);
  display: inline-flex;
  align-items: center;
  gap: 2px;
  opacity: 0;
  pointer-events: none;
  transition: opacity .12s ease;
}
.tab-row:hover .tab-time,
.tab-wrap.open .tab-time { opacity: 0; }
.tab-row:hover .row-actions,
.row-actions.always { opacity: 1; pointer-events: auto; }
.preview-chev svg { transition: transform .15s ease; }
.preview-chev.open svg { transform: rotate(180deg); }

.tab-snippet {
  font-size: 11.5px;
  color: var(--bt-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.35;
}
#app.compact .tab-snippet { display: none; }
#app.compact .tab-row { padding: 5px 8px 5px 5px; align-items: center; }
#app.compact .left-slot { margin-top: 0; }

/* Inline Preview & Confirm Drawer */
.drawer {
  padding: 2px 8px 10px 28px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  cursor: auto;
}
.decision-card {
  background: var(--bt-elev);
  border: 1px solid var(--bt-line);
  border-radius: 8px;
  padding: 9px 10px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}
.decision-head { display: flex; align-items: baseline; gap: 6px; font-size: 12px; font-weight: 560; color: var(--bt-fg); }
.decision-num { font-family: var(--orca-font-mono, ui-monospace, monospace); font-size: 11px; color: var(--bt-muted); font-weight: 500; }
.link-row { display: flex; flex-wrap: wrap; gap: 5px; }
.link-chip {
  appearance: none;
  font-size: 10.5px;
  color: var(--bt-muted);
  background: color-mix(in srgb, var(--bt-fg) 4%, transparent);
  border: 1px solid var(--bt-line-soft);
  padding: 1px 6px;
  border-radius: 5px;
}
.link-chip:hover { color: var(--bt-fg); border-color: var(--bt-line-strong); }
.decision-q { font-size: 11.5px; font-weight: 550; color: var(--bt-fg); margin-top: 2px; }
.opt-list { display: flex; flex-direction: column; gap: 5px; }
.opt-item {
  appearance: none;
  width: 100%;
  text-align: left;
  border: 1px solid var(--bt-line);
  background: transparent;
  color: var(--bt-fg-2);
  padding: 6px 9px;
  border-radius: 7px;
  font-size: 11.5px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  transition: all .12s ease;
}
.opt-item:hover { border-color: var(--bt-line-strong); color: var(--bt-fg); }
.opt-item.selected {
  border-color: var(--bt-fg);
  background: color-mix(in srgb, var(--bt-fg) 7%, transparent);
  color: var(--bt-fg);
  font-weight: 540;
}
.opt-item:disabled { opacity: 0.55; cursor: default; }
.opt-left { display: inline-flex; align-items: center; gap: 7px; min-width: 0; }
.radio {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 1.5px solid var(--bt-muted);
  flex-shrink: 0;
}
.opt-item.selected .radio {
  border-color: var(--bt-fg);
  background: var(--bt-fg);
  box-shadow: inset 0 0 0 2.5px var(--bt-elev);
}
.rec-tag { font-size: 10px; color: var(--bt-muted); border: 1px solid var(--bt-line); padding: 0 5px; border-radius: 4px; flex-shrink: 0; }

.msg-box {
  font-size: 11.5px;
  color: var(--bt-fg-2);
  line-height: 1.55;
  padding: 8px 10px;
  background: color-mix(in srgb, var(--bt-fg) 2.5%, transparent);
  border: 1px solid var(--bt-line-soft);
  border-radius: 7px;
}
.msg-label { font-size: 10.5px; color: var(--bt-muted); margin-bottom: 4px; display: flex; justify-content: space-between; }
details.msg-box summary { cursor: pointer; font-size: 10.5px; color: var(--bt-muted); outline: none; }
details.msg-box[open] summary { margin-bottom: 5px; }

.md { font-size: 11.5px; word-break: break-word; color: var(--bt-fg-2); }
.md p { margin: 0 0 5px; }
.md p:last-child { margin-bottom: 0; }
.md ul, .md ol { margin: 0 0 5px; padding-left: 16px; }
.md li { margin: 1px 0; }
.md code { font-family: var(--orca-font-mono, ui-monospace, monospace); font-size: 10.5px; background: var(--bt-active); padding: 0 3px; border-radius: 3px; }
.md pre { font-family: var(--orca-font-mono, ui-monospace, monospace); font-size: 10.5px; background: var(--bt-active); padding: 6px; border-radius: 5px; overflow-x: auto; margin: 0 0 5px; white-space: pre-wrap; }
.md a { color: var(--bt-fg); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
.md .h { font-weight: 600; color: var(--bt-fg); margin: 4px 0 3px; }
.md blockquote { margin: 0 0 5px; padding-left: 8px; border-left: 2px solid var(--bt-line-strong); color: var(--bt-muted); }
.clamp { max-height: 13em; overflow: hidden; position: relative; }
.clamp::after { content: ""; position: absolute; left: 0; right: 0; bottom: 0; height: 2.2em; background: linear-gradient(transparent, var(--bt-elev)); }

.reply-box { display: flex; flex-direction: column; gap: 6px; }
.quick-chips { display: flex; flex-wrap: wrap; gap: 4px; }
.qchip {
  appearance: none;
  border: 1px solid var(--bt-line-soft);
  background: transparent;
  color: var(--bt-muted);
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 99px;
}
.qchip:hover { color: var(--bt-fg); border-color: var(--bt-line-strong); background: var(--bt-hover); }

textarea.note, textarea.reply {
  width: 100%;
  resize: vertical;
  min-height: 30px;
  padding: 5px 8px;
  border-radius: 7px;
  border: 1px solid var(--bt-line);
  background: var(--bt-bg);
  color: var(--bt-fg);
  font-size: 12px;
  outline: none;
}
textarea:focus { border-color: var(--bt-line-strong); }

.btn-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
.btn-group { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.btn-primary {
  appearance: none;
  height: 27px;
  padding: 0 10px;
  border-radius: 7px;
  border: 0;
  background: var(--bt-inv-bg);
  color: var(--bt-inv-fg);
  font-size: 11.5px;
  font-weight: 560;
}
.btn-primary:hover { opacity: 0.88; }
.btn-primary:disabled { opacity: 0.4; cursor: default; }
.btn-ghost {
  appearance: none;
  height: 27px;
  padding: 0 9px;
  border-radius: 7px;
  border: 1px solid var(--bt-line);
  background: transparent;
  color: var(--bt-fg-2);
  font-size: 11.5px;
}
.btn-ghost:hover { color: var(--bt-fg); border-color: var(--bt-line-strong); background: var(--bt-hover); }
.btn-ghost:disabled { opacity: 0.35; cursor: default; }
.text-action {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--bt-muted);
  font-size: 11px;
  padding: 2px 4px;
  border-radius: 4px;
}
.text-action:hover { color: var(--bt-fg); background: var(--bt-hover); }
.receipt { font-size: 11px; color: var(--bt-fg-2); }
.receipt.err { color: var(--bt-fg); text-decoration: underline dotted; }
`
