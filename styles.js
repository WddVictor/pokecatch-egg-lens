(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchEggStyles = factory();
})(typeof self !== "undefined" ? self : this, function () {
  return `
:host{
  all:initial;
  --bg:#0a0b0f; --panel:#14161c; --line:#252a34;
  --text:#eef1f7; --muted:#b4bdcd; --dim:#959fb2;
  --red:#ff6464; --gold:#ffc247; --green:#7fdca7;
}
*{box-sizing:border-box}
[data-mon-detail]{padding:0;border:0;background:transparent;color:inherit;font:inherit;text-align:inherit;
  max-width:100%;vertical-align:baseline;cursor:pointer;text-decoration:underline dotted #868da1;text-underline-offset:3px}
[data-mon-detail]:is(:hover,:focus-visible){color:#ffda89;text-decoration:underline}
[data-mon-detail] img{vertical-align:middle}
[data-mon-detail]:hover img{filter:brightness(1.18)}
[data-mon-detail]:is(.rec-mon,.tower-row){text-decoration:none}
[data-mon-detail]:is(.rec-mon,.tower-row):hover{background:#30281a}
[data-mon-detail]:is(.rec-mon,.tower-row):hover :is(.rec-name,b){text-decoration:underline;text-underline-offset:3px}

.launch{position:fixed;right:18px;bottom:86px;z-index:2147483646;
  border:1px solid #d8b45a;border-radius:999px;
  background:linear-gradient(145deg,#242735,#15161d);color:#f5e4b8;
  font:600 13px/1.2 -apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;
  padding:10px 15px;cursor:pointer;box-shadow:0 8px 28px rgba(0,0,0,.45)}
.launch:hover{filter:brightness(1.12)}
.launch{touch-action:none;user-select:none;cursor:grab}
.launch[data-dragging="true"],.bar[data-dragging="true"]{cursor:grabbing}
.launch.open{display:none}
.team-activity{margin-left:5px;color:#f5ddb0;font-size:10px;white-space:nowrap}

.panel{position:fixed;right:18px;bottom:86px;z-index:2147483647;
  width:min(470px,calc(100vw - 36px));max-height:min(78vh,calc(100vh - 110px));
  display:none;flex-direction:column;overflow:hidden;
  background:var(--panel);border:1px solid var(--line);border-radius:14px;
  box-shadow:0 18px 48px rgba(0,0,0,.45);color:var(--text);
  font:13px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;
  -webkit-font-smoothing:antialiased}
.panel.open{display:flex}
.panel :is(button,summary,select,input,textarea):focus-visible{outline:2px solid var(--gold);outline-offset:1px}
.panel :is(.dex-filters input,.dex-filters select,.dex-mode,.quest-chip,.hunt-target-clear,.loop-copy,.roam-disclosure>summary,.egg-guide>summary){min-height:28px}
.panel[data-screen="menu"]{width:min(308px,calc(100vw - 36px))}
.panel[data-screen="hunt"]{width:min(396px,calc(100vw - 36px))}
.panel:is([data-screen="dex"],[data-screen="quest"]){width:min(336px,calc(100vw - 36px))}
.panel[data-screen="loop"]{width:min(360px,calc(100vw - 36px))}
.panel:is([data-screen="eggs"],[data-screen="roam"],[data-screen="recommend"]){width:min(434px,calc(100vw - 36px))}
.panel-resize{display:none;position:absolute;right:0;bottom:0;width:22px;height:22px;padding:0;
  border:0;background:none;cursor:nwse-resize;touch-action:none;z-index:3}
.panel-resize::after{content:"";position:absolute;right:4px;bottom:4px;width:8px;height:8px;
  border-right:2px solid var(--muted);border-bottom:2px solid var(--muted);border-radius:1px}
.panel-resize:hover::after{border-color:var(--gold)}
.panel-resize:focus-visible{outline:2px solid var(--gold);outline-offset:-3px;border-radius:4px}
.panel[data-resizable="true"] .panel-resize{display:block}
.panel[data-resizable="true"] :is(.hunt-view,.recommend-slot,.loop-view){padding-bottom:26px}
.panel [hidden]{display:none}

.bar{display:flex;align-items:center;gap:5px;padding:7px 10px;border-bottom:1px solid var(--line);
  border-radius:14px 14px 0 0;flex:none;touch-action:none;user-select:none;cursor:grab}
.bar button{flex:none;min-width:30px;min-height:30px;border-radius:6px;cursor:pointer;touch-action:auto;user-select:auto}
.bar button:hover{background:#272c37}
.brand{font-weight:700;font-size:14px;color:#f0dfb6;letter-spacing:.02em}
.version{font-size:10.5px;color:var(--dim);font-variant-numeric:tabular-nums;white-space:nowrap}
.panel:not([data-screen="menu"]) .version{display:none}
.grow{flex:1}
.push{flex:1}
.stock{font-size:10.5px;color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.ghost{border:0;background:none;color:var(--dim);font-size:14px;cursor:pointer;padding:2px 4px}
.ghost:hover{color:var(--text)}
.ghost[data-act="back"]{font-size:21px;line-height:1;padding:1px 6px 3px}

.assistant-menu{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));align-content:start;
  gap:7px;padding:10px;min-height:0;overflow-y:auto;overscroll-behavior:contain;color-scheme:dark}
.assistant-choice{position:relative;display:flex;flex-direction:column;align-items:center;
  justify-content:center;gap:6px;min-width:0;min-height:64px;
  padding:9px 2px 6px;border:1px solid var(--line);border-radius:8px;
  background:#1a1e27;color:var(--text);font:inherit;font-size:12px;line-height:1.2;text-align:center;cursor:pointer}
.assistant-choice:hover{background:#212632;border-color:#454051}
.assistant-choice.growth-launch{grid-column:1/-1;flex-direction:row;min-height:39px;padding:7px 11px;
  gap:8px;color:#f7d894;background:#29251f;border-color:#53432e;font-weight:600}
.growth-launch small{margin-left:auto;color:#d2c2a7;font-size:11px;font-weight:400}
.growth-view{padding:14px 14px 24px;overflow:auto;overscroll-behavior:contain;min-height:0;
  color-scheme:dark;font-variant-numeric:tabular-nums}
.growth-head,.growth-item summary,.growth-view h3{display:flex;align-items:center;gap:9px}
.growth-head b{font-size:25px;color:#ffda89;line-height:1.25}
.growth-head span,.growth-item strong,.growth-view h3 small{margin-left:auto}
.growth-view strong{color:var(--green)}
.growth-view small,.growth-head span,.growth-view p,.growth-info,.growth-more{font-weight:400;font-size:12px;color:var(--muted)}
.growth-modes{display:grid;grid-template-columns:repeat(3,1fr);padding:9px 0;border-radius:8px;margin-top:12px;
  text-align:center;font-size:11px;color:var(--muted);background:#1d2028}
.growth-modes span+span{border-left:1px solid #343945}
.growth-modes b{display:block;font-size:16px;color:var(--text)}
.growth-view h3{font-size:14px;margin:16px 0 6px}
.growth-item{border-top:1px solid #303540}
.growth-item summary{list-style:none;padding:10px 2px;cursor:pointer}
.growth-item summary:hover,.growth-info summary:hover{color:#ffda89}
.growth-index{color:var(--gold);font-weight:600;width:15px;text-align:center}
.growth-item summary::after{content:"›";font-size:17px;color:var(--dim)}
.growth-item[open] summary::after{transform:rotate(90deg)}
.growth-item small{display:block;margin-top:2px}
.growth-more{line-height:1.8;padding:0 5px 7px 25px}
.growth-more ul{list-style:none;margin:6px 0;padding:0 8px;background:#101218;border-radius:6px;max-height:175px;overflow:auto}
.growth-more li{padding:5px 0}
.growth-more li+li{border-top:1px solid var(--line)}
.growth-view p{margin:8px 0}
.growth-view .growth-warn{color:var(--gold)}
.growth-info summary{cursor:pointer;padding:5px 0}
.team-shortcuts{grid-column:1/-1;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-top:4px}
.team-shortcuts strong{grid-column:1/-1;color:var(--muted);font-size:11px;font-weight:500}
.team-shortcuts button{min-height:31px;padding:3px;border:1px solid #363946;border-radius:6px;color:var(--text);background:#1a1e27;font:inherit;font-size:12px;cursor:pointer}
.team-shortcuts button:hover{background:#30281a;border-color:#70582c;color:#ffda89}
.team-shortcuts .team-activity:not([hidden]){display:block;margin:1px 0 0}
.assistant-choice[data-act="restart-chapter"]{background:#241e22;border-color:#483135;color:#ffb5aa}
.assistant-choice[data-act="restart-chapter"] .assistant-icon{color:inherit}
.assistant-choice[data-act="restart-chapter"]:hover{border-color:#cc827a}
.assistant-choice:focus-visible,.ghost:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.assistant-icon{width:20px;height:20px;flex:none;color:#ecd6a2;fill:none;stroke:currentColor;
  stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round}
.assistant-choice :is(.dex-badge,.quest-badge,.roam-badge){position:absolute;top:3px;right:3px;
  min-width:13px;padding:0 3px;border-radius:999px;background:#383020;color:#efdaac;
  font-size:10px;line-height:1.3;font-variant-numeric:tabular-nums;white-space:nowrap}

.bar-bg{position:relative;display:grid;place-items:center;width:26px;height:26px;
  border:0;background:none;padding:0;color:var(--muted);cursor:pointer}
.bar-bg:hover{color:var(--text)}
.bar-bg[aria-busy="true"]{opacity:.7;cursor:progress}
.bar-bg .assistant-icon{width:17px;height:17px;color:currentColor;stroke-width:1.7}
.bar-bg .bg-dot{position:absolute;right:2px;top:3px;width:5px;height:5px;border-radius:50%;
  background:var(--dim);box-shadow:0 0 0 2px var(--panel)}
.bar-bg[aria-checked="true"]{color:var(--gold)}
.bar-bg[aria-checked="true"] .bg-dot{background:#2f9e5f}
.bar-bg[data-state="error"]{color:var(--red)}
.bar-bg[data-state="error"] .bg-dot{background:#b75c50}

.egg-view{display:contents}
.dex-view{min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:0 10px 2px;color-scheme:dark}
.dex-filters{position:sticky;top:0;z-index:1;display:grid;grid-template-columns:auto minmax(0,1fr);
  gap:8px;padding:12px 0 10px;background:var(--panel)}
.dex-view:has(.dex-filters[hidden]){padding-top:2px}
.dex-filters input,.dex-filters select,.dex-status-select{min-width:0;padding:4px 6px;color:var(--text);background:#1a1e27;
  border:1px solid var(--line);border-radius:7px;color-scheme:dark;font:inherit;font-size:12px}
.dex-filters input:focus-visible,.dex-filters select:focus-visible,.dex-status-select:focus-visible,.dex-mode:focus-visible,
.dex-more:focus-visible,.dex-jump:focus-visible{outline:2px solid var(--gold);outline-offset:1px}
.dex-summary{padding:2px 0 8px}
.dex-summary-top{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.dex-region{color:#f4e1b5;font-size:13px;font-weight:600}
.dex-progress-num{color:var(--muted);font-size:11px;font-variant-numeric:tabular-nums}
.dex-progress-num b{color:#f4e1b5;font-size:13px}
progress.dex-progress{display:block;width:100%;height:4px;margin:4px 0;appearance:none;
  -webkit-appearance:none;border:0;border-radius:999px;background:var(--line);overflow:hidden}
progress.dex-progress::-webkit-progress-bar{background:var(--line);border-radius:999px}
progress.dex-progress::-webkit-progress-value{background:var(--gold);border-radius:999px}
.dex-now{color:var(--dim);font-size:10.5px}
.dex-toolbar{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;margin-top:5px}
.dex-modes{display:flex;gap:0;border:1px solid var(--line);border-radius:7px;width:fit-content}
.dex-mode{border:0;background:#1a1e27;color:var(--muted);font:inherit;font-size:11px;padding:4px 6px;cursor:pointer}
.dex-mode+.dex-mode{border-left:1px solid var(--line)}
.dex-mode[aria-pressed="true"]{background:rgba(255,192,74,.12);color:#f3d79a;font-weight:600}
.dex-status-select{font-size:11px;max-width:120px}
.dex-forms-filter{display:flex;align-items:center;gap:3px;color:var(--muted);font-size:11px;white-space:nowrap}
.dex-forms-filter input{margin:0;accent-color:var(--gold)}
.dex-group{margin:8px 0}
.dex-group-title{margin:0 0 6px;color:#b9bfcc;font-size:11px;font-weight:600;letter-spacing:.02em}
.dex-group-title span{color:var(--dim);font-weight:500}
.dex-action{position:relative;display:grid;grid-template-columns:25px minmax(0,1fr);
  gap:2px 6px;align-items:center;padding:5px 0;border-top:1px solid var(--line)}
.dex-action .dex-art{grid-row:1;width:25px;height:25px}
.dex-action-main{min-width:0}
.dex-action-head{display:flex;align-items:center;flex-wrap:wrap;gap:1px 5px;min-width:0}
.dex-next{display:flex;align-items:center;justify-content:space-between;gap:3px 5px;min-width:0;
  color:#cfd2db;font-size:11px}
.dex-next-label{min-width:0;overflow-wrap:anywhere}
.dex-row-actions{flex:none;display:flex;align-items:center;gap:4px}
.dex-row-actions .dex-more{margin:0;padding:3px}
.dex-entry-details{margin:5px 0}
.dex-entry-details [data-dex-hunt]{margin:4px 0;min-height:26px}
.dex-next .dex-jump{margin-left:auto;flex:none}
.dex-next-extra{flex-basis:100%;display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 6px;
  margin-top:1px;color:var(--muted);font-size:10px}
.dex-next-detail{color:var(--muted);line-height:1.45;overflow-wrap:anywhere}
.dex-path-step[data-status="ready"]{color:#9de9bc}
.dex-path-step[data-status="conditional"],.dex-path-step[data-status="blocked"]{color:#f3d79a}
.dex-path-step[data-status="used"]{color:var(--dim);text-decoration:line-through}
.dex-forms{display:flex;flex-wrap:wrap;gap:4px;margin-top:5px;min-width:0}
.dex-form-chip{display:inline-flex;align-items:baseline;gap:4px;max-width:100%;
  border:1px solid var(--line);border-radius:999px;background:#1a1e27;color:var(--text);
  font:inherit;font-size:9.5px;padding:1px 7px;cursor:pointer}
.dex-form-chip:hover{border-color:#454051}
.dex-form-chip[aria-expanded="true"]{border-color:rgba(255,192,74,.4);background:rgba(255,192,74,.1)}
.dex-form-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dex-form-status{flex:none;color:var(--muted);font-size:9px}
.dex-form-chip.dex-muted,.dex-letter.dex-muted{opacity:.55}
.dex-form-ways{flex-basis:100%;width:100%;list-style:none;margin:5px 0 0;padding:4px 0 0;
  border-top:1px solid var(--line)}
.dex-form-ways[hidden]{display:none}
.dex-form-detail{margin:2px 0 4px;color:var(--muted);font-size:10px;line-height:1.45;overflow-wrap:anywhere}
.dex-letter-grid{display:flex;flex-wrap:wrap;gap:3px;margin-top:5px}
.dex-letter{display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;
  border:1px solid var(--line);border-radius:5px;background:#1a1e27;color:var(--text);
  font:inherit;font-size:10px;font-weight:600;cursor:default;padding:0}
.dex-letter[data-status="ready"]{border-color:rgba(127,220,167,.4);color:#9de9bc}
.dex-letter[data-status="conditional"],.dex-letter[data-status="blocked"]{
  border-color:rgba(255,192,74,.34);color:#f3d79a}
.dex-letter[data-status="used"]{opacity:.55}
.dex-family-badge{flex:none;margin-left:4px;padding:1px 6px;border-radius:999px;
  border:1px solid rgba(255,192,74,.28);background:rgba(255,192,74,.08);
  color:#ecd6a2;font-size:9px;font-weight:700;white-space:nowrap}
.dex-form-progress{margin-top:3px;color:#ecd6a2;font-size:10px;font-variant-numeric:tabular-nums}
.dex-way-form{margin-right:4px;color:#ecd6a2;font-size:9.5px;font-weight:600}
.dex-way-path{display:inline;min-width:0;overflow-wrap:anywhere}
.dex-step-notes{list-style:none;margin:3px 0 0;padding:0;display:grid;gap:2px}
.dex-step-note{display:flex;flex-wrap:wrap;align-items:baseline;gap:3px 5px;
  color:var(--muted);font-size:9.5px;line-height:1.45}
.dex-step-label{color:#aeb6c6;font-weight:600}
.dex-step-detail{color:var(--muted);overflow-wrap:anywhere}
.dex-subgroup{margin-top:10px}
.dex-subtitle{margin:0 0 5px;color:var(--muted);font-size:10.5px;font-weight:600}
.dex-note{margin:6px 0 8px;color:var(--dim);font-size:10.5px;line-height:1.5}
.dex-card{position:relative;display:grid;grid-template-columns:40px minmax(0,1fr) auto;
  gap:2px 9px;align-items:start;padding:9px 10px;border:1px solid var(--line);
  border-radius:10px;background:#171a21}
.dex-card+.dex-card{margin-top:6px}
.dex-card:hover{background:#1b1f28;border-color:#333a49}
.dex-art{grid-row:1 / span 2;width:40px;height:40px;object-fit:contain;image-rendering:auto}
.dex-card-main{min-width:0}
.dex-card-head{display:flex;align-items:center;gap:6px;min-width:0}
.dex-no{color:var(--dim);font-size:10px;font-variant-numeric:tabular-nums;white-space:nowrap}
.dex-name{font-size:12.5px;font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dex-pill{margin-left:auto;font-size:9.5px;font-weight:700;padding:2px 7px;border-radius:999px;white-space:nowrap}
.dex-pill[data-status="ready"]{color:#9de9bc;background:rgba(127,220,167,.1);border:1px solid rgba(127,220,167,.3)}
.dex-pill[data-status="blocked"]{color:#f3d79a;background:rgba(255,192,74,.09);border:1px solid rgba(255,192,74,.28)}
.dex-pill[data-status="unknown"]{color:#9aa0b0;background:#1d212a;border:1px solid var(--line)}
.dex-pill[data-status="direct"]{color:#9de9bc;background:rgba(127,220,167,.1);border:1px solid rgba(127,220,167,.3)}
.dex-pill[data-status="chain"]{color:#9ec9ff;background:rgba(143,179,255,.1);border:1px solid rgba(143,179,255,.3)}
.dex-pill[data-status="conditional"]{color:#f3d79a;background:rgba(255,192,74,.09);border:1px solid rgba(255,192,74,.28)}
.dex-pill[data-status="used"]{color:#9aa0b0;background:#1d212a;border:1px solid var(--line);opacity:.7}
.dex-primary{display:flex;align-items:baseline;gap:5px;min-width:0;margin-top:3px}
.dex-primary b{font-size:11.5px;font-weight:600;color:#cfd2db;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dex-primary.dex-muted{color:var(--muted);font-size:11px}
.dex-type{flex:none;color:#ecd6a2;font-size:9.5px;font-weight:700}
.dex-meta{color:var(--dim);font-size:10px;margin-top:1px}
.dex-chips{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;min-width:0}
.dex-chip-tag{font-size:9.5px;padding:1px 6px;border-radius:999px;border:1px solid var(--line);
  color:var(--muted);background:#1a1e27;white-space:nowrap}
.dex-chip-tag[data-state="active"]{color:var(--green);border-color:rgba(127,220,167,.28);background:rgba(127,220,167,.07)}
.dex-chip-tag[data-state="waiting"]{color:#f3d79a;border-color:rgba(255,192,74,.28);background:rgba(255,192,74,.06)}
.dex-chip-tag[data-state="unknown"]{color:#7f8492;border-color:#2b303b;background:#181b22}
.dex-chip-tag[data-state="met"]{color:#aeb6c6;border-color:#2b303b;background:#191c23}
.dex-jump{grid-column:3;grid-row:1;align-self:start;border:1px solid rgba(255,192,74,.34);
  border-radius:7px;background:rgba(255,192,74,.07);color:#f3d79a;font:inherit;font-size:10px;
  font-weight:600;padding:3px 8px;cursor:pointer;white-space:nowrap}
.dex-jump:hover:not(:disabled){background:rgba(255,192,74,.14)}
.dex-jump:disabled{cursor:default;opacity:.4}
.dex-more{grid-column:2 / -1;justify-self:start;border:0;background:none;color:var(--dim);
  font:inherit;font-size:10px;padding:3px 0 0;cursor:pointer}
.dex-more:hover{color:var(--text)}
.dex-ways{grid-column:1 / -1;list-style:none;margin:6px 0 0;padding:5px 0 0;border-top:1px solid var(--line)}
.dex-ways[hidden]{display:none}
.dex-way{padding:5px 0}
.dex-way+.dex-way{border-top:1px solid #1e222b}
.dex-way[data-status="used"]{opacity:.55}
.dex-alternative{color:#ecd6a2;font-size:9.5px;font-weight:600;white-space:nowrap}
.dex-way-head{display:flex;align-items:baseline;gap:6px;min-width:0}
.dex-way-head b{font-size:11px;font-weight:600;color:#cfd2db;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dex-way-status{margin-left:auto;color:var(--muted);font-size:9.5px;white-space:nowrap}
.dex-way .dex-jump{grid-column:auto;grid-row:auto;margin-left:4px}
.dex-detail{margin-top:2px;color:var(--muted);font-size:10px;line-height:1.45;overflow-wrap:anywhere}
.dex-route{margin:12px 0;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:#171a21}
.dex-route-head{display:flex;align-items:center;gap:6px;min-width:0}
.dex-route-title{font-size:11.5px;font-weight:650;color:#f4e1b5;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dex-route-count{margin-left:auto;color:var(--dim);font-size:10px;white-space:nowrap}
.dex-route-head .dex-jump{margin-left:6px}
.dex-route-place{margin-top:7px}
.dex-route-place-title{margin:0 0 1px;color:#b9bfcc;font-size:10.5px;font-weight:600}
.dex-route-place-title span{margin-left:5px;color:var(--dim);font-weight:500}
.dex-route-list{list-style:none;margin:0;padding:0}
.dex-route-row{display:grid;grid-template-columns:24px auto minmax(0,1fr) auto;gap:2px 6px;
  align-items:center;padding:5px 0}
.dex-route-row+.dex-route-row{border-top:1px solid #1e222b}
.dex-route-row>[data-mon-detail],.dex-route-art{grid-row:1 / span 2;width:24px;height:24px;object-fit:contain;image-rendering:auto}
.dex-route-row .dex-no{grid-column:2}
.dex-route-name{grid-column:3;font-size:11.5px;font-weight:600;color:#cfd2db;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dex-route-row .dex-pill{grid-column:4;margin:0}
.dex-route-detail{grid-column:2 / -1;color:var(--muted);font-size:10px;line-height:1.4;overflow-wrap:anywhere}
.dex-empty{margin:14px 0;color:var(--muted)}

.laid-slot,.egg-guide{flex:none}

.view{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain}

.egg-prediction-head{display:flex;justify-content:space-between;padding:8px 12px 0;color:var(--muted);font-size:11px}
.egg-prediction-head b{color:var(--text)}
.egg-more{margin:0 12px 7px}
.egg-more .grid{padding-inline:0}
.egg-guide{margin:0 12px 8px}
.egg-more summary,.egg-guide summary{font-size:11px;color:var(--muted);cursor:pointer}
.egg-guide .legend{padding:4px 0}
.grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px;padding:5px 12px}
.cell{position:relative;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));place-items:center;align-content:center;
  gap:0;min-width:0;min-height:52px;padding:2px;border:1px solid var(--line);border-radius:6px;background:#1a1e27;
  font:inherit;cursor:pointer}
.cell:focus-visible,.laid-chip:focus-visible{outline:2px solid var(--gold);outline-offset:1px}
.eggwrap{--egg-icon-size:24px;position:relative;width:var(--egg-icon-size);height:var(--egg-icon-size);display:grid;place-items:center;
  --egg-art:url("__EGG_LENS_EGG__");
  --egg-mask:var(--egg-art),var(--egg-art),var(--egg-art),var(--egg-art),
    var(--egg-art),var(--egg-art),var(--egg-art),var(--egg-art)}
.egg{width:100%;height:100%;image-rendering:pixelated;position:relative;z-index:2;
  filter:drop-shadow(0 2px 0 rgba(0,0,0,.45))}
/* 像素外光用蛋轮廓掩码叠层，不叠多层 drop-shadow：后者会让 Chrome GPU 进程被看门狗重启。 */
.g-red .eggwrap::before,.eggwrap.g-red::before,
.g-gold .eggwrap::before,.eggwrap.g-gold::before,
.g-red .eggwrap::after,.eggwrap.g-red::after,
.g-gold .eggwrap::after,.eggwrap.g-gold::after{
  content:"";position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;
  -webkit-mask-image:var(--egg-mask);mask-image:var(--egg-mask);
  -webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;
  -webkit-mask-size:100% 100%;mask-size:100% 100%;
  -webkit-mask-composite:source-over;mask-composite:add}
.g-red .eggwrap::before,.eggwrap.g-red::before{background:#ff605a;z-index:1;
  -webkit-mask-position:1px 0,-1px 0,0 1px,0 -1px,1px 1px,-1px -1px,1px -1px,-1px 1px;
  mask-position:1px 0,-1px 0,0 1px,0 -1px,1px 1px,-1px -1px,1px -1px,-1px 1px}
.g-red .eggwrap::after,.eggwrap.g-red::after{background:#ff8c7d;opacity:.42;z-index:0;
  -webkit-mask-position:3px 0,-3px 0,0 3px,0 -3px,3px 3px,-3px -3px,3px -3px,-3px 3px;
  mask-position:3px 0,-3px 0,0 3px,0 -3px,3px 3px,-3px -3px,3px -3px,-3px 3px}
.g-gold .eggwrap::before,.eggwrap.g-gold::before{background:#ffc454;z-index:1;
  -webkit-mask-position:1px 0,-1px 0,0 1px,0 -1px,1px 1px,-1px -1px,1px -1px,-1px 1px;
  mask-position:1px 0,-1px 0,0 1px,0 -1px,1px 1px,-1px -1px,1px -1px,-1px 1px}
.g-gold .eggwrap::after,.eggwrap.g-gold::after{background:#ffd684;opacity:.42;z-index:0;
  -webkit-mask-position:3px 0,-3px 0,0 3px,0 -3px,3px 3px,-3px -3px,3px -3px,-3px 3px;
  mask-position:3px 0,-3px 0,0 3px,0 -3px,3px 3px,-3px -3px,3px -3px,-3px 3px}
.berry{position:absolute;top:-3px;right:-6px;z-index:4;width:12px;height:12px;
  filter:drop-shadow(0 1px 0 rgba(0,0,0,.55))}
.mon{height:23px;width:100%;object-fit:contain;image-rendering:auto;opacity:.95;position:relative;z-index:3}
.when{grid-column:1/-1;font-size:10px;line-height:1.2;color:#aab0bd;text-align:center}

.chk{position:absolute;z-index:5;width:11px;height:11px;border-radius:50%;
  background:#2f9e5f;color:#eafff2;font-size:7px;line-height:10px;text-align:center;
  font-style:normal;font-weight:800;border:1px solid #0e2c1a;box-shadow:0 1px 0 rgba(0,0,0,.45)}
.eggwrap .chk{top:4px;right:-7px}

.legend{display:flex;flex-wrap:wrap;gap:6px 16px;padding:8px 14px 12px;font-size:10px;color:var(--muted)}
.legend b{font-weight:600;color:#b9bfcc;font-variant-numeric:tabular-nums}
.legend i{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:5px;vertical-align:1px}
.legend i.red{background:var(--red);box-shadow:0 0 6px rgba(255,86,86,.85)}
.legend i.gold{background:var(--gold);box-shadow:0 0 6px rgba(255,192,74,.8)}
.legend .bleg{width:14px;height:14px;vertical-align:-3px;margin-right:5px}
.bleg-wrap{position:relative;display:inline-block;width:14px;height:14px;vertical-align:-3px;margin-right:4px}
.bleg-wrap .bleg{margin:0;vertical-align:top}
.bleg-wrap .chk{position:absolute;right:-4px;bottom:-4px;width:11px;height:11px;border-radius:50%;
  background:#2f9e5f;color:#eafff2;font-size:7px;line-height:10px;text-align:center;font-style:normal;
  font-weight:800;border:1px solid #0e2c1a;box-shadow:0 1px 0 rgba(0,0,0,.45)}

.laid{display:grid;gap:4px;padding:7px 12px 0}
.laid-title{font-size:10.5px;color:var(--muted);white-space:nowrap}
.laid-title b{font-weight:600;color:#b9bfcc;font-variant-numeric:tabular-nums}
.laid-list{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px}
.laid-chip{display:flex;align-items:center;justify-content:center;flex-wrap:wrap;gap:0 2px;padding:3px;border-radius:6px;
  background:#1a1e27;border:1px solid var(--line);font:inherit;font-size:10.5px;color:var(--muted);cursor:pointer}
.laid-egg,.laid-mon{width:17px;height:17px;object-fit:contain}
.laid-egg{image-rendering:pixelated}
.laid-empty{display:grid;place-items:center;min-height:28px;border:1px dashed var(--line);border-radius:6px;color:#aab0bd;font-size:10px}
.laid-name{color:var(--text);font-weight:600}
.laid-remain{flex-basis:100%;text-align:center;color:#aab0bd;font-variant-numeric:tabular-nums}

.cell.showtip{z-index:30}
.tip{position:absolute;bottom:calc(100% + 12px);left:50%;transform:translateX(-50%);
  width:238px;background:#1a1e27;border:1px solid #333a49;border-radius:11px;
  padding:10px 12px 9px;box-shadow:0 16px 40px rgba(0,0,0,.62);z-index:40;text-align:left}
.tip::after{content:"";position:absolute;top:100%;left:50%;margin-left:-6px;
  border:6px solid transparent;border-top-color:#333a49}
.tip-h{display:flex;align-items:center;gap:8px}
.tip-mon{height:40px;width:auto}
.tip-name b{display:block;font-size:13px;line-height:1.25}
.tip-name em{font-style:normal;font-size:10px;color:var(--dim)}
.pill{margin-left:auto;font-size:9.5px;font-weight:700;padding:2px 7px;border-radius:999px;white-space:nowrap}
.pill.gold{color:#f3d79a;background:rgba(255,192,74,.1);border:1px solid rgba(255,192,74,.32)}
.tip-when{margin-top:7px;font-size:10.5px;color:var(--muted);font-variant-numeric:tabular-nums}
.tip-row{display:flex;justify-content:space-between;gap:10px;margin-top:6px;font-size:10.5px;color:var(--dim)}
.tip-row b{font-weight:600;color:#c9cedb;display:flex;align-items:center;gap:5px;font-variant-numeric:tabular-nums}
.mini{height:16px;width:auto}
.feed-berry{width:14px;height:14px;vertical-align:-2px;margin-right:5px}
.tip-feed{margin-top:8px;padding:6px 8px;border-radius:7px;background:rgba(255,192,74,.07);
  border:1px solid rgba(255,192,74,.22);color:#e7cf9e;font-size:10.5px;font-variant-numeric:tabular-nums}
.tip-foot{margin-top:8px;font-size:9.5px;color:#575c69}

#tip-layer{position:fixed;left:0;top:0;z-index:2147483647;display:none;pointer-events:none}
#tip-layer.on{display:block}
#tip-layer[aria-hidden="false"] [data-mon-detail]{pointer-events:auto}
#tip-layer .tip{position:relative;bottom:auto;left:auto;transform:none}
#tip-layer.below .tip::after{top:auto;bottom:100%;border-top-color:transparent;border-bottom-color:#333a49}

.img-fallback{display:inline-grid;place-items:center;min-width:14px;min-height:14px;
  background:#1a1e27;border:1px solid #333a49;border-radius:4px;color:#9aa0b0;
  font:700 10px/1 -apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;
  font-style:normal;text-align:center;overflow:hidden;vertical-align:middle}
.img-fallback.tip-mon{width:40px}

.empty{padding:24px 14px;text-align:center;color:var(--muted);font-size:11.5px}

/* 游走挂机 */
.roam-view{min-height:0;overflow-y:auto;overscroll-behavior:contain;color-scheme:dark}
.roam{display:grid;gap:7px;padding:10px 12px 12px}
.roam-empty{padding:24px 14px;text-align:center;color:var(--muted);font-size:11.5px}
.roam-status{display:flex;align-items:baseline;gap:4px 8px;flex-wrap:wrap;padding:6px 8px;border-radius:8px;
  background:#1d1e21;border:1px solid #3b3424;color:#f4e1b5}
.roam-status b{font-size:13px}
.roam-status[data-kind="here"]{border-color:rgba(143,219,172,.35);background:rgba(47,158,95,.08);color:#bfe8cc}
.roam-status[data-kind="battle"]{border-color:rgba(255,192,71,.35);background:rgba(255,192,71,.08);color:#f4e1b5}
.roam-status[data-kind="restarting"]{border-color:rgba(255,100,100,.32);background:rgba(255,100,100,.07);color:#f0c4bd}
.roam-status[data-kind="caught"]{border-color:rgba(143,219,172,.45);background:rgba(47,158,95,.12);color:#c9f0d6}
.roam-status[data-kind="hidden"],.roam-status[data-kind="stopped"]{color:#b9bfcc}
.roam-live{margin-left:auto;color:var(--muted);font-size:11px;font-variant-numeric:tabular-nums}
.roam-message{margin:0;padding:6px 8px;border-radius:8px;background:rgba(255,192,71,.06);
  border:1px solid rgba(255,192,71,.2);color:#e7cf9e;font-size:11px}
.roam-controls{display:flex;align-items:center;gap:6px}
.roam-target,.roam-controls>.roam-muted{flex:1 1 auto;min-width:0}
.roam-target{padding:6px 8px;color:var(--text);background:#1a1e27;
  border:1px solid var(--line);border-radius:7px;color-scheme:dark;font:inherit;font-size:12px}
.roam-target:focus-visible,.roam-btn:focus-visible{outline:2px solid var(--gold);outline-offset:1px}
.roam-actions{flex:none}
.roam-btn{padding:6px 11px;border:1px solid var(--line);border-radius:7px;background:#1a1e27;
  color:var(--text);font:inherit;font-size:11.5px;font-weight:600;cursor:pointer}
.roam-btn:hover:not(:disabled){background:#212632;border-color:#454051}
.roam-btn.primary{color:#241b08;background:linear-gradient(145deg,#f2cd78,#d8a93f);border-color:#d8b45a}
.roam-btn.primary:hover:not(:disabled){filter:brightness(1.06)}
.roam-btn:disabled{opacity:.45;cursor:default}
.roam-muted{color:var(--dim);font-size:11px}
.roam-limits{display:flex;flex-wrap:wrap;gap:8px 14px;margin-top:9px}
.roam-limit{display:flex;align-items:center;gap:5px;color:var(--muted);font-size:10.5px;white-space:nowrap}
.roam-limit input{width:60px;padding:4px 6px;color:var(--text);background:#1a1e27;border:1px solid var(--line);
  border-radius:6px;color-scheme:dark;font:inherit;font-size:11px;font-variant-numeric:tabular-nums}
.roam-limit input:focus-visible{outline:2px solid var(--gold);outline-offset:1px}
.roam-limit em{font-style:normal;color:var(--dim);font-size:9.5px}
.roam-check{display:flex;align-items:center;gap:5px;color:var(--muted);font-size:10.5px}
.roam-check input{width:13px;height:13px;accent-color:var(--gold)}
.roam-protect{margin-top:10px}
.roam-protect-row{display:flex;align-items:center;gap:8px;color:var(--muted);font-size:10.5px}
.roam-protect-input{flex:1;min-width:0;accent-color:var(--gold)}
.roam-protect-row b{min-width:22px;text-align:right;color:var(--text);font-variant-numeric:tabular-nums}
.roam-protect-hint{margin:4px 0 0;color:var(--dim);font-size:10px}
.roam-protect-hint.warn{color:#ecd6a2}
.roam-rate{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:8px;color:var(--muted);font-size:10px}
.roam-rate span{white-space:nowrap}
.roam-status[data-kind="resting"]{border-color:rgba(140,170,255,.3);background:rgba(90,120,220,.07);color:#c6d2f0}
.roam-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;
  border:1px solid var(--line);border-radius:9px;overflow:hidden;background:var(--line)}
.roam-stats>div{padding:5px 7px;background:#191c23;min-width:0}
.roam-stats small{display:block;color:var(--muted);font-size:9.5px;white-space:nowrap}
.roam-stats b{display:block;color:#e8eaf0;font-size:13px;font-variant-numeric:tabular-nums;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.roam-disclosure{border-top:1px solid var(--line)}
.roam-disclosure>summary{padding:5px 2px;color:#b1b8c9;font-size:11px;cursor:pointer}
.roam-list{list-style:none;margin:3px 0 0;padding:0;border:1px solid var(--line);border-radius:7px;overflow:hidden}
.roam-row{display:flex;align-items:center;gap:8px;padding:6px 9px;cursor:pointer;background:#171a21}
.roam-row+.roam-row{border-top:1px solid var(--line)}
.roam-row:hover{background:#1d222c}
.roam-row[aria-current="true"]{background:rgba(255,192,71,.07);box-shadow:inset 2px 0 0 var(--gold)}
.roam-row[data-state="locked"]{cursor:default;opacity:.5}
.roam-row[data-state="caught"]{opacity:.7}
.roam-art{width:28px;height:28px;object-fit:contain;image-rendering:auto;flex:none}
.roam-row-main{min-width:0;flex:1 1 auto}
.roam-row-main b{display:block;font-size:12px;line-height:1.3}
.roam-row-main small{display:block;color:var(--muted);font-size:10px;white-space:nowrap;
  overflow:hidden;text-overflow:ellipsis}
.roam-row-side{display:flex;flex-direction:column;align-items:flex-end;gap:1px;flex:none}
.roam-row-state{font-size:10px;color:var(--muted);white-space:nowrap}
.roam-row[data-state="here"] .roam-row-state{color:#8fdbac}
.roam-row[data-state="expired"] .roam-row-state{color:#ecd6a2}
.roam-row[data-state="caught"] .roam-row-state{color:#8fdbac}
.roam-remain{color:var(--dim);font-size:10px;font-variant-numeric:tabular-nums}
.roam-log{list-style:none;margin:0;padding:6px 9px 7px;max-height:132px;overflow-y:auto;
  background:#15171d;color:#b9bfcc;font-size:10.5px;font-variant-numeric:tabular-nums}
.roam-log li{padding:2px 0}
.roam-log time{color:var(--dim);margin-right:6px}
.roam-log li[data-level="error"]{color:#f0a9a1}
.roam-log li[data-level="caught"]{color:#9ee0b5}
.roam-note{margin:10px 0 0;color:var(--dim);font-size:10px;line-height:1.5}

.launch.roam-running::after{content:"";position:absolute;top:7px;right:8px;width:7px;height:7px;
  border-radius:50%;background:#ffc247;box-shadow:0 0 6px rgba(255,194,71,.9)}

.roam-toast,.dex-toast{position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:2147483647;
  max-width:min(430px,calc(100vw - 36px));padding:10px 16px;border-radius:10px;
  background:rgba(16,18,24,.97);border:1px solid rgba(143,219,172,.55);color:#d9f5e2;
  font:600 13px/1.4 -apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;
  box-shadow:0 12px 34px rgba(0,0,0,.55);text-align:center;pointer-events:none}
.roam-toast[hidden],.dex-toast[hidden]{display:none}

.hunt-view{min-height:0;overflow-y:auto;overscroll-behavior:contain;color-scheme:dark;padding:14px}
.recommend-slot{min-height:0;flex:1 1 auto;overflow-y:auto;overscroll-behavior:contain;color-scheme:dark;padding:0 12px 10px;scroll-padding-top:68px;container-type:inline-size}
.rec-toast{position:absolute;left:10px;right:10px;bottom:10px;z-index:4;display:flex;align-items:center;gap:8px;
  padding:9px 10px;border:1px solid rgba(159,179,217,.55);border-radius:9px;background:rgba(16,18,24,.97);
  color:#dbe6ff;font-size:11px;line-height:1.4;box-shadow:0 12px 34px rgba(0,0,0,.55)}
.rec-toast[data-state="done"]{border-color:rgba(143,213,166,.6);color:#c9f0d6}
.rec-toast[data-state="error"]{border-color:rgba(255,155,143,.6);color:#ffd1ca}
.rec-toast span{flex:1;min-width:0}
.rec-toast button{flex:none;width:20px;height:20px;padding:0;border:0;border-radius:50%;background:#2a3140;color:#cfd2db;font:12px/1 system-ui;cursor:pointer}
.hunt{display:flex;flex-direction:column;gap:10px;color:var(--text)}
.hunt-empty{margin:0;color:var(--muted);font-size:12px}
.hunt-chapter{display:flex;align-items:baseline;gap:8px;font-size:12px;color:var(--muted)}
.hunt-chapter b{color:var(--text);font-size:13px}
.hunt-chapter-eta{margin:-4px 0 0;color:var(--muted);font-size:10.5px}
.hunt-current{margin:0;padding:8px 10px;border:1px solid rgba(255,194,71,.45);border-radius:8px;
  background:rgba(255,194,71,.08);color:#f5d98f;font-size:12px}
.hunt-next{display:flex;align-items:baseline;gap:8px;padding:12px;border:1px solid var(--line);
  border-radius:10px;background:#15171d}
.hunt-next span{font-size:11px;color:var(--muted)}
.hunt-next b{font-size:20px;color:#f0dfb6;font-variant-numeric:tabular-nums}
.hunt-node{margin:0;font-size:12px;color:#c8ccd8}
.hunt-rate{margin:0;display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:11px;color:var(--muted)}
.hunt-rate b{color:var(--text);font-size:12px;font-variant-numeric:tabular-nums}
.hunt-rate em{font-style:normal;color:#9fb2d8}
.hunt-rate-opt{display:inline-flex;align-items:baseline;gap:5px;padding:2px 7px;border:1px solid var(--line);
  border-radius:999px;background:#1a1e27}
.hunt-rate-opt em{font-style:normal;color:var(--muted);font-size:10px}
.hunt-rate-opt b{font-size:11.5px;color:var(--text);font-variant-numeric:tabular-nums}
.hunt-rate-opt i{font-style:normal;font-size:9px;color:#7fdca7;border:1px solid rgba(127,220,167,.3);
  background:rgba(127,220,167,.1);border-radius:999px;padding:0 4px}
.hunt-rate-opt[data-active="true"]{border-color:rgba(255,194,71,.4);background:rgba(255,194,71,.07)}
.hunt-rate-opt[data-active="true"] b{color:#f0dfb6}
.hunt-rate-opt[data-active="true"] i{color:#f3d79a;border-color:rgba(243,215,154,.35);
  background:rgba(243,215,154,.1)}
.hunt-source{margin:0;font-size:10.5px;color:var(--dim)}
.hunt-note{margin:0;padding-top:2px;font-size:10px;color:var(--dim);line-height:1.5}

.hunt-target-bar{position:relative;display:flex;align-items:center;gap:7px;margin:0 0 10px}
.hunt-target-bar>label{flex:none;color:var(--muted);font-size:11px}
.hunt-target-query{flex:1 1 auto;min-width:0;padding:6px 8px;color:var(--text);background:#1a1e27;
  border:1px solid var(--line);border-radius:7px;color-scheme:dark;font:inherit;font-size:12px}
.hunt-target-query:focus-visible{outline:2px solid var(--gold);outline-offset:1px}
.hunt-target-clear{flex:none;border:1px solid rgba(255,192,74,.34);background:rgba(255,192,74,.08);
  color:#f3d79a;border-radius:7px;padding:5px 9px;font:inherit;font-size:11px;cursor:pointer;white-space:nowrap}
.hunt-target-clear:hover{background:rgba(255,192,74,.14)}
.hunt-target-results{position:absolute;z-index:2;left:0;right:0;top:100%;margin-top:4px;padding:4px;
  max-height:232px;overflow-y:auto;border:1px solid #333a49;border-radius:8px;background:#1b1f28;
  box-shadow:0 12px 28px rgba(0,0,0,.5)}
.hunt-target-result{display:flex;align-items:baseline;gap:8px;width:100%;padding:6px 8px;border:0;
  border-radius:6px;background:none;color:var(--text);font:inherit;font-size:12px;text-align:left;cursor:pointer}
.hunt-target-result:hover,.hunt-target-result:focus-visible{background:#232936;outline:none}
.hunt-target-result em{margin-left:auto;color:var(--dim);font-style:normal;font-size:10.5px;
  font-variant-numeric:tabular-nums}

.hunt-target-card{display:flex;flex-direction:column;gap:4px;padding:12px;border:1px solid var(--line);
  border-radius:10px;background:#15171d}
.hunt-target-head{display:flex;align-items:baseline;gap:8px}
.hunt-target-head span{font-size:11px;color:var(--muted)}
.hunt-target-head b{font-size:15px;color:#f0dfb6}
.hunt-target-head em{margin-left:auto;color:var(--dim);font-style:normal;font-size:10.5px;
  font-variant-numeric:tabular-nums}
.hunt-target-shiny{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px;margin:0}
.hunt-target-shiny span{font-size:10.5px;color:var(--muted)}
.hunt-target-shiny b{font-size:20px;color:#f0dfb6;font-variant-numeric:tabular-nums}
.hunt-target-shiny em{font-style:normal;color:#9fb2d8;font-size:10.5px}
.hunt-target-where{margin:0;color:#c8ccd8;font-size:11.5px}
.hunt-target-prob{margin:0;color:#ecd6a2;font-size:10.5px}
.hunt-target-stages{display:flex;flex-wrap:wrap;gap:4px;margin:0}
.hunt-stage{padding:1px 6px;border:1px solid var(--line);border-radius:999px;background:#1a1e27;
  color:var(--muted);font-size:9.5px;white-space:nowrap}
.hunt-target-empty{margin:0;color:var(--dim);font-size:11px}

.hunt-next-any{display:flex;flex-direction:column;gap:5px;padding:9px 12px;
  border:1px solid var(--line);border-radius:10px;background:#15171d}
.hunt-next-head{font-size:11px;color:var(--muted)}
.hunt-next-opt{display:flex;flex-wrap:wrap;align-items:baseline;gap:6px;padding:3px 7px;
  border:1px solid transparent;border-radius:8px;font-size:10.5px;color:var(--muted)}
.hunt-next-opt[data-active="true"]{border-color:rgba(255,194,71,.35);background:rgba(255,194,71,.06)}
.hunt-next-opt > em:first-child{color:#c8ccd8}
.hunt-next-opt em{font-style:normal}
.hunt-next-opt b{font-size:13px;color:#f0dfb6;font-variant-numeric:tabular-nums}
.hunt-next-opt span{font-size:10.5px;color:var(--muted)}
.hunt-next-opt i{font-style:normal;font-size:9px;color:#f3d79a;border:1px solid rgba(243,215,154,.35);
  background:rgba(243,215,154,.1);border-radius:999px;padding:0 4px}
.hunt-next-opt i.hunt-next-rec{color:#7fdca7;border-color:rgba(127,220,167,.35);
  background:rgba(127,220,167,.1)}
.hunt-next-opt .hunt-next-where{color:#9fb2d8}
.hunt-next-advice{font-size:10px;color:#f3d79a;line-height:1.4;padding:0 2px}
.hunt-next-caveat{font-size:10px;color:#f3d79a;line-height:1.4;padding:0 2px}

.hunt-nodes{display:flex;flex-direction:column;gap:6px}
.hunt-nodes-head{display:flex;align-items:baseline;justify-content:space-between;font-size:10.5px;color:var(--muted)}
.hunt-nodes-head b{color:#b9bfcc;font-variant-numeric:tabular-nums}
.hunt-node-grid{display:grid;gap:5px}
.hunt-node-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px}
.hunt-node-cell{display:grid;align-content:center;justify-items:center;gap:2px;min-width:0;min-height:54px;
  padding:3px 2px 4px;border:1px solid var(--line);border-radius:7px;background:var(--hunt-node-fill,#1c202a);
  color:var(--text);font:inherit;text-align:center;cursor:pointer}
.hunt-node-cell[aria-expanded="true"]{outline:1px solid #e8eaf0;outline-offset:1px}
.hunt-node-cell:focus-visible{outline:2px solid #e8eaf0;outline-offset:1px}
.hunt-node-icon{display:grid;place-items:center;width:26px;height:26px}
.hunt-node-art{width:100%;height:100%;object-fit:contain}
svg.hunt-node-art{width:18px;height:18px;fill:none;stroke:currentColor;color:#aab0bd;
  stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round}
.hunt-node-label{min-width:0;font-size:12px;line-height:1.25;overflow-wrap:anywhere}
.hunt-node-step{font-size:11px;color:#b1b8c9;font-variant-numeric:tabular-nums}
.hunt-node-main{font-weight:600}
.hunt-node-est{font-style:normal;font-size:10px;color:#f3d79a;margin-left:2px}
.hunt-node-cell[data-estimated="true"] .hunt-node-main{color:#c8ccd8}
.hunt-node-detail{grid-column:1/-1;display:grid;gap:2px;padding:7px 8px;border:1px solid var(--line);
  border-radius:7px;background:#1c202a;font-size:11px;color:#b1b8c9;overflow-wrap:anywhere}
.hunt-node-detail b{color:var(--text)}
.hunt-node-legend{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:11px;color:#b1b8c9}
.hunt-node-legend span{display:inline-flex;align-items:center;gap:4px}
.hunt-node-legend i{display:inline-block;width:11px;height:11px;border:1px solid var(--line);border-radius:2px;
  background:var(--hunt-node-fill,#1c202a)}
.hunt-nodes [data-status="unseen"]{--hunt-node-fill:#223453}
.hunt-nodes [data-status="seen"]{--hunt-node-fill:#483123}
.hunt-nodes [data-status="caught"]{--hunt-node-fill:#223b32}
.hunt-nodes [data-shiny="true"]{border-color:#f1c771;box-shadow:inset 0 0 0 1px #f1c771}
.hunt-node-cell[data-past="true"]{background:color-mix(in srgb,var(--hunt-node-fill,#1c202a) 65%,#0e1016)}
.hunt-node-cell[data-current="true"]:not(:focus-visible,[aria-expanded="true"]){outline:1px solid #aab0bd;outline-offset:1px}
.hunt-node-cell[data-next="true"]:not(:focus-visible,[aria-expanded="true"]){outline:1px dashed #aab0bd;outline-offset:1px}
.hunt-pace,.hunt-conditions{margin:0;color:var(--muted);font-size:10.5px}
.hunt-caveat{margin:0;color:var(--dim);font-size:10px;line-height:1.5}
.quest-view{min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:0 10px 8px;color-scheme:dark;color:var(--text)}
.quest-filters{position:sticky;top:0;z-index:1;display:flex;flex-wrap:wrap;gap:4px;padding:8px 0;background:var(--panel)}
.quest-chip{border:1px solid var(--line);background:#1a1e27;color:var(--muted);border-radius:6px;
  padding:3px 5px;font:inherit;font-size:11px;cursor:pointer;white-space:nowrap}
.quest-chip:hover{border-color:#454051;color:var(--text)}
.quest-chip[aria-pressed="true"]{border-color:rgba(255,192,74,.4);background:rgba(255,192,74,.1);color:#f3d79a}
.quest-chip:focus-visible,.quest-jump:focus-visible,.quest-more:focus-visible,
.quest-missing-link:focus-visible{outline:2px solid var(--gold);outline-offset:1px}
.quest-card{display:grid;grid-template-columns:25px minmax(0,1fr) auto;align-items:center;
  gap:2px 5px;padding:6px 0;border-top:1px solid var(--line)}
.quest-card:hover{background:#1b1f28}
.quest-card[data-status="done"]{opacity:.62}
.quest-art{width:25px;height:25px;object-fit:contain}
.quest-card-main{min-width:0}
.quest-card-head{display:flex;align-items:center;flex-wrap:wrap;gap:1px 5px;min-width:0}
.quest-no{color:var(--dim);font-size:10px;font-variant-numeric:tabular-nums;white-space:nowrap}
.quest-name{font-size:12px;font-weight:650;overflow-wrap:anywhere}
.quest-pill{font-size:10px;font-weight:600;padding:1px 4px;border-radius:5px;white-space:nowrap}
.quest-pill[data-status="ready"]{color:#9de9bc;background:rgba(127,220,167,.1);border:1px solid rgba(127,220,167,.3)}
.quest-pill[data-status="conditional"]{color:#f3d79a;background:rgba(255,192,74,.09);border:1px solid rgba(255,192,74,.28)}
.quest-pill[data-status="blocked"]{color:#e3a6a1;background:rgba(255,100,100,.08);border:1px solid rgba(255,100,100,.24)}
.quest-pill[data-status="done"]{color:#9aa0b0;background:#1d212a;border:1px solid var(--line)}
.quest-reason{color:var(--muted);font-size:11px;margin-top:2px}
.quest-progress{display:flex;align-items:center;flex-wrap:wrap;gap:2px 5px;margin-top:3px;min-width:0}
.quest-progress-label{flex:none;color:#cfd2db;font-size:10.5px}
progress.quest-bar{flex:1 1 20px;width:20px;min-width:0;height:4px;appearance:none;border:0;
  border-radius:999px;background:var(--line)}
progress.quest-bar::-webkit-progress-bar{background:var(--line);border-radius:999px}
progress.quest-bar::-webkit-progress-value{background:var(--gold);border-radius:999px}
.quest-progress-count{flex:none;color:var(--muted);font-size:10px;font-variant-numeric:tabular-nums}
.quest-chips{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px;min-width:0}
.quest-chip-tag{font-size:9.5px;padding:1px 6px;border-radius:999px;border:1px solid var(--line);
  color:var(--muted);background:#191c23;white-space:nowrap}
.quest-chip-tag[data-state="active"]{color:var(--green);border-color:rgba(127,220,167,.28);background:rgba(127,220,167,.07)}
.quest-chip-tag[data-state="waiting"]{color:#f3d79a;border-color:rgba(255,192,74,.28);background:rgba(255,192,74,.06)}
.quest-chip-tag[data-state="unknown"]{color:#7f8492;border-color:#2b303b;background:#181b22}
.quest-chip-tag[data-state="met"]{color:#aeb6c6;border-color:#2b303b;background:#191c23}
.quest-next{color:#c8ccd8;font-size:10.5px;line-height:1.45;margin-top:4px}
.quest-detail{color:var(--dim);font-size:10px;line-height:1.45;margin-top:3px}
.quest-missing{color:var(--muted);font-size:10.5px;margin-top:4px;line-height:1.6}
.quest-missing-link{border:0;background:none;padding:0;color:#9fb2d8;font:inherit;cursor:pointer;
  text-decoration:underline;text-underline-offset:2px}
.quest-missing-link:hover{color:var(--text)}
.quest-jump{grid-column:3;grid-row:1;align-self:start;border:1px solid rgba(255,192,74,.34);
  border-radius:7px;background:rgba(255,192,74,.06);color:#f3d79a;font:inherit;font-size:10.5px;
  font-weight:600;padding:3px 8px;cursor:pointer;white-space:nowrap}
.quest-jump:hover:not(:disabled){background:rgba(255,192,74,.14)}
.quest-jump:disabled{cursor:default;opacity:.4}
.quest-row-actions{display:flex;align-items:center;gap:3px}
.quest-more{border:0;background:none;color:#ecd6a2;font:inherit;font-size:11px;padding:3px;cursor:pointer;white-space:nowrap}
.quest-more:hover{color:var(--text)}
.quest-extra{grid-column:2/-1;min-width:0}
.quest-locations{grid-column:1 / -1;list-style:none;margin:6px 0 0;padding:5px 0 0;border-top:1px solid var(--line)}
.quest-locations[hidden]{display:none}
.quest-location{display:flex;flex-wrap:wrap;align-items:baseline;gap:5px;padding:5px 0}
.quest-location+.quest-location{border-top:1px solid #1e222b}
.quest-location-place{color:#cfd2db;font-size:11px;font-weight:600}
.quest-location-meta{color:var(--dim);font-size:10px}
.quest-location .quest-jump{grid-column:auto;grid-row:auto;margin-left:auto}
.quest-entries{grid-column:1 / -1;list-style:none;margin:6px 0 0;padding:5px 0 0;border-top:1px solid var(--line)}
.quest-entries[hidden]{display:none}
.quest-entry{padding:5px 0}
.quest-entry+.quest-entry{border-top:1px solid #1e222b}
.quest-entry[data-status="done"]{opacity:.6}
.quest-entry-head{display:flex;align-items:center;gap:6px;min-width:0}
.quest-entry-head b{font-size:11.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.quest-entry-head .quest-pill{margin-left:auto}
.quest-entry .quest-locations{grid-column:auto;margin:4px 0 0;padding:0;border:0}
.quest-empty{margin:12px 0;color:var(--muted);font-size:12px}
.quest-empty[hidden]{display:none}
.recommend-view,.team-view{display:flex;flex-direction:column;gap:8px;min-height:120px;min-width:0}
.team-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;min-width:0}
.team-head>:first-child{min-width:0;flex:1}
.team-feedback{display:flex;align-items:center;flex-wrap:wrap;gap:3px 10px;min-width:0}
.team-feedback:has(.team-status:empty:only-child){display:none}
.team-head>.team-feedback{align-self:center}
.team-status{display:flex;align-items:center;flex-wrap:wrap;gap:5px 8px;color:var(--muted);font-size:11px;overflow-wrap:anywhere}
.team-status:empty{display:none}
.team-status[data-tone="error"],.team-status .rec-state{color:#ffb5aa}
.team-status .rec-state{padding:2px 0;text-align:left}
.team-status[data-team-timing]{font-size:10.5px;color:var(--dim)}
.team-status-text{min-width:0}
.team-status button,.team-job button{min-height:26px;padding:3px 8px;border:1px solid #384050;border-radius:6px;background:#1e2430;color:#e8ecf4;font:inherit;font-size:11px;cursor:pointer}
.team-jobs{display:flex;flex-direction:column;gap:4px;padding:6px;border:1px solid #343a49;border-radius:7px;background:#141821}
.team-jobs[hidden]{display:none}
.team-jobs>b{color:#f5ddb0;font-size:10px;font-weight:600}
.team-job{display:flex;align-items:center;flex-wrap:wrap;gap:4px 7px;color:#cfd5e2;font-size:10px}
.team-job>span{flex:1 1 120px;min-width:0;overflow-wrap:anywhere}
.team-job em{color:#f5ddb0;font-style:normal;font-variant-numeric:tabular-nums}
.team-actions{display:flex;align-items:center;flex-wrap:wrap;gap:4px;margin-left:auto}
.team-recommend-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:4px;margin-left:auto;max-width:100%}
.team-view .team-secondary{min-height:26px;max-width:100%;padding:3px 7px;border:1px solid #384050;border-radius:6px;background:#1c212b;color:#e8ecf4;font:inherit;font-size:11px;cursor:pointer}
.team-head .team-secondary{min-height:32px;white-space:nowrap}
.team-view .team-secondary:hover:not(:disabled){background:#2a3240}
.team-view :is(.team-secondary,.rec-fill,.rec-current-refresh):disabled{opacity:.55;cursor:default}
.team-view :is(.team-secondary,.training-filter input):focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.team-preview-note{margin:3px 0;color:#b4c7ea;font-size:10.5px;line-height:1.35;font-variant-numeric:tabular-nums}
.training-tools{display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:3px 8px;margin-top:4px}
.training-tools .training-filter{flex:1 1 120px}
.training-tools>.team-secondary{margin-left:auto}
.training-filter{margin:0}
.training-filter fieldset{min-width:0;margin:0;padding:4px 6px;border:1px solid var(--line);border-radius:6px}
.training-filter legend{position:absolute;clip-path:inset(50%)}
.training-filter fieldset>div{display:flex;flex-wrap:wrap;gap:0 10px}
.training-filter label{display:inline-flex;align-items:center;gap:4px;min-height:24px;cursor:pointer;white-space:nowrap}
.training-filter input{margin:0;accent-color:var(--gold)}
.training-filter fieldset:disabled label{opacity:.55;cursor:default}
.training-results{display:grid;gap:6px;min-width:0;margin:4px 0;padding:7px;border:1px solid var(--line);border-radius:7px;background:#171c26;color:#e5eaf3;font-size:11px}
.training-group{min-width:0}
.training-group h4{margin:0 0 3px;color:#e5eaf3;font-size:11px;font-weight:650}
.training-group ul{list-style:none;margin:0;padding:0}
.training-group li{padding:4px 0;border-top:1px solid #303849}
.training-row-head,.training-score{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:1px 7px;overflow-wrap:anywhere}
.training-row-head small,.training-score,.training-note,.training-status,.training-filter p{color:#b1b8c9;font-size:10.5px;line-height:1.45}
.training-score,.training-row-head small{font-variant-numeric:tabular-nums}
.training-score b{font-weight:600}
.training-score .training-positive{color:#f5d58f}
.training-status,.training-note,.training-filter p{margin:0;overflow-wrap:anywhere}
.training-status[data-tone="running"]{color:#f5d58f}
.training-status:is([data-tone="error"],[data-tone="stale"]){color:#ffb5aa}
.team-disclosure{min-width:0;margin-bottom:5px;color:#b1b8c9;font-size:11px}
.team-disclosure>summary,.team-settings>summary{padding:5px 0;cursor:pointer;color:var(--muted);font-size:11.5px}
.team-disclosure>summary:hover,.team-settings>summary:hover{color:var(--text)}
.rec-tabs{position:sticky;top:0;z-index:2;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));
  gap:3px;padding:8px 0;background:var(--panel);border-bottom:1px solid var(--line)}
.rec-tab{min-width:0;min-height:32px;padding:4px 1px;border:1px solid transparent;border-radius:7px;
  background:transparent;color:var(--muted);font:inherit;font-size:12px;cursor:pointer}
.rec-tab:hover{background:#202530;color:var(--text)}
.rec-tab[aria-pressed="true"]{border-color:#70582c;color:#ffda89;background:#30281a;font-weight:600}
.rec-tab .team-activity:not([hidden]){display:block;margin:1px 0 0;font-size:10px}
.rec-tab[aria-pressed="true"] .team-activity{display:none}
.panel[data-short="true"] .rec-tabs{position:static}
.panel[data-short="true"] .recommend-slot{scroll-padding-top:0}
@media (max-height:360px){.rec-tabs{position:static}.recommend-slot{scroll-padding-top:0}}
.target-tools{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 6px}
.target-tools :is(input,select){min-width:0;min-height:30px;padding:4px 6px;border:1px solid #353c49;border-radius:6px;background:#141821;color:var(--text);font:inherit;font-size:11.5px}
.target-tools input::placeholder{color:var(--dim)}
.target-tools select{cursor:pointer}
.target-tools>div{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;color:var(--muted);font-size:11px}
.target-tools button{border:0;background:none;color:var(--gold);font:inherit;cursor:pointer;padding:4px}
.ranked-controls{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 6px}
.ranked-controls select{width:100%;min-width:0;min-height:32px;padding:3px 5px;border:1px solid #353c49;
  background:#1c212b;color:var(--text);font:inherit;font-size:12px;border-radius:6px;cursor:pointer}
.ranked-controls .team-settings{grid-column:1/-1}
.team-settings>div{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,100px),1fr));gap:6px}
@container (max-width:355px){
  .rec-tabs{grid-template-columns:repeat(3,minmax(0,1fr))}
  .ranked-controls{grid-template-columns:minmax(0,1fr)}
  .team-head:has(>.team-recommend-actions){flex-wrap:wrap}
  .team-head:has(>.team-recommend-actions)>:first-child:not(.team-recommend-actions){flex-basis:100%}
  .team-body :is(button,select,summary),.team-head :is(button,select,summary){scroll-margin-top:42px}
}
.tower-filter fieldset{min-width:0;margin:0;padding:0;border:0;font-size:11px}
.tower-filter legend{position:absolute;clip-path:inset(50%)}
.tower-filter-options{display:flex;flex-wrap:wrap;gap:0 9px}
.tower-filter-options label{display:inline-flex;align-items:center;gap:4px;min-height:24px;cursor:pointer;white-space:nowrap}
.tower-filter-options input{margin:0;color-scheme:dark;accent-color:var(--gold)}
.tower-filter fieldset:disabled label{opacity:.55;cursor:default}
.tower-filter input:focus-visible,.tower-filter button:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.tower-filter p{margin:0;color:#a6b1c5;font-size:10px;line-height:1.5}
.tower-filter .tower-filter-message{flex-basis:100%;color:#f5ddb0}
.tower-box{display:grid;gap:9px;margin-top:6px;font-size:11px;font-variant-numeric:tabular-nums;min-width:0}
.tower-meta,.tower-list h4{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:4px;margin:0;font-size:11px}
.tower-meta span,.tower-box small,.tower-box p{font-size:10px;font-weight:400;color:#a6b1c5;margin:0;line-height:1.5}
.tower-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:4px}
.tower-stats>div,.tower-list{padding:7px;background:#191e28;border:1px solid #2d3545;border-radius:7px}
.tower-stats>div{text-align:center;padding:6px 1px}
.tower-stats strong{display:block;font-size:17px}
.tower-stats>div:first-child{background:#2a2418;border-color:#775d31;color:var(--gold)}
.tower-chart{display:flex;align-items:end;gap:2px;justify-content:center;padding-top:2px}
.tower-chart span{display:grid;flex:1;max-width:50px;min-width:0;gap:2px;text-align:center;font-size:10px}
.tower-chart small{font-size:9px}
.tower-chart i{background:#7e9ccb;border-radius:2px 2px 0 0}
.tower-chart span:last-child i{background:var(--gold)}
.tower-ranks{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,196px),1fr));gap:7px}
.tower-list h4{padding-bottom:5px;color:#f5ddb0}
.tower-row{display:grid;width:100%;grid-template-columns:10px 27px 1fr auto;gap:4px;align-items:center;padding:5px 0;border-top:1px solid #303849}
.tower-row img{width:27px;height:27px;object-fit:contain;image-rendering:pixelated}
.tower-row small{display:block;text-wrap:balance}
.tower-row>span{overflow-wrap:anywhere}
.tower-row>span:last-child{text-align:right}
.tower-row [data-gain=up] b{color:var(--green)}
.tower-row [data-gain=down] b{color:#ff9494}
.under-view{display:grid;gap:7px;font-size:12px}
.under-remaining,.under-predict{display:grid;gap:6px;min-width:0}
.under-predict{padding:5px 0 2px}
.under-predict-controls{display:flex;align-items:center;flex-wrap:wrap;gap:5px 8px;min-width:0}
.under-available{align-self:center;font-size:12px}
.under-goals{display:flex;gap:10px}
.under-goals button{padding:4px 1px;border:0;border-bottom:2px solid transparent;background:none;color:#b1b8c9;font:inherit;cursor:pointer}
.under-goals button[aria-pressed="true"]{border-bottom-color:#e9b85f;color:var(--text);font-weight:600}
.under-predict-controls select,.under-predict-controls button,.under-calculate,.under-fill,.legend-controls select,.legend-controls button{
  min-width:0;max-width:100%;padding:3px 7px;border:1px solid var(--line);border-radius:5px;color:var(--text);background:#181c25;font:inherit;font-size:11px}
.under-view button{cursor:pointer}
.under-predict-controls button{margin-left:auto;color:#f5ddb0;border-color:#e9b85f;background:#2a2418;cursor:pointer}
.under-predict-controls .team-recommend-actions button{margin-left:0}
.under-view button:disabled{opacity:.55;cursor:default}
.under-roster,.under-team,.under-progress-list{margin:0;padding:0;list-style:none}
.under-roster-slot{border-top:1px solid var(--line);padding:5px 0 6px}
.under-disclosure summary,.under-progress-members summary{cursor:pointer}
.under-roster-slot summary{list-style:none}
.under-roster-slot summary::-webkit-details-marker{display:none}
.under-slot-heading{display:grid;grid-template-columns:auto minmax(0,1fr) auto;align-items:baseline;gap:4px}
.under-slot-heading::before{content:"›";width:10px;text-align:center;color:#b1b8c9}
.under-disclosure[open] .under-slot-heading::before{content:"⌄"}
.under-slot-label{display:flex;align-items:baseline;flex-wrap:wrap;gap:0 6px;min-width:0}
.under-slot-label small,.under-slot-details{color:#b1b8c9;font-size:11px;overflow-wrap:anywhere}
.under-slot-metric{color:#b1b8c9;font-size:11px;white-space:nowrap;font-variant-numeric:tabular-nums}
.under-slot-metric strong{color:#e9c77f;font-size:13px}
.under-slot-details{display:grid;gap:2px;padding:3px 0 4px 14px}
.under-slot-team{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:5px;padding-left:14px}
.under-team{display:flex;align-items:center;flex-wrap:wrap;gap:2px 8px;min-width:0}
.under-team li,.under-team [data-mon-detail]{display:flex;align-items:center;gap:3px;min-width:0;max-width:100%;overflow-wrap:anywhere}
.under-team img{flex:none;width:16px;height:16px;object-fit:contain;image-rendering:pixelated}
.under-fill{min-width:44px;white-space:nowrap}
.under-plan-details,.under-single{border-top:1px solid var(--line);padding-top:5px;color:#b1b8c9;font-size:11px}
.under-single .under-predict{color:var(--text)}
.under-predict-team{display:grid;gap:2px;font-size:11px;padding-top:4px;border-top:1px solid var(--line)}
.under-predict-team>span,.under-predict-note{color:#b1b8c9}
.under-predict-note{margin:0;font-size:11px}
.under-sim-progress{display:grid;gap:4px}
.under-sim-progress progress{width:100%;height:6px;accent-color:#e9b85f}
.under-history{border-top:1px solid var(--line);padding-top:6px}
.under-history h3{margin:0;color:#b1b8c9;font-size:11px;font-weight:500}
.under-progress-squad{display:flex;flex-wrap:wrap;justify-content:space-between;gap:2px 8px;align-items:baseline;padding:4px 0}
.under-progress-squad>div:first-child{flex:1 1 112px;min-width:0;overflow-wrap:anywhere}
.under-progress-squad header{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 6px}
.under-progress-actions{display:flex;flex-wrap:wrap;align-items:baseline;gap:3px 7px;margin-left:auto;font-size:11px}
.under-progress-floor{font-variant-numeric:tabular-nums}
.under-compare-action{border:0;padding:2px 1px;background:none;color:#b1b8c9;font:inherit;text-decoration:underline;text-underline-offset:3px}
.under-progress-empty{margin:0;text-align:center}
.under-progress-empty,.under-progress-members,.under-progress-squad header span{color:#b1b8c9;font-size:11px}
.rec-order-details summary{cursor:pointer}
.rec-order-details{color:#b1b8c9;font-size:11px;margin-bottom:5px}
.rec-order-details summary{padding:3px 0}
.loop-view{display:grid;gap:12px;min-height:0;padding:12px;overflow-y:auto;overscroll-behavior:contain;
  color-scheme:dark;color:var(--text)}
.loop-section{display:grid;gap:7px;min-width:0}
.loop-current-section{padding-bottom:11px;border-bottom:1px solid var(--line)}
.loop-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.loop-head-actions{display:flex;align-items:center;gap:7px}
.loop-head h2,.loop-preview-head h3{margin:0;color:#cfd2db;font-size:12px;font-weight:600;letter-spacing:.02em}
.loop-preview-head h3{color:#b9bfcc;font-size:10.5px}
.loop-count{color:var(--muted);font-size:10.5px;font-variant-numeric:tabular-nums;white-space:nowrap}
.loop-copy{min-height:23px;padding:2px 7px;border:1px solid var(--line);border-radius:6px;
  background:#1a1e27;color:var(--muted);font:inherit;font-size:10px;cursor:pointer}
.loop-copy:hover:not(:disabled){border-color:#454051;color:var(--text)}
.loop-copy:disabled{opacity:.42;cursor:default}
.loop-copy:focus-visible{outline:2px solid var(--gold);outline-offset:1px}
.loop-list{display:grid;overflow:hidden;border:1px solid var(--line);border-radius:8px;background:#171a21}
.loop-row{display:grid;grid-template-columns:max-content minmax(0,1fr) auto;align-items:center;gap:8px;
  min-width:0;padding:7px 9px;border-top:1px solid var(--line);background:#171a21;color:var(--text);
  font:inherit;text-align:left}
.loop-row:first-child{border-top:0}
.loop-row-link{width:100%;cursor:pointer}
.loop-row-link:hover:not(:disabled){background:#1d212a}
.loop-row-link:focus-visible,.loop-input:focus-visible,.loop-apply:focus-visible{
  outline:2px solid var(--gold);outline-offset:-1px}
.loop-row-link:disabled{opacity:.55;cursor:default}
.loop-index{display:inline-flex;align-items:center;justify-content:center;min-height:23px;padding:2px 6px;
  border:1px solid rgba(255,194,71,.22);border-radius:6px;background:rgba(255,194,71,.07);
  color:#edd29a;font-size:10.5px;font-variant-numeric:tabular-nums;white-space:nowrap}
.loop-index.league{border-color:rgba(169,191,255,.22);background:rgba(169,191,255,.08);color:#a9bfff}
.loop-main{min-width:0}
.loop-main b{display:block;overflow-wrap:anywhere;color:var(--text);font-size:11.5px;font-weight:600;line-height:1.35}
.loop-main small{display:block;margin-top:1px;overflow-wrap:anywhere;color:var(--muted);
  font-size:10px;line-height:1.35}
.loop-row-end{display:flex;align-items:center;gap:4px}
.loop-tag{color:var(--dim);font-size:9.5px;white-space:nowrap}
.loop-tag.league-tag{color:#a9bfff}
.loop-chev{color:var(--dim);font-size:15px;line-height:1}
.loop-empty{padding:16px 10px;color:var(--muted);font-size:10.5px;text-align:center}
.loop-input{display:block;width:100%;min-height:118px;padding:9px 10px;border:1px solid var(--line);
  border-radius:8px;background:#0f1116;color:var(--text);
  font:12px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,"Liberation Mono",monospace;resize:vertical}
.loop-input::placeholder{color:var(--dim)}
.loop-preview-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-top:5px}
.loop-preview-list .loop-row{grid-template-columns:16px max-content minmax(0,1fr) auto}
.loop-check{display:inline-flex;align-items:center;justify-content:center;color:var(--green)}
.loop-ok{color:var(--green);font-size:9.5px;white-space:nowrap}
.loop-error{margin-top:8px;padding:7px 9px;border:1px solid rgba(255,100,100,.3);border-radius:7px;
  background:rgba(255,100,100,.06);color:#ff8d83;font-size:10.5px;line-height:1.45}
.loop-error ul{margin:0;padding-left:16px}
.loop-apply{display:inline-flex;align-items:center;justify-content:center;width:100%;margin-top:10px;
  min-height:30px;padding:5px 10px;border:1px solid #d8b45a;border-radius:7px;
  background:linear-gradient(145deg,#f2cd78,#d8a93f);color:#241b08;font:inherit;font-size:11.5px;
  font-weight:600;line-height:1.25;cursor:pointer}
.loop-apply:hover:not(:disabled){background:linear-gradient(145deg,#f7d78c,#dfb34b)}
.loop-apply:disabled{opacity:.42;cursor:default}
.rec-refresh{position:relative;min-height:32px;display:inline-flex;align-items:center;gap:5px;padding:5px 12px;border:0;border-radius:7px;background:#f4c96f;color:#291c09;font:inherit;font-weight:650;font-size:12px;white-space:nowrap;cursor:pointer}
.rec-refresh:hover:not(:disabled){background:#ffda8f}
.team-head:has(.team-feedback .team-status:empty:only-child){justify-content:flex-end}
.rec-refresh:disabled{opacity:.55;cursor:default}
.rec-stale{position:absolute;top:1px;right:1px;width:7px;height:7px;border-radius:50%;background:#a23716}
.rec-spinner{display:inline-block;width:14px;height:14px;border:2px solid #4a5161;border-top-color:#e9b85f;border-radius:50%}
.rec-state{padding:10px 6px;color:var(--muted);font-size:11px;text-align:center}
.rec-warnings{margin:0 0 5px;padding:5px 7px 5px 20px;border:1px solid #4a3a1c;border-radius:6px;background:#211c12;color:#e9c77f;font-size:10px}
.rec-section{border:1px solid var(--line);border-radius:8px;padding:7px;background:#12151c}
.rec-section-head{display:flex;align-items:baseline;gap:7px;margin-bottom:5px}
.rec-section-head span{color:var(--dim);font-size:10px}
.rec-section-head em{margin-left:auto;color:#9fb3d9;font-size:10px;font-style:normal}
.rec-subhead{display:flex;align-items:center;gap:4px;margin:5px 0 3px;color:#cfd2db;font-size:10px}
.rec-subhead em{margin-left:auto;color:var(--dim);font-size:9px;font-style:normal}
.rec-current-refresh{position:relative;min-height:26px;padding:3px 8px;border:1px solid #354057;border-radius:6px;background:#1b2230;color:#bad0f8;font:inherit;font-size:11px;cursor:pointer}
.rec-current-refresh .rec-spinner{width:11px;height:11px;border-width:1.5px}
.rec-current-refresh .rec-stale{top:-1px;right:-1px;width:6px;height:6px}
.rec-fill{margin-left:auto;min-height:26px;padding:3px 9px;border:1px solid #e9b85f;border-radius:5px;background:#2a2418;color:#f5ddb0;font:inherit;font-size:11px;cursor:pointer}
.rec-fill-confirm{display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin-top:5px;padding:6px;border:1px solid #5a4a22;border-radius:6px;background:#211c12;color:#e9c77f;font-size:10px}
.rec-fill-confirm span{flex:1 1 100%;line-height:1.35}
.rec-fill-confirm button{padding:3px 7px;border:1px solid var(--line);border-radius:5px;background:#181c25;color:#e8ecf4;font:inherit;font-size:9.5px;cursor:pointer}
.rec-fill-confirm button:first-of-type{border-color:#e9b85f;color:#f5ddb0}
.rec-prediction{margin:0 0 3px;color:#e9c77f;font-size:12px;font-weight:600}
.rec-score{margin:0 0 3px;color:#9fb3d9;font-size:12px;font-weight:600}
.rec-loot-row{display:inline-flex;align-items:center;gap:4px;margin-left:6px;color:var(--dim)}
.rec-loot{display:inline-flex;align-items:center;gap:1px}
.rec-loot img{width:14px;height:14px;object-fit:contain;image-rendering:pixelated}
.rec-loot b{font-size:9px;font-weight:600;color:#cfd2db}
.rec-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}
.rec-mon{display:grid;grid-template-columns:14px 26px minmax(0,1fr);column-gap:3px;align-items:center;min-width:0;min-height:43px;padding:4px;border-radius:6px;background:#1c212b}
.rec-order,.rec-mon img{grid-row:1/3}
.rec-order{color:#d2bc8f;text-align:center;font-size:10.5px;font-variant-numeric:tabular-nums}
.rec-mon img{width:26px;height:26px;object-fit:contain;image-rendering:pixelated}
.rec-mon-away{color:var(--dim);background:#252832}
.rec-mon-away img{filter:grayscale(1)}
.rec-mon-away .rec-order{color:var(--dim)}
.rec-name{min-width:0;overflow-wrap:anywhere;font-size:11px;line-height:1.3;font-weight:600}
.rec-lv{color:var(--dim);font-size:10px;white-space:nowrap}
.legend-view,.legend-body{display:grid;gap:6px;min-width:0}
.legend-controls,.legend-progress{display:flex;align-items:center;flex-wrap:wrap;gap:4px 7px}
.legend-controls button{cursor:pointer}
.legend-view button:disabled,.legend-controls select:disabled{opacity:.55;cursor:default}
.legend-view .rec-refresh{flex:none}
.legend-view h3{margin:0 0 4px;color:var(--dim);font-size:11px;font-weight:600}
.league-view{display:grid;gap:6px;min-width:0}
.legend-row,.league-row{display:grid;gap:5px;min-width:0;border-top:1px solid var(--line);padding:6px 0}
.rec-target-header{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px}
.rec-target-header>.legend-controls{margin-left:auto}
.rec-target-message{margin:0;color:var(--dim);font-size:11px}
.rec-section>.rec-order-details{margin:7px 0 0}
.legend-row>.rec-order-details,.league-row>.rec-order-details{margin:0}
.rec-section>.team-disclosure{margin:7px 0 0}
.legend-row>.team-disclosure,.league-row>.team-disclosure{margin:0}
.league-members{display:flex;flex-wrap:wrap;gap:4px;padding:4px 0}
.league-member{padding:2px 5px;border:1px solid var(--line);border-radius:4px;color:var(--dim);font-size:10px}
.league-champion{border-color:#806a38;color:#e9c77f}
.league-member-roster{display:flex;align-items:center;flex-wrap:wrap;gap:2px}
.league-view button:disabled,.league-view select:disabled{opacity:.55;cursor:default}
.legend-boss,.legend-gem{flex:none;object-fit:contain;image-rendering:pixelated}
.legend-boss{width:26px;height:26px}
.legend-gem{width:14px;height:14px}
.legend-boss-label{display:flex;align-items:center;flex-wrap:wrap;gap:2px 5px;font-size:11px}
.legend-boss-label>span,.legend-closed{color:var(--dim)}
.legend-closed{padding:0 3px;border:1px solid var(--line);border-radius:4px;font-size:9px}
.legend-body{padding:5px 0 2px 14px}
.legend-team .rec-subhead{flex-wrap:wrap}
.legend-team .rec-subhead span{color:#e9c77f}
.legend-team .rec-fill{margin-left:0}
.legend-progress{color:var(--dim);font-size:11px}
.legend-progress progress{width:100%;height:6px;accent-color:#e9b85f}
.legend-fill-dialog,.team-fill-dialog{position:absolute;inset:0;z-index:5;display:grid;place-items:center;padding:18px;background:rgba(4,5,8,.7)}
.legend-fill-dialog[hidden],.team-fill-dialog[hidden]{display:none}
.legend-fill-card,.team-fill-card{width:min(330px,100%);padding:14px;border:1px solid #5a4a22;border-radius:10px;
  background:#1a1711;box-shadow:0 18px 48px rgba(0,0,0,.65)}
.legend-fill-card strong,.team-fill-card strong{display:block;margin-bottom:6px;color:#f3d79a;font-size:12px;font-weight:600}
.legend-fill-card p,.team-fill-card p{margin:0;color:#cfc4aa;font-size:11px;line-height:1.55}
.legend-fill-actions,.team-fill-actions{display:flex;justify-content:flex-end;gap:7px;margin-top:13px}
.legend-fill-actions button,.team-fill-actions button{padding:4px 10px;border:1px solid var(--line);border-radius:5px;
  background:#181c25;color:#e8ecf4;font:inherit;font-size:10px;cursor:pointer}
.legend-fill-actions button[data-legend-fill-confirm]{border-color:#e9b85f;color:#f5ddb0}
.team-fill-actions button[data-team-fill-confirm]{border-color:#e9b85f;color:#f5ddb0}
.team-view :is(.legend-controls,.under-predict-controls) :is(button,select),.under-fill{min-height:26px}
@container (max-width:375px){.rec-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@container (max-width:300px){.tower-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.team-actions{width:100%;justify-content:flex-end}}
@container (max-width:230px){.rec-grid{grid-template-columns:1fr}.team-head{flex-wrap:wrap}.team-head>:first-child{flex-basis:100%}}
`;
});
