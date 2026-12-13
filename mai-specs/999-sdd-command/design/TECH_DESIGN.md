# SDD 斜杠命令 技术方案

> Feature：999 | 有效需求来源：[PRD](../spec/PRD.md) | Profile：standard | 模板：`mai-specs/_templates/TECH_DESIGN.tmpl.md` | 代码基线：分支 `homework-1`（2026-12-13） | 状态：已评审

[返回需求简报](../BRIEF.md)

## 需求依据与验收

有效需求来源为 [PRD](../spec/PRD.md)，其中 FR-01～FR-06、BR-01～BR-08、NFR-01～NFR-04 与 AC-01～AC-10 是本次实现的唯一验收口径。实现、评审和测试均引用这些编号，不在此重复维护。

## 1. 方案概述

### 1.1 设计目标和设计原则

- 用一条宿主命令完成“列出 Feature / 展示产物”，复用现有命令注册表、通用命令卡片与右侧文档预览，不新增页面、面板或模型可见输入。
- 命令处理器只读 `mai-specs`；无模型调用、无网络请求、无写入。
- 客户端只做一件事：在本浏览器成功执行 `/sdd <编号>` 后，从命令结果读取规格文档路径并打开预览；打开前按工作区安全路径规则复核。
- 阶段与 Profile 以 BRIEF 元信息为权威来源；产物布局以项目 `FEATURE_LAYOUT.json` 优先、随包默认兜底。
- 编号格式先于目录与布局读取校验，避免工作区缺失或布局损坏掩盖输入错误。
- 产物存在性同时拒绝最后一段符号链接和中间目录符号链接；越界目标按 missing 处理。
- 元信息读取使用字节上限接口（`readBytes`），不依赖可选的文件大小字段，也不整体加载无界文件。
- 不引入新服务、新 Session 事件、新投影或新配置项；命令名、规格根目录、产物默认布局与读取上限作为协议常量固定。

### 1.2 整体架构

新增一个包 `packages/interaction/command-sdd`，包含两个编译面：

- **Host 面**（`src/index.ts`）：注册 `/sdd` 命令，注入 `commands`、`fs`、`workingDirectory`；读取并格式化结果。
- **Client 面**（`src/client/index.ts`）：注入 `sessions`、`sidebarRight`，监听 `command/executed`，解析并校验规格文档路径后调用 `openResourceIn`。
- **共享纯函数**（`src/sdd.ts`、`src/protocol.ts`）：目录名、BRIEF 元信息、布局、报告与规格文档行的解析/格式化，无 IO，Host 与 Client 共用同一协议。

拆两个编译面的理由：Host 面只跑在 Node，不引入浏览器/DOM 类型与依赖；Client 面只跑在浏览器，不引入 `ctx.fs`、`workingDirectory` 等 Host 服务。这也是仓库中 `session-log-export` 等 Host+Client 命令包的既有形态。

```mermaid
flowchart LR
    U[用户输入 /sdd] --> C[ctx.commands]
    C --> H[command-sdd host handler]
    H --> FS[ctx.fs + workingDirectory]
    FS --> M[(mai-specs)]
    H --> R[CommandResult 文本]
    R --> G[现有命令卡片]
    R --> E[客户端 command/executed 监听]
    E --> V[路径校验]
    V --> S[ctx.sidebarRight.openResourceIn]
    S --> P[右侧文档预览]
```

复用关系：`@deepseek-ai/dsh-commands` 提供注册与生命周期日志；`@deepseek-ai/dsh-client-ui-commands` 发出 `command/executed`；`@deepseek-ai/dsh-client-ui-sidebar-right` 提供 `openResourceIn`；`@deepseek-ai/dsh-api-session-controller/client/directories` 读取 Session 目录；`@deepseek-ai/dsh-util-workspace-path` 构造文件地址；`@deepseek-ai/dsh-fs` 提供只读文件访问。

### 1.3 关键决策与 Review 索引

| 决策 | 推荐及理由 | 代价与备选 | 待判断事项/确认状态 | 详情 |
|---|---|---|---|---|
| 命令结果携带固定 `Spec document:` 行，客户端据此打开 | 不新增 Typert Remote、投影或 Session 事件；沿用 `/export` 用 `command/executed` 驱动客户端副作用的先例 | 客户端依赖一行文本协议；备选是新增 Remote 服务或自定义命令卡片，复杂度明显更高 | 已确认 | 2.1.3、2.3.3 |
| 打开文档由 Client 监听 `command/executed` 完成 | 该事件只在执行命令的浏览器触发，天然限定“谁执行谁打开”，不影响其他客户端 | 无法为非 Web 适配器打开文档；不在本次范围 | 已确认 | 2.3.3 |
| 阶段与 Profile 只读 BRIEF 元信息，不推导 | 两者都是编排者维护的权威字段；推导会制造第二事实源 | 缺失时显示 `—`，产物摘要仍可判断进度 | 已确认 | 2.3.1 |
| 规格文档按布局 artifact id `design` → `prd` → `BRIEF.md` 选择 | 路径来自布局，项目改写 PRD/设计路径后仍然正确（AC-07） | 布局未登记 design/prd 时回退简报 | 已确认 | 2.3.1 |
| 元信息读取用 `readBytes(maxBytes)` 而非 `readText` | 上限由文件系统 seam 保证，不依赖可选 `size`，也没有 stat/read 竞态窗口 | 需要自行做 UTF-8 解码；已处理无效编码与超限 | 已确认 | 2.3.2 |
| 客户端复核规格文档路径 | `command/executed` 的结果来自 Host 回执，属于 wire 边界；预览读取本身允许工作区外文件 | 多一个纯函数校验；反例已列入测试 | 已确认 | 2.3.3 |
| 详情查找基于完整目录列表，列表输出才截断 | 超过 200 个 Feature 时仍能定位任意编号，不误报“未找到” | 列表阶段仍需读取前 200 个 BRIEF | 已确认 | 2.1.2 |
| 不新增 Config | 命令名与 `mai-specs` 是本次明确的产品约定；引入配置没有当前消费者，还会扩大配置目录与测试面 | 目录改名需改代码；未来有证据时再引入 | 已确认 | 2.2 |
| 不新增命令卡片组件 | 现有通用卡片已能展示多行文本；打开行为由监听器完成 | 无法在卡片内提供独立按钮；自动打开已满足验收 | 已确认 | 2.3.3 |

## 2. 详细设计方案

### 2.1 核心结构设计

#### 2.1.1 数据结构设计

```ts
/** One layout entry resolved to display metadata. */
interface SddEntry {
  readonly id: string
  readonly label: string
  readonly path: string            // '/' separated, relative to the feature directory
}

/** Validated feature layout. */
interface SddLayout {
  readonly initialFiles: readonly SddEntry[]
  readonly artifacts: readonly SddEntry[]
}

/** One feature directory's display data. */
interface SddFeature {
  readonly number: string          // 3 digits
  readonly directory: string       // e.g. 999-sdd-command
  readonly title: string           // BRIEF H1 title, or the directory slug
  readonly phase: string | undefined
  readonly profile: string | undefined
  readonly present: readonly string[]  // layout paths that exist (initialFiles + artifacts)
}

/** Result of scanning mai-specs for the list. */
interface SddScan {
  readonly features: readonly SddFeature[]
  readonly total: number           // feature directories with a readable BRIEF.md
}

/** One artifact row in a feature report. */
interface SddArtifactRow extends SddEntry {
  readonly present: boolean
}
```

约束：编号固定 3 位字符串（保留前导零）；目录名只接受 `^\d{3}-[a-z0-9]([a-z0-9-]*[a-z0-9])?$` 且 slug 不超过 64 个字符（与 `my-create-feature` 初始化脚本一致）；产物路径必须是特征目录内的 POSIX 相对路径。集合保持布局/目录顺序，输出不依赖文件系统返回顺序。

#### 2.1.2 数据流设计

1. 处理器读取 `ctx.workingDirectory.get(agent.session)` 作为 cwd，`ctx.fs.resolve('mai-specs', { cwd })` 得到根目标。
2. 先解析参数：非空且不是 1–3 位数字时立即返回 T-09，不读取目录或布局。根不存在或不是目录时，裸 `/sdd` 返回成功 T-04，带编号的 `/sdd <编号>` 返回错误 T-04。
3. 列出根目录，过滤 Feature 目录（3 位数字 + slug），按编号升序。
4. 读取项目 `FEATURE_LAYOUT.json`：不存在则使用随包默认布局；存在但不是普通文件、读取失败、超限或校验失败则返回 T-13 错误。
5. 列表：逐个检查 Feature 目录的 `BRIEF.md` 是普通文件；读取前 `MAX_FEATURES`（200）个的 BRIEF 元信息，统计其余仅作为总数。
6. 详情：在**完整**目录列表中按编号匹配；0 个返回 T-10（可用编号只含带普通 `BRIEF.md` 的目录），多个返回 T-11；匹配项读取 `BRIEF.md` 元信息，不可读返回 T-14。
7. 对选中 Feature 的每个布局路径先 `lstat`（拒绝最后一段符号链接），再 `resolve` 并用 `contains(root, target)` 拒绝中间目录符号链接；越界目标按 missing 处理。`BRIEF.md` 本身就是 Feature 的判定依据，因此总会进入 `present`，供规格文档兜底。
8. 无参数：格式化列表报告；有参数：格式化详情报告，并在存在规格文档时追加 `Spec document:` 行。
9. 客户端收到成功结果后解析该行，校验路径后打开预览；非 `sdd`、失败结果、解析或校验失败不动作。

失败路径：文件系统读取失败返回 `kind: 'error'` 的简短说明；命令运行时仍记录 `command/run`/`command/done`。取消信号在 IO 前后透传。

#### 2.1.3 接口设计

共享协议（`src/protocol.ts`）：

```ts
export const SPEC_DOCUMENT_PREFIX = 'Spec document: '

/** A non-empty '/'-separated relative path with no empty, '.', or '..' segment. */
export function isSafeRelativePath(path: string): boolean

export function formatSpecDocumentLine(path: string): string
export function parseSpecDocumentPath(text: string | undefined): string | undefined
```

宿主命令：

```ts
export const name = 'command-sdd'
export const inject = ['commands', 'fs', 'workingDirectory']

export function apply(ctx: Context): void
```

客户端插件：

```ts
export const inject = ['sessions', 'sidebarRight']

export function apply(ctx: ClientContext): void
```

`apply` 不接收 Config；命令名、规格根目录与上限均为模块常量。

### 2.2 配置变更

无。理由见 1.3。

### 2.3 分模块详细设计

#### 2.3.1 `src/sdd.ts` 纯领域逻辑

职责：目录名解析、BRIEF 元信息解析、布局校验、报告格式化。无 IO、无 Cordis 依赖，便于 100% 分支覆盖。

常量：

| 常量 | 值 | 依据 |
|---|---|---|
| `SPECS_DIRECTORY` | `mai-specs` | PRD BR-01 |
| `MAX_FEATURES` | 200 | NFR-04 的稳定上限 |
| `MAX_METADATA_BYTES` | 1 MiB | NFR-02 |
| `MAX_SLUG_LENGTH` | 64 | `my-create-feature/scripts/init-feature.mjs` |
| `MAX_TITLE_LENGTH` | 120 个码点 | 列表可读性；列表标题超出截断并加 `…`，详情标题不截断 |
| `MAX_AVAILABLE_NUMBERS` | 10 | T-10 的可用编号列表上限 |

```ts
export function parseFeatureDirectory(name: string): { number: string; slug: string } | undefined

export function parseBrief(source: string): {
  title: string | undefined
  phase: string | undefined
  profile: string | undefined
}

export function parseLayout(source: string): SddLayout  // throws SddLayoutError

export function layoutRows(layout: SddLayout, present: ReadonlySet<string>): SddArtifactRow[]

export function pickSpecDocument(
  layout: SddLayout,
  present: ReadonlySet<string>,
  featureDirectory: string,
): string | undefined

export function formatFeatureList(scan: SddScan): string
export function formatFeatureDetail(feature, rows, documentPath): string
```

BRIEF 元信息解析规则：

- 只扫描未注释、未处于围栏代码中的行；单行 `<!-- ... -->` 先剥离，跨行注释整段跳过。
- 先定位元信息表：表头为 `| 项 | 值 |`、`| Item | Value |`、`| Field | Value |` 或 `| Key | Value |` 的两列表；找不到时回退到逐行扫描，兼容旧 BRIEF。
- Phase/Profile 只在元信息表的行中取 `| Phase | <value> |` / `| Profile | <value> |` 的 `<value>`，去首尾空白；空值视为缺失。正文中同名的两列表不会覆盖元信息表。
- 标题取第一条一级标题 `# NNN: 标题` 或 `# 标题`，去掉编号前缀；没有标题时用目录 slug；标题压成单行。列表输出把超过 120 个码点的标题截断并加 `…`，详情保留完整标题。

布局校验：`version === 1`；`initialFiles` 为非空安全相对路径数组；`artifacts` 每项含唯一 `id`（`^[a-z][a-z0-9-]*$`）、非空 `skill`、安全相对路径；所有登记路径（initialFiles + artifacts）互不相同，basename 忽略大小写也不重复。任一失败抛 `SddLayoutError`，调用方转成 T-13。

标签映射：`prd` → `PRD`、`design` → `Technical design`、`test-plan` → `Test plan`、`design-review` → `Design review`、`code-review` → `Code review`，未登记 ID 显示 ID 本身；initialFiles 的 `BRIEF.md` → `Brief`、`context/_INDEX.md` → `Context index`，其他显示相对路径。映射用 `Map` 保存，避免 `constructor`/`__proto__` 等原型成员被误当作标签。

规格文档选择：

```ts
const candidates = [
  layout.artifacts.find(entry => entry.id === 'design')?.path,
  layout.artifacts.find(entry => entry.id === 'prd')?.path,
  'BRIEF.md',
]
// BRIEF.md is the feature-discovery anchor, so readFeature always adds it to present.
const chosen = candidates.find(path => path !== undefined && present.has(path))
return chosen === undefined ? undefined : `${SPECS_DIRECTORY}/${featureDirectory}/${chosen}`
```

#### 2.3.2 `src/index.ts` 宿主插件

职责：注册命令；用 `ctx.fs` 读取；把纯函数结果包装为 `CommandResult`。

```ts
export const name = 'command-sdd'
export const inject = ['commands', 'fs', 'workingDirectory']

export function apply(ctx: Context): void {
  ctx.effect(() => ctx.commands.register({
    definitionId: brandString<CommandDefinitionId>('@deepseek-ai/dsh-command-sdd'),
    name: 'sdd',
    description: 'Browse mai-specs features and open a spec document',
    input: { hint: '[<feature number>]' },
    handler: invocation => execute(ctx, invocation),
  }), 'command-sdd: command')
}

async function execute(ctx: Context, invocation: CommandInvocation): Promise<CommandResult> {
  const signal = invocation.signal
  const cwd = ctx.workingDirectory.get(invocation.agent.session)
  const root = await ctx.fs.resolve(SPECS_DIRECTORY, { cwd, signal })
  const info = await ctx.fs.stat(root, signal)
  if (info?.type !== 'directory') return { kind: 'success', text: NO_SPECS }
  const layout = await readLayout(ctx.fs, cwd, signal)       // T-13 on invalid
  const dirs = await listFeatureDirectories(ctx.fs, root, signal)
  const arg = invocation.rawInput.trim()
  if (arg === '') return { kind: 'success', text: formatFeatureList(await scanList(...)) }
  const number = parseFeatureNumber(arg)                     // T-09 on invalid
  const matches = dirs.filter(entry => entry.number === number)
  if (matches.length === 0) return { kind: 'error', text: missingFeature(number, dirs) }   // T-10
  if (matches.length > 1) return { kind: 'error', text: ambiguousFeature(number, matches) } // T-11
  const feature = await readFeature(...matches[0])           // T-14 when unreadable
  const rows = layoutRows(layout, new Set(feature.present))
  const document = pickSpecDocument(layout, new Set(feature.present), feature.directory)
  return { kind: 'success', text: formatFeatureDetail(feature, rows, document) }
}
```

读取细节：

- `readMetadata(fs, target, signal)` 调用 `fs.readBytes(target, signal, MAX_METADATA_BYTES)`，用 `new TextDecoder('utf-8', { fatal: true })` 解码；`FS_TOO_LARGE`、无效 UTF-8、其他读取失败都返回 `undefined`，取消时先 `signal.throwIfAborted()`。
- BRIEF 与 `FEATURE_LAYOUT.json` 都走 `readMetadata`；`FEATURE_LAYOUT.json` 用 `lstat` 判断存在与普通文件，符号链接或非普通文件按 T-13 处理。
- 布局缺失时使用 `DEFAULT_LAYOUT` 常量（与 `my-create-feature/template/FEATURE_LAYOUT.json` 对齐，README 的 Known Limitations 记录同步责任）。
- 产物存在性用 `lstat`（不跟随最后一段符号链接），只接受 `type === 'file'`。
- 目录列举/stat/读取抛错时，取消信号优先透传，其余转为 `{ kind: 'error', text: 'Could not read mai-specs: <message>' }`，不输出堆栈。

#### 2.3.3 `src/client/index.ts` 浏览器插件

职责：在本浏览器执行成功后打开预览。

```ts
export const inject = ['sessions', 'sidebarRight']

export function apply(ctx: ClientContext): void {
  const sessions = ctx.sessions
  ctx.on('command/executed', (sessionId, name, result) => {
    if (name !== 'sdd' || result.kind !== 'success') return
    const path = parseSpecDocumentPath(result.text)
    if (path === undefined) return
    ctx.sidebarRight.openResourceIn(
      sessionId,
      fileAddressFor(sessionId, sessionDirectory(sessions, sessionId), path),
    )
  })
}
```

`parseSpecDocumentPath` 只接受以 `mai-specs/` 开头、由 `/` 分隔且不含空段、`.`、`..`、反斜杠或盘符的安全相对路径；地址使用执行时的 Session 目录，避免 Session 目录移动后相对地址指向别处。`openResourceIn` 对未挂载 Session 的静默行为由既有契约负责，不在此重复。

### 2.4 供评审的代码设计（for review check）

本次核心逻辑是纯函数与两个薄适配层，关键片段如下（设计示意，未写入生产源码）：

```ts
// src/sdd.ts — metadata scanner ignoring comments and fences
export function parseBrief(source: string): { title: string | undefined; phase: string | undefined; profile: string | undefined } {
  const lines = metadataLines(source)
  const heading = lines.find(line => /^#\s+/u.test(line))
  const rows = metadataFields(lines) ?? lines
  return {
    title: heading === undefined ? undefined : normalizeTitle(heading.replace(/^#\s+/u, '')),
    phase: field(rows, 'Phase'),
    profile: field(rows, 'Profile'),
  }
}

// src/index.ts — bounded metadata read, no stat/read race
async function readMetadata(fs: FileSystem, target: FsTarget, signal: AbortSignal): Promise<string | undefined> {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(
      await fs.readBytes(target, signal, MAX_METADATA_BYTES),
    )
  } catch (error: unknown) {
    signal.throwIfAborted()
    return undefined
  }
}

// src/protocol.ts — the client's only contract with the host result
export function parseSpecDocumentPath(text: string | undefined): string | undefined {
  for (const line of text?.split('\n') ?? []) {
    if (!line.startsWith(SPEC_DOCUMENT_PREFIX)) continue
    const path = line.slice(SPEC_DOCUMENT_PREFIX.length).trim()
    if (!isSafeRelativePath(path) || !path.startsWith(`${SPECS_DIRECTORY}/`)) return undefined
    return path
  }
  return undefined
}
```

需要评审确认的点：

- `Spec document:` 行协议是否足够稳定、是否需要同时在命令描述中说明。
- BRIEF 元信息解析是否覆盖模板中的元信息表形态，同时不误读正文表格。
- 布局损坏时的 T-13 错误是否可执行。
- 打开文档是否只在 `/sdd <编号>` 成功时触发（当前设计是）。

## 3. 风险评估

| 风险与触发条件 | 影响 | 缓解措施 | 验证方式 |
| --- | --- | --- | --- |
| 大文件或异常编码的元信息文件 | 读取阻塞或内存放大 | `readBytes` 1 MiB 上限 + 严格 UTF-8 解码；超限/无效按不可读处理 | 单测覆盖恰好上限、超限、多字节截断 |
| 项目布局含越界、重复或歧义路径 | 读取 `mai-specs` 外文件或产物归属不清 | 布局校验拒绝绝对路径、反斜杠、`.`/`..`/空段、重复路径与重复 basename | 单测覆盖每类非法路径 |
| 中间目录是指向 `mai-specs` 外的符号链接 | 产物看似 present，预览打开工作区外文件 | `lstat` 后再 `resolve`，`contains(root, target)` 拒绝越界目标 | 单测覆盖中间符号链接 |
| 客户端在非 Web 环境加载 | 监听器无副作用 | `dsh.client.platform = web`，只在 Web 客户端装配 | 构建与客户端单测 |
| 命令结果文本变化导致打开失效 | 规格文档不自动打开 | 协议常量与解析函数同源，单测固定样例；客户端还复核路径安全 | 协议与客户端单测 |
| `mai-specs` 数量或产物数量过大 | 输出与读取膨胀 | 列表最多 200 个 Feature + 单文件 1 MiB；详情仍按完整目录匹配 | 边界单测 |
| 随包默认布局与 SDD 模板漂移 | 项目无布局时产物路径过时 | README Known Limitations 记录同步责任；默认布局保持最小 | 文档评审 |

## 4. 兼容性考量

无外部调用方、持久化数据或协议变更。新命令只新增注册；包从 Web bundle 装配。`command/executed` 是既有客户端事件，不修改其签名。

## 5. 任务分解

| 任务 | 关联模块/决策 | 变更文件（新增/修改/删除） | 前置依赖 | 交付物与验收条件 |
| --- | --- | --- | --- | --- |
| T1 包骨架与构建接线 | 新增包 | `packages/interaction/command-sdd/{package.json,tsconfig.json,tsconfig.host.json,tsconfig.client.json,tsdown.config.ts,locale/*.json}`、`tsconfig.base.json` 路径、`tsconfig.host.json`、`tsconfig.client.json`、web-app bundle 依赖与 patch | 无 | 包可被 typecheck/build 识别；`tsdown.config.ts` 使用 `clientBundle(..., { hostPhase: true })`；`dsh.client.inject` 列出 `@deepseek-ai/dsh-api-session-controller`、`@deepseek-ai/dsh-client-ui-commands`、`@deepseek-ai/dsh-client-ui-sidebar-right` |
| T2 纯领域逻辑 | 2.3.1 | `src/sdd.ts`、`src/protocol.ts`、`tests/sdd.host.spec.ts`、`tests/protocol.host.spec.ts` | T1 | 解析/格式化/路径单测通过，覆盖所有分支与边界 |
| T3 宿主命令与读取 | 2.3.2 | `src/index.ts`、`tests/loader-composition.host.spec.ts`、`tests/command.host.spec.ts` | T1、T2 | AC-01～AC-10 的宿主侧行为；真实 Loader 组合与 HMR 释放 |
| T4 客户端打开预览 | 2.3.3 | `src/client/index.ts`、`tests/client-apply.client.spec.ts` | T1、T2 | 客户端单测覆盖 AC-03 与路径反例 |
| T5 装配与验证 | bundle | `packages/bundle/web-app/cordis.patch.yml`、`packages/bundle/web-app/package.json` | T1～T4 | Loader 组合、typecheck、lint、build |
| T6 文档 | 包文档 | `README.md`、`README.zh.md`、`README.i18n.yaml`、interaction 组 README 行 | T2～T4 | `doc-sync` 通过 |

### 5.1 测试设计

- **纯函数单测**：`parseFeatureDirectory`（合法、非 3 位、slug 首尾连字符、超长 slug）、`parseBrief`（带编号标题、无编号标题、注释/围栏中的 Phase 被忽略、Profile 缺失、正文表格不覆盖元信息表、超长标题保留完整）、`parseLayout`（合法、版本错误、空 initialFiles、绝对路径、反斜杠、`.`/`..`/空段、控制字符、重复 id、重复路径、重复 basename、坏 id、缺 skill、`constructor` 标签）、`layoutRows`、`pickSpecDocument`（design、prd、brief、缺失）、列表（空、正常、截断边界 200/201、列表标题截断）、详情（Phase/Profile 缺失、详情标题完整）、协议（格式/解析/越界/控制字符反例）。覆盖 `readMetadata` 的恰好 1 MiB、1 MiB+1、多字节截断与无效 UTF-8。
- **真实 Loader 组合测试**：test-only `cordis.yml` 装载 `commands` 与本包，真实 `fs-local`、`working-directory`、Session 服务由 testkit 挂载；创建 live Agent 后断言 `commands.list` 描述、`/sdd` 与 `/sdd 999` 文本、`command/run`+`command/done`、`deriveMessages()` 为空、文件内容与修改时间不变。
- **HMR 释放测试**：dispose 插件 fiber 后 `commands.list` 不再包含 `sdd`；客户端 dispose 后 `command/executed` 不再调用 `openResourceIn`。
- **客户端监听器测试**：成功打开（断言 `openResourceIn(sessionId, address)` 的完整地址）、非 `sdd`、失败结果、缺少 `Spec document:` 行、`../`/绝对路径/反斜杠路径均不打开。
- **Web 覆盖决定**：不新增 `snapshots/web/` 场景，也不新增浏览器 e2e。决定依据：命令文本只进入现有通用命令卡片，没有新增组件、消息类型或渲染分支；自动打开由客户端监听器单测覆盖同一 `command/executed` 机制，浏览器侧的 `/export` e2e 已证明该机制；本次没有模型可见输入或 Session 内容结构变化。若后续给 `/sdd` 增加自定义命令卡片或改变命令文本协议，再补对应 Web 场景。
