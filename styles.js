(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchEggStyles = factory();
})(typeof self !== "undefined" ? self : this, function () {
  return `
:host{
  all:initial;
  --bg:#0a0b0f; --panel:#14161c; --line:#252a34;
  --text:#e8eaf0; --muted:#8b90a0; --dim:#5e6371;
  --red:#ff6464; --gold:#ffc247;
}
*{box-sizing:border-box}

.launch{position:fixed;right:18px;bottom:86px;z-index:2147483646;
  border:1px solid #d8b45a;border-radius:999px;
  background:linear-gradient(145deg,#242735,#15161d);color:#f5e4b8;
  font:600 13px/1.2 -apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif;
  padding:10px 15px;cursor:pointer;box-shadow:0 8px 28px rgba(0,0,0,.45)}
.launch:hover{filter:brightness(1.12)}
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
.panel [hidden]{display:none}

.bar{display:flex;align-items:center;gap:8px;padding:11px 14px;border-bottom:1px solid var(--line);
  border-radius:14px 14px 0 0;flex:none}
.brand{font-weight:700;font-size:14px;color:#f0dfb6;letter-spacing:.02em}
.grow{flex:1}
.push{flex:1}
.stock{font-size:10.5px;color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap}
.ghost{border:0;background:none;color:var(--dim);font-size:14px;cursor:pointer;padding:2px 4px}
.ghost:hover{color:var(--text)}
.ghost[data-act="back"]{font-size:21px;line-height:1;padding:1px 6px 3px}

.assistant-menu{display:grid;gap:8px;padding:12px}
.assistant-choice{display:flex;align-items:center;justify-content:space-between;gap:8px;
  width:100%;padding:9px 11px;border:1px solid var(--line);border-radius:8px;
  background:#1a1e27;color:var(--text);font:inherit;font-weight:600;text-align:left;cursor:pointer}
.assistant-choice:hover{background:#212632;border-color:#454051}
.assistant-choice:focus-visible,.ghost:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.dex-badge{color:#ecd6a2;font-size:11px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}

.egg-view{display:contents}
.dex-view{min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:0 14px 2px;color-scheme:dark}
.dex-filters{position:sticky;top:0;z-index:1;display:grid;grid-template-columns:auto minmax(0,1fr);
  gap:8px;padding:12px 0 10px;background:var(--panel)}
.dex-view:has(.dex-filters[hidden]){padding-top:2px}
.dex-filters input,.dex-filters select{min-width:0;padding:6px 8px;color:var(--text);background:#1a1e27;
  border:1px solid var(--line);border-radius:7px;color-scheme:dark;font:inherit;font-size:12px}
.dex-filters input:focus-visible,.dex-filters select:focus-visible,.dex-species summary:focus-visible{outline:2px solid var(--gold);outline-offset:1px}
.dex-summary{padding:10px 12px;background:#1d1e21;border:1px solid #453a28;border-radius:9px}
.dex-region,.dex-gaps{color:#b9bfcc;font-size:11px}
.dex-count{margin:2px 0;color:#f4e1b5;font-size:15px;font-weight:600}
.dex-count strong{font-size:21px;font-variant-numeric:tabular-nums}
.dex-group{margin:13px 0}
.dex-group h3{margin:0 0 5px;color:#b9bfcc;font-size:11px;font-weight:600}
.dex-group ul{list-style:none;margin:0;padding:0;border:1px solid var(--line);border-radius:9px}
.dex-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 8px;padding:7px 10px}
.dex-row+.dex-row{border-top:1px solid var(--line)}
.dex-target{display:flex;align-items:center;flex-wrap:wrap;gap:0 7px}
.dex-target strong{font-size:12px}
.dex-source{color:#b9bfcc;text-align:right;font-size:11px}
.dex-detail{grid-column:1 / -1;color:var(--muted);font-size:11px}
.dex-alternative{color:#ecd6a2;font-size:10px}
.dex-empty{margin:14px 0;color:var(--muted)}
.dex-species{border-bottom:1px solid var(--line)}
.dex-species summary{display:flex;align-items:center;gap:7px;min-height:32px;padding:5px 2px;cursor:pointer}
.dex-species summary::-webkit-details-marker{display:none}
.dex-species summary::before{content:"›";color:var(--muted)}
.dex-species[open] summary::before{content:"⌄"}
.dex-species-name{white-space:nowrap;font-weight:600}
.dex-species-name small{font-size:10px;color:var(--muted);font-weight:400}
.dex-hint{margin-left:auto;text-align:right;font-size:10.5px;color:var(--muted)}
.dex-species ul{margin:0 0 7px 11px;background:#191c23}
.dex-species .dex-empty{padding-left:11px;margin:2px 0 8px}
.dex-way{padding:6px 9px;color:#c8cdd8;font-size:11px;overflow-wrap:anywhere}
.dex-way+.dex-way{border-top:1px solid var(--line)}
.dex-way-status{margin-left:7px;color:var(--muted);font-size:10px}
.dex-way-status[data-status="ready"]{color:#8fdbac}
.dex-way-status[data-status="conditional"]{color:#ecd6a2}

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
`;
});
