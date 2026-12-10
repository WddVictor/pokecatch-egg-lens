(() => {
  const host = "com.pokecatch_egg_lens.underground";
  const params = new URL(location.href).searchParams;
  const value = params.get("build") || "";
  const build = /^[a-f0-9]{10}$/.test(value) ? value : null;
  const download = document.querySelector("#download");
  const prepare = document.querySelector("#prepare");
  const status = document.querySelector("#status");
  const info = document.querySelector("#package-info");
  const packageRoot = "underground-predictor/dist/";
  let packageAvailable = false;

  async function findPackage() {
    const { os, arch } = await chrome.runtime.getPlatformInfo();
    if (os !== "mac") {
      info.textContent = "本地模拟器目前只支持 macOS。";
      prepare.disabled = true;
      return false;
    }
    try {
      const response = await fetch(chrome.runtime.getURL(`${packageRoot}installer.json`));
      if (!response.ok) throw new Error();
      const meta = await response.json();
      if (meta.extensionId !== chrome.runtime.id || meta.version !== chrome.runtime.getManifest().version) {
        info.textContent = "下载包与当前扩展不匹配，请重新构建当前扩展的安装包。";
        return false;
      }
      if (meta.arch !== arch) {
        info.textContent = "当前扩展目录里没有与这台 Mac 架构匹配的安装包。";
        return false;
      }
      const name = `PokeCatch-Simulator-${meta.version}-macos-${meta.arch}.pkg`;
      download.href = chrome.runtime.getURL(`${packageRoot}${name}`);
      download.download = name;
      download.hidden = false;
      info.textContent = meta.signed ? "请在 macOS 安装器中确认一次。" : "这是本机生成的未签名测试包，未经过 Apple 公证。";
      return true;
    } catch (error) {
      info.textContent = "当前扩展目录里没有构建好的安装包。";
      return false;
    }
  }

  async function check(action) {
    prepare.disabled = true;
    status.textContent = action === "prepare" ? "正在检测安装并准备游戏脚本…" : "正在检测本地模拟器…";
    try {
      const result = await chrome.runtime.sendNativeMessage(host, { action, ...(build ? { build } : {}) });
      if (!result?.ok) {
        status.textContent = result?.error || "本地模拟器版本较旧，请安装新版。";
        return "update";
      }
      if (result.progress !== true) {
        status.textContent = "已检测到旧版本地模拟器，更新后才支持实时进度。";
        return "update";
      }
      download.hidden = true;
      if (!build) status.textContent = "本地模拟器已连接。请从已加载的游戏页打开此入口，以匹配游戏版本。";
      else if (result.ready) status.textContent = "安装成功，当前游戏版本已就绪，可以计算。";
      else if (result.managed) status.textContent = "已检测到安装，请点「检测安装并准备」以匹配当前游戏版本。";
      else status.textContent = "旧版安装指定的游戏脚本不匹配，请安装新版或更新原有配置。";
      return "installed";
    } catch (error) {
      status.textContent = "还未检测到本地模拟器。打开安装包并完成安装后，再点「检测安装并准备」。";
      download.hidden = !packageAvailable;
      return "missing";
    } finally {
      prepare.disabled = false;
    }
  }

  prepare.addEventListener("click", () => { void check(build ? "prepare" : "status"); });
  void (async () => {
    packageAvailable = await findPackage();
    if (prepare.disabled) {
      status.textContent = "此系统无法安装本地模拟器。";
      return;
    }
    const state = await check("status");
    if (packageAvailable && state !== "installed" && params.get("download") === "1") download.click();
  })();
})();
