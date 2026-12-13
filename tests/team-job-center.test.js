const { test } = require("node:test");
const assert = require("node:assert/strict");

const { create } = require("../team-job-center.js");

test("team-job-center：启动、进度和同标签互斥", () => {
  let tick = 1;
  const center = create({ now: () => tick++ });
  const job = center.start({
    tab: "legend",
    label: "传说",
    scope: "全部地区",
    focus: { kind: "legend", zone: 250 },
    progress: () => ({ stage: "legend", done: 3, total: 8 }),
  });

  assert.equal(job.status, "running");
  assert.deepEqual(center.snapshot().running[0].progress, { stage: "legend", done: 3, total: 8 });
  assert.throws(() => center.start({ tab: "legend", label: "重复" }), /已有任务/);
});

test("team-job-center：完成未查看、取消和摘要排序", () => {
  const center = create({ now: () => 1 });
  const legend = center.start({ tab: "legend", label: "传说" });
  const league = center.start({ tab: "league", label: "四天王" });

  assert.equal(center.snapshot().summary.activeCount, 2);
  assert.equal(center.snapshot().summary.job.id, league.id);

  center.succeed(league.id);
  assert.equal(center.snapshot().unseen[0].id, league.id);
  center.markSeen(league.id);
  assert.equal(center.snapshot().unseen.length, 0);

  let cancelled = 0;
  const running = center.start({ tab: "under", label: "地下通道", cancel: () => { cancelled++; } });
  center.cancel(running.id);
  center.succeed(running.id);
  assert.equal(center.get(running.id).status, "cancelled");
  assert.equal(cancelled, 1);

  center.cancel(legend.id);
  assert.equal(center.get(legend.id).status, "cancelled");
  assert.equal(center.snapshot().summary, null);
  center.remove(league.id);
  assert.equal(center.get(league.id), null);
  assert.deepEqual(create().snapshot().jobs, []);
});

test("team-job-center：新任务替换同标签已结束记录，运行中不能收起", () => {
  const center = create({ now: () => 1 });
  const first = center.start({ tab: "legend", label: "传说 1" });
  center.succeed(first.id);
  const second = center.start({ tab: "legend", label: "传说 2" });

  assert.deepEqual(center.snapshot().jobs.map(job => job.id), [second.id]);
  assert.equal(center.remove(second.id), null);
  assert.equal(center.snapshot().jobs.length, 1);
});

test("team-job-center：进度读取失败不影响其他任务", () => {
  const center = create({ now: () => 1 });
  center.start({ tab: "legend", label: "传论", progress: () => { throw new Error("bad progress"); } });
  const league = center.start({ tab: "league", label: "四天王", progress: () => ({ done: 2 }) });

  assert.equal(center.snapshot().jobs[0].progress, null);
  assert.deepEqual(center.forTab("league").progress, { done: 2 });
  assert.equal(center.forTab("missing"), null);
  center.update(league.id, { scope: "合众" });
  assert.equal(center.get(league.id).scope, "合众");
});
