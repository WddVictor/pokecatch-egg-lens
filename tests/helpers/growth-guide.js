function makeGuide({ firstClears = 31, titleSuffix = "" } = {}) {
  const leagueRegions = ["kanto", "johto", "hoenn", "sinnoh", "unova"];
  const leagueActions = leagueRegions.flatMap((region) =>
    [1, 2, 3, 4, 5].map((tier) => ({
      uid: `league_${region}_${tier}`,
      kind: "battle",
      mode: "league",
      ref: `league/${region}/${tier}`,
    })),
  );
  const actions = [
    { uid: "act_1", kind: "taste", tasteKind: "open", id: 382, nameZh: "盖欧卡", main: "spa", toLabel: "+10.0%", ref: "rainbow_1" },
    { uid: "act_2", kind: "taste", tasteKind: "feed", id: 382, nameZh: "盖欧卡", main: "spa", toLabel: "+20.0%", ref: "dry_1" },
    { uid: "act_3", kind: "rank", id: 643, nameZh: "莱希拉姆", toRank: 2 },
    { uid: "act_4", kind: "level", id: 409, nameZh: "战槌龙" },
    { uid: "act_5", kind: "level", id: 526, nameZh: "庞岩怪" },
    { uid: "act_6", kind: "level", id: 260, nameZh: "巨沼怪" },
    { uid: "act_7", kind: "level", id: 567, nameZh: "始祖大鸟" },
    { uid: "act_8", kind: "rank", id: 248, nameZh: "班基拉斯", toRank: 1 },
    { uid: "act_9", kind: "rank", id: 409, nameZh: "战槌龙", toRank: 2 },
    { uid: "act_10", kind: "rank", id: 526, nameZh: "庞岩怪", toRank: 2 },
    { uid: "act_11", kind: "rank", id: 250, nameZh: "凤王", toRank: 1 },
    ...leagueActions,
  ];
  const stages = Array.from({ length: 7 }, (_, index) => {
    const number = index + 1;
    return {
      number,
      titleZh: `第 ${number} 章${number === 1 ? titleSuffix : ""}`,
      startActionUid: number === 1 ? "act_1" : `stage_${number}_start`,
      endActionUid: number === 1 ? "act_11" : `stage_${number}_end`,
      summary: {
        battleCount: number === 1 ? firstClears : 20 + number,
        gemsEarned: number === 1 ? 31 : 10 + number,
        r5Reached: number === 4 ? [64602] : number === 6 ? [484] : number === 7 ? [589] : [],
      },
      anchors:
        number === 5
          ? [
              { kind: "bloc_r5", count: 8 },
              { kind: "bloc_r5", count: 12 },
            ]
          : [],
    };
  });
  return {
    generatedAt: "2026-12-13T00:00:00.000Z",
    prerequisites: {
      regularIds: [248, 464, 589, 625].map((id) => ({ id })),
      legendIds: [
        { id: 649 },
        ...Array.from({ length: 44 }, (_, index) => ({ id: 1000 + index })),
      ],
      benchLegendIds: Array.from({ length: 5 }, (_, index) => ({ id: 2000 + index })),
    },
    stages,
    actions,
    tastePairs: { 382: ["spa", "atk"] },
    gates: [
      { id: 64903, foeId: 649, tier: 1, nameZh: "盖诺赛克特（火焰卡带）" },
      { id: 64901, foeId: 649, tier: 2, nameZh: "盖诺赛克特（水流卡带）" },
      { id: 64902, foeId: 649, tier: 3, nameZh: "盖诺赛克特（闪电卡带）" },
    ],
    baseline: { eliteLeagueTotal: 25, blocTotalCount: 16 },
  };
}

function makeScorer(overrides = {}) {
  const pairs = { 382: ["spa", "atk"], ...overrides };
  return {
    meta: {
      built: "2026-12-17",
      version: "test-1",
      clientVersion: "0.6.252",
      clientSha: "test-client-sha",
    },
    pokemon: Object.entries(pairs).map(([id, pair]) => ({
      id: Number(id),
      dex: Number(id),
      taste: { up: pair[0], down: pair[1] },
    })),
  };
}

function makeScoresScript(overrides = {}) {
  return `window.SCORES = ${JSON.stringify(makeScorer(overrides))};`;
}

module.exports = { makeGuide, makeScorer, makeScoresScript };
