const test = require("node:test");
const assert = require("node:assert/strict");
const { create } = require("../components.js");
const components = create({ formatRemain: () => "", formatClock: () => "", formatWeekdayTime: () => "" });

test("league panel：第五个标签、成员、结果和填入", () => {
  const team = { order: ["a"], team: [{ uid: "a", id: 445, level: 100 }], clears: 9, seeds: 10, worstHp: 0.18, mostCommonFurthest: 5 };
  const html = components.leaguePanel({
    tab: "league", status: "ready", at: 1, stale: false,
    settings: { seeds: 10, candidates: 1, region: "all" },
    regionNames: { kanto: "关都" },
    targets: [{
      region: "kanto", nextTier: 1, complete: false, open: true,
      members: [
        { leader: "Olga", type: "ice", team: [87, 91] },
        { leader: "Aldo", type: "fighting", team: [95, 107] },
        { leader: "Agatha", type: "ghost", team: [94, 42] },
        { leader: "Peter", type: "dragon", team: [130, 149] },
        { leader: "Blue", type: "normal", champion: true, team: [18, 65] },
      ],
    }],
    results: { kanto: { tier: 1, current: null, teams: [team] } },
    resultsByTier: { kanto: { 1: { tier: 1, current: null, teams: [team] } } },
  });
  assert.match(html, /data-rec-tab="league"[^>]*aria-pressed="true"/);
  assert.match(html, /关都/);
  assert.match(html, /精英 I/);
  assert.match(html, /Olga[\s\S]*Blue/);
  assert.match(html, /冠军/);
  assert.match(html, /全通 9\/10/);
  assert.match(html, /最常倒在冠军/);
  const row = html.split('data-rec-disclosure="league-region-kanto"><summary>')[1];
  const [summary] = row.split("</summary>");
  assert.deepEqual([...summary.matchAll(/\/still\/(\d+)\.png/g)].map(([, id]) => Number(id)), [87, 95, 94, 130, 18]);
  assert.match(summary, /推荐 全通 9\/10 · 最常倒在冠军/);
  const details = row.slice(summary.length, row.indexOf('data-league-tier="kanto"'));
  assert.deepEqual([...details.matchAll(/\/still\/(\d+)\.png/g)].map(([, id]) => Number(id)),
    [87, 91, 95, 107, 94, 42, 130, 149, 18, 65]);
  assert.match(html, /推荐 1<\/b><span>全通 9\/10 · 最常倒在冠军 · 最差血量 18%/);
  assert.match(html, /data-league-fill="kanto"/);
  assert.equal(components.recommendPanel({ tab: "league" }), components.leaguePanel({ tab: "league" }));
});

test("league panel：已全通不提供扫描和填入", () => {
  const html = components.leaguePanel({
    tab: "league", status: "ready", targets: [{ region: "kanto", nextTier: 5, complete: true, members: [] }],
    tiers: { kanto: 4 }, resultsByTier: { kanto: { 4: { teams: [{ clears: 10, seeds: 10, worstHp: 0.2 }] } } },
  });
  assert.match(html, /已全通/);
  assert.doesNotMatch(html, /data-league-(?:recommend|evaluate|fill)/);
  assert.match(html, /<option value="4" selected>精英 IV/);
  assert.match(html, /全通 10\/10/);
});

test("league panel：未评估即显示当前队、来源和实时警告", () => {
  const team = [{ uid: "live", id: 445, level: 100 }];
  const targets = [{ region: "kanto", nextTier: 1, open: true }];
  const render = (source, roster, warnings = []) => components.leaguePanel({
    targets, currentTeams: { kanto: { source, team: roster, warnings } },
  });
  for (const [source, label] of [["active", "挑战中"], ["league", "联盟登记"], ["adventure", "冒险队伍"]]) {
    const html = render(source, team);
    assert.match(html, new RegExp(`当前配队 · ${label}`));
    assert.match(html, /data-uid="live"/);
    assert.doesNotMatch(html, /全通 \d/);
  }
  const invalid = render("league", [], ["missing 不可用，已移除"]);
  assert.match(invalid, /联盟登记队伍不可用/);
  assert.match(invalid, /<li>missing 不可用，已移除<\/li>/);
  assert.match(render("none", []), /当前配队 · 不可用/);
});

test("league panel：当前队采样仅在来源与队伍顺序一致时显示", () => {
  const team = [{ uid: "a", id: 445, level: 100 }, { uid: "b", id: 448, level: 100 }];
  const evaluated = { source: "league", team: team.map(mon => ({ ...mon, level: 90 })), order: ["a", "b"],
    clears: 8, seeds: 10, worstHp: 0, mostCommonFurthest: 1 };
  const render = (source, roster) => components.leaguePanel({
    targets: [{ region: "kanto", nextTier: 1, open: true }],
    currentTeams: { kanto: { source, team: roster } }, results: { kanto: { current: evaluated } },
  });
  const matching = render("league", team);
  assert.match(matching, /当前配队 · 联盟登记<\/b><span>全通 8\/10/);
  assert.match(matching, /Lv\.100/);
  assert.doesNotMatch(matching, /Lv\.90/);
  for (const [source, roster] of [["active", team], ["league", [...team].reverse()], ["league", [team[1]]]]) {
    const html = render(source, roster);
    assert.doesNotMatch(html, /全通 8\/10/);
    assert.match(html, /队伍已变更[^<]*计算当前队/);
    assert.deepEqual([...html.matchAll(/data-uid="([^"]+)"/g)].map(([, uid]) => uid), roster.map(mon => mon.uid));
  }
});

test("league panel：六人联盟按实际位置区分第五位与冠军", () => {
  const members = ["甲", "乙", "丙", "丁", "戊", "己"].map((leader, index) => ({ leader, type: "ice", champion: index === 5 }));
  const team = { team: [{ uid: "a", id: 1, level: 10 }], clears: 9, seeds: 10, mostCommonFurthest: 5 };
  const model = {
    tab: "league", targets: [{ region: "unova", nextTier: 1, open: true, members }],
    results: { unova: { tier: 1, teams: [team] } },
  };
  assert.match(components.leaguePanel(model), /最常倒在第 5 位/);
  const champion = { ...team, mostCommonFurthest: 6 };
  assert.match(components.leaguePanel({ ...model, results: { unova: { tier: 1, teams: [champion] } } }), /最常倒在冠军/);
});

test("league panel：六名成员、全通血量与所选阶结果", () => {
  const members = ["甲", "乙", "丙", "丁", "戊", "己"].map((leader, index) => ({ leader, type: "ice", champion: index === 5 }));
  const team = { team: [{ uid: "a", id: 1, level: 10 }], clears: 10, seeds: 10, worstHp: 0.18 };
  const html = components.leaguePanel({
    tab: "league", targets: [{ region: "unova", nextTier: 2, open: true, members }],
    tiers: { unova: 1 }, resultsByTier: { unova: { 1: { tier: 1, teams: [team] } } },
  });
  assert.match(html, /甲[\s\S]*乙[\s\S]*丙[\s\S]*丁[\s\S]*戊[\s\S]*己/);
  assert.match(html, /全通 10\/10 · 最差血量 18%/);
  assert.doesNotMatch(html, /data-league-fill/);
  assert.match(html, /data-league-tier="unova">/);
  assert.match(html, /data-league-evaluate="unova" disabled/);
  assert.match(html, /data-league-recommend="unova" disabled/);
});

test("league panel：计算中显示进度和取消并禁用控件", () => {
  const html = components.leaguePanel({
    tab: "league", status: "computing", progress: { done: 1, total: 2 },
    targets: [{ region: "kanto", nextTier: 1, open: true, members: [] }],
  });
  assert.match(html, /data-league-cancel/);
  assert.match(html, /已模拟 1 \/ 2 区/);
  assert.match(html, /data-league-recommend="kanto" disabled/);
  assert.match(html, /data-league-setting="seeds" disabled/);
});

test("league panel：推荐队数仅提供一至三队", () => {
  const html = components.leaguePanel({ tab: "league", settings: { candidates: 3 } });
  const selector = /<select[^>]*data-league-setting="candidates"[^>]*>(.*?)<\/select>/.exec(html)?.[1] ?? "";
  assert.deepEqual([...selector.matchAll(/<option value="(\d+)"/g)].map(([, value]) => value), ["1", "2", "3"]);
  assert.match(selector, /value="3" selected/);
});
