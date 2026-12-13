# 业务测试计划

[返回需求简报](../BRIEF.md)

## 范围与依据

本次验证 `/sdd` 斜杠命令在 DSH Web 会话中的业务结果：列出 `mai-specs` 下的 Feature 与阶段、展示单个 Feature 的产物清单、在右侧文档预览打开当前规格文档，以及对应的错误、空状态、布局覆盖和只读约束。需求依据为 [PRD](../spec/PRD.md) 的 FR-01～FR-06、BR-01～BR-08、NFR-01～NFR-04 与 AC-01～AC-10；测试预期以该来源为准，不读取实现计算期望。

## 已有测试覆盖

| 需求 / 业务行为 | 已有测试或入口 | 覆盖范围及结果依据 | 仍需补验的部分 |
|---|---|---|---|
| 目录名、编号、BRIEF 元信息、布局、报告格式、路径规则 | `packages/interaction/command-sdd/tests/sdd.host.spec.ts`、`tests/protocol.host.spec.ts` | 43 项包内测试中的纯函数与协议断言；当前通过 | 无 |
| `/sdd` 列表与 `/sdd <编号>` 详情的宿主行为 | `packages/interaction/command-sdd/tests/command.host.spec.ts` | 真实文件系统、真实命令注册表与 Agent Loop；当前通过 | 无 |
| 真实 Loader 组合、命令事件、无模型消息、文件不变 | `packages/interaction/command-sdd/tests/loader-composition.host.spec.ts` | test-only `cordis.yml` 通过 Loader 装载 `commands` 与本包；当前通过 | 无 |
| 客户端解析规格文档并打开右侧预览 | `packages/interaction/command-sdd/tests/client-apply.client.spec.ts` | `command/executed` 的成功、失败、非 `sdd`、缺失行、非法路径与释放；当前通过 | 浏览器中的真实预览打开未单独执行 |
| 逐文件覆盖率 | 临时 `vitest` 配置 + v8 coverage | `src/index.ts`、`src/sdd.ts`、`src/protocol.ts`、`src/client/index.ts` 均为 100%（语句/分支/函数/行） | 仓库 CI 的 `test:coverage` 尚未整仓运行 |

## 待验业务用例

### TC-01：列出 Feature 及阶段

- 关联需求：AC-01
- 前提与数据：工作目录下存在 `mai-specs/999-sdd-command/BRIEF.md`（Phase `draft`，含 `spec/PRD.md`）、`mai-specs/998-other/BRIEF.md`（Phase `design`）、`mai-specs/997-no-brief/`（无 BRIEF）以及 `mai-specs/_templates/`。
- 操作步骤：
  1. 在会话输入 `/sdd` 并提交。
- 预期结果：成功文本包含两行 Feature，按 998、999 升序；每行含编号、标题、Phase 和已存在产物标签；`_templates` 与 `997-no-brief` 不出现。
- 验证方式与证据：`command.host.spec.ts` 的真实文件系统与命令注册表断言；当前通过。

### TC-02：展示产物清单与当前规格文档

- 关联需求：AC-02、BR-04
- 前提与数据：Feature 999 存在 `BRIEF.md`、`context/_INDEX.md`、`spec/PRD.md`、`design/TECH_DESIGN.md`。
- 操作步骤：
  1. 输入 `/sdd 999` 并提交。
- 预期结果：展示 `Phase`、`Profile`、`Directory`；每个布局条目为 present/missing；末尾为 `Spec document: mai-specs/999-sdd-command/design/TECH_DESIGN.md`（设计优先于 PRD）。
- 验证方式与证据：`command.host.spec.ts` 断言完整文本片段；当前通过。

### TC-03：打开当前规格文档

- 关联需求：AC-03
- 前提与数据：Web 客户端执行 `/sdd 999` 成功；Session 工作目录为 `/work`。
- 操作步骤：
  1. 提交 `/sdd 999`。
  2. 观察右侧文档预览。
- 预期结果：本浏览器在右侧预览打开 `/work/mai-specs/999-sdd-command/design/TECH_DESIGN.md`；其他浏览器只看到命令节点。
- 验证方式与证据：`client-apply.client.spec.ts` 断言 `openResourceIn(sessionId, address)` 的完整地址；2026-12-13 另在真实 Web UI 中手工执行通过，见“执行结果”。

### TC-04：非法编号

- 关联需求：AC-04
- 操作步骤：输入 `/sdd abc` 与 `/sdd 1234`。
- 预期结果：错误文本为 `Expected a 1–3 digit feature number, e.g. /sdd 999.`，不打开文档；即使 `mai-specs` 缺失或布局损坏，也先返回该错误。
- 验证方式与证据：`command.host.spec.ts`；当前通过。

### TC-05：未知编号

- 关联需求：AC-05
- 前提与数据：`mai-specs` 中只有 999。
- 操作步骤：输入 `/sdd 123`。
- 预期结果：错误文本为 `No feature 123 in mai-specs. Available: 999.`
- 验证方式与证据：`command.host.spec.ts`；当前通过。

### TC-06：缺少 mai-specs

- 关联需求：AC-06
- 前提与数据：工作目录下没有 `mai-specs`，或它是普通文件。
- 操作步骤：输入 `/sdd` 与 `/sdd 999`。
- 预期结果：裸 `/sdd` 成功文本为 `No mai-specs directory under the current workspace.`；`/sdd 999` 为错误文本，同样不抛错、不打开文档。
- 验证方式与证据：`command.host.spec.ts`；当前通过。

### TC-07：项目布局优先

- 关联需求：AC-07
- 前提与数据：项目 `mai-specs/FEATURE_LAYOUT.json` 把 `prd` 改为 `spec/REQUIREMENTS.md`，或把 `design` 改为 `design/ARCH.md`，且对应文件存在。
- 操作步骤：输入 `/sdd 999`。
- 预期结果：产物清单显示迁移后的路径，`Spec document:` 随之变为该路径；布局未登记 `BRIEF.md` 时仍回退到 `BRIEF.md`。
- 验证方式与证据：`command.host.spec.ts`；当前通过。

### TC-08：阶段缺失

- 关联需求：AC-08
- 前提与数据：BRIEF 元信息表没有 Phase，或只在注释/围栏代码中出现；正文先出现一个不同表头的两列表。
- 操作步骤：输入 `/sdd` 与 `/sdd 999`。
- 预期结果：阶段显示 `—`，正文表格不覆盖元信息表；命令仍成功返回其它信息。
- 验证方式与证据：`sdd.host.spec.ts` 的解析用例与 `command.host.spec.ts` 的列表用例；当前通过。

### TC-09：路径安全

- 关联需求：AC-09
- 前提与数据：布局路径为 `../outside.md`、绝对路径、反斜杠或重复 basename；BRIEF、Feature 目录或中间目录为符号链接。
- 操作步骤：输入 `/sdd 999`。
- 预期结果：布局本身无效时返回 T-13；符号链接 Feature/BRIEF 按不可读处理；中间目录符号链接指向的产物按 missing 处理，规格文档回退 `BRIEF.md`；不读取 `mai-specs` 外文件。
- 验证方式与证据：`sdd.host.spec.ts` 的布局反例与 `command.host.spec.ts` 的符号链接/布局用例；当前通过。

### TC-10：只读与无模型调用

- 关联需求：AC-10、NFR-01
- 操作步骤：执行 `/sdd` 与 `/sdd 999`。
- 预期结果：`BRIEF.md` 内容不变；Session 只有 `command/run` 与 `command/done`；`deriveMessages()` 为空。
- 验证方式与证据：`loader-composition.host.spec.ts` 断言事件序列、`deriveMessages()` 与文件内容；当前通过。

### TC-11：列表截断与详情可达

- 关联需求：NFR-04
- 前提与数据：201 个 Feature 目录。
- 操作步骤：输入 `/sdd` 与 `/sdd 200`。
- 预期结果：列表显示 `Showing first 200 of 201 features.`；`/sdd 200` 仍能定位并展示 `Feature 200` 的详情。
- 验证方式与证据：`command.host.spec.ts`；当前通过。

### TC-12：元信息读取上限

- 关联需求：NFR-02
- 前提与数据：BRIEF 或 `FEATURE_LAYOUT.json` 恰好 1 MiB、超过 1 MiB、含无效 UTF-8，或在 1 MiB 边界截断多字节字符。
- 操作步骤：分别执行 `/sdd` 与 `/sdd 999`。
- 预期结果：恰好 1 MiB 正常读取；超限、无效编码或截断多字节字符按不可读处理（列表显示 slug/`—`，详情 T-14）；布局返回 T-13；不整体加载超限文件。
- 验证方式与证据：`command.host.spec.ts`；当前通过。

## 待确认与补齐事项

- 浏览器中的真实预览打开（TC-03）已在 2026-12-13 手工执行通过，见“执行结果”；自动化层面仍沿用方案的 Web 覆盖决定，由客户端监听器单测与既有 `/export` 浏览器 e2e 机制共同证明；若后续增加自定义命令卡片或改变文本协议，需补 Web 场景。
- 仓库既有 `verify-client-domain-graph` 在 `ui-tool`、`ui-workspace` 等包报告 140 项违规，与本 Feature 无关；本次未处理。
- 整仓 `test:coverage` 未运行；包内已用临时配置验证四个源文件 100%。

## 执行结果

| 用例 / 已有测试引用 | 结果 | 实际观察与证据 | 问题或复验事项 |
|---|---|---|---|
| TC-01、TC-04～TC-12、TC-02 | 通过 | `pnpm exec vitest run packages/interaction/command-sdd/tests`：5 个文件、51 项测试全部通过（2026-12-13，分支 `homework-1`，含当前未提交改动） | 无 |
| TC-03 | 通过 | `client-apply.client.spec.ts` 断言完整地址；2026-12-13 23:23 在真实 Web UI（`pnpm dsh web`，工作区为仓库根目录）执行 `/sdd 999`：命令返回成功，右侧文档预览自动打开 `mai-specs/999-sdd-command/design/TECH_DESIGN.md` | 无 |
| 手工验证（Web UI） | 通过 | 2026-12-13 23:21 至 23:28 在真实 Web UI 执行：`/sdd` 返回 Feature 列表，`/sdd 999` 返回详情，两者都以命令卡片显示。全新空白会话中命令照常执行并写入会话日志，但命令卡片在发出第一条消息前不显示，`/sdd <编号>` 的文档预览会立即打开；经内置 `/plan` 对照，这是 DSH 对所有命令的通用行为，非本插件引入 | 无 |
| 覆盖率 | 通过（包内） | v8 coverage：4 个源文件语句/分支/函数/行均为 100% | CI 整仓门禁待运行 |
