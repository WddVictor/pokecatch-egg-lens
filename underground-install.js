(() => {
  const host = "com.pokecatch_egg_lens.underground";
  const value = new URL(location.href).searchParams.get("build") || "";
  const build = /^[a-f0-9]{10}$/.test(value) ? value : null;
  const registration = document.querySelector("#registration");
  const command = document.querySelector("#install-command");
  const copyStatus = document.querySelector("#copy-status");
  const prepare = document.querySelector("#prepare");
  const status = document.querySelector("#status");

  async function check(action) {
    prepare.disabled = true;
    status.textContent = action === "prepare" ? "正在检测安装并准备游戏脚本…" : "正在检测本地模拟器…";
    try {
      const result = await chrome.runtime.sendNativeMessage(host, { action, ...(build ? { build } : {}) });
      if (!result?.ok) {
        if (action === "status") registration.hidden = false;
        status.textContent = action === "status" ? "本地模拟器需要重新注册，请运行上面的命令。"
          : result?.error || "无法准备当前游戏版本，请稍后重试。";
        return;
      }
      if (result.progress !== true) {
        registration.hidden = false;
        status.textContent = "已检测到旧版本地模拟器，运行上面的命令可切换到当前版本。";
        return;
      }
      registration.hidden = Boolean(result.ready || result.managed);
      if (!build) status.textContent = "本地模拟器已连接。请从已加载的游戏页打开此入口，以匹配游戏版本。";
      else if (result.ready) status.textContent = "当前游戏版本已就绪，可以回游戏页计算。";
      else if (result.managed) status.textContent = "本地模拟器已注册。点「检测安装并准备」，下载匹配的官方游戏脚本。";
      else status.textContent = "当前注册指向旧版游戏脚本，请运行上面的命令更新。";
    } catch (error) {
      registration.hidden = false;
      status.textContent = "还未检测到本地模拟器。运行上面的命令后，再点「检测安装并准备」。";
    } finally {
      prepare.disabled = false;
    }
  }

  document.querySelector("#copy-command").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(command.textContent);
      copyStatus.textContent = "已复制";
    } catch (error) {
      const range = document.createRange();
      range.selectNodeContents(command);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      copyStatus.textContent = "命令已选中，请手动复制";
    }
  });
  prepare.addEventListener("click", () => { void check(build ? "prepare" : "status"); });
  void (async () => {
    const { os } = await chrome.runtime.getPlatformInfo();
    if (os !== "mac") status.textContent = "本地模拟器目前只支持 macOS。";
    else await check("status");
  })();
})();
