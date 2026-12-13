(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchLoopChapters = factory();
})(typeof self !== "undefined" ? self : this, function () {
  function create({ chapters = [], wildChapters = [], regionNames = {} } = {}) {
    const regionStarts = new Map();
    const leagueStarts = new Map();
    for (let index = 0; index < chapters.length; index++) {
      const chapter = chapters[index];
      if (!chapter) continue;
      const regionKey = chapter.region || "kanto";
      if (!regionStarts.has(regionKey)) regionStarts.set(regionKey, index);
      if (wildChapters[index]?.league && !leagueStarts.has(regionKey)) {
        leagueStarts.set(regionKey, index);
      }
    }

    const regionName = (key) => regionNames[key] || key || "";

    function chapterAt(index) {
      if (!Number.isInteger(index) || index < 0 || index >= chapters.length) return null;
      const chapter = chapters[index];
      if (!chapter) return null;
      const regionKey = chapter.region || "kanto";
      const start = regionStarts.get(regionKey);
      const league = wildChapters[index]?.league === true;
      const loopKey = league
        ? (regionKey === "kanto" ? "L" : `L:${regionKey}`)
        : String(index);
      const leagueStart = leagueStarts.get(regionKey);
      return {
        index,
        name: chapter.name,
        regionKey,
        regionName: regionName(regionKey),
        localIndex: start == null ? null : index - start + 1,
        league,
        loopKey,
        sortIndex: league && leagueStart != null ? leagueStart : index,
      };
    }

    function chapterRow(chapter) {
      return {
        key: chapter.loopKey,
        kind: chapter.league ? "league" : "chapter",
        badge: chapter.league ? chapter.loopKey : String(chapter.index),
        name: chapter.league ? "联盟循环" : chapter.name,
        detail: chapter.regionName + " · 第" + chapter.localIndex + "章",
        regionKey: chapter.regionKey,
        regionName: chapter.regionName,
        localIndex: chapter.localIndex,
        league: chapter.league,
        indices: [chapter.index],
        sortIndex: chapter.sortIndex,
        jump: chapter.league
          ? { kind: "league", regionKey: chapter.regionKey, key: chapter.loopKey }
          : { kind: "chapter", regionKey: chapter.regionKey, chapter: chapter.index },
      };
    }

    function leagueRow(key, regionKey, firstIndex, indices) {
      const name = regionName(regionKey);
      return {
        key,
        kind: "league",
        badge: key,
        name: "联盟循环",
        detail: name + " · 输入 " + indices.join("、"),
        regionKey,
        regionName: name,
        localIndex: null,
        league: true,
        indices,
        sortIndex: firstIndex,
        jump: { kind: "league", regionKey, key },
      };
    }

    function unknownRow(key) {
      return {
        key: String(key),
        kind: "unknown",
        badge: String(key),
        name: "未知循环",
        detail: "存档里无法识别",
        regionKey: null,
        regionName: "",
        localIndex: null,
        league: false,
        indices: [],
        sortIndex: Infinity,
        jump: null,
      };
    }

    function describeKey(key) {
      if (typeof key === "number" || /^\d+$/.test(String(key ?? ""))) {
        const chapter = chapterAt(Number(key));
        if (!chapter) return null;
        return chapter.league
          ? leagueRow(chapter.loopKey, chapter.regionKey, chapter.sortIndex, [chapter.index])
          : chapterRow(chapter);
      }
      const raw = String(key ?? "");
      if (raw !== "L" && !raw.startsWith("L:")) return null;
      const regionKey = raw === "L" ? "kanto" : raw.slice(2);
      const first = leagueStarts.get(regionKey);
      if (first == null) return null;
      const chapter = chapterAt(first);
      if (!chapter) return null;
      return {
        ...leagueRow(raw, regionKey, first, [first]),
        detail: chapter.regionName + " · 整段联盟",
      };
    }

    function current(save) {
      const loops = Array.isArray(save?.adv?.loops) ? save.adv.loops : [];
      const seen = new Set();
      const rows = [];
      for (const key of loops) {
        const text = String(key);
        if (seen.has(text)) continue;
        seen.add(text);
        rows.push(describeKey(key) || unknownRow(key));
      }
      return rows.sort((a, b) => {
        if (a.sortIndex !== b.sortIndex) return a.sortIndex - b.sortIndex;
        return String(a.key).localeCompare(String(b.key));
      });
    }

    function copyText(save) {
      const lines = [];
      for (const row of current(save)) {
        const index = row.indices?.[0];
        const chapter = chapterAt(index);
        if (chapter) lines.push(`${index}|${chapter.name}`);
      }
      return lines.join("\n");
    }

    function parse(text, save) {
      if (!save?.adv) return { rows: [], errors: ["没有找到可读取的本地存档"] };
      const errors = [];
      const rows = [];
      const byKey = new Map();
      const unlocked = Number.isInteger(save.adv.unlocked)
        ? save.adv.unlocked
        : Number.isInteger(save.adv.chapter)
          ? save.adv.chapter
          : 0;
      for (const rawLine of String(text ?? "").split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const match = line.match(/^(\d+)\s*[|｜,，\t ]\s*(.+?)\s*$/);
        if (!match) {
          errors.push("无法解析：" + line);
          continue;
        }
        const index = Number(match[1]);
        const name = match[2].trim();
        const chapter = chapterAt(index);
        if (!chapter) {
          errors.push(`索引 ${index} 不存在（0–${Math.max(0, chapters.length - 1)}）`);
          continue;
        }
        if (chapter.name !== name) {
          errors.push(`索引 ${index} 是「${chapter.name}」，不是「${name}」`);
          continue;
        }
        if (index > unlocked) {
          errors.push(`索引 ${index}「${chapter.name}」尚未解锁`);
          continue;
        }
        const existing = byKey.get(chapter.loopKey);
        if (existing) {
          existing.indices.push(index);
          if (existing.kind === "league") {
            existing.detail = chapter.regionName + " · 输入 " + existing.indices.join("、");
          }
          continue;
        }
        const row = chapter.league
          ? leagueRow(chapter.loopKey, chapter.regionKey, chapter.sortIndex, [index])
          : chapterRow(chapter);
        byKey.set(chapter.loopKey, row);
        rows.push(row);
      }
      rows.sort((a, b) => a.sortIndex - b.sortIndex);
      return { rows, errors };
    }

    function plan(currentRows, targetRows) {
      const clear = [];
      const unknown = [];
      for (const row of currentRows || []) {
        if (row?.jump) clear.push(row);
        else unknown.push(row);
      }
      const set = Array.isArray(targetRows) ? targetRows : [];
      const regions = [...new Set(
        [...clear, ...set].map((row) => row.regionKey).filter(Boolean),
      )];
      return { clear, set, regions, unknown };
    }

    return {
      chapterAt,
      loopKeyOf: (index) => chapterAt(index)?.loopKey ?? null,
      describeKey,
      current,
      copyText,
      parse,
      plan,
    };
  }

  return { create };
});
