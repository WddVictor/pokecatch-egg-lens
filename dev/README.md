# dev：本地数据与生成

这个目录只处理开发期的数据提取；扩展运行时和测试都不读这里的原始游戏文件。

## 目录约定

- `dev/local/`：本地游戏客户端与中文语言包，**已 gitignore，永不提交**。
  - `pokecatch-app.js`
  - `pokecatch-lang-zh.js`
- `dev/extract-dex-sources.cjs`：生成 `dex-source-data.js`（章节、野外、固定遭遇、剧情奖励）。
- `dev/extract-quests.cjs`：生成 `quest-data.js`（任务宝可梦；随任务功能实现加入）。
- 生成后的 `dex-source-data.js` / `quest-data.js` 才提交进仓库。

当前 `dev/local/` 的两个文件来自 `~/Downloads`（2026-12-01 版本），复制于 2026-12-02：

```text
pokecatch-app.js       c6e894e455e64e4c7d6f057088c64ff69e198b9bb699180ef4f1da1c7bec674a
pokecatch-lang-zh.js   c86210ae374f16243de0f315bc1fd86255fdafc4b781273f7af61e6c0046e483
```

## 更新游戏数据

1. 请用户把新版的 `pokecatch-app.js` 和 `pokecatch-lang-zh.js` 放进 `dev/local/`。不要自动从 Downloads 复制，也不要读存档快照。
2. 运行提取器。先写临时文件，成功后再替换，避免提取失败时截断已提交的数据：

   ```bash
   node --expose-internals dev/extract-dex-sources.cjs dev/local/pokecatch-app.js dev/local/pokecatch-lang-zh.js > dex-source-data.js.tmp
   mv dex-source-data.js.tmp dex-source-data.js
   ```

   任务提取器实现后：

   ```bash
   node --expose-internals dev/extract-quests.cjs dev/local/pokecatch-app.js dev/local/pokecatch-lang-zh.js > quest-data.js.tmp
   mv quest-data.js.tmp quest-data.js
   ```

3. 生成文件头部记录输入文件名、生成日期和两个输入的 sha256。提取器还没加这段时，先在提交说明里记录。
4. 跑测试：

   ```bash
   TZ=Asia/Shanghai node --test tests/*.test.js
   ```

5. 检查 `git diff`：章节索引、任务条件、8 张卡 / 12 个条目是否变化。只提交生成文件，不提交 `dev/local/`。
6. 提交前等用户确认；汇报源文件 hash、测试结果和 diff 摘要。

## 不要做的事

- 不提交 `dev/local/` 里的任何文件。
- 不把 `pokecatch-local-storage.json`、浏览器存档、登录态快照放进仓库；测试用脱敏 fixture。
- 不手改生成的 `dex-source-data.js` / `quest-data.js`；改提取器后重新生成。
- 不在运行时读取 `dev/local/`。
