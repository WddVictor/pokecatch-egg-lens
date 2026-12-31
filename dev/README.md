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

当前生成数据的输入是官方 `v0.6.401` 客户端和同一加载器指定的简体中文包。

```text
pokecatch-app.js       95b6422fe049dd5f13948a18e9efe90ca6c09f76d7edf0008c0235b67ff78336
pokecatch-lang-zh.js   53326db6c1c8692ebfd75052842c6582ad740bf907d260881d916790d0dc24bb
```

## 更新游戏数据

1. 运行 `node .agents/skills/update-pokecatch-client/scripts/check-client.mjs --write`，核对官网下载文件的指纹并更新 `dev/local/`。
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

## 养成计划评分表

更新游戏客户端后，用支持同一构建的本地 PokeCatch Scorer 重新生成。当前评分表使用适配 `v0.6.401` 的 Scorer `1.4.1`，需要该版本的 `dev/local` 输入和重新生成的 `docs/scores.js`。口味来自评分站发布数据，盒子分按 R5 中性基准计算。

```sh
node --expose-internals dev/build-growth.cjs ../pokecatch-scorer
node --test tests/box-growth.test.js
```

生成器校验两仓客户端指纹、评分站版本和 R5 中性候选复算，成功后替换 growth.bin。文件以四字节小端长度及对齐的 JSON 元数据开头，随后为按形态、闪光、阶级、对局索引的 Float32 分数。更新评分规则时复核固定对局样本。养成计划和口味预测按需加载并共用这份本地表。

可选浏览器验收需要 playwright-core 和支持加载扩展的 Chromium。可通过 PLAYWRIGHT_CORE 指定本地模块绝对路径，通过 CHROMIUM 指定浏览器执行文件。

```sh
node dev/benchmark-growth.cjs 10
```

每轮启动全新浏览器配置，用拦截的本地空白页面和 1000 只合成个体加载实际扩展。测首次打开、重复打开、盒子变动、刷新后首次打开和大量重复个体。dom 是三条建议插入时间，frame 是下一次绘制前回调，visible 再等一帧并确认三条建议都在面板内。时间从触发养成入口开始，不含浏览器进程启动、游戏加载或打开助手菜单。门槛为热开 50 毫秒，其他 200 毫秒。浏览器测试不清除操作系统文件缓存。
