(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.PokecatchBackground = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const DEBUGGER_VERSION = "1.3";
  const FOCUS_COMMAND = "Emulation.setFocusEmulationEnabled";
  const SITE_PATTERN = /^https:\/\/pokecatch-online\.app\//;
  const MESSAGE = Object.freeze({
    GET: "bg-tab:get",
    SET: "bg-tab:set",
    STATE: "bg-tab:state",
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

  function create(chrome) {
    // 每个标签页一条会话；pending 避免连续点击时重复 attach。
    const sessions = new Set();
    const pending = new Map();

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
      if (tabId == null || !sessions.has(tabId)) return;
      const frame = params && params.frame;
      if (!frame || frame.parentId) return;
      if (!isAllowedUrl(frame.url)) void stop(tabId);
    }

    function onRemoved(tabId) {
      sessions.delete(tabId);
      pending.delete(tabId);
    }

    async function onUpdated(tabId, changeInfo, tab) {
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

    async function handleMessage(message, sender) {
      const type = message && message.type;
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
