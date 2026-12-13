import { mkdir, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { onTestFinished, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Include from '@deepseek-ai/cordis-plugin-include'
import {
  mountAgentLoopTestDependencies,
  mountAgentLoopTestHarness,
} from '@deepseek-ai/dsh-agent-loop-testkit'
import CommandRuntime from '@deepseek-ai/dsh-commands'
import LocalFileSystem from '@deepseek-ai/dsh-fs-local'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import * as SddCommand from '@deepseek-ai/dsh-command-sdd'

describe('/sdd real Loader composition', () => {
  it('discovers and executes the command through the assembled command plane', async () => {
    const root = await realpath(await mkdtemp(join(tmpdir(), 'dsh-command-sdd-loader-')))
    const context = new Context()
    onTestFinished(async () => {
      await context.fiber.dispose()
      await rm(root, { recursive: true, force: true })
    })
    await mkdir(join(root, 'mai-specs', '999-sdd-command'), { recursive: true })
    const brief = [
      '# 999: SDD 斜杠命令',
      '',
      '| 项 | 值 |',
      '|---|---|',
      '| Phase | draft |',
      '| Profile | standard |',
    ].join('\n')
    await writeFile(join(root, 'mai-specs', '999-sdd-command', 'BRIEF.md'), brief)
    const configPath = join(root, 'cordis.yml')
    await writeFile(configPath, [
      "- name: '@deepseek-ai/dsh-commands'",
      "- name: '@deepseek-ai/dsh-command-sdd'",
      '',
    ].join('\n'))

    context.baseUrl = pathToFileURL(root).href + '/'
    await context.plugin(LocalFileSystem, { cwd: root })
    await mountAgentLoopTestDependencies(context, { workingDirectory: true })
    await context.plugin(Loader)
    context.loader.builtins.include = Include
    const modules = new Map<string, unknown>([
      ['@deepseek-ai/dsh-commands', CommandRuntime],
      ['@deepseek-ai/dsh-command-sdd', SddCommand],
    ])
    context.loader.internal = {
      version: 'v2',
      async import(specifier: string) {
        if (!modules.has(specifier)) throw new Error(`unexpected Loader import: ${specifier}`)
        return modules.get(specifier)
      },
    } as never
    await context.loader.create({
      name: 'cordis:include',
      config: { path: pathToFileURL(configPath).href },
    })
    await context.loader.await()
    const harness = await mountAgentLoopTestHarness(context)
    const agent = await harness.create(brandString<SessionId>('sdd-loader'), {}, { cwd: root })
    const briefPath = join(root, 'mai-specs', '999-sdd-command', 'BRIEF.md')
    const before = await stat(briefPath)

    expect(context.commands.list(agent)).toContainEqual({
      definitionId: '@deepseek-ai/dsh-command-sdd',
      name: 'sdd',
      description: 'Browse mai-specs features and open a spec document',
      input: { hint: '[<feature number>]' },
    })
    const list = await context.commands.execute(agent, '/sdd', [], new AbortController().signal)
    expect(list?.result.kind).toBe('success')
    expect(list?.result.kind === 'success' ? list.result.text : '').toContain('999  SDD 斜杠命令 — draft · —')
    const detail = await context.commands.execute(agent, '/sdd 999', [], new AbortController().signal)
    expect(detail?.result.kind).toBe('success')
    expect(detail?.result.kind === 'success' ? detail.result.text : '')
      .toContain('Spec document: mai-specs/999-sdd-command/BRIEF.md')
    expect(agent.session.snapshotEvents().map(event => event.type)).toEqual([
      'command/run', 'command/done', 'command/run', 'command/done',
    ])
    expect(agent.session.deriveMessages()).toEqual([])
    expect(await readFile(briefPath, 'utf8')).toBe(brief)
    expect((await stat(briefPath)).mtimeMs).toBe(before.mtimeMs)
  })
})
