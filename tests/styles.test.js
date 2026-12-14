const test = require("node:test");
const assert = require("node:assert/strict");

const styles = require("../styles.js");

// 16 层 drop-shadow 在真实 Chrome（软件合成）会让 GPU 进程被 GpuWatchdog 反复重启，
// 表现为标签页卡死。外光必须继续不使用动画/模糊，但也不能回到多层滤镜链。
test("styles：像素外光不使用多层 drop-shadow 滤镜", () => {
  const glowRules = styles.match(/\.g-(?:red|gold) \.egg[^{]*\{[^}]*\}/g) || [];
  for (const rule of glowRules) {
    assert.doesNotMatch(rule, /drop-shadow\([^)]*[1-9]\d*px/);
  }
  assert.doesNotMatch(styles, /drop-shadow\([^)]*\)\s*drop-shadow/);
});

test("styles：红/金外光由蛋轮廓掩码叠层生成", () => {
  assert.match(styles, /\.g-red \.eggwrap::before/);
  assert.match(styles, /\.g-gold \.eggwrap::before/);
  assert.match(styles, /\.g-red \.eggwrap::after/);
  assert.match(styles, /\.g-gold \.eggwrap::after/);
  // 设计稿把颜色类直接放在 .eggwrap 上，生产代码放在父 .cell 上，两者都要覆盖。
  assert.match(styles, /\.eggwrap\.g-red::before/);
  assert.match(styles, /\.eggwrap\.g-gold::before/);
  assert.match(styles, /mask-image:\s*var\(--egg-mask\)/);
  assert.match(styles, /mask-position:\s*1px 0,-1px 0,0 1px,0 -1px/);
  assert.match(styles, /mask-position:\s*3px 0,-3px 0,0 3px,0 -3px/);
});

test("styles：后台开关有开启与错误状态", () => {
  assert.match(styles, /\.bar-bg\[aria-checked="true"\]/);
  assert.match(styles, /\.bar-bg\[aria-checked="true"\] \.bg-dot/);
  assert.match(styles, /\.bar-bg\[data-state="error"\]/);
});

test("styles：保留无动画、无模糊约束", () => {
  assert.doesNotMatch(styles, /\btransition\s*:/);
  assert.doesNotMatch(styles, /\banimation\s*:/);
  assert.doesNotMatch(styles, /@keyframes/);
  assert.doesNotMatch(styles, /blur\(/);
});

test("styles：行动清单与形态样式存在", () => {
  assert.match(styles, /\.dex-next/);
  assert.match(styles, /\.dex-path/);
  assert.match(styles, /\.dex-form-chip/);
  assert.match(styles, /\.dex-letter-grid/);
  assert.doesNotMatch(styles, /\banimation\s*:/);
  assert.doesNotMatch(styles, /@keyframes/);
});

test("styles：图鉴卡片使用新类名且不引入动画", () => {
  for (const cls of ["dex-card", "dex-art", "dex-pill", "dex-chips", "dex-jump", "dex-progress"]) {
    assert.match(styles, new RegExp(`\\.${cls}\\b`));
  }
  assert.doesNotMatch(styles, /\btransition\s*:/);
  assert.doesNotMatch(styles, /\banimation\s*:/);
  assert.match(styles, /progress\.dex-progress\{[^}]*height:4px/);
  assert.match(styles, /var\(--green\)/);
});
