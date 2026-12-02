(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchRoam = factory();
})(typeof self !== "undefined" ? self : this, function () {
  // 取自游戏客户端 CONFIG.ROAMING：解锁徽章、地区、停留时间与基础捕获率。
  const GROUPS = [
    { ids: [243, 244, 245], region: "johto", regionName: "城都", unlock: "Maître Johto" },
    { ids: [380, 381], region: "hoenn", regionName: "丰缘", unlock: "Maître Hoenn" },
    { ids: [481], region: "sinnoh", regionName: "神奥", unlock: "Maître Sinnoh" },
    { ids: [641, 642], region: "unova", regionName: "合众", unlock: "Maître Unys" },
  ];
  const WEATHER = {
    243: "storm", 244: "sun", 245: "rain",
    380: "breeze", 381: "breeze",
    641: "gale", 642: "storm",
  };
  const WEATHER_NAMES = {
    storm: "雷雨", sun: "晴天", rain: "雨天", breeze: "微风", gale: "强风",
  };
  const REGION_NAMES = {
    kanto: "关都", johto: "城都", hoenn: "丰缘", sinnoh: "神奥", unova: "合众",
  };
  const CAPTURE_BERRIES = {
    "razz-berry": { name: "蔓莓果", mult: 1.25 },
    "golden-razz-berry": { name: "金色蔓莓果", mult: 1.5 },
  };
  const CATCH = 0.04;
  const STAY_MIN = 15;
  const CONFIRM_POLLS = 1;

  function create(data) {
    const pokemon = (data && data.pokemon) || {};
    const chapters = Array.isArray(data && data.chapters) ? data.chapters : [];
    const defs = [];
    for (const group of GROUPS) {
      for (const id of group.ids) {
        defs.push({ id, group, name: pokemon[id]?.name || `#${id}` });
      }
    }

    const firstChapter = {};
    chapters.forEach((entry, index) => {
      const region = entry && entry.region;
      if (region && firstChapter[region] == null) firstChapter[region] = index;
    });

    function chapterInfo(ch) {
      if (ch == null || !Number.isFinite(+ch)) {
        return { index: null, name: "", region: null, regionName: "", no: null, label: "—" };
      }
      const entry = chapters[ch] || {};
      const region = entry.region || null;
      const regionName = region ? (REGION_NAMES[region] || region) : "";
      const first = region && firstChapter[region] != null ? firstChapter[region] : null;
      const no = first != null ? ch - first + 1 : ch + 1;
      const name = entry.name || `第${no}章`;
      return {
        index: ch,
        name,
        region,
        regionName,
        no,
        label: regionName ? `${regionName} · 第${no}章` : `第${no}章`,
      };
    }

    function isCaught(save, id) {
      const caught = save && save.roam && Array.isArray(save.roam.caught) ? save.roam.caught : [];
      return caught.includes(id) || !!(save && save.dex && save.dex[id]);
    }

    function analyze(save, now = Date.now()) {
      const adv = (save && save.adv) || {};
      const badges = Array.isArray(adv.badges) ? adv.badges : [];
      const chapter = adv.chapter;
      const rows = defs.map(({ id, group, name }) => {
        const unlocked = badges.includes(group.unlock);
        const caught = isCaught(save, id);
        const at = (save && save.roam && save.roam.at && save.roam.at[id]) || null;
        const info = chapterInfo(at && at.ch);
        const remainMs = at && at.until != null ? +at.until - now : null;
        let status = "unknown";
        if (caught) status = "caught";
        else if (!unlocked) status = "locked";
        else if (!at) status = "unknown";
        else if (remainMs != null && remainMs <= 0) status = "expired";
        else if (at.ch === chapter) status = "here";
        else status = "away";
        const weather = WEATHER[id] || null;
        return {
          id,
          name,
          group,
          region: group.region,
          regionName: group.regionName,
          unlock: group.unlock,
          unlocked,
          caught,
          at,
          remainMs,
          status,
          chapter: at ? at.ch : null,
          chapterInfo: info,
          chapterLabel: info.label,
          chapterName: info.name,
          chapterNo: info.no,
          weather,
          weatherName: weather ? (WEATHER_NAMES[weather] || weather) : "",
        };
      });
      return {
        save: !!save,
        chapter,
        rows,
        unlocked: rows.filter((row) => row.unlocked),
        targets: rows.filter((row) => row.unlocked && !row.caught),
        byId: new Map(rows.map((row) => [row.id, row])),
      };
    }

    function findMonTries(save, id) {
      const lists = [
        save && save.mons,
        (save && save.pension && save.pension.mons || []).map((entry) => entry && entry.mon),
        ((save && save.under && save.under.slots) || []).flatMap((slot) => (slot && slot.mons) || []),
      ];
      for (const list of lists) {
        for (const mon of list || []) {
          if (mon && mon.id === id && mon.tries != null && Number.isFinite(+mon.tries)) {
            return Math.max(0, Math.floor(+mon.tries));
          }
        }
      }
      // 压缩存档：mz.m 的条目是 [uid, id, level, ..., extra]。
      const packed = (save && save.mz && save.mz.m) || [];
      for (const entry of packed) {
        if (Array.isArray(entry) && entry[1] === id && entry[7] && entry[7].tries != null) {
          return Math.max(0, Math.floor(+entry[7].tries));
        }
      }
      return null;
    }

    function snapshot(save, id) {
      const adv = (save && save.adv) || {};
      const at = (save && save.roam && save.roam.at && save.roam.at[id]) || null;
      const battle = adv.battle || null;
      const battleRoam = !!battle && (
        battle.roam === id
        || Number(battle.roam) === id
        || (Array.isArray(battle.enemies) && battle.enemies.some((entry) => entry && entry.id === id))
      );
      return {
        chapter: adv.chapter,
        node: adv.node,
        battle: !!battle,
        battleRoam,
        at,
        caught: isCaught(save, id),
        pendingTries: Math.max(0, Math.floor(+((save && save.legTries && save.legTries[id]) || 0))),
        monTries: findMonTries(save, id),
      };
    }

    function captureRate(save, now = Date.now()) {
      const buff = save && save.buffs && save.buffs.capture;
      const active = buff && +buff.until > now ? CAPTURE_BERRIES[buff.key] : null;
      const mult = active ? active.mult : 1;
      return {
        base: CATCH,
        rate: CATCH * mult,
        mult,
        berry: active ? active.name : null,
        key: active ? buff.key : null,
      };
    }

    function tries(save, id) {
      const snap = snapshot(save, id);
      const total = snap.caught
        ? (snap.monTries == null ? null : snap.monTries)
        : snap.pendingTries;
      return { total, pending: snap.pendingTries, caught: snap.monTries, caughtYet: snap.caught };
    }

    function state(save, id, now = Date.now()) {
      if (!save) return { kind: "no-save" };
      const info = analyze(save, now);
      const row = info.byId.get(id) || null;
      if (!row) return { kind: "unknown", info };
      const snap = snapshot(save, id);
      if (row.status === "caught") return { kind: "caught", row, snap, info };
      if (row.status === "locked") return { kind: "locked", row, snap, info };
      if (snap.battleRoam) return { kind: "battle", row, snap, info };
      if (row.status === "expired") return { kind: "expired", row, snap, info };
      if (row.status === "away") return { kind: "away", row, snap, info };
      if (row.status === "here") return { kind: "here", row, snap, info };
      return { kind: "unknown", row, snap, info };
    }

    function canStart(save, id, now = Date.now()) {
      const st = state(save, id, now);
      if (!st.row) return { ok: false, reason: "unknown", st };
      if (st.kind === "here" || st.kind === "battle") return { ok: true, st };
      if (st.kind === "away") {
        if (!st.snap.at || st.snap.at.until <= now) return { ok: false, reason: "expired", st };
        return { ok: true, st, navigate: true };
      }
      return { ok: false, reason: st.kind, st };
    }

    // 纯状态机：让 content.js 只负责 DOM 点击与定时器，测试可覆盖全部转移。
    function next(save, id, prev = {}, now = Date.now(), limits = {}) {
      const info = analyze(save, now);
      const row = info.byId.get(id) || null;
      const snap = snapshot(save, id);
      const current = {
        sawBattle: !!prev.sawBattle,
        gonePolls: Math.max(0, Math.floor(+prev.gonePolls || 0)),
        attempts: Math.max(0, Math.floor(+prev.attempts || 0)),
        startedAt: prev.startedAt == null ? now : +prev.startedAt,
      };
      const maxAttempts = limits.maxAttempts == null ? Infinity : limits.maxAttempts;
      const maxMs = limits.maxMs == null ? Infinity : limits.maxMs;
      const confirmPolls = limits.confirmPolls == null ? CONFIRM_POLLS : limits.confirmPolls;
      const result = (action, extra = {}) => ({
        action, prev: current, snap, row, info, ...extra,
      });

      if (!save) return result("stop", { reason: "no-save" });
      if (snap.caught || (row && row.status === "caught")) return result("caught");
      if (row && row.status === "locked") return result("stop", { reason: "locked" });
      if (maxMs !== Infinity && now - current.startedAt > maxMs) {
        return result("stop", { reason: "timeout" });
      }

      // 战斗一旦开始就让它结束；即使目标在这期间换章或 15 分钟到期。
      if (snap.battleRoam) {
        current.sawBattle = true;
        current.gonePolls = 0;
        return result("battle");
      }

      if (current.sawBattle) {
        current.gonePolls += 1;
        if (current.gonePolls < confirmPolls) {
          return result("wait", { phase: "battle-end" });
        }
        current.sawBattle = false;
        current.gonePolls = 0;
        // 战斗期间目标换章：先跟过去，不算重开；窗口结束则停下。
        if (!snap.at) return result("stop", { reason: "no-target" });
        if (snap.at.until <= now) return result("stop", { reason: "expired" });
        if (snap.at.ch !== snap.chapter) {
          return result("navigate", { chapter: snap.at.ch });
        }
        current.attempts += 1;
        if (current.attempts >= maxAttempts) {
          return result("stop", { reason: "max-attempts" });
        }
        return result("restart");
      }

      if (!snap.at) return result("stop", { reason: "no-target" });
      if (snap.at.until <= now) return result("stop", { reason: "expired" });
      if (snap.at.ch !== snap.chapter) {
        return result("navigate", { chapter: snap.at.ch });
      }
      return result("wait", { phase: "hunting" });
    }

    function formatDuration(ms) {
      if (ms == null || !Number.isFinite(+ms)) return "—";
      if (ms <= 0) return "已到期";
      const total = Math.floor(ms / 1000);
      const h = Math.floor(total / 3600);
      const m = Math.floor((total % 3600) / 60);
      const s = total % 60;
      const pad = (value) => String(value).padStart(2, "0");
      return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
    }

    function wildCount(save) {
      const value = save && save.wildN;
      if (Number.isFinite(value)) return Math.max(0, Math.floor(value));
      return Math.max(0, Math.floor(+((save && save.stats && save.stats.battles) || 0)));
    }

    function remainingWildNodes(save) {
      const adv = (save && save.adv) || {};
      if (!Array.isArray(adv.nodes)) return 0;
      const current = Number.isInteger(adv.node) ? adv.node : -1;
      return adv.nodes.filter((node, index) => index > current && node && node.type === "wild").length;
    }

    function hasBattle(save) {
      return !!(save && save.adv && save.adv.battle);
    }

    function lingerDone(linger, save, now) {
      if (!linger) return true;
      const adv = (save && save.adv) || {};
      const nodes = Array.isArray(adv.nodes) ? adv.nodes : [];
      const count = wildCount(save) - linger.startWild;
      return count >= linger.extraBattles
        || now - linger.startedAt >= linger.maxMs
        || adv.chapter !== linger.chapter
        || (nodes.length > 0 && adv.node >= nodes.length - 1);
    }

    function awayTarget(save, id, now) {
      const st = state(save, id, now);
      if (st.kind !== "away" || !st.row) return null;
      return st.row;
    }

    return {
      analyze,
      state,
      canStart,
      next,
      snapshot,
      captureRate,
      tries,
      chapterInfo,
      formatDuration,
      wildCount,
      remainingWildNodes,
      hasBattle,
      lingerDone,
      awayTarget,
      nameOf: (id) => pokemon[id]?.name || `#${id}`,
    };
  }

  return {
    create,
    GROUPS,
    WEATHER,
    WEATHER_NAMES,
    REGION_NAMES,
    CAPTURE_BERRIES,
    CATCH,
    STAY_MIN,
    CONFIRM_POLLS,
  };
});
