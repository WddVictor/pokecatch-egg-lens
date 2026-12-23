(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchBackground = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const DEBUGGER_VERSION = "1.3";
  const FOCUS_COMMAND = "Emulation.setFocusEmulationEnabled";
  const SITE_PATTERN = /^https:\/\/pokecatch-online\.app\//;
  const UNDERGROUND_HOST = "com.pokecatch_egg_lens.underground";
  const SIMULATION_MODES = new Set(["legend", "league", "tower", "training", "current"]);
  const CANCELLED = { ok: false, code: "cancelled" };
  const LEGEND_SETTINGS = "legendSettings";
  const LEGEND_SETTING_LIMITS = { seeds: [10, 60], candidates: [1, 6] };
  const LEGEND_REGIONS = new Set(["all", "kanto", "johto", "hoenn", "sinnoh", "unova", "kalos", "mega"]);
  const LEGEND_SORTS = new Set(["region", "win-desc", "win-asc"]);
  const MESSAGE = Object.freeze({
    GET: "bg-tab:get",
    SET: "bg-tab:set",
    STATE: "bg-tab:state",
    PREDICT: "underground:predict",
    SETUP: "underground:setup",
    STATUS: "underground:status",
    PROGRESS: "underground:progress",
    LEGEND_SETTING: "legend:setting",
  });

  function isAllowedUrl(url) {
    return typeof url === "string" && SITE_PATTERN.test(url);
  }

  function errorText(error) {
    const text = String((error && error.message) || error || "").trim() || "未知错误";
    if (/Another debugger is already attached/i.test(text)) {
      return "已有调试器连接此标签页，请先关闭 DevTools";
    }
    return text;
  }

  function nativeSetupRequired(error) {
    return /not found|forbidden|unavailable/i.test(error?.message || "");
  }

  function create(chrome) {
    // 每个标签页一条会话；pending 避免连续点击时重复 attach。
    const sessions = new Set();
    const pending = new Map();
    const simulationRuns = new Map();
    let legendSettingWrites = Promise.resolve();

    function notify(tabId, active, error) {
      const message = { type: MESSAGE.STATE, active };
      if (error) message.error = error;
      try {
        return Promise.resolve(chrome.tabs.sendMessage(tabId, message)).catch(() => {});
      } catch (err) {
        return Promise.resolve();
      }
    }

    async function resolveTab(sender) {
      const tab = sender && sender.tab;
      if (!tab || tab.id == null) return null;
      let url = tab.url;
      if (!url && typeof chrome.tabs.get === "function") {
        try {
          url = (await chrome.tabs.get(tab.id)).url;
        } catch (err) {
          url = "";
        }
      }
      return { tabId: tab.id, url };
    }

    async function isAttached(tabId) {
      try {
        // getTargets().attached 也会把外部 CDP / DevTools 算进来，只有命令能确认是本扩展的会话。
        await chrome.debugger.sendCommand({ tabId }, "Page.getFrameTree", {});
        return true;
      } catch (err) {
        return false;
      }
    }

    async function start(tabId, url) {
      if (!isAllowedUrl(url)) {
        return { active: false, error: "仅支持 pokecatch-online.app 页面" };
      }
      if (sessions.has(tabId)) {
        if (await isAttached(tabId)) return { active: true };
        // 连接被静默断开时先清理，再重新 attach。
        await stop(tabId);
      }
      if (pending.has(tabId)) return pending.get(tabId);

      const task = (async () => {
        try {
          await chrome.debugger.attach({ tabId }, DEBUGGER_VERSION);
          try {
            await chrome.debugger.sendCommand({ tabId }, FOCUS_COMMAND, { enabled: true });
          } catch (err) {
            try {
              await chrome.debugger.detach({ tabId });
            } catch (detachError) {
              // 已断开时忽略。
            }
            throw err;
          }
          try {
            // 用于监听 Page.frameNavigated：离开站点时即使没有 tabs 权限也能拿到 URL。
            await chrome.debugger.sendCommand({ tabId }, "Page.enable", {});
          } catch (err) {
            // 页面域不可用时仍保留 focus emulation。
          }
          sessions.add(tabId);
          return { active: true };
        } catch (err) {
          return { active: false, error: errorText(err) };
        } finally {
          pending.delete(tabId);
        }
      })();
      pending.set(tabId, task);
      return task;
    }

    async function stop(tabId) {
      const inflight = pending.get(tabId);
      if (inflight) {
        try {
          await inflight;
        } catch (err) {
          // pending 自身不 reject。
        }
      }
      if (!sessions.delete(tabId)) return { active: false };

      try {
        await chrome.debugger.sendCommand({ tabId }, FOCUS_COMMAND, { enabled: false });
      } catch (err) {
        // 连接已断时仍继续 detach。
      }
      try {
        await chrome.debugger.detach({ tabId });
      } catch (err) {
        // 标签页已关闭或已由 Chrome 断开。
      }
      await notify(tabId, false);
      return { active: false };
    }

    async function onDetach(source) {
      const tabId = source && source.tabId;
      if (tabId == null || !sessions.has(tabId)) return;
      // 先删会话再通知：关闭流程自己 detach 时不会重复推送。
      sessions.delete(tabId);
      await notify(tabId, false, "Chrome 已断开调试连接，请重新开启");
    }

    function onFrameNavigated(source, params) {
      const tabId = source && source.tabId;
      const frame = params && params.frame;
      if (tabId == null || !frame || frame.parentId) return;
      cancelSimulationRuns(tabId);
      if (sessions.has(tabId) && !isAllowedUrl(frame.url)) void stop(tabId);
    }

    function onRemoved(tabId) {
      cancelSimulationRuns(tabId);
      sessions.delete(tabId);
      pending.delete(tabId);
    }

    async function onUpdated(tabId, changeInfo, tab) {
      if (changeInfo.status === "loading") cancelSimulationRuns(tabId);
      if (!sessions.has(tabId)) return;
      const url = changeInfo.url || (tab && tab.url);
      if (url && !isAllowedUrl(url)) {
        await stop(tabId);
        return;
      }
      // 站内刷新会丢掉 focus emulation，页面加载完成后重新开启。
      if (changeInfo.status === "complete" && isAllowedUrl(url)) {
        try {
          await chrome.debugger.sendCommand({ tabId }, FOCUS_COMMAND, { enabled: true });
        } catch (err) {
          // 连接已断时由 onDetach 复位。
        }
      }
    }

    function cancelSimulationRuns(tabId) {
      const prefix = `${tabId}:`;
      for (const [key, cancel] of simulationRuns) {
        if (key.startsWith(prefix)) cancel();
      }
    }

    function updateLegendSetting(field, value) {
      const storage = chrome.storage?.local;
      if (!storage) return { ok: false };
      if (field === "region") {
        if (typeof value !== "string" || !LEGEND_REGIONS.has(value)) return { ok: false };
      } else if (field === "sort") {
        if (!LEGEND_SORTS.has(value)) return { ok: false };
      } else if (!Object.hasOwn(LEGEND_SETTING_LIMITS, field)) {
        return { ok: false };
      } else {
        const [min, max] = LEGEND_SETTING_LIMITS[field];
        if (!Number.isInteger(value) || value < min || value > max) return { ok: false };
      }
      legendSettingWrites = legendSettingWrites.then(async () => {
        const stored = (await storage.get(LEGEND_SETTINGS))?.[LEGEND_SETTINGS];
        await storage.set({ [LEGEND_SETTINGS]: { ...stored, [field]: value } });
        return { ok: true };
      }).catch(() => ({ ok: false }));
      return legendSettingWrites;
    }

    function predictWithProgress(tabId, runId, request, signal) {
      return new Promise((resolve, reject) => {
        const port = chrome.runtime.connectNative(UNDERGROUND_HOST);
        const chunks = [];
        let settled = false;
        const onAbort = () => finish(resolve, CANCELLED);
        const onTimeout = () => finish(resolve, { ok: false, error: "模拟超时：本地模拟器长时间没有报告进度，请重试" });
        let timer = setTimeout(onTimeout, 125000);
        function cleanup() {
          settled = true;
          clearTimeout(timer);
          signal?.removeEventListener("abort", onAbort);
        }
        function finish(settle, value) {
          if (settled) return;
          cleanup();
          settle(value);
          port.disconnect();
        }
        port.onMessage.addListener(message => {
          if (settled) return;
          if (message?.type !== "progress") {
            const result = message?.result;
            if (signal && message?.ok && (chunks.length || result?.chunkCount != null)) {
              if (result?.encoding !== "gzip-base64" || !chunks.length || result.chunkCount !== chunks.length) {
                finish(resolve, { ok: false, error: "本地模拟器返回的结果分片不完整" });
              } else {
                finish(resolve, { ...message, result: { encoding: result.encoding, data: chunks.join("") } });
              }
              return;
            }
            finish(resolve, message);
            return;
          }
          const progress = message.progress;
          if (signal && progress?.stage === "legend-result-chunk") {
            if (progress.index !== chunks.length || typeof progress.data !== "string" || !progress.data) {
              finish(resolve, { ok: false, error: "本地模拟器返回的结果分片无效" });
              return;
            }
            chunks.push(progress.data);
            clearTimeout(timer);
            timer = setTimeout(onTimeout, 125000);
            return;
          }
          if (!["loading", "scout", "sample", "refine", "combine", "legend", "league", "tower", "training"].includes(progress?.stage)) return;
          clearTimeout(timer);
          timer = setTimeout(onTimeout, 125000);
          Promise.resolve(chrome.tabs.sendMessage(tabId, { type: MESSAGE.PROGRESS, runId, progress }, { frameId: 0 })).catch(() => {});
        });
        port.onDisconnect.addListener(() => {
          const error = chrome.runtime.lastError;
          if (settled) return;
          cleanup();
          reject(new Error(error?.message || "本地模拟器已断开"));
        });
        signal?.addEventListener("abort", onAbort, { once: true });
        try { port.postMessage({ ...request, progress: true, ...(signal && { cancelOnDisconnect: true }) }); }
        catch (error) { finish(reject, error); }
      });
    }

    async function prepareSimulator(build) {
      if (typeof chrome.runtime.sendNativeMessage !== "function") {
        return { ok: false, error: "本地模拟器未安装" };
      }
      try {
        const reply = await chrome.runtime.sendNativeMessage(UNDERGROUND_HOST, { action: "prepare", build });
        return reply?.ok && reply.ready === true
          ? { ok: true }
          : { ok: false, error: reply?.error || "当前游戏版本准备失败" };
      } catch (error) {
        return { ok: false, error: errorText(error) };
      }
    }

    async function predictWithAutoPrepare(tabId, runId, request) {
      const key = runId && (SIMULATION_MODES.has(request?.mode) || request?.preview === true) ? `${tabId}:${runId}` : null;
      const controller = key ? new AbortController() : null;
      const signal = controller?.signal;
      const cancel = () => controller.abort();
      const send = () => {
        if (typeof chrome.runtime.connectNative === "function" && runId) {
          return predictWithProgress(tabId, runId, request, signal);
        }
        if (typeof chrome.runtime.sendNativeMessage !== "function") throw new Error("Native messaging unavailable");
        return chrome.runtime.sendNativeMessage(UNDERGROUND_HOST, request);
      };
      if (key) simulationRuns.set(key, cancel);
      try {
        const response = await send();
        if (signal?.aborted) return CANCELLED;
        const build = request?.build;
        if (response?.code !== "bundle-required" || typeof build !== "string" ||
            !/^[a-f0-9]{10}$/.test(build)) {
          return response;
        }
        if (runId) {
          try {
            await chrome.tabs.sendMessage(tabId, {
              type: MESSAGE.PROGRESS, runId, progress: { stage: "prepare" },
            }, { frameId: 0 });
          } catch (error) {
            // 页面已关闭时继续准备；下次请求仍可复用已下载的脚本。
          }
        }
        if (signal?.aborted) return CANCELLED;
        const prepared = await prepareSimulator(build);
        if (signal?.aborted) return CANCELLED;
        if (!prepared.ok) {
          return {
            ...response,
            error: `无法自动准备当前游戏版本（${prepared.error}）。请到「地下通道」点「准备当前游戏版本」重试。`,
          };
        }
        const retried = await send();
        return signal?.aborted ? CANCELLED : retried;
      } finally {
        if (key && simulationRuns.get(key) === cancel) simulationRuns.delete(key);
      }
    }

    async function handleMessage(message, sender) {
      const type = message && message.type;
      if (type === MESSAGE.PREDICT || type === MESSAGE.SETUP || type === MESSAGE.STATUS || type === MESSAGE.LEGEND_SETTING) {
        const target = await resolveTab(sender);
        if (!target || !isAllowedUrl(target.url) ||
          (sender.url && !isAllowedUrl(sender.url)) || (sender.frameId != null && sender.frameId !== 0)) {
          return { ok: false, error: "请从 PokeCatch 游戏页面打开" };
        }
        if (type === MESSAGE.LEGEND_SETTING) return updateLegendSetting(message.field, message.value);
        if (type === MESSAGE.SETUP || type === MESSAGE.STATUS) {
          if (message.build != null && (typeof message.build !== "string" || !/^[a-f0-9]{10}$/.test(message.build))) {
            return { ok: false, error: "游戏版本指纹无效" };
          }
        }
        if (type === MESSAGE.STATUS) {
          try {
            if (typeof chrome.runtime.sendNativeMessage !== "function") throw new Error("Native messaging unavailable");
            const reply = await chrome.runtime.sendNativeMessage(UNDERGROUND_HOST,
              { action: "status", ...(message.build ? { build: message.build } : {}) });
            return { ok: true, installed: true, ready: reply?.ok ? reply.ready === true : null, progress: reply?.progress === true };
          } catch (error) {
            return nativeSetupRequired(error) ? { ok: true, installed: false } : { ok: false };
          }
        }
        if (type === MESSAGE.SETUP) {
          const page = new URL(chrome.runtime.getURL("underground-install.html"));
          if (message.build) page.searchParams.set("build", message.build);
          try {
            await chrome.tabs.create({ url: page.href });
            return { ok: true };
          } catch (error) {
            return { ok: false, error: "无法打开本地模拟器安装页" };
          }
        }
        try {
          const validRun = typeof message.runId === "string" && /^[a-f0-9-]{36}$/.test(message.runId);
          if (message.cancel === true) {
            const cancel = validRun ? simulationRuns.get(`${target.tabId}:${message.runId}`) : undefined;
            cancel?.();
            return { ok: true, cancelled: Boolean(cancel) };
          }
          return await predictWithAutoPrepare(target.tabId, validRun ? message.runId : null, message.request);
        } catch (error) {
          const needsSetup = nativeSetupRequired(error);
          return { ok: false, ...(needsSetup ? { code: "setup-required" } : {}), error: needsSetup
            ? "尚未安装本地模拟器，请点「安装本地模拟器」"
            : "本地模拟器未返回结果，请用 CLI 检查安装" };
        }
      }
      if (type !== MESSAGE.GET && type !== MESSAGE.SET) return undefined;

      const target = await resolveTab(sender);
      if (!target) return { active: false, error: "无法确定标签页" };
      if (type === MESSAGE.GET) {
        if (sessions.has(target.tabId) && !(await isAttached(target.tabId))) {
          await stop(target.tabId);
        }
        return { active: sessions.has(target.tabId) };
      }
      if (message.enabled) return start(target.tabId, target.url);
      return stop(target.tabId);
    }

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      const result = handleMessage(message, sender);
      if (!result || typeof result.then !== "function") return false;
      result.then(sendResponse, (error) => sendResponse({ active: false, error: errorText(error) }));
      return true;
    });

    chrome.debugger.onDetach.addListener((source, reason) => {
      void onDetach(source, reason);
    });
    chrome.debugger.onEvent.addListener((source, method, params) => {
      if (method === "Page.frameNavigated") onFrameNavigated(source, params);
    });
    chrome.tabs.onRemoved.addListener(onRemoved);
    chrome.tabs.onReplaced?.addListener((_addedTabId, removedTabId) => onRemoved(removedTabId));
    chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
      void onUpdated(tabId, changeInfo, tab);
    });

    return { handleMessage, isAllowedUrl, MESSAGE };
  }

  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage && chrome.debugger) {
    create(chrome);
  }

  return { create, MESSAGE, DEBUGGER_VERSION };
});
