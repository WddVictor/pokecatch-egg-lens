(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchEggStyles = factory();
})(typeof self !== "undefined" ? self : this, function () {
  return `
:host{
  all:initial;
  --bg:#0a0b0f; --panel:#14161c; --line:#252a34;
  --text:#e8eaf0; --muted:#8b90a0; --dim:#5e6371;
  --red:#ff6464; --gold:#ffc247; --green:#7fdca7;
}
*{box-sizing:border-box}

.launch{position:fixed;right:18px;bottom:86px;z-index:2147483646;
  border:1px solid #d8b45a;border-radius:999px;
  background:linear-gradient(145deg,#242735,#15161d);color:#f5e4b8;
  font:600 13px/1.2 -apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;
  padding:10px 15px;cursor:pointer;box-shadow:0 8px 28px rgba(0,0,0,.45)}
.launch:hover{filter:brightness(1.12)}
.launch{touch-action:none;user-select:none;cursor:grab}
.launch[data-dragging="true"],.bar[data-dragging="true"]{cursor:grabbing}
.launch.open{display:none}

.panel{position:fixed;right:18px;bottom:86px;z-index:2147483647;
  width:min(470px,calc(100vw - 36px));max-height:min(78vh,calc(100vh - 110px));
  display:none;flex-direction:column;overflow:hidden;
  background:var(--panel);border:1px solid var(--line);border-radius:14px;
  box-shadow:0 18px 48px rgba(0,0,0,.45);color:var(--text);
  font:13px/1.5 -apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;
  -webkit-font-smoothing:antialiased}
.panel.open{display:flex}
.panel[data-screen="menu"]{width:min(268px,calc(100vw - 36px))}
.panel-resize{display:none;position:absolute;right:0;bottom:0;width:22px;height:22px;padding:0;
  border:0;background:none;cursor:nwse-resize;touch-action:none;z-index:3}
.panel-resize::after{content:"";position:absolute;right:4px;bottom:4px;width:8px;height:8px;
  border-right:2px solid var(--muted);border-bottom:2px solid var(--muted);border-radius:1px}
.panel-resize:hover::after{border-color:var(--gold)}
.panel-resize:focus-visible{outline:2px solid var(--gold);outline-offset:-3px;border-radius:4px}
.panel[data-resizable="true"] .panel-resize{display:block}
.panel[data-resizable="true"] .hunt-view{padding-bottom:30px}
.panel[data-resizable="true"] .recommend-slot{padding-bottom:30px}
.panel [hidden]{display:none}

.bar{display:flex;align-items:center;gap:8px;padding:11px 14px;border-bottom:1px solid var(--line);
  border-radius:14px 14px 0 0;flex:none;touch-action:none;user-select:none;cursor:grab}
.bar button{cursor:pointer;touch-action:auto;user-select:auto}
.brand{font-weight:700;font-size:14px;color:#f0dfb6;letter-spacing:.02em}
.version{font-size:9.5px;color:var(--dim);font-variant-numeric:tabular-nums;white-space:nowrap}
.grow{flex:1}
.push{flex:1}
.stock{font-size:10.5px;color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.ghost{border:0;background:none;color:var(--dim);font-size:14px;cursor:pointer;padding:2px 4px}
.ghost:hover{color:var(--text)}
.ghost[data-act="back"]{font-size:21px;line-height:1;padding:1px 6px 3px}

.assistant-menu{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));align-content:start;
  gap:7px;padding:10px;min-height:0;overflow-y:auto;overscroll-behavior:contain;color-scheme:dark}
.assistant-choice{position:relative;display:flex;flex-direction:column;align-items:center;
  justify-content:center;gap:4px;aspect-ratio:1;min-width:0;min-height:44px;
  padding:8px 2px 4px;border:1px solid var(--line);border-radius:8px;
  background:#1a1e27;color:var(--text);font:inherit;font-size:12px;line-height:1.2;text-align:center;cursor:pointer}
.assistant-choice:hover{background:#212632;border-color:#454051}
.assistant-choice:focus-visible,.ghost:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.assistant-icon{width:20px;height:20px;flex:none;color:#ecd6a2;fill:none;stroke:currentColor;
  stroke-width:1.65;stroke-linecap:round;stroke-linejoin:round}
.assistant-choice :is(.dex-badge,.quest-badge,.roam-badge){position:absolute;top:3px;right:3px;
  min-width:13px;padding:0 3px;border-radius:999px;background:#383020;color:#efdaac;
  font-size:10px;line-height:1.3;font-variant-numeric:tabular-nums;white-space:nowrap}

.assistant-menu .bg-status{grid-column:1/-1;margin:0;color:#ff9b8c;font-size:11px;overflow-wrap:anywhere}
.assistant-switch[aria-busy="true"]{opacity:.75;cursor:progress}
.switch-track{position:relative;flex:none;width:28px;height:16px;margin-block:2px;border-radius:999px;
  background:#2a2f3a;border:1px solid #424958}
.assistant-switch[aria-checked="true"] .switch-track{background:#2f9e5f;border-color:#3c7d57}
.assistant-switch[data-state="error"] .switch-track{border-color:#b75c50}
.switch-knob{position:absolute;left:2px;top:2px;width:10px;height:10px;border-radius:50%;background:#a3a9b8}
.assistant-switch[aria-checked="true"] .switch-knob{left:auto;right:2px;background:#eafff2}

.egg-view{display:contents}
.dex-view{min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:0 14px 2px;color-scheme:dark}
.dex-filters{position:sticky;top:0;z-index:1;display:grid;grid-template-columns:auto minmax(0,1fr);
  gap:8px;padding:12px 0 10px;background:var(--panel)}
.dex-view:has(.dex-filters[hidden]){padding-top:2px}
.dex-filters input,.dex-filters select{min-width:0;padding:6px 8px;color:var(--text);background:#1a1e27;
  border:1px solid var(--line);border-radius:7px;color-scheme:dark;font:inherit;font-size:12px}
.dex-filters input:focus-visible,.dex-filters select:focus-visible,.dex-chip:focus-visible,
.dex-more:focus-visible,.dex-jump:focus-visible{outline:2px solid var(--gold);outline-offset:1px}
.dex-summary{padding:11px 12px;background:#1d1e21;border:1px solid #453a28;border-radius:10px}
.dex-summary-top{display:flex;align-items:baseline;justify-content:space-between;gap:8px}
.dex-region{color:#f4e1b5;font-size:13px;font-weight:600}
.dex-progress-num{color:var(--muted);font-size:11px;font-variant-numeric:tabular-nums}
.dex-progress-num b{color:#f4e1b5;font-size:16px}
progress.dex-progress{display:block;width:100%;height:4px;margin:8px 0 6px;appearance:none;
  -webkit-appearance:none;border:0;border-radius:999px;background:var(--line);overflow:hidden}
progress.dex-progress::-webkit-progress-bar{background:var(--line);border-radius:999px}
progress.dex-progress::-webkit-progress-value{background:var(--gold);border-radius:999px}
.dex-now{color:var(--dim);font-size:10.5px}
.dex-status{display:flex;flex-wrap:wrap;gap:5px;margin-top:9px}
.dex-modes{display:flex;gap:0;margin-top:8px;border:1px solid var(--line);border-radius:7px;overflow:hidden;width:fit-content}
.dex-mode{border:0;background:#1a1e27;color:var(--muted);font:inherit;font-size:10.5px;padding:4px 10px;cursor:pointer}
.dex-mode+.dex-mode{border-left:1px solid var(--line)}
.dex-mode[aria-pressed="true"]{background:rgba(255,192,74,.12);color:#f3d79a;font-weight:600}
.dex-chip{border:1px solid var(--line);background:#1a1e27;color:var(--muted);border-radius:999px;
  padding:3px 9px;font:inherit;font-size:10.5px;cursor:pointer;white-space:nowrap}
.dex-chip:hover{border-color:#454051;color:var(--text)}
.dex-chip[aria-pressed="true"]{border-color:rgba(255,192,74,.4);background:rgba(255,192,74,.1);
  color:#f3d79a;font-weight:600}
.dex-group{margin:14px 0}
.dex-group-title{margin:0 0 6px;color:#b9bfcc;font-size:11px;font-weight:600;letter-spacing:.02em}
.dex-group-title span{color:var(--dim);font-weight:500}
.dex-action{position:relative;display:grid;grid-template-columns:40px minmax(0,1fr);
  gap:2px 9px;align-items:start;padding:9px 10px;border:1px solid var(--line);
  border-radius:10px;background:#171a21}
.dex-action+.dex-action{margin-top:6px}
.dex-action:hover{background:#1b1f28;border-color:#333a49}
.dex-action .dex-art{grid-row:1}
.dex-action-main{min-width:0}
.dex-action-head{display:flex;align-items:center;gap:6px;min-width:0}
.dex-next{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 6px;min-width:0;margin-top:3px;
  color:#cfd2db;font-size:11px}
.dex-next-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dex-next .dex-jump{margin-left:auto;flex:none}
.dex-next-extra{flex-basis:100%;display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 6px;
  margin-top:1px;color:var(--muted);font-size:10px}
.dex-next-detail{color:var(--muted);line-height:1.45;overflow-wrap:anywhere}
.dex-next.dex-muted{color:var(--muted)}
.dex-path{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 4px;margin-top:3px;
  color:var(--muted);font-size:10px;line-height:1.5;min-width:0}
.dex-path-step[data-status="ready"]{color:#9de9bc}
.dex-path-step[data-status="conditional"],.dex-path-step[data-status="blocked"]{color:#f3d79a}
.dex-path-step[data-status="used"]{color:var(--dim);text-decoration:line-through}
.dex-path-more{color:var(--dim)}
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
.dex-way-path .dex-path{display:inline;margin-top:0}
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
.dex-route-art{grid-row:1 / span 2;width:24px;height:24px;object-fit:contain;image-rendering:auto}
.dex-route-row .dex-no{grid-column:2}
.dex-route-name{grid-column:3;font-size:11.5px;font-weight:600;color:#cfd2db;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dex-route-row .dex-pill{grid-column:4;margin:0}
.dex-route-detail{grid-column:2 / -1;color:var(--muted);font-size:10px;line-height:1.4;overflow-wrap:anywhere}
.dex-empty{margin:14px 0;color:var(--muted)}

.action{flex:none}
.laid-slot,.legend-slot,.foot-slot{flex:none}
.banner{margin:10px 14px 0;padding:8px 11px;border-radius:9px;font-size:11.5px;color:#ecd6a2;
  background:rgba(255,194,71,.07);border:1px solid rgba(255,194,71,.22);font-variant-numeric:tabular-nums}
.banner span{color:var(--muted)}

.view{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain}

.grid{display:grid;grid-template-columns:repeat(6,1fr);gap:16px 2px;padding:16px 14px 8px}
.cell{position:relative;display:flex;flex-direction:column;align-items:center;gap:2px}
.eggwrap{position:relative;width:48px;height:48px;display:grid;place-items:center;
  --egg-art:url("__EGG_LENS_EGG__");
  --egg-mask:var(--egg-art),var(--egg-art),var(--egg-art),var(--egg-art),
    var(--egg-art),var(--egg-art),var(--egg-art),var(--egg-art)}
.egg{width:48px;height:48px;image-rendering:pixelated;position:relative;z-index:2;
  filter:drop-shadow(0 2px 0 rgba(0,0,0,.45))}
/* 像素外光用蛋轮廓掩码叠层，不叠多层 drop-shadow：后者会让 Chrome GPU 进程被看门狗重启。 */
.g-red .eggwrap::before,.eggwrap.g-red::before,
.g-gold .eggwrap::before,.eggwrap.g-gold::before,
.g-red .eggwrap::after,.eggwrap.g-red::after,
.g-gold .eggwrap::after,.eggwrap.g-gold::after{
  content:"";position:absolute;left:0;top:0;width:48px;height:48px;pointer-events:none;
  -webkit-mask-image:var(--egg-mask);mask-image:var(--egg-mask);
  -webkit-mask-repeat:no-repeat;mask-repeat:no-repeat;
  -webkit-mask-size:48px 48px;mask-size:48px 48px;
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
.berry{position:absolute;top:-7px;right:-8px;z-index:4;width:17px;height:17px;
  filter:drop-shadow(0 1px 0 rgba(0,0,0,.55))}
.mon{height:28px;width:auto;image-rendering:auto;opacity:.95;margin-top:-5px;position:relative;z-index:3}
.when{font-size:9.5px;color:#6f7482;white-space:nowrap;margin-top:1px;letter-spacing:.01em}

.chk{position:absolute;z-index:5;width:11px;height:11px;border-radius:50%;
  background:#2f9e5f;color:#eafff2;font-size:7px;line-height:10px;text-align:center;
  font-style:normal;font-weight:800;border:1px solid #0e2c1a;box-shadow:0 1px 0 rgba(0,0,0,.45)}
.eggwrap .chk{top:3px;right:-9px}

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

.laid{display:flex;align-items:center;gap:8px 10px;flex-wrap:wrap;padding:10px 14px 0}
.laid-title{font-size:10.5px;color:var(--muted);white-space:nowrap}
.laid-title b{font-weight:600;color:#b9bfcc;font-variant-numeric:tabular-nums}
.laid-list{display:flex;flex-wrap:wrap;gap:6px}
.laid-chip{display:flex;align-items:center;gap:5px;padding:2px 8px 2px 4px;border-radius:999px;
  background:#1a1e27;border:1px solid var(--line);font-size:10.5px;color:var(--muted)}
.laid-egg{width:16px;height:16px;image-rendering:pixelated}
.laid-name{color:var(--text);font-weight:600}
.laid-remain{color:var(--dim);font-variant-numeric:tabular-nums}

.foot{padding:10px 14px 12px;border-top:1px solid #1e222b;color:var(--dim);font-size:10px;
  font-variant-numeric:tabular-nums}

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
#tip-layer .tip{position:relative;bottom:auto;left:auto;transform:none}
#tip-layer.below .tip::after{top:auto;bottom:100%;border-top-color:transparent;border-bottom-color:#333a49}

.img-fallback{display:inline-grid;place-items:center;min-width:14px;min-height:14px;
  background:#1a1e27;border:1px solid #333a49;border-radius:4px;color:#9aa0b0;
  font:700 10px/1 -apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;
  font-style:normal;text-align:center;overflow:hidden;vertical-align:middle}
.img-fallback.egg{width:48px;height:48px}
.img-fallback.tip-mon{width:40px}
.img-fallback.mon{width:28px}

.empty{padding:24px 14px;text-align:center;color:var(--muted);font-size:11.5px}

/* 游走挂机 */
.roam-view{min-height:0;overflow-y:auto;overscroll-behavior:contain;color-scheme:dark}
.roam{padding:12px 14px 14px}
.roam-empty{padding:24px 14px;text-align:center;color:var(--muted);font-size:11.5px}
.roam-status{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;padding:10px 12px;border-radius:9px;
  background:#1d1e21;border:1px solid #3b3424;color:#f4e1b5}
.roam-status b{font-size:13px}
.roam-status[data-kind="here"]{border-color:rgba(143,219,172,.35);background:rgba(47,158,95,.08);color:#bfe8cc}
.roam-status[data-kind="battle"]{border-color:rgba(255,192,71,.35);background:rgba(255,192,71,.08);color:#f4e1b5}
.roam-status[data-kind="restarting"]{border-color:rgba(255,100,100,.32);background:rgba(255,100,100,.07);color:#f0c4bd}
.roam-status[data-kind="caught"]{border-color:rgba(143,219,172,.45);background:rgba(47,158,95,.12);color:#c9f0d6}
.roam-status[data-kind="hidden"],.roam-status[data-kind="stopped"]{color:#b9bfcc}
.roam-live{margin-left:auto;color:var(--muted);font-size:11px;font-variant-numeric:tabular-nums}
.roam-message{margin:8px 0 0;padding:7px 10px;border-radius:8px;background:rgba(255,192,71,.06);
  border:1px solid rgba(255,192,71,.2);color:#e7cf9e;font-size:11px}
.roam-controls{display:flex;align-items:flex-end;gap:8px;flex-wrap:wrap;margin-top:10px}
.roam-field{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1 1 190px}
.roam-field>span{color:var(--muted);font-size:10.5px}
.roam-target{width:100%;min-width:0;padding:6px 8px;color:var(--text);background:#1a1e27;
  border:1px solid var(--line);border-radius:7px;color-scheme:dark;font:inherit;font-size:12px}
.roam-target:focus-visible,.roam-btn:focus-visible{outline:2px solid var(--gold);outline-offset:1px}
.roam-actions{display:flex;gap:6px}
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
.roam-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;margin-top:11px;
  border:1px solid var(--line);border-radius:9px;overflow:hidden;background:var(--line)}
.roam-stats>div{padding:7px 8px;background:#191c23;min-width:0}
.roam-stats small{display:block;color:var(--muted);font-size:9.5px;white-space:nowrap}
.roam-stats b{display:block;color:#e8eaf0;font-size:13px;font-variant-numeric:tabular-nums;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.roam-list{list-style:none;margin:11px 0 0;padding:0;border:1px solid var(--line);border-radius:9px;overflow:hidden}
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
.roam-log-wrap{margin-top:11px;border:1px solid var(--line);border-radius:9px;overflow:hidden}
.roam-log-wrap summary{padding:6px 9px;color:var(--muted);font-size:10.5px;cursor:pointer;background:#191c23}
.roam-log-wrap summary::-webkit-details-marker{display:none}
.roam-log-wrap summary::before{content:"›";margin-right:6px;color:var(--dim)}
.roam-log-wrap[open] summary::before{content:"⌄"}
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
.recommend-slot{min-height:0;flex:1 1 auto;overflow-y:auto;overscroll-behavior:contain;color-scheme:dark;padding:12px}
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

.hunt-nodes{display:flex;flex-direction:column;gap:6px}
.hunt-nodes-head{display:flex;align-items:baseline;justify-content:space-between;font-size:10.5px;color:var(--muted)}
.hunt-nodes-head b{color:#b9bfcc;font-variant-numeric:tabular-nums}
.hunt-node-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:5px}
.hunt-node-cell{display:flex;flex-direction:column;gap:1px;min-width:0;padding:4px 7px 5px;
  border:1px solid var(--line);border-radius:8px;background:#15171d;
  cursor:pointer}
.hunt-node-cell:focus-visible{outline:2px solid var(--gold);outline-offset:1px}
.hunt-node-top{display:flex;align-items:baseline;gap:4px;min-height:12px;font-size:9px;color:var(--dim);
  font-variant-numeric:tabular-nums}
.hunt-node-step{font-variant-numeric:tabular-nums}
.hunt-node-more{margin-left:auto;color:var(--dim);font-size:10px;line-height:1}
.hunt-node-more::after{content:"+"}
.hunt-node-cell[data-open="true"] .hunt-node-more::after{content:"−"}
.hunt-node-main{font-size:11.5px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;
  text-overflow:ellipsis}
.hunt-node-sub{font-size:9.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hunt-node-detail{display:none}
.hunt-node-cell[data-open="true"]{grid-column:1/-1;padding:6px 9px 7px}
.hunt-node-cell[data-open="true"] .hunt-node-main,
.hunt-node-cell[data-open="true"] .hunt-node-sub{white-space:normal;overflow:visible;text-overflow:clip}
.hunt-node-cell[data-open="true"] .hunt-node-detail{display:flex;flex-direction:column;gap:2px;
  margin-top:3px;padding-top:4px;border-top:1px solid var(--line);font-size:10px;color:var(--muted);line-height:1.45}
.hunt-node-legend{display:flex;flex-wrap:wrap;gap:3px 10px;font-size:9.5px;color:var(--dim)}
.hunt-node-legend span{display:inline-flex;align-items:center;gap:4px}
.hunt-node-legend i{display:inline-block;width:7px;height:7px;border-radius:2px}
.hunt-node-legend i[data-status="shiny"]{background:#ffc24a}
.hunt-node-legend i[data-status="unseen"]{background:#8fb3ff}
.hunt-node-legend i[data-status="seen"]{background:#ffb37a}
.hunt-node-legend i[data-status="caught"]{background:#6f9a7a}
.hunt-node-cell[data-type="wild"]{border-left-color:rgba(127,220,167,.55)}
.hunt-node-cell[data-type="trainer"]{border-left-color:rgba(159,178,216,.55)}
.hunt-node-cell[data-type="item"]{border-left-color:rgba(243,215,154,.55)}
.hunt-node-cell[data-type="heal"]{border-left-color:rgba(127,217,192,.55)}
.hunt-node-cell[data-type="gym"]{border-left-color:rgba(201,160,255,.55)}
.hunt-node-cell[data-status="unseen"]{border-color:#8fb3ff}
.hunt-node-cell[data-status="seen"]{border-color:#ffb37a}
.hunt-node-cell[data-status="caught"]{border-color:#6f9a7a}
.hunt-node-cell[data-status="shiny"]{border-color:#ffc24a;background:#211d15}
.hunt-node-cell[data-status="shiny"] .hunt-node-step{color:var(--gold)}
.hunt-node-cell[data-shiny="true"]{border-color:#ffc24a;background:#211d15}
.hunt-node-cell[data-shiny="true"] .hunt-node-step{color:var(--gold)}
.hunt-node-cell[data-current="true"]{outline:2px solid #9fb2d8;outline-offset:1px;background:#181e29}
.hunt-node-cell[data-next="true"]{outline:2px solid #7fdca7;outline-offset:1px;background:#15201d}
.hunt-node-cell[data-past="true"]{background:#101218}
.hunt-node-cell[data-past="true"][data-shiny="true"],
.hunt-node-cell[data-past="true"][data-status="shiny"]{background:#1b1812}
.hunt-tag{display:inline-block;margin-right:4px;padding:1px 5px;border-radius:999px;border:1px solid transparent;
  font-size:9px;font-weight:700;line-height:1.3;vertical-align:1px}
.hunt-tag[data-kind="current"]{color:#9fb2d8;background:rgba(159,178,216,.12);border-color:rgba(159,178,216,.32)}
.hunt-tag[data-kind="next"]{color:#7fdca7;background:rgba(127,220,167,.1);border-color:rgba(127,220,167,.3)}
.hunt-tag[data-kind="past"]{color:#b9bfcc;background:#252a34;border-color:#454d5c}
.hunt-pace,.hunt-conditions{margin:0;color:var(--muted);font-size:10.5px}
.hunt-caveat{margin:0;color:var(--dim);font-size:10px;line-height:1.5}
.quest-view{min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:14px;color-scheme:dark;color:var(--text)}
.quest-summary{padding:11px 12px;background:#1d1e21;border:1px solid #453a28;border-radius:10px}
.quest-summary-top{display:flex;align-items:baseline;justify-content:space-between;gap:8px;flex-wrap:wrap}
.quest-title{color:#f4e1b5;font-size:13px;font-weight:600}
.quest-counts{color:var(--muted);font-size:10.5px;font-variant-numeric:tabular-nums}
.quest-filters{display:flex;flex-wrap:wrap;gap:5px;margin:9px 0 2px}
.quest-status{display:flex;flex-wrap:wrap;gap:5px}
.quest-chip{border:1px solid var(--line);background:#1a1e27;color:var(--muted);border-radius:999px;
  padding:3px 9px;font:inherit;font-size:10.5px;cursor:pointer;white-space:nowrap}
.quest-chip:hover{border-color:#454051;color:var(--text)}
.quest-chip[aria-pressed="true"]{border-color:rgba(255,192,74,.4);background:rgba(255,192,74,.1);color:#f3d79a}
.quest-chip:focus-visible,.quest-jump:focus-visible,.quest-more:focus-visible,
.quest-missing-link:focus-visible{outline:2px solid var(--gold);outline-offset:1px}
.quest-group{margin:14px 0}
.quest-group-title{margin:0 0 6px;color:#b9bfcc;font-size:11px;font-weight:600;letter-spacing:.02em}
.quest-group-title span{color:var(--dim);font-weight:500}
.quest-card{position:relative;display:grid;grid-template-columns:40px minmax(0,1fr) auto;
  gap:2px 9px;padding:9px 10px;border:1px solid var(--line);border-radius:10px;background:#171a21}
.quest-card+.quest-card{margin-top:6px}
.quest-card:hover{background:#1b1f28;border-color:#333a49}
.quest-card[data-status="done"]{opacity:.62}
.quest-art{grid-row:1 / span 2;width:40px;height:40px;object-fit:contain;image-rendering:auto}
.quest-card-main{min-width:0}
.quest-card-head{display:flex;align-items:center;gap:6px;min-width:0}
.quest-no{color:var(--dim);font-size:10px;font-variant-numeric:tabular-nums;white-space:nowrap}
.quest-name{font-size:12.5px;font-weight:650;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.quest-pill{margin-left:auto;font-size:9.5px;font-weight:700;padding:2px 7px;border-radius:999px;white-space:nowrap}
.quest-pill[data-status="ready"]{color:#9de9bc;background:rgba(127,220,167,.1);border:1px solid rgba(127,220,167,.3)}
.quest-pill[data-status="conditional"]{color:#f3d79a;background:rgba(255,192,74,.09);border:1px solid rgba(255,192,74,.28)}
.quest-pill[data-status="blocked"]{color:#e3a6a1;background:rgba(255,100,100,.08);border:1px solid rgba(255,100,100,.24)}
.quest-pill[data-status="done"]{color:#9aa0b0;background:#1d212a;border:1px solid var(--line)}
.quest-reason{color:var(--muted);font-size:11px;margin-top:2px}
.quest-progress{display:flex;align-items:center;gap:6px;margin-top:5px;min-width:0}
.quest-progress-label{flex:none;color:#cfd2db;font-size:10.5px}
progress.quest-bar{flex:1 1 auto;min-width:40px;height:4px;appearance:none;border:0;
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
.quest-more{grid-column:2 / -1;justify-self:start;border:0;background:none;color:var(--dim);
  font:inherit;font-size:10.5px;padding:4px 0 0;cursor:pointer}
.quest-more:hover{color:var(--text)}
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
.recommend-view{display:flex;flex-direction:column;gap:8px;min-height:120px}
.rec-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
.rec-tabs{display:flex;gap:4px;flex:1;min-width:0;flex-wrap:wrap}
.rec-tab{flex:1;min-width:86px;padding:5px 7px;border:1px solid var(--line);border-radius:6px;background:#181c25;color:var(--dim);font:inherit;font-size:11px;cursor:pointer}
.rec-tab[aria-pressed="true"]{border-color:#e9b85f;color:#f5ddb0;background:#2a2418}
.rec-updated{color:var(--dim);font-size:10px}
.under-predict{display:grid;gap:6px;margin-bottom:8px;padding:7px 8px;border:1px solid var(--line);border-radius:8px;background:#1a1e27}
.under-predict-controls{display:flex;gap:5px;flex-wrap:wrap}
.under-predict-controls select,.under-predict-controls button{min-width:0;padding:4px 6px;border:1px solid var(--line);border-radius:5px;color:var(--text);background:#181c25;font:inherit;font-size:11px}
.under-predict-controls button{margin-left:auto;color:#f5ddb0;border-color:#e9b85f;background:#2a2418;cursor:pointer}
.under-predict-controls button:disabled{opacity:.55;cursor:default}
.under-predict-team{display:grid;gap:2px;font-size:11px;padding-top:4px;border-top:1px solid var(--line)}
.under-predict-team span,.under-predict-note{color:#b1b8c9}
.under-predict-note{margin:0;font-size:11px}
.under-sim-progress{display:grid;gap:4px}
.under-sim-progress progress{width:100%;height:8px;accent-color:#e9b85f}
.under-progress-list{display:grid;gap:5px;list-style:none;margin:0;padding:0}
.under-progress-squad{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:6px;align-items:center;
  border:1px solid var(--line);border-radius:8px;padding:7px 8px;background:#1a1e27}
.under-progress-squad header{display:flex;align-items:baseline;flex-wrap:wrap;gap:2px 6px}
.under-progress-floor{color:var(--gold);font-size:12px;font-weight:650;white-space:nowrap}
.under-progress-empty{margin:0;text-align:center}
.under-progress-empty,.under-progress-members,.under-progress-squad header span{color:#b1b8c9;font-size:11px}
.under-progress-members summary{cursor:pointer}
.rec-refresh{position:relative;width:30px;height:30px;display:grid;place-items:center;border:1px solid var(--line);border-radius:50%;background:#181c25;color:#cfd2db;font:15px/1 system-ui,sans-serif;cursor:pointer}
.rec-refresh:disabled{opacity:.55;cursor:default}
.rec-refresh-ic{display:block}
.rec-stale{position:absolute;top:1px;right:1px;width:7px;height:7px;border-radius:50%;background:#e9b85f}
.rec-spinner{display:inline-block;width:14px;height:14px;border:2px solid #4a5161;border-top-color:#e9b85f;border-radius:50%}
.rec-state{padding:10px 6px;color:var(--muted);font-size:11px;text-align:center}
.rec-warnings{margin:0 0 5px;padding:5px 7px 5px 20px;border:1px solid #4a3a1c;border-radius:6px;background:#211c12;color:#e9c77f;font-size:10px}
.rec-section{border:1px solid var(--line);border-radius:8px;padding:7px;background:#12151c}
.rec-section-head{display:flex;align-items:baseline;gap:7px;margin-bottom:5px}
.rec-section-head h3{margin:0;color:#f5ddb0;font-size:12px}
.rec-section-head span{color:var(--dim);font-size:10px}
.rec-section-head em{margin-left:auto;color:#9fb3d9;font-size:10px;font-style:normal}
.rec-subhead{display:flex;align-items:center;gap:4px;margin:5px 0 3px;color:#cfd2db;font-size:10px}
.rec-subhead em{margin-left:auto;color:var(--dim);font-size:9px;font-style:normal}
.rec-current-refresh{position:relative;width:18px;height:18px;display:grid;place-items:center;padding:0;border:0;background:transparent;color:#9fb3d9;font:12px/1 system-ui,sans-serif;cursor:pointer}
.rec-current-refresh .rec-spinner{width:11px;height:11px;border-width:1.5px}
.rec-current-refresh .rec-stale{top:-1px;right:-1px;width:6px;height:6px}
.rec-fill{margin-left:auto;padding:2px 7px;border:1px solid #e9b85f;border-radius:5px;background:#2a2418;color:#f5ddb0;font:inherit;font-size:9.5px;cursor:pointer}
.rec-fill-confirm{display:flex;flex-wrap:wrap;align-items:center;gap:5px;margin-top:5px;padding:6px;border:1px solid #5a4a22;border-radius:6px;background:#211c12;color:#e9c77f;font-size:10px}
.rec-fill-confirm span{flex:1 1 100%;line-height:1.35}
.rec-fill-confirm button{padding:3px 7px;border:1px solid var(--line);border-radius:5px;background:#181c25;color:#e8ecf4;font:inherit;font-size:9.5px;cursor:pointer}
.rec-fill-confirm button:first-of-type{border-color:#e9b85f;color:#f5ddb0}
.rec-prediction{margin:0 0 3px;color:#e9c77f;font-size:10px}
.rec-score{margin:0 0 3px;color:#9fb3d9;font-size:10px}
.rec-loot-row{display:inline-flex;align-items:center;gap:4px;margin-left:6px;color:var(--dim)}
.rec-loot{display:inline-flex;align-items:center;gap:1px}
.rec-loot img{width:14px;height:14px;object-fit:contain;image-rendering:pixelated}
.rec-loot b{font-size:9px;font-weight:600;color:#cfd2db}
.rec-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}
.rec-mon{display:flex;align-items:center;gap:4px;min-width:0;min-height:28px;padding:2px 4px;border:1px solid var(--line);border-radius:6px;background:#161a22}
.rec-order{width:16px;height:16px;flex:none;display:grid;place-items:center;border-radius:50%;background:#2a3140;color:#f5ddb0;font-size:9px}
.rec-mon img{width:22px;height:22px;flex:none;object-fit:contain;image-rendering:pixelated}
.rec-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:10.5px;font-weight:600}
.rec-lv{margin-left:auto;color:var(--dim);font-size:9px;white-space:nowrap}
@media (max-width:430px){.rec-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;
});
