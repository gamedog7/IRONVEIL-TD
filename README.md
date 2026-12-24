# IRONVEIL // 钢铁防线

**3D 实时塔防 · Three.js PBR 战场 + WebView2 单文件 Windows 宿主 · 4K 电影级贴图 · 无限模式 · 开发者控制台**

[![Build & Release](https://github.com/gamedog7/IRONVEIL-TD/actions/workflows/build.yml/badge.svg)](https://github.com/gamedog7/IRONVEIL-TD/actions/workflows/build.yml)
[![Latest Release](https://img.shields.io/github/v/release/gamedog7/IRONVEIL-TD?color=ff9b3d)](https://github.com/gamedog7/IRONVEIL-TD/releases/latest)

余烬山谷的峡谷公路，装甲集群沿唯一通道逼近 AEGIS-07 指挥堡垒。部署九类防御平台，在 12 波战役攻势与两座陆行要塞面前守住核心——或者进入**无限模式**，在每 5 波一轮的无尽首领攻势中把纪录顶到更高。

![主菜单](docs/screenshots/menu.jpg)
![战斗画面](docs/screenshots/battle.jpg)
![4K 战斗画面](docs/screenshots/battle-4k.jpg)
![无限模式](docs/screenshots/endless.jpg)

## ⬇️ 下载

**[→ 前往 Releases 下载最新版 `IRONVEIL-TD.exe`](https://github.com/gamedog7/IRONVEIL-TD/releases/latest)**

- 单文件自包含 EXE（约 48 MB），无需安装 .NET 或 Node。
- 系统要求：Windows 10 / 11 x64，带 Microsoft Edge WebView2 Runtime（Windows 11 已预装）。
- 每次推送 `main` 分支，GitHub Actions 会自动完成打包并在 Releases 发布最新 EXE。
- 首次运行如出现 SmartScreen 提示，选择“更多信息 → 仍要运行”（EXE 未做代码签名）。
- 首次启动会把内嵌的游戏资源解包到 `%LOCALAPPDATA%\IRONVEIL-TD\payload\<版本戳>`，启动日志位于 `%LOCALAPPDATA%\IRONVEIL-TD\host.log`。

## 特性

- **真 3D 战场**：真实比例场景、PBR 材质（反照率 / 法线 / 粗糙度）、方向光 + 半球光 + 软阴影、低 Draw Call 合并。
- **4K 电影级贴图**（v1.2.0 起）：启动时由 GPU 着色器烘焙 4096 档 PBR 贴图组（草地 / 沥青公路 / 混凝土 / 金属细节 / 黄昏天空全景），不新增外部资源文件。分辨率随画质与显卡档位自动选择 4096 / 2048 / 1024 / 512。
- **帧率优化**：轻量 HDR 辉光（3 通道 1/4 分辨率 FastBloom）、隔帧阴影更新、动态分辨率 + 稳态调速器、无 MSAA、自适应画质（自动 / 极速 / 流畅 / 均衡 / 高 / 极致）。
- **9 类可升级防御平台**，每座塔可升 3 级，各有独立机制。
- **战役模式**：12 波攻势 + 双首领战；**无限模式**：波次无上限、程序化编成、每 5 波首领波、本机历史最佳纪录。
- **全程序化音频**：Web Audio API 实时合成 25 个分层音效 + 动态三阶段配乐 + 环境声，无外部音频文件。
- **开发者控制台**（250 bit 熵访问密钥解锁）：性能遥测、作弊开关、战场指令、命令行。

## 操作

| 按键 | 作用 |
| --- | --- |
| 鼠标左键 | 选塔 / 在建造范围内部署当前选中的防御平台 |
| 鼠标右键拖拽、Q / E | 旋转视角 |
| 鼠标中键拖拽、W A S D / 方向键 | 平移视角 |
| 滚轮 | 缩放；`R` / `C` 重置视角 |
| 1 – 9 | 选择 9 种防御平台（火神、震雷、雷矛、蜂群、雷霆、霜环、熔炉、脉冲、天穹） |
| U / X（或 Delete） | 升级 / 出售选中的塔 |
| Enter | 立即发起下一波（提前奖励） |
| Space / P | 暂停 / 继续 |
| T / Tab | 切换游戏速度（1× / 2× / 3×） |
| Esc | 取消选择 → 打开暂停菜单 |
| ` | 开发者控制台（需先解锁） |
| F11 | 全屏 / 退出全屏 |

## 防御平台（9 类，均可升 3 级）

| 键 | 平台 | 造价 | 定位与机制 |
| --- | --- | --- | --- |
| 1 | 火神近防炮 VULCAN | 120 | 速射 / 对空对地，高射速低单发，带暴击 |
| 2 | 震雷迫击炮 THUNDER | 190 | 范围爆破 / 仅对地，抛射炮弹后落点爆炸 |
| 3 | 雷矛电磁炮 RAILGUN | 270 | 穿透 / 反装甲，直线贯穿多名敌军并高倍破甲 |
| 4 | 蜂群导弹阵地 SWARM | 210 | 追踪 / 对空强化，齐射制导导弹 |
| 5 | 雷霆电弧塔 ARC | 170 | 连锁 / 减速，电弧在多个目标间跳弹并附带减速 |
| 6 | 霜环冰封塔 CRYO | 150 | 范围冻结 / 强减速，周期性冻结脉冲（对首领减速效果打折） |
| 7 | 熔炉喷火塔 PYRO | 140 | 扇形灼烧 / 持续燃烧，近距锥形喷射并叠加无视护甲的燃烧伤害（仅对地） |
| 8 | 脉冲震荡塔 PULSE | 220 | 群体眩晕 / 削弱护甲，范围瘫痪敌军并永久削减其护甲（首领眩晕打折） |
| 9 | 天穹光矛 HELIOS | 290 | 持续激光 / 首领克星，超远射程光束，锁定同一目标越久伤害越高（最高 2.4×） |

## 无限模式

主菜单点击**无限模式**进入：

- 波次无上限、程序化生成：非首领波在「持续消耗 / 装甲洪流 / 蜂群压境 / 混编突击」四种编成间循环，敌军数量与血量随波次持续攀升，出兵间隔逐步缩短。
- **每 5 波为无尽首领波**，从 15 波起首领波会出现双首领。
- 每波肃清奖金、击杀奖励随波次递增（击杀奖励系数 `1 + 0.05 ×（波次 − 1）`），备战时间从 9 秒逐步压缩到 6 秒。
- 核心被摧毁时结算：显示「坚守至第 N 波」、历史最佳、评级（≥30 波 S、≥20 波 A、≥12 波 B、≥6 波 C）与 8 项战绩。
- 历史最佳纪录保存在本机 `localStorage`（`ironveil.endlessBest`）。

## 开发者控制台（v1.2.1）

主菜单点击“开发者模式”（或游戏内右上角锁形按钮），输入 50 位访问密钥解锁；按 ` 打开 / 收起控制台。

- **实时性能遥测**：FPS、帧时间、1% Low、渲染分辨率、像素比、Draw Calls、三角形数、几何 / 纹理数、JS 堆内存、GPU 渲染器，以及当前波次、敌军数量、防御塔数量、游戏时长。
- **开关**：无限信用点、核心无敌、线框模式、冻结敌军、一击必杀、极速冷却、自动续波、隐藏界面拍照。
- **倍率**：伤害倍率 ×1 / ×5 / ×20 / ×100 / ×1000；游戏速度 0.5× / 1× / 2× / 3× / 6× / 8× / 16×。
- **战场指令**：跳过 / 下一波、清除全部敌军、批量生成敌军（1–60）、全部塔升满级、拆除全部塔、自动部署 24 座塔（9 类轮换）、击杀全部首领、强制胜利、重置镜头、截图导出 PNG。
- **数值设定**：信用点、核心生命值、跳转任意波次（战役 1–12，无限模式任意波次）。
- **开发者命令行**：`help`、`credits <n>`、`hp <n>`、`wave <n>`、`spawn <type> [n]`、`kill`、`boss [n]`、`nuke [0-1]`、`win`、`speed <x>`、`dmg <x>`、`upgrade`、`deploy [n]`、`clear`、`freeze`、`god`、`ohk`、`rapid`、`auto`、`cam`。
- **重新锁定并退出开发者模式** 会清除会话授权并复位所有开关。

### 密钥与安全

- 规格：50 个 Crockford Base32 字符 × 每字符 5 bit = **250 bit 熵**（密钥空间 2^250）；忽略空格与连字符，大小写不敏感。
- 校验：PBKDF2-HMAC-SHA256，310,000 次迭代 + 16 字节随机盐；仓库与 EXE 内只保存盐值与校验摘要，**不保存明文密钥**，明文密钥文件也未包含在本仓库中。
- 如需自用密钥：在 `source` 目录执行 `node tools/generate-key.mjs`，脚本会轮换 `wwwroot/js/security.js` 的盐与校验值，并把明文密钥写入项目根目录的 `开发者密钥.txt`（已被 `.gitignore` 忽略）。
- 连续输错会触发递增延迟；授权仅在当前会话有效，重启后自动重新锁定。

## 目录结构

```
.github/workflows/build.yml   GitHub Actions：打包单文件 EXE 并发布 Release
docs/screenshots/             README 截图
source/
  wwwroot/                    前端游戏源码（HTML / CSS / JS / Three.js，ES 模块）
  host/                       C# WinForms + WebView2 单文件宿主（IronveilTD.csproj / Program.cs）
  tools/                      构建与验证脚本（serve.mjs、verify-exe.mjs、test-new.mjs、test-endless.mjs 等）
  build.ps1                   一键打包：wwwroot → payload.zip → 单文件 EXE
  package.json                本地调试依赖（three、playwright-core）
```

## 从源码构建

本地构建需要 .NET SDK 10 与 PowerShell 7。在 `source` 目录执行：

```powershell
pwsh -File .\build.ps1
```

脚本会重新打包 `wwwroot` 为 `host\payload.zip`，以自包含单文件方式发布到项目根目录 `IRONVEIL-TD.exe`（默认关闭 R2R 以加快构建；需要时可把 `build.ps1` 与 `IronveilTD.csproj` 里的 `PublishReadyToRun` 改回 `true`）。

### GitHub Actions 自动构建与发布

`.github/workflows/build.yml` 在 `windows-latest` 上使用 .NET SDK 10 执行 `source/build.ps1`，上传 `IRONVEIL-TD.exe` 构件，并在 `main` 分支（或 `v*` 标签）推送后自动创建 / 更新 GitHub Release 并附带 EXE。也可以在 Actions 页面手动 `workflow_dispatch` 触发。

本地调试环境变量：`IRONVEIL_DEBUG_PORT=9333` 可开启本机 WebView2 CDP 调试端口（配合 `node tools\verify-exe.mjs` 做冒烟验证）；`IRONVEIL_PAYLOAD_DIR=<目录>` 可直接用本地 `wwwroot` 覆盖内嵌资源。

## 画质档位

设置中可选 自动 / 极速 / 流畅 / 均衡 / 高 / 极致。默认“自动”会根据显卡类型与实时帧时间自动调速：

- **轻量 HDR 辉光（FastBloomPass）**：3 个 1/4 分辨率通道完成阈值提取、13-tap 高斯与合成，替代全分辨率 UnrealBloom。
- **隔帧阴影更新**：阴影贴图按画质档位每 1–3 帧更新一次。
- **动态分辨率 + 稳态调速器**：忽略最慢 10% 的瞬时毛刺帧，连续两个采样窗口过载才降档。

4K 档全场景贴图约占 730 MB 显存（2048 档约 190 MB，1024 档约 46 MB）。贴图只在启动时烘焙一次，运行时零生成开销。