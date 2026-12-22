# 对战塔 Box 评估

用户确认以速度优先，在队伍页加入对战塔。展示当前整盒当周从第一层起的模拟分布、常见成绩和样本最高，历史纪录单独标注。无目标楼层。首次打开自动计算，允许取消、重算，切页后台继续。重复打开优先复用匹配版本、周次和战斗输入的完整结果。

## 方案

直接公式很快但难以处理跨层损耗，逐个全盒试算耗时过长。采用六路隔离客户端模拟，先出 10 局，再各选 3 只按相同随机序列做培养、升阶对照，后台补足 100 局及候选复测。目标是已准备客户端的本机冷启动约 3 秒看到 10 局，缓存命中约 100 毫秒内展示。显示样本数及实际增减，保留负数。升阶按满级升一阶并重新练满，忽略材料库存。实验仅修改沙盒内副本，不提交成绩、不参与真实挑战。

## 客户端核对 / Client check

基准为 `HEAD:README.md` @ `0e8fa9a` 的 v0.6.252，线上版本为 v0.6.26。变更日志匹配到基准，只有一条新记录。

| Input | Before | Live and updated local |
| --- | --- | --- |
| app | `4fd8e4e847eae23cf04ca4d854475bc92ec3e96cc3a123debaaf6334573f11c5` | `72623184982e689a826b5b6ff36b5fad6b8cf805bb7837ad92da9ad1d57ebc58` |
| zh | `0c72ec696ea0fc1c4aedeaa71718114cd754a20e54748cc7687337fdba937abe` | `0c2ccf8c9188e412dc014a962405b835647afe91eb08261049c1dde1a92f13b1` |

**2026-12-17 · New features / 新功能**

The game previews the next weekly Mega raid, expands suggestions to 12, adjusts shiny trades and form wishes, clarifies rank eligibility and existing Mega Stone odds, and fixes save prompts, encounter display, boss rewards and mobile controls.

游戏增加下周 Mega 团体战预告，推荐扩至 12 只，调整闪光交换和形态愿望，说明满级升阶条件和已有的 Mega 石概率机制，修复存档提示、野外遭遇显示、首领奖励及移动端交互。

六个提取器全部成功。重新生成 `data.js`、`dex-source-data.js`、`dex-habitat-data.js`、`dex-wild-data.js`、`quest-data.js` 和 `battle-data.js`。除生成信息外，仅 `legendZones.MEGA_ZONES` 有变化，现有功能可直接使用新数据。此次更新没有额外的对战塔规则调整，需适配新版压缩脚本中的函数名。刷新数据后的基线测试通过 842 项，跳过 2 项。

## 实机修订

同一 v0.6.26 客户端再次打包后，官方 app 和本地已同步至 `a81aa0cb634356f4add01c70aa1139d6d1aab2d91e9c1815d44a2a0dcea20dca`，语言包未变，六个生成文件重新提取。变更日志与上表相同。模拟器仍核对游戏整包，另对已验证的相关函数做结构校验，避免压缩变量改名导致加速失效。

按用户补充要求，对战塔同种只选最高阶，未满级仍然入选。最高阶已经到顶时不推荐其低阶替补。升阶收益用相同种子对比升阶前后的满级状态，培养收益仍对比原 Box。
