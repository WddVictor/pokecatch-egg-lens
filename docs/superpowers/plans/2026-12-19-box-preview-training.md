# Box preview and training Implementation Plan

**Goal** 先恢复加速，然后用真实小样本预览和按目标养成降低等待。
**Architecture** 保留现有扫描入口与逐局缓存。养成按独立任务返回汇总，浏览器负责显示，原生进程承担随机对战。
**Tech Stack** Chrome MV3，原生 JS，Node 22，node:test。
**Spec** [设计](../specs/2026-12-19-box-preview-training-design.md)

## Global Constraints
保留既有修改。使用合成测试，禁止修改存档。不得用评分替代通过率。核验构建完整指纹，重打包和局部绑定改名可继续加速。补丁锚点或依赖不匹配时按模式回退。0.54.0 和 README 同步。

## Review Focus
版本更新不应误用旧版钩子。预览不能覆盖长样本。队伍变动不应破坏同种子。未满级个体变化须使养成过期。空候选和取消必须可恢复。

## 1. 客户端和加速
- [x] 以 tests/evaluation-speed.test.js 与 tests/tower.test.js 在新客户端先复现四处失败。
- [x] 修复 underground-predictor/battle-fast.mjs、tower-fast.mjs 的结构校验，显式关闭加速对照同一构建，测试逐局事件、地下经验、重打包与结构回退。
- [x] 运行 node --test tests/evaluation-speed.test.js tests/tower.test.js 并与未加速路径计时。

## 2. 快速预览
- [x] 在 tests/preview.test.js 验证短样本标记、种子上限和完整任务复用，先运行失败用例。
- [x] 在 legend-controller.js、content.js、components.js 增加预览入口和恢复原设置。地下由 solver.mjs 使用相同的种子前缀缩短预算。日常由 recommend.js 返回快速推荐。
- [x] 运行 node --test tests/*preview*.test.js tests/legend*.test.js。

## 3. 按需养成
- [x] 为原生模拟、地下、日常与面板分别建立 tests/*training*.test.js，验证个体限制、重练对照、同种子和模式指标。
- [x] 通过 worker.mjs 分发 mode=training，复用模拟器和原有候选约束。浏览器与原生端共用 training.js。返回 {level,rank}，行含 uid,id,level,rank,shiny,before,after,delta,n。
- [x] 在 content.js 连接任务、独立签名和取消，在 components.js、styles.js 呈现目标与稀有度。验证无候选、更新和取消。
- [x] 运行 node --test tests/*training*.test.js tests/team*.test.js。

## 4. 集成
- [x] 更新 manifest.json、README.md 与 underground-predictor/README.md。核对 native 文件许可、实际请求、回退和页面布局。
- [x] 运行 TZ=Asia/Shanghai node --test tests/*.test.js 并做最终检查。已有大量未提交改动，保留工作树供用户统一提交。

## 客户端检查记录

变更日志按 `HEAD:README.md`（`0e8fa9a`）中的 v0.6.252 对齐。检查时本地已是 v0.6.26，线上为 v0.6.27。依照 dev/README.md 重新生成 data.js、battle-data.js、dex-source-data.js、quest-data.js、dex-wild-data.js、dex-habitat-data.js，六项提取都成功。原始脚本及中文包仅保存在忽略目录。

|版本|客户端 SHA-256|中文包 SHA-256|
|---|---|---|
|0.6.26|a81aa0cb634356f4add01c70aa1139d6d1aab2d91e9c1815d44a2a0dcea20dca|0c2ccf8c9188e412dc014a962405b835647afe91eb08261049c1dde1a92f13b1|
|0.6.27|2c1dc664ea5a03eb7875d83550df07f863f7fe07e615b18d72360868198d68d8|a56531464e2102807e08a7d9632fa2fcb1944b0db223506431f85dd1afc987a2|

- **v0.6.26 · New features** — Mega Raid previews and 12 suggestions, shiny trade and form wishlist changes, level-100 rank UI, encounter and Pokéblock fixes, Mega Stone odds explained. 新增 Mega 预告并扩充推荐，调整闪光交换和形态心愿，满级才显示升阶，修正昼夜与室内遭遇、方块奖励及计数，说明已有的超级石保底机制。原工作区已经使用此版。养成沿用满级升阶条件，其他界面变化无需本次改动。
- **v0.6.27 · Balance** — Acceptance hints for shiny trade offers, Mega Raid frame, Day Care prices and Kalos colour fixes. 闪光交换增加接受概率提示，修复 Mega 奖励相框、培育屋价格说明和卡洛斯图鉴颜色。日志无须另改扩展功能。模拟加速由两版真实脚本和对照试验独立验证。

## 验收记录

- 在 v0.6.26 和 v0.6.27 上用相同构建、时间和种子对照原始与加速逻辑。每版各 126 局传说实测，出场顺序、胜负、血量和回合数一致。测试另覆盖 Mega、四天王、地下层数和战利品、对战塔事件流。重打包版本另做同构建对照。
- 六线程冷启动，42 个目标各一队。5 局预览共计算 210 局，补到 10 局复用 210 局并新增 210 局，重复请求复用所有 420 局。一次测量分别用时 1.56 秒、1.44 秒、0.16 秒，包含协调与线程启动，不计浏览器通信和下载。真实耗时受设备与阵容影响。
- 结构校验覆盖闭包外写入、绑定别名、属性、常量、调用和重复锚点。注释或字符串中的伪入口不参与切分。修改仅地下依赖时，传说和联盟仍启用加速。
- 原生请求与隔离的 Chrome 合成页面分别验证。养成结果不参与填入。地下保留对照组最佳队伍并复用未变化的试验，方块养成采用相同随机种子。按 320 和 456 像素宽度检查布局。
- `TZ=Asia/Shanghai node --test tests/*.test.js` 共 991 项，989 项通过，0 项失败。两项巡猎预览测试因缺少本地可选的 `dev/hunt-harness.html` 跳过。`git diff --check` 通过。
