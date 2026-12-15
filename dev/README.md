# dev：本地数据与生成

这个目录只处理开发期的数据提取；扩展运行时和测试都不读这里的原始游戏文件。

## 目录约定

- `dev/local/`：本地游戏客户端与中文语言包，**已 gitignore，永不提交**。
  - `pokecatch-app.js`
  - `pokecatch-lang-zh.js`
- `dev/lib/client-ast.cjs`：提取器共用的客户端 AST 解析助手。
- `dev/lib/pokemon-data.cjs`：共用宝可梦、形态、进化、蛋数据解析与规范名称生成。
- `dev/extract-dex-sources.cjs`：生成 `dex-source-data.js`（章节、野外、固定遭遇、剧情奖励）。
- `dev/extract-pokemon-data.cjs`：生成 `data.js`（物种、进化与培育）。
- `dev/extract-quests.cjs`：生成 `quest-data.js`（任务宝可梦）。
- `dev/extract-wild-data.cjs` / `dev/extract-habitat-data.cjs`：生成 `dex-wild-data.js` / `dex-habitat-data.js`。
- `dev/extract-battle-data.cjs`：生成 `battle-data.js`（活动队伍推荐使用的战斗数据）。

当前生成数据的输入是官方 `v0.6.247` 客户端和同一加载器指定的简体中文包。

```text
pokecatch-app.js       f62bce8f3018c1f487ab814b31eec93289ce42dfe7df10678ab6a69c46b8dcaf
pokecatch-lang-zh.js   d12a720290fef882eb2158fc6ad6dd9f283f8945da795680f16505792cf187a5
```

## 更新游戏数据

1. 请用户把新版的 `pokecatch-app.js` 和 `pokecatch-lang-zh.js` 放进 `dev/local/`。不要自动从 Downloads 复制，也不要读存档快照。
2. 运行提取器。先写临时文件，成功后再替换，避免提取失败时截断已提交的数据：

   ```bash
   app=dev/local/pokecatch-app.js
   zh=dev/local/pokecatch-lang-zh.js
   node --expose-internals dev/extract-pokemon-data.cjs "$app" "$zh" > data.js.tmp && mv data.js.tmp data.js
   node --expose-internals dev/extract-dex-sources.cjs "$app" "$zh" > dex-source-data.js.tmp && mv dex-source-data.js.tmp dex-source-data.js
   node --expose-internals dev/extract-quests.cjs "$app" "$zh" > quest-data.js.tmp && mv quest-data.js.tmp quest-data.js
   node --expose-internals dev/extract-wild-data.cjs "$app" > dex-wild-data.js.tmp && mv dex-wild-data.js.tmp dex-wild-data.js
   node --expose-internals dev/extract-habitat-data.cjs "$app" > dex-habitat-data.js.tmp && mv dex-habitat-data.js.tmp dex-habitat-data.js
   node --expose-internals dev/extract-battle-data.cjs "$app" "$zh" > battle-data.js.tmp && mv battle-data.js.tmp battle-data.js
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
- 用提取器重新生成数据文件，避免手工编辑。
- 不在运行时读取 `dev/local/`。
