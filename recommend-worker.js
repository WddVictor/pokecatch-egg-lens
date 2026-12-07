// Runs the underground recommendation search off the page's main thread.
// It reuses the same extracted data and models as the content script so the
// numbers match the inline path exactly.
importScripts(
  "save-wire.js",
  "data.js",
  "battle-data.js",
  "engine.js",
  "battle-model.js",
  "battle-engine.js",
  "recommend.js",
  "underground.js",
  "dex-source-data.js",
);

const data = self.PokecatchBattleData;
const battle = self.PokecatchBattleModel.create(data);
const engine = self.PokecatchBattleEngine.create({ data, battle });
const recommender = self.PokecatchRecommend.create({
  data,
  battle,
  regions: self.PokecatchEggEngine.REGIONS,
});
const underground = self.PokecatchUnderground.create({
  data,
  battle,
  engine,
  chapters: self.PokecatchDexSourceData?.chapters,
});

let seq = 0;

self.onmessage = async (event) => {
  const { id, save, context } = event.data || {};
  if (!id) return;
  seq = id;
  const post = (payload) => {
    if (seq !== id) return;
    self.postMessage({ id, ...payload });
  };
  try {
    const candyContext = context?.candy || { blockedReason: "no-day" };
    const blocContext = context?.bloc || { blockedReason: "no-day" };
    const underContext = context?.under || { blockedReason: "no-day", bays: [] };
    const [candy, bloc] = await Promise.all([
      candyContext.actionable
        ? recommender.candy(save, candyContext)
        : { ok: false, reason: candyContext.blockedReason || "no-day" },
      blocContext.actionable
        ? recommender.bloc(save, blocContext)
        : { ok: false, reason: blocContext.blockedReason || "no-day" },
    ]);
    if (seq !== id) return;
    if (!underContext.actionable) {
      post({
        type: "result",
        result: { candy, bloc, under: { ok: false, reason: underContext.blockedReason || "no-day", bays: [] } },
      });
      return;
    }

    // Stream progress at most every 60ms so the panel stays smooth instead of
    // re-rendering on every simulation.
    let lastPost = 0;
    const onProgress = ({ done, total }) => {
      const now = Date.now();
      if (!total) return;
      if (done < total && now - lastPost < 60) return;
      lastPost = now;
      post({ type: "progress", done, total });
    };
    const under = underground.recommendAllWithStats(save, underContext.bays, onProgress);
    post({ type: "progress", done: under.total, total: under.total });
    post({ type: "result", result: { candy, bloc, under: { ok: true, bays: under.bays } } });
  } catch (error) {
    post({ type: "error", error: error?.message || String(error || "计算失败") });
  }
};
