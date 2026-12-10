# 地下通道本地模拟器

需要 macOS。本机安装包自带 Node.js；手工安装和独立 CLI 需要 Node.js 22+。

## 在游戏页使用

在「助手 → 队伍 → 地下通道」点「安装本地模拟器」，打开下载的 `.pkg` 并在 macOS 确认。回到安装页点「检测安装并准备」，会下载与当前游戏版本匹配的官方脚本，校验后缓存到本机。游戏更新后再打开该入口准备新版本，无需重装。模拟期间不联网。

本地模拟器和游戏脚本就绪后，地下通道不再显示安装按钮。计算时显示当前阶段和该阶段已完成的模拟局数。旧安装包仍可计算，但需要点「更新本地模拟器进度支持」安装这一版，才能看到实际局数。

安装包适用于 Apple 芯片 Mac，只安装到当前用户目录，不安装系统服务。它是针对构建时的 macOS 账户和解包扩展 ID 生成的本机产物，不提交到仓库；无签名版本仅用于本机验收，未经过 Apple 公证。

### 构建安装包或手工安装

在 Apple 芯片 Mac 上执行 `node underground-predictor/build-macos-pkg.mjs` 可重建扩展的下载包。用 `--extension-id` 可指定 `chrome://extensions` 显示的 ID（默认从当前解包扩展目录推导）。输出位于 `underground-predictor/dist/`。使用 `--sign` 时需传入可用的 Developer ID Installer 身份；签名后正式分发仍需 Apple 公证。

不使用安装包时，从 `chrome://extensions` 复制扩展 ID，在仓库根目录执行一次：

```sh
node underground-predictor/install.mjs --extension-id <扩展ID> --bundle /path/to/app.<hash>.js
```

安装器把启动器和 Chrome Native Messaging 登记写到当前用户的 `~/Library/Application Support/`，仅授权该扩展 ID。更新客户端时，再用匹配当前游戏页面的脚本执行一次。移动仓库或更换 Node.js 路径后也需重新登记。

重新加载扩展并刷新游戏页，打开「助手 → 队伍 → 地下通道」点击「计算剩余槽位」。结果包含「冲层数」和「总收益」两套安排：前者优先突破纪录，后者以预期碎片总数排序、金币作并列时的比较。只计算已解锁且未出发的槽位，不超过当天剩余次数；同一方案内不会重复分配个体。点某槽的「一键填入」仅替换该槽草稿，不派遣、不变更洞窟或起始层。若游戏尚未生成洞窟主题，先打开游戏的地下通道页。

需要单槽对照时，使用下方「计算推荐」。已出发槽位会显示游戏记录、原队模拟和推荐队模拟。Chrome 按需启动本地进程；同步更新客户端脚本后才能模拟新版本。

## 单独跑 JSON 文档

```sh
node underground-predictor/predict.mjs --bundle /path/to/app.js --input /path/to/case.json --output /path/to/result.json
```

`--output` 可省略，结果打印到标准输出。指定时请使用新文件名。`case.json` 示例可直接配合匹配的游戏脚本运行：

```json
{
  "save": {
    "mons": [
      {"uid":"rayquaza","id":384,"level":100},
      {"uid":"mewtwo","id":150,"level":100},
      {"uid":"garchomp","id":445,"level":100},
      {"uid":"palkia","id":484,"level":100}
    ],
    "adv":{"chapter":59,"unlocked":59,"badges":["Forêt"]},
    "under":{"best":150}
  },
  "theme":"volcanic",
  "start":25,
  "seeds":10,
  "currentTeam":["rayquaza","mewtwo","garchomp"],
  "asOf":1796875200000
}
```

- `save` 可用解包或原始压缩 JSON 存档。`theme` 可用 `flooded`、`volcanic`、`crystal`、`dark`、`ancient`、`galleries`。选已出发的 `bay`（从 0 开始）会沿用该趟的发队记录，并返回 `actual` 层数和 `current` 原队模拟。撤回时 `actual` 为撤回层数。推荐仍从当前存档的可用个体中搜索。选空闲 `bay` 时会检查槽位、每日次数和其他槽位的草稿，省略 `theme` 时读取该槽位已生成的主题。
- `start` 默认为 1，需要可从该起始层出发。`seeds` 可填 10–60，单槽默认 40，剩余槽位联算默认 24。`asOf` 是毫秒时间戳，用于游戏时间和当天已用成员判断。省略时取存档更新时间或存档日期。`timeZone` 可指定模拟昼夜所用的 IANA 时区，CLI 默认取本机时区，扩展取浏览器时区。
- `currentTeam` 可省略。填三只个体的 UID 时，结果会附上同一批种子的当前队层数。可用 `build` 指定脚本 SHA-256 的前 10 位或完整值。
- 批量模式用 `"mode":"remaining"`，不传 `bay`、`theme`、`start`、`currentTeam`。可选 `"starts":{"1":25}` 指定第 2 槽从 25 层起（槽位从 0 开始编号），其余默认从 1 层起。返回 `plans.climb` 和 `plans.loot`（含每槽队伍、层数估计及奖励），未安排或无法模拟的槽位另列。收益基于官方掉落，不含一次性里程碑；总收益是估计值，不保证实战掉落。

报告包含游戏脚本版本和 SHA-256、采样种子、个体 UID、逐局层数、中位数、P10–P90、样本最高层。候选经快速筛选，再用游戏的 `Underground.simulate` 比较入围队伍。结果是这批种子的统计估计，正式出发时使用的服务器种子另行分配。

CLI 和扩展使用同一计算入口。模拟运行在 macOS 禁网子进程，读取本地客户端脚本，用内存存档执行；游戏本体照常运行。测试使用合成样本，实测存档和游戏脚本只保存在本机。
