# 999 SDD 斜杠命令 技术方案评审

> 评审对象：[技术方案](../design/TECH_DESIGN.md) | 有效需求来源：[PRD](../spec/PRD.md) | 评审日期：2026-12-13 | 状态：通过

[返回需求简报](../BRIEF.md)

## 总体结论

**通过。** 方案采用“宿主命令读取 `mai-specs` + 极薄客户端监听 `command/executed` 打开文档”的最小结构，复用既有命令注册表、通用命令卡片、文档预览与 `openResourceIn`，没有新增服务、Session 事件、投影或配置项。首轮评审的 5 项 P1 已全部在方案 v2 中关闭；剩余 P2 已按“实现期顺手修”的方式落定或明确不阻塞。实现阶段按本方案执行。

## 评审范围与证据

- 需求：PRD 的 FR-01～FR-06、BR-01～BR-08、NFR-01～NFR-04、AC-01～AC-10。
- 方案：`design/TECH_DESIGN.md` v2（含 2.4 代码设计）。
- 代码事实：`ctx.commands` 契约、`command/executed` 事件、`ctx.fs`、`workingDirectory.get(session)`、`openResourceIn`、`fileAddressFor`、`readBytes` 上限语义、Web bundle 装配点。
- 对照实现：`packages/session-query/session-log-export`（Host+Client 命令包与 Loader 组合测试）、`packages/client/ui-reference`（Session 目录与文件地址）、`packages/client/ui-plan`（侧栏自动打开）。

## 首轮关键发现与处理

| 编号 | 发现 | 处理 | 复核 |
|---|---|---|---|
| P1-1 | `present` 语义在 artifact id 与路径之间自相矛盾；硬编码 `spec/PRD.md` 会使项目布局覆盖（AC-07）失效 | `present` 统一为布局相对路径；规格文档按布局 `design` → `prd` → `BRIEF.md` 的 id 解析路径 | 已关闭 |
| P1-2 | 详情缺少 `Profile`，与 FR-02 和 T-06 不一致 | `parseBrief` 与 `SddFeature` 增加 `profile`，详情输出 `Profile:` | 已关闭 |
| P1-3 | `stat.size` 可选且与读取存在竞态，BRIEF 与布局的上限不可靠 | BRIEF 与 `FEATURE_LAYOUT.json` 统一改用 `fs.readBytes(..., 1 MiB)` + 严格 UTF-8 解码；超限或无效按不可读处理 | 已关闭 |
| P1-4 | 客户端未复核 Host 结果中的规格文档路径 | `parseSpecDocumentPath` 要求 `mai-specs/` 前缀、`/` 相对路径、无空段/`.`/`..`/反斜杠/盘符 | 已关闭 |
| P1-5 | 测试层级缺少仓库强制的真实 Loader 组合、HMR 释放与逐文件覆盖 | 方案补齐纯函数边界、真实 Loader 组合、宿主与客户端释放、客户端监听器和逐文件 100% 覆盖；Web 覆盖作出明确决定（见下） | 已关闭 |

## P2 处理

- 客户端注入 `sessions` 并用 `sessionDirectory` 固定执行时目录；地址不再依赖读取时刻的相对解析。
- 布局校验拒绝符号链接、非普通文件、重复路径与重复 basename；BRIEF 与 Feature 目录同样用 `lstat` 与 `contains` 复核。
- 详情在完整目录列表上匹配，只有列表输出受 200 上限约束。
- 补充 T-13（布局不可用）与 T-14（BRIEF 不可读）文案，并同步 PRD 的 AC-09/AC-10。
- 常量表补齐 `MAX_AVAILABLE_NUMBERS`、`MAX_TITLE_LENGTH` 的依据；`layoutRows` 明确同时包含 initialFiles。
- 包名沿用命令族 `command-sdd`；README 的 Known Limitations 记录“未挂载 Session 的静默打开”与“本地组合文件系统”限制。

## Web 覆盖决定

不新增 `snapshots/web/` 场景，也不新增浏览器 e2e。依据：

- 命令文本只进入现有通用命令卡片，没有新增组件、消息类型或渲染分支。
- 自动打开由客户端监听器单测覆盖同一 `command/executed` 机制；浏览器侧 `/export` e2e 已证明该机制。
- 本次没有模型可见输入或 Session 内容结构变化，`command/run`/`command/done` 仅记录文本。

若后续为 `/sdd` 增加自定义命令卡片、改变文本协议或改变 Session 内容结构，再补对应 Web 场景。

## 残余风险与验证口径

| 风险 | 口径 |
|---|---|
| 随包默认布局与 `my-create-feature/template/FEATURE_LAYOUT.json` 漂移 | 项目可提供 `mai-specs/FEATURE_LAYOUT.json`；README 记录同步责任 |
| 远端执行主机上的 `mai-specs` 与本地组合文件系统不一致 | 方案与 README 明确本期只读本地组合文件系统 |
| 未挂载 Session 的 Sidebar store 使打开静默失败 | 既有 `openResourceIn` 契约；命令文本仍结算，README 记录该限制 |
| 仓库既有 `verify-client-domain-graph` 违规 | 与本 Feature 无关；本包无新增域图违规 |

## 结论与下一步

方案通过，进入实现与代码评审。实现必须按 AC-01～AC-10 补齐真实 Loader 组合、HMR 释放、客户端监听器与逐文件 100% 覆盖；代码评审核对本报告列出的契约与残余风险。
