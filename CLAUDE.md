# Project notes

## 扩展版本号

- `manifest.json` 是版本号的唯一来源。
- 用户可见的新功能升第二位：`0.14.0 → 0.15.0`；纯修复升第三位：`0.14.0 → 0.14.1`。
- 升版本要和对应功能/修复放在同一个 commit，不要拆成后补的 chore。
- `tests/wiring.test.js` 会断言 `manifest.json` 版本与 README 里的版本说明一致，两处要一起改。

## 游戏数据更新（PokeCatch）

- 原始客户端 `pokecatch-app.js` 和中文语言包 `pokecatch-lang-zh.js` 放在 `dev/local/`；该目录已 gitignore，永不提交。
- `dex-source-data.js` / `quest-data.js` 是生成文件；运行时和测试只读仓库里的版本，不读 `dev/local/`。
- 游戏更新时：请用户把新版文件放进 `dev/local/`，按 `dev/README.md` 的原子命令重新生成，跑 `TZ=Asia/Shanghai node --test tests/*.test.js`，检查章节索引和 8 卡 / 12 条目；提交前等用户确认。不要自动从 Downloads 复制，也不要读存档快照。
- 不要把 `pokecatch-local-storage.json`、存档或登录态快照放进仓库；测试用脱敏 fixture。
