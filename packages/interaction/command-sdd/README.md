---
description: "The /sdd human command for browsing mai-specs features and opening a feature's current spec document in the Web right Sidebar."
kind: "package-reference"
---

# @deepseek-ai/dsh-command-sdd

English | [中文](README.zh.md)

## Summary

`dsh-command-sdd` adds the human `/sdd` command to the Web command plane. A bare `/sdd` lists the Feature directories under the Session workspace's `mai-specs/` with each BRIEF's Phase and present artifacts. `/sdd <number>` shows that Feature's artifact layout and opens its current spec document in the right Sidebar's document preview. The command is read-only, runs no model request, and adds no model-visible message; only the ordinary `command/run` and `command/done` lifecycle records it.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Mount this package beside the command registry, a filesystem provider, and the working-directory service. The Web bundle mounts it with its browser half, so no extra wiring selects the document opening.

### Commands

| Input | Result |
|---|---|
| `/sdd` | Lists `NNN-slug` Feature directories whose `BRIEF.md` is a regular file: number, title, Phase, and the labels of present later artifacts, ordered by number |
| `/sdd <number>` | Accepts one to three digits, resolves the unique Feature directory, and shows its Phase, Profile, directory, every layout entry as present or missing, and the current spec document |
| Any other argument | Returns the format error without reading features |
| An unknown or ambiguous number | Returns an error naming the available numbers or the matching directories |

A numbered invocation reports `No mai-specs directory under the current workspace.` as an error when the specs root is absent or not a directory; a bare `/sdd` reports the same text as its empty state. The number-format error is decided before any directory or layout read.

A Feature directory is `NNN-slug` and must contain `BRIEF.md`; `_templates`, `_ui`, `_design`, and other non-numbered directories are ignored. The Phase and Profile come from the BRIEF metadata table, so a missing field renders as `—` instead of a guessed value. Artifact presence follows `mai-specs/FEATURE_LAYOUT.json` when the project supplies one, otherwise the packaged default that mirrors the `my-create-feature` layout. The current spec document is the first present entry among the layout's `design` artifact, its `prd` artifact, and `BRIEF.md`.

### Opening the document

A feature report ends with one `Spec document: <workspace-relative path>` line. The browser half listens to this browser's `command/executed` event, revalidates the path as a safe `mai-specs/` relative path, and calls `ctx.sidebarRight.openResourceIn` with the Session directory. Re-running the same Feature focuses its existing preview tab. Another browser observes only the durable command node and does not open anything.

### Compose it

```yaml
- id: command-sdd
  name: '@deepseek-ai/dsh-command-sdd'
```

The host half registers on `ctx.commands` and injects `fs` and `workingDirectory`; the browser half injects `sessions` and `sidebarRight`. A deployment without the right Sidebar still gets the command text, but no document opens.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Design

- **Read-only discovery.** The host handler resolves `mai-specs` under `ctx.workingDirectory.get(agent.session)`, lists Feature directories, and reads each metadata file through `fs.readBytes` with a 1 MiB cap. It never writes, creates a turn, or calls a model.
- **Layout override.** A project `FEATURE_LAYOUT.json` replaces the packaged default. A present but unreadable, non-regular, oversized, or invalid layout is a command error rather than a silent fallback; layout paths are rejected unless they are safe relative paths, and duplicate paths or basenames are refused.
- **Bounded list, complete lookup.** The list renders at most 200 Features and reports the total, while `/sdd <number>` matches the complete directory list, so a Feature beyond the cap is still reachable.
- **One text contract.** `src/protocol.ts` owns the `Spec document:` prefix, the safe-path rule, and the parser shared by both faces. Every other module contributes either pure formatting or a thin adapter.

### Source map

| File | Role |
|---|---|
| [`src/index.ts`](src/index.ts) | Host plugin: command registration, filesystem reads, report results |
| [`src/sdd.ts`](src/sdd.ts) | Pure parsing, layout validation, selection, and report formatting |
| [`src/protocol.ts`](src/protocol.ts) | Shared spec-document line and workspace path rules |
| [`src/client/index.ts`](src/client/index.ts) | Browser half: open the report's document in the executing browser |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Commands service](../commands/README.md) — registration, dispatch, and the command/run and command/done lifecycle.
- [Right Sidebar](../../client/ui-sidebar-right/README.md) — `openResourceIn` and the per-Session tab domain.
- [Workspace files](../../api/workspace-files/README.md) — the preview reader behind the opened document.

-----

<a id="model-experience"></a>
## Model Experience

None, as the command result and document opening are human-only UI actions and the package registers no prompt, tool, or Session event.

#### KV Cache effect

No direct effect; the command adds no request content and cannot invalidate a reusable prefix.

## Known Limitations and Deferred Work

- **Web document opening only** — the browser half uses the right Sidebar; other command adapters receive the report text and open nothing.
- **No Feature panel or stage launch** — the command is the whole surface; listing in a standalone panel and starting SDD stages are out of scope.
- **Local composition filesystem** — the host half reads `ctx.fs` for the composition, not a Session-selected remote execution host; a remote host can leave `mai-specs` stale or absent.
- **Bundled default layout can drift** — a project without `mai-specs/FEATURE_LAYOUT.json` follows the packaged copy of the `my-create-feature` layout; projects that change the contract should add the project file.
- **Silent opener for an unmounted Session** — `openResourceIn` does nothing when the Session's right-Sidebar store was never adopted; the command text still settles.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
