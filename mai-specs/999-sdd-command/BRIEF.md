# 999: SDD 斜杠命令

| 项 | 值 |
|---|---|
| Phase | done |
| Profile | standard |
| 优先级 | P1 |
| 负责人 | Wenyan0315 |
| 目标日期 | 待填 |
| 涉及子系统 | interaction/command-sdd, client/ui-chat, client/ui-sidebar-right, bundle/web-app |

## 一句话描述

通过 /sdd 查看 mai-specs 中的 Feature 阶段与产物，并在文档预览中打开规格文档

## 背景

mai-specs 中维护了 Feature、PRD、技术设计等 SDD 产物，但目前只能离开会话去文件树或编辑器查找；缺少在 DSH 会话内快速浏览 Feature 阶段、产物清单并打开规格文档的入口。侧栏面板与流程阶段启动不在本期范围。

## 关键决策

- 本期只做 `/sdd` 斜杠命令：列表、详情、打开规格文档；侧栏面板与流程阶段启动不做。
- Feature 阶段以 BRIEF 的 Phase 字段为主，产物清单补充。
- 交付形态为仓库内新插件包并接入 Web profile。
- 规格文档按“技术设计 → PRD → 简报”顺序选择，并在 Web 右侧文档预览打开。

## 产物索引

- [PRD](spec/PRD.md)
- [技术设计](design/TECH_DESIGN.md)
- [设计评审](review/design_review.md)
- [测试计划](test/TEST_PLAN.md)
- [代码评审](review/code_review.md)

## 上下文索引

- [素材索引](context/_INDEX.md)
