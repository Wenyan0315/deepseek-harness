# 999 SDD 斜杠命令 代码评审

> 评审对象：`packages/interaction/command-sdd` 及其装配改动 | 有效需求来源：[PRD](../spec/PRD.md) | 设计：[技术方案](../design/TECH_DESIGN.md) | 评审日期：2026-12-13 | 状态：建议合并

[返回需求简报](../BRIEF.md)

## 总体结论

**建议合并。** 首轮评审的 2 项 P1（缺根目录时的 AC-04 顺序、中间目录符号链接绕过）和 9 项 P2 已修复并有当前测试证据；依赖、路径别名、生成文档、锁文件与构建装配问题已清零。剩余未执行项是仓库整仓覆盖/浏览器快照与既有的 `verify-client-domain-graph` 违规，均与本次功能代码无关，已在“待验证事项”中列明。

## 范围与证据

- 分支/工作区：`homework-1`，含未提交的 Feature 文档与实现改动；比较对象为工作区新增/修改文件。
- 实现：`packages/interaction/command-sdd/`（`src/index.ts`、`src/sdd.ts`、`src/protocol.ts`、`src/client/index.ts`、测试、README、locale）。
- 装配：`packages/bundle/web-app/cordis.patch.yml`、`packages/bundle/web-app/package.json`、`tsconfig.base.json`、`tsconfig.host.json`、`tsconfig.client.json`、`packages/interaction/README.md` / `README.zh.md`。
- 生成物：`docs/config-catalog*.md`、`docs/module-graph*.md`、`packages/preset/agent-preset/skills/dsh-doc/references/packages.md`、`pnpm-lock.yaml`。
- 文档：`docs/development.md` / `docs/development.zh.md`（第八个 split 包）、`scripts/translation-pairing.manifest.json`（排除 `mai-specs/`）、`scripts/verify-package-readme-model-experience.ts`（审计条目）。

## 关键发现与处理

### P1（已关闭）

| 编号 | 发现 | 修复 | 复验 |
|---|---|---|---|
| P1-1 | `/sdd abc` 在 `mai-specs` 缺失时先返回 T-04 成功，违反 AC-04；PRD 对 FR-06 与 AC-06 的顶层行为描述不一致 | 参数解析前置：非空非法编号立即 T-09；根缺失时裸 `/sdd` 成功 T-04，带编号 `/sdd <编号>` 错误 T-04。PRD FR-06/AC-04/AC-06 同步 | 新增无根目录的 `/sdd abc`、`/sdd 999` 用例；51 项测试通过 |
| P1-2 | 产物存在性只 `lstat` 最后一段，中间目录符号链接可让产物看似 present 并在预览打开工作区外文件，违反 NFR-03 | 每个候选 `lstat` 后 `resolve`，并用 `contains(root, target)` 拒绝越界目标；越界按 missing 处理，规格文档回退 `BRIEF.md` | 新增 `spec` 中间符号链接用例；PRD AC-09 同步 |

### P2（已处理）

| 编号 | 处理 |
|---|---|
| P2-1 详情标题被截断 | `parseBrief` 保留完整标题；仅 `formatFeatureList` 截断到 120 码点；新增列表/详情长标题用例 |
| P2-2 元信息表未锚定 | 先定位 `| 项 | 值 |` / `| Item | Value |` / `| Field | Value |` / `| Key | Value |` 两列表，再在其中读 Phase/Profile；无表头时回退逐行扫描兼容旧 BRIEF；新增正文表格在前用例 |
| P2-3 标签查表命中原型成员 | 标签改用 `ReadonlyMap`，`constructor` 等键安全回退到键名；新增原型名用例 |
| P2-4 测试缺口 | 补：列表忽略无 BRIEF 的 `NNN-slug` 目录、符号链接 BRIEF、中间目录符号链接、恰好 1 MiB、边界截断多字节、`/sdd 200` 详情、`design` 路径迁移、命令级缺失 Phase、文件 mtime 不变 |
| P2-5 README 措辞 | 补充“带编号调用在根缺失时为错误、裸 `/sdd` 为空状态”；其余描述与实现一致，中英同步并重录配对 |
| P2-6 根 README 作业状态 | 已在验收阶段替换“in progress”notice，补运行与验证命令，中英同步 |
| P2-7 未使用 devDependencies | 删除 `dsh-client-store`、`dsh-session-projection`、`dsh-session-store` |
| P2-8 注释与可用编号 | `SddScan.total` 改为“regular BRIEF.md”；未知编号的 Available 只列带普通 BRIEF 的目录 |
| P2-9 硬编码与重复 | `1 MiB` 从 `MAX_METADATA_BYTES` 派生；使用 `MAX_AVAILABLE_NUMBERS`；改用 `dsh-error` 的 `errorMessage`；T-14 文本提取常量 |

## 验证证据

- 包内测试：`pnpm exec vitest run packages/interaction/command-sdd/tests` — 5 个文件、51 项全部通过。
- 覆盖率：临时 v8 配置下 `src/index.ts`、`src/sdd.ts`、`src/protocol.ts`、`src/client/index.ts` 语句/分支/函数/行均 100%。
- `pnpm run typecheck`：Host Typert、host/client compiler、host/client aggregate 全部通过。
- `pnpm run lint`：8776 文件、0 警告 0 错误。
- `pnpm run constraints`、`pnpm run publint`、`pnpm run build:check`：通过。
- `pnpm --dir packages/interaction/command-sdd run bundle`：`lib/index.js` 与 `lib/client.js` 构建完成。
- 相关门禁：`verify-package-dependencies`、`verify-product-use`、`verify-plugin-packages`、`verify-module-graph`、`verify-config-catalog`、`verify-tsconfig-paths`、`verify-translation-pairing`、`verify-repository-references`、`verify-package-meta`、`verify-locale-metadata`、`verify-md-links`、`verify-doc-refs`、`verify-package-readme-*`、`verify-typed-errors`、`verify-no-unknown-casts`、`verify-empty-catch`、`verify-cordis-config` 全部通过。

## 待验证事项

1. **浏览器真实打开（AC-03）**：客户端监听器单测断言了完整地址；未运行 `test:web`/`test:snapshot`。方案与测试计划记录了“不新增 Web 场景”的决定：命令文本复用通用卡片，自动打开复用 `/export` 已验证的 `command/executed` 机制。若评审要求浏览器证据，可在 PR 描述中明确豁免或补 Web 场景。补充（2026-12-13 23:21 至 23:28）：已在真实 Web UI 手工执行 `/sdd` 与 `/sdd 999`，命令卡片正常显示，`/sdd 999` 的右侧文档预览自动打开 `design/TECH_DESIGN.md`，详见测试计划“执行结果”；自动化 Web 场景仍未新增。
2. **整仓覆盖与快照**：未运行整仓 `test:coverage`、`test`、`test:snapshot`、`test:web`；包内 100% 已单独验证。
3. **`verify-client-domain-graph`**：仍报告 140 项既有违规（`ui-tool`、`ui-workspace` 等），输出中没有 `command-sdd`；与本 Feature 无关。
4. **`pnpm run build` 的 native animator**：本机 Swift/Sandbox 环境报 `sandbox_apply: Operation not permitted`；Host/Client compiler、bundle、Web build、`build:check` 均通过。该失败与本包无关，需在具备 Swift 权限的机器上复跑。补充（2026-12-13 23:15）：在 DSH 沙箱外的普通终端复跑 `pnpm run build:artifacts`，Computer Use animator 构建通过，9 个步骤全部通过、失败 0 项；同轮 `pnpm install --frozen-lockfile`、包内 51 项测试、`pnpm run lint`（0 警告 0 错误）与 `pnpm run build:check` 也均通过。该失败来自沙箱内的权限限制。

## 结论

P0/P1 已清零，P2 已处理或记录；本次范围内的验收证据完整。建议合并，合并前在 PR 描述中记录上述未执行项与 Web 覆盖决定。
