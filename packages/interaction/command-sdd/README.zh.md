---
description: "面向在 Web 右侧栏浏览 mai-specs Feature 并打开当前规格文档的用户与维护者的 /sdd 斜杠命令说明。"
kind: "package-reference"
---

# @deepseek-ai/dsh-command-sdd

[English](README.md) | 中文

## 概述

`dsh-command-sdd` 为 Web 命令平面增加面向人的 `/sdd` 命令。裸 `/sdd` 列出 Session 工作区 `mai-specs/` 下的 Feature 目录，并显示每个 BRIEF 的 Phase 与已存在产物；`/sdd <编号>` 展示该 Feature 的产物布局，并在右侧栏的文档预览中打开当前规格文档。命令只读，不发起模型请求，也不产生模型可见消息；只有普通的 `command/run` 与 `command/done` 生命周期记录它。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [进一步探索](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与延期工作](#known-limitations-and-deferred-work)
- [开发备注](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

将本包与命令注册表、文件系统提供方和工作目录服务一起挂载。Web bundle 会同时装载它的浏览器半边，因此不需要额外接线来选择打开文档。

### 命令

| 输入 | 结果 |
|---|---|
| `/sdd` | 列出 `BRIEF.md` 为普通文件的 `NNN-slug` Feature 目录：编号、标题、Phase 以及已存在后续产物的标签，按编号排序 |
| `/sdd <编号>` | 接受 1–3 位数字，定位唯一 Feature 目录，展示 Phase、Profile、目录、每个布局条目的存在状态和当前规格文档 |
| 其他参数 | 返回格式错误，不读取 Feature |
| 未知或歧义编号 | 返回错误，列出可用编号或匹配的目录 |

规格根目录缺失或不是目录时，带编号的调用把 `No mai-specs directory under the current workspace.` 作为错误返回；裸 `/sdd` 把同一文本作为空状态返回。编号格式错误先于任何目录或布局读取判定。

Feature 目录必须匹配 `NNN-slug` 且包含 `BRIEF.md`；`_templates`、`_ui`、`_design` 等非编号目录被忽略。Phase 与 Profile 取自 BRIEF 的元信息表，缺失字段显示为 `—`，不做推导。产物存在性优先遵循项目 `mai-specs/FEATURE_LAYOUT.json`，否则使用镜像 `my-create-feature` 布局的随包默认值。当前规格文档按布局中的 `design` artifact、`prd` artifact、`BRIEF.md` 顺序取第一个存在的项。

### 打开文档

Feature 报告以一行 `Spec document: <工作区相对路径>` 结尾。浏览器半边监听本浏览器的 `command/executed` 事件，把路径重新校验为安全的 `mai-specs/` 相对路径，并用 Session 目录调用 `ctx.sidebarRight.openResourceIn`。重复执行同一 Feature 会聚焦已存在的预览标签。其他浏览器只会看到持久命令节点，不会打开任何内容。

### 组装

```yaml
- id: command-sdd
  name: '@deepseek-ai/dsh-command-sdd'
```

宿主半边注册到 `ctx.commands`，并注入 `fs` 与 `workingDirectory`；浏览器半边注入 `sessions` 与 `sidebarRight`。没有右侧栏的部署仍能得到命令文本，但不会打开文档。

-----

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部细节——点击展开</summary>

### 设计

- **只读发现。** 宿主处理器在 `ctx.workingDirectory.get(agent.session)` 下解析 `mai-specs`，列出 Feature 目录，并通过 `fs.readBytes` 以 1 MiB 上限读取每个元信息文件。它不写入、不创建 turn，也不调用模型。
- **布局覆盖。** 项目 `FEATURE_LAYOUT.json` 替换随包默认值。存在但不可读、非普通文件、超限或非法的布局会返回命令错误，而不是静默回退；布局路径必须是安全相对路径，重复路径或重复 basename 会被拒绝。
- **列表有界，查找完整。** 列表最多渲染 200 个 Feature 并报告总数，而 `/sdd <编号>` 在完整目录列表中匹配，因此超出上限的 Feature 仍可定位。
- **单一文本协议。** `src/protocol.ts` 拥有 `Spec document:` 前缀、安全路径规则和两个半边共用的解析器。其余模块只提供纯格式化或薄适配层。

### 源码地图

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 宿主插件：命令注册、文件系统读取、报告结果 |
| [`src/sdd.ts`](src/sdd.ts) | 纯解析、布局校验、选择与报告格式化 |
| [`src/protocol.ts`](src/protocol.ts) | 共用的规格文档行与工作区路径规则 |
| [`src/client/index.ts`](src/client/index.ts) | 浏览器半边：在执行浏览器中打开报告中的文档 |

</details>

-----

<a id="further-exploration"></a>
## 进一步探索

- [命令服务](../commands/README.zh.md) — 注册、派发以及 command/run 与 command/done 生命周期。
- [右侧栏](../../client/ui-sidebar-right/README.zh.md) — `openResourceIn` 与按 Session 的标签域。
- [工作区文件](../../api/workspace-files/README.zh.md) — 打开文档背后的预览读取器。

-----

<a id="model-experience"></a>
## 模型体验

无，因为命令结果与打开文档都是纯人工 UI 动作，且本包不注册提示词、工具或会话事件。

#### KV Cache 影响

无直接影响；命令不增加请求内容，也不会使可复用前缀失效。

## 已知限制与延期工作

<a id="known-limitations-and-deferred-work"></a>

- **仅 Web 打开文档** — 浏览器半边使用右侧栏；其他命令适配器只收到报告文本，不会打开任何内容。
- **没有 Feature 面板或阶段启动** — 命令就是全部界面；独立面板列表与启动 SDD 阶段不在范围内。
- **本地组合文件系统** — 宿主半边读取组合的 `ctx.fs`，而不是 Session 选定的远端执行主机；远端主机可能让 `mai-specs` 过时或缺失。
- **随包默认布局可能漂移** — 没有 `mai-specs/FEATURE_LAYOUT.json` 的项目遵循 `my-create-feature` 布局的打包副本；改变契约的项目应添加项目文件。
- **未挂载 Session 的静默打开** — 当 Session 的右侧栏 store 从未被 adopt 时，`openResourceIn` 不执行任何操作；命令文本仍会结算。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>维护者工作上下文——点击展开</summary>

无。

</details>
