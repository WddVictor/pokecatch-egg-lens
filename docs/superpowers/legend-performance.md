# 传说批量扫描本地耗时

2026-12-11 在 Apple M6、macOS 27.2.1、Node.js v22.20.0 上测得。使用 `dev/local/pokecatch-app.js`，SHA-256 为 `4a1547283bb3a58ef66b3deec431658b12ce1e7b1dd2898da535ad437b848f29`。

| 测量项 | 实测 |
| --- | ---: |
| 工作量 | 10 区 × 1 队 × 10 种子 |
| 原生请求 | 1 次 |
| 冷启动（`loading` 进度帧） | 1 次 |
| 逐队进度帧 | 10 条 |
| 最终结果帧 | 7,788 字节 |
| 总耗时 | 1,799.4 ms |

计时从启动 `predict.mjs --native` 到进程退出并收齐输出，包含 macOS 隔离进程启动、客户端脚本加载、100 场模拟及结果传输。定向测试另行计数验证批量引擎只加载一次。存档由六个合成个体在内存中构造。浏览器侧的候选队生成和面板渲染耗时未测量。

## 复现

在仓库根目录使用本地客户端脚本运行。

```sh
TZ=Asia/Shanghai node - <<'NODE'
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const team = [464, 369, 526, 248, 409, 377].map(id => ({ id, uid: `mon-${id}`, level: 100, rank: 5 }));
const order = team.map(mon => mon.uid);
const zones = [145, 144, 146, 150, 151, 250, 249, 251, 383, 382]
  .map(zone => ({ zone, tier: 1, teams: [{ team, order }] }));
const body = Buffer.from(JSON.stringify({
  mode: 'legend', save: { v: 2, mons: team, team: [] }, zones, seeds: 10,
  asOf: Date.parse('2026-12-10T23:00:00+08:00'), timeZone: 'Asia/Shanghai',
  progress: true, acceptCompressedResults: true,
}));
const header = Buffer.alloc(4);
header.writeUInt32LE(body.length);
const start = performance.now();
const child = spawnSync(process.execPath,
  ['underground-predictor/predict.mjs', '--native', '--bundle', 'dev/local/pokecatch-app.js'],
  { input: Buffer.concat([header, body]), timeout: 30_000 });
const totalMs = performance.now() - start;
assert.equal(child.status, 0, String(child.error || child.stderr));
const frames = [];
let finalBytes;
for (let offset = 0; offset < child.stdout.length;) {
  const length = child.stdout.readUInt32LE(offset);
  const from = offset + 4;
  offset = from + length;
  frames.push(JSON.parse(child.stdout.subarray(from, offset)));
  finalBytes = length;
}
const final = frames.pop();
assert.equal(final.ok, true, final.error);
const loading = frames.filter(frame => frame.progress?.stage === 'loading').length;
const progress = frames.filter(frame => frame.progress?.stage === 'legend').map(frame => frame.progress);
assert.equal(loading, 1);
assert.deepEqual(progress.map(event => event.zone), zones.map(entry => entry.zone));
assert.deepEqual(progress.map(event => event.done), zones.map((entry, index) => index + 1));
for (const { zone } of zones) {
  assert.equal(final.result.results[zone].length, 1);
  assert.equal(final.result.results[zone][0].runs.length, 10);
}
console.log({ totalMs, nativeRequests: 1, loading, progress: progress.length, finalBytes });
NODE
```

## 客户端 Optimiser 3 队（v0.6.221）

2026-12-11 用真实存档（823 只、章节 101）和更新后的 `v0.6.221` 客户端实测：

- 36 个区域
- 每区由客户端 Optimiser 生成 A/B/C 三队，每队只跑 1 种顺序
- 108 队、1,080 场（10 种子）
- 总耗时 **70.3 秒**（约 1 分 10 秒）；36 个区域全部生成 3 队

默认 1 队时同一真实存档实测：36 个区域 / 36 队 / 360 场，**23.2 秒**。

公平对比（同一存档、5 个边缘区域、各 10 种子）：客户端 3 队与扩展 3 队互有胜负，差距通常是 1 胜/10；例如急冻鸟/超梦/凤王客户端各多 1 胜，火焰鸟/洛奇亚扩展各多 1 胜。客户端评分顺序不能当成胜率顺序，展示仍应按模拟后的胜场/血量排序。
