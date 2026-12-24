const { test } = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../components.js");

const components = create(require("../view-model.js"));
const nameOf = id => ({ 25: "皮卡丘", 26: "雷丘" }[id]);
const tiers = ["common", "uncommon", "rare", "legendary", "unique", "mega"];
const mon = { id: 25, uid: "synthetic-member-a", level: 88, rank: 2, shiny: true };
const metrics = { team: [mon], wins: 2, clears: 2, seeds: 3 };
const legend = { tab: "legend", nameOf, settings: { seeds: 20 }, targets: [
  { zone: 150, boss: 150, name: "超梦", region: "kanto", nextTier: 3 },
  { zone: 60001, boss: 150, name: "Mega 超梦", region: "mega", nextTier: 2 },
], tiers: { 150: 2 } };
const league = { tab: "league", nameOf, targets: [{ region: "kanto", nextTier: 2 }] };
const underTeam = { team: [mon], median: 35, p10: 30, p90: 40 };
const under = {
  tab: "under", nameOf, remaining: { empty: 1 },
  prediction: { bays: [{ bay: 0, theme: "洞窟" }], bay: 0, starts: [1], start: 1 },
};
const ready = (result, scope = {}) => ({ target: "", tier: 0, status: "ready", result, ...scope });
const gains = (before, after, delta, n) => ({
  base: before, n, counts: { level: 1, rank: 1 },
  level: [{ ...mon, before, after, delta, n }],
  rank: [{ ...mon, before: after, after, delta: 0, n }],
});

function html(model, patch) {
  return components.recommendPanel({ training: { target: "", tier: 0, status: "idle" }, ...model, ...patch });
}

function button(markup, attr) {
  return [...markup.matchAll(/<button\b[^>]*>/g)].map(([tag]) => tag).find(tag => tag.includes(attr)) || "";
}

test("quick preview has a distinct action beside full recommendation on supported tabs", () => {
  for (const model of [legend, league, { tab: "candy" }, { tab: "bloc" }]) {
    const markup = html(model);
    assert.ok(button(markup, 'data-team-preview=""'));
    assert.ok(button(markup, "data-rec-refresh"));
    assert.equal((markup.match(/data-team-primary\b/g) || []).length, 1);
  }
  const markup = html(under);
  assert.ok(button(markup, 'data-team-preview="remaining"'));
  assert.ok(button(markup, 'data-team-preview="under"'));
  assert.ok(button(markup, "data-under-remaining"));
  assert.ok(button(markup, "data-under-predict"));
  assert.doesNotMatch(html({ tab: "tower" }), /data-team-preview|data-training/);
});

test("ranked previews show actual short samples while full and current teams keep their own metrics", () => {
  for (const [model, key] of [[legend, 150], [league, "kanto"]]) {
    const result = { tier: 2, teams: [metrics] };
    const preview = html(model, { results: { [key]: { ...result, preview: true } } });
    assert.match(preview, /快速预览 · 3 局 · 近似/);
    assert.match(preview, /2\/3/);
    assert.doesNotMatch(html(model, { results: { [key]: result } }), /class="team-preview-note"/);
  }
  const preview = html(legend, { results: { 150: { preview: true, tier: 2, teams: [metrics], current: { ...metrics, seeds: 20 } } } });
  assert.match(preview, /2\/20/);
  assert.equal((preview.match(/class="team-preview-note"/g) || []).length, 1);
});

test("underground marks actual short samples in both result scopes and leaves real preview filling available", () => {
  const markup = html(under, {
    remaining: { empty: 1, result: { preview: true, samples: 5, available: [0], unavailable: [],
      plan: { slots: [{ ...underTeam, bay: 0, theme: "洞窟", start: 1 }], peakMedian: 35, averageMedian: 35 } } },
    prediction: { ...under.prediction, result: { preview: true, theme: "洞窟", start: 1, seeds: [1, 2, 3, 4, 5], recommended: underTeam } },
  });
  assert.match(markup, /快速预览 · 每槽 5 局 · 近似/);
  assert.match(markup, /快速预览 · 5 局 · 近似/);
  assert.ok(button(markup, 'data-under-fill="0"'));
  assert.doesNotMatch(button(markup, 'data-under-fill="0"'), /disabled/);
});

test("daily previews identify their deterministic reference and keep fill for an actual team", () => {
  const team = [1, 2, 3, 4, 5, 6].map(id => ({ ...mon, id, uid: String(id) }));
  const result = { candy: { ok: true, team, score: 123 } };
  const markup = html({ tab: "candy", preview: true, result, context: { candy: { canRecommend: true } } });
  assert.match(markup, /快速预览 · 确定性参考/);
  assert.match(markup, /相对强度 123/);
  assert.ok(button(markup, 'data-rec-fill="candy"'));
});

test("one rarity filter per tab defaults to all six and clearing all disables every training action", () => {
  for (const model of [legend, league, under, { tab: "candy" }, { tab: "bloc" }]) {
    const markup = html(model);
    assert.equal((markup.match(/data-training-filter\b/g) || []).length, 1);
    assert.deepEqual([...markup.matchAll(/<input[^>]*data-training-rarity[^>]*value="([^"]+)"[^>]* checked/g)]
      .map(([, value]) => value), tiers);
    const cleared = html(model, { training: { status: "idle", tiers: [] } });
    assert.doesNotMatch(cleared, /<input[^>]*data-training-rarity[^>]* checked/);
    const runs = [...cleared.matchAll(/<button[^>]*data-training="[^"]*"[^>]*>/g)].map(([tag]) => tag);
    assert.ok(runs.length);
    assert.ok(runs.every(tag => tag.includes(" disabled")));
    assert.doesNotMatch(button(cleared, "data-team-preview"), /disabled/);
  }
});

test("ranked training stays on its target and selected tier, showing paired wins and percentage points", () => {
  const training = ready(gains(1, 4, 30, 10), { target: "150", tier: 2 });
  const markup = html(legend, { training });
  assert.ok(button(markup, 'data-training="150"').includes('data-training-tier="2"'));
  assert.ok(button(markup, 'data-training="60001"').includes('data-training-tier="2"'));
  const [first, mega] = markup.split('data-legend-zone="60001"');
  assert.match(first, /皮卡丘/);
  assert.match(first, /1\/10\s*→\s*4\/10/);
  assert.match(first, /\+30 个百分点/);
  assert.match(first, /10 局/);
  assert.match(first, /无提升/);
  assert.doesNotMatch(first.replace(/<[^>]*>/g, ""), /synthetic-member-a/);
  assert.doesNotMatch(first, /data-legend-fill/);
  assert.equal((first.match(/<button [^>]*data-mon-detail="25"[^>]*data-uid="synthetic-member-a"/g) || []).length, 2);
  assert.doesNotMatch(mega, /皮卡丘/);
  assert.doesNotMatch(html(legend, { tiers: { 150: 3 }, training }), /皮卡丘/);
  const leagueMarkup = html(league, { training: ready(gains(1, 4, 30, 10), { target: "kanto", tier: 2 }) });
  assert.ok(button(leagueMarkup, 'data-training="kanto"').includes('data-training-tier="2"'));
  assert.match(leagueMarkup, /全通.*1\/10\s*→\s*4\/10/);
});

test("training uses the mode's score unit and includes the cap, retraining and material caveats", () => {
  const underMarkup = html(under, { training: ready(gains(32, 34, 2, 5)) });
  assert.match(underMarkup, /下次派遣/);
  assert.match(underMarkup, /中位层数.*32 层\s*→\s*34 层/);
  assert.match(underMarkup, /\+2 层/);
  assert.match(underMarkup, /5 局/);
  assert.ok(button(underMarkup, 'data-training=""').includes('data-training-tier="0"'));

  const candyMarkup = html({ tab: "candy", nameOf }, { training: ready(gains(123, 128, 5, 1)) });
  assert.match(candyMarkup, /相对强度.*123\s*→\s*128/);
  assert.match(candyMarkup, /\+5 强度/);
  assert.match(candyMarkup, /确定性参考/);
  assert.match(candyMarkup, /100 级/);
  assert.match(candyMarkup, /重练/);
  assert.match(candyMarkup, /材料/);

  const before = { value: 2.25, step: 2, pct: 75, label: "甲" };
  const after = { value: 3.5, step: 3, pct: 50, label: "乙" };
  const blocMarkup = html({ tab: "bloc", nameOf }, { training: ready(gains(before, after, 1.25, 1)) });
  assert.match(blocMarkup, /2 条.*甲.*剩余 75%.*→.*3 条.*乙.*剩余 50%/);
  assert.match(blocMarkup, /\+1\.25 条血条/);
  assert.match(blocMarkup, /确定性参考/);
});

test("a missing legal baseline is distinct from an empty shortlist and never displays zero wins", () => {
  const result = { base: null, n: 10, counts: { level: 2, rank: 0 }, level: [], rank: [] };
  const training = ready(result, { target: "150", tier: 2 });
  assert.match(html(legend, { training }), /没有合法队伍/);
  assert.doesNotMatch(html(legend, { training }), /0\/10/);
  const empty = { ...training, result: { ...result, counts: { level: 0, rank: 0 } } };
  assert.match(html(legend, { training: empty }), /没有符合条件的养成候选/);
  assert.doesNotMatch(html(legend, { training: empty }), /没有合法队伍/);
});

test("a training job disables same-tab compute actions and shares the existing cancel control", () => {
  const job = { id: "training-job", tab: "legend", status: "running", label: "养成对比", progress: { completed: 2, total: 7 } };
  const training = { target: "150", tier: 2, status: "running", tiers: ["rare"], progress: { completed: 2, total: 7 } };
  const markup = html(legend, { training, jobs: [job] });
  for (const action of ["data-rec-refresh", "data-team-preview", "data-legend-recommend", 'data-training="60001"']) {
    assert.match(button(markup, action), / disabled/);
  }
  assert.match(markup, /data-training-filter[^>]* disabled/);
  assert.match(markup, /2\s*\/\s*7/);
  assert.equal((markup.match(/data-team-job-cancel="training-job"/g) || []).length, 1);
  assert.doesNotMatch(button(html(league, { jobs: [job] }), "data-team-preview"), / disabled/);
});

test("all supported training tabs expose a single cancel control before the job is in the tray", () => {
  for (const model of [legend, league, under, { tab: "candy" }, { tab: "bloc" }]) {
    const markup = html(model, { training: { target: "", tier: 0, status: "running" } });
    const cancel = 'data-team-cancel="' + model.tab + '"';
    assert.ok(button(markup, cancel));
    assert.equal(markup.split(cancel).length, 2);
    assert.match(button(markup, "data-team-preview"), / disabled/);
  }
});

test("training reports error and stale state only at the selected target", () => {
  const scope = { target: "150", tier: 2, result: gains(1, 4, 30, 10) };
  const failed = html(legend, { training: { ...scope, status: "error", error: "模拟失败 <原因>" } });
  assert.match(failed, /模拟失败 &lt;原因&gt;/);
  assert.doesNotMatch(failed, /皮卡丘/);
  const stale = html(legend, { training: { ...scope, status: "stale" } });
  assert.match(stale, /养成对比已过期/);
  assert.doesNotMatch(stale, /皮卡丘/);
});

test("四天王的养成按钮使用所选阶，已全通也可计算", () => {
  const filter = { training: { status: "idle", tiers } };
  const previous = html(league, { ...filter, tiers:{ kanto:1 } });
  const future = html(league, { ...filter, tiers:{ kanto:5 } });
  const complete = html(league, { ...filter, targets:[{ region:"kanto", nextTier:5, complete:true }] });
  for (const [markup, tier] of [[previous, 1], [future, 5], [complete, 5]]) {
    const action = button(markup, 'data-training="kanto"');
    assert.ok(action.includes('data-training-tier="' + tier + '"'));
    assert.doesNotMatch(action, /disabled/);
  }
});

test("传说与联盟按每队的实际局数显示样本通过率，预览零胜保留补算提示", () => {
  for (const [model, key, metric, rate] of [[legend, 150, "wins", "样本胜率"], [league, "kanto", "clears", "样本全通率"]]) {
    const render = (won, seeds, preview) => html(model, { results: {
      [key]: { tier: 2, preview, teams: [{ ...metrics, [metric]: won, seeds }] },
    } });
    assert.ok(render(2, 5, true).includes(rate + " 40%"));
    assert.ok(render(13, 30, false).includes(rate + " 43.3%"));
    assert.match(render(0, 5, true), /可补算/);
    assert.doesNotMatch(render(0, 10, false), /可补算/);
    assert.doesNotMatch(render(0, 0, false), /样本胜率|样本全通率|NaN|Infinity/);
  }
});
