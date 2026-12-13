import { chmod, mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { onTestFinished, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import {
  mountAgentLoopTestDependencies,
  mountAgentLoopTestHarness,
} from '@deepseek-ai/dsh-agent-loop-testkit'
import CommandRuntime, { type CommandResult } from '@deepseek-ai/dsh-commands'
import LocalFileSystem from '@deepseek-ai/dsh-fs-local'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { SessionId } from '@deepseek-ai/dsh-session'
import * as SddCommand from '../src/index.ts'

let sequence = 0

class StringThrowingFileSystem extends LocalFileSystem {
  override async listDir(): Promise<never> {
    throw 'directory listing failed'
  }
}

class ErrorThrowingFileSystem extends LocalFileSystem {
  override async listDir(): Promise<never> {
    throw new Error('directory listing failed')
  }
}

interface Fixture {
  readonly ctx: Context
  readonly root: string
  readonly agent: Agent
  readonly run: (line: string, signal?: AbortSignal) => Promise<CommandResult>
  readonly fiber: { dispose(): Promise<void> }
}

type FileSystemClass = new (ctx: Context, config: { cwd: string }) => LocalFileSystem

async function fixture(fileSystem: FileSystemClass = LocalFileSystem): Promise<Fixture> {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'dsh-command-sdd-')))
  const ctx = new Context()
  onTestFinished(async () => {
    await ctx.fiber.dispose()
    await rm(root, { recursive: true, force: true })
  })
  await ctx.plugin(fileSystem, { cwd: root })
  await mountAgentLoopTestDependencies(ctx, {
    workingDirectory: true,
    systemPrompt: { includeRuntimeContext: false },
  })
  await ctx.plugin(CommandRuntime)
  const fiber = ctx.plugin(SddCommand)
  await fiber
  const harness = await mountAgentLoopTestHarness(ctx)
  sequence += 1
  const agent = await harness.create(brandString<SessionId>(`sdd-command-${sequence}`), {}, { cwd: root })
  return {
    ctx,
    root,
    agent,
    fiber,
    run: async (line, signal = new AbortController().signal) => {
      const execution = await ctx.commands.execute(agent, line, [], signal)
      if (execution === undefined) throw new Error(`command was not admitted: ${line}`)
      return execution.result
    },
  }
}

async function writeFeature(
  root: string,
  name: string,
  brief: string | undefined,
  files: readonly string[] = [],
): Promise<void> {
  const directory = join(root, 'mai-specs', name)
  await mkdir(directory, { recursive: true })
  if (brief !== undefined) await writeFile(join(directory, 'BRIEF.md'), brief)
  for (const file of files) {
    const target = join(directory, file)
    await mkdir(join(target, '..'), { recursive: true })
    await writeFile(target, `${file}\n`)
  }
}

const BRIEF = (phase: string, profile = 'standard', title = 'SDD 斜杠命令'): string => [
  `# 999: ${title}`,
  '',
  '| 项 | 值 |',
  '|---|---|',
  `| Phase | ${phase} |`,
  `| Profile | ${profile} |`,
].join('\n')

describe('/sdd host command', () => {
  it('lists features, phases, and present artifacts', async () => {
    const f = await fixture()
    await writeFeature(f.root, '999-sdd-command', BRIEF('draft'), ['spec/PRD.md'])
    await writeFeature(f.root, '998-other', BRIEF('design', 'simple', 'Other feature'))
    await writeFeature(f.root, '997-no-brief', undefined, ['spec/PRD.md'])
    await mkdir(join(f.root, 'mai-specs', '_templates'), { recursive: true })
    const result = await f.run('/sdd')
    expect(result).toMatchObject({ kind: 'success' })
    expect(result.kind === 'success' ? result.text : '').toBe([
      'SDD features in mai-specs',
      '',
      '998  Other feature — design · —',
      '999  SDD 斜杠命令 — draft · PRD',
    ].join('\n'))
  })

  it('shows artifacts and the current spec document', async () => {
    const f = await fixture()
    await writeFeature(f.root, '999-sdd-command', BRIEF('design'), ['spec/PRD.md', 'design/TECH_DESIGN.md'])
    const result = await f.run('/sdd 999')
    expect(result).toMatchObject({ kind: 'success' })
    const text = result.kind === 'success' ? result.text : ''
    expect(text).toContain('Feature 999 · SDD 斜杠命令')
    expect(text).toContain('Phase: design')
    expect(text).toContain('Profile: standard')
    expect(text).toContain('Directory: mai-specs/999-sdd-command')
    expect(text).toContain('PRD  spec/PRD.md  present')
    expect(text).toContain('Technical design  design/TECH_DESIGN.md  present')
    expect(text).toContain('Spec document: mai-specs/999-sdd-command/design/TECH_DESIGN.md')
  })

  it('keeps the command order and no model messages', async () => {
    const f = await fixture()
    await writeFeature(f.root, '999-sdd-command', BRIEF('draft'))
    await f.run('/sdd 999')
    expect(f.agent.session.snapshotEvents().map(event => event.type)).toEqual(['command/run', 'command/done'])
    expect(f.agent.session.deriveMessages()).toEqual([])
  })

  it('normalizes a short number and falls back to PRD then BRIEF', async () => {
    const f = await fixture()
    await writeFeature(f.root, '001-prd-only', BRIEF('draft'), ['spec/PRD.md'])
    const prd = await f.run('/sdd 1')
    expect(prd.kind === 'success' ? prd.text : '').toContain('Spec document: mai-specs/001-prd-only/spec/PRD.md')
    await writeFeature(f.root, '002-brief-only', BRIEF('draft'))
    const brief = await f.run('/sdd 002')
    expect(brief.kind === 'success' ? brief.text : '').toContain('Spec document: mai-specs/002-brief-only/BRIEF.md')
  })

  it('reports the empty list, the missing specs root, and a non-directory specs root', async () => {
    const f = await fixture()
    await mkdir(join(f.root, 'mai-specs'))
    expect(await f.run('/sdd')).toEqual({ kind: 'success', text: 'No features found in mai-specs.' })
    await rm(join(f.root, 'mai-specs'), { recursive: true, force: true })
    expect(await f.run('/sdd')).toEqual({
      kind: 'success', text: 'No mai-specs directory under the current workspace.',
    })
    await writeFile(join(f.root, 'mai-specs'), 'not a directory')
    expect(await f.run('/sdd')).toEqual({
      kind: 'success', text: 'No mai-specs directory under the current workspace.',
    })
    expect(await f.run('/sdd 999')).toEqual({
      kind: 'error', text: 'No mai-specs directory under the current workspace.',
    })
    expect(await f.run('/sdd abc')).toEqual({
      kind: 'error', text: 'Expected a 1–3 digit feature number, e.g. /sdd 999.',
    })
  })

  it('rejects malformed numbers before reading features', async () => {
    const f = await fixture()
    await mkdir(join(f.root, 'mai-specs'))
    await writeFile(join(f.root, 'mai-specs', 'FEATURE_LAYOUT.json'), '{')
    expect(await f.run('/sdd abc')).toEqual({
      kind: 'error', text: 'Expected a 1–3 digit feature number, e.g. /sdd 999.',
    })
    expect(await f.run('/sdd 1234')).toEqual({
      kind: 'error', text: 'Expected a 1–3 digit feature number, e.g. /sdd 999.',
    })
  })

  it('reports unknown and ambiguous numbers', async () => {
    const f = await fixture()
    await writeFeature(f.root, '999-sdd-command', BRIEF('draft'))
    await writeFeature(f.root, '997-no-brief', undefined)
    expect(await f.run('/sdd 123')).toEqual({
      kind: 'error', text: 'No feature 123 in mai-specs. Available: 999.',
    })
    await writeFeature(f.root, '999-another', BRIEF('draft'))
    expect(await f.run('/sdd 999')).toEqual({
      kind: 'error', text: 'Feature 999 matches multiple directories: 999-another, 999-sdd-command.',
    })
  })

  it('reports a feature directory without a readable BRIEF', async () => {
    const f = await fixture()
    await writeFeature(f.root, '999-missing', undefined)
    expect(await f.run('/sdd 999')).toEqual({
      kind: 'error', text: 'Feature 999 has no readable BRIEF.md.',
    })
  })

  it('skips a symlinked feature directory and rejects its detail', async () => {
    const f = await fixture()
    const outside = await mkdtemp(join(tmpdir(), 'dsh-command-sdd-outside-'))
    onTestFinished(async () => { await rm(outside, { recursive: true, force: true }) })
    await writeFile(join(outside, 'BRIEF.md'), BRIEF('draft'))
    await mkdir(join(f.root, 'mai-specs'))
    await symlink(outside, join(f.root, 'mai-specs', '999-linked'))
    expect(await f.run('/sdd')).toEqual({ kind: 'success', text: 'No features found in mai-specs.' })
    expect(await f.run('/sdd 999')).toEqual({
      kind: 'error', text: 'Feature 999 has no readable BRIEF.md.',
    })
  })

  it('skips a symlinked BRIEF file', async () => {
    const f = await fixture()
    const outside = await mkdtemp(join(tmpdir(), 'dsh-command-sdd-brief-'))
    onTestFinished(async () => { await rm(outside, { recursive: true, force: true }) })
    await writeFile(join(outside, 'BRIEF.md'), BRIEF('draft'))
    await mkdir(join(f.root, 'mai-specs', '999-linked-brief'), { recursive: true })
    await symlink(join(outside, 'BRIEF.md'), join(f.root, 'mai-specs', '999-linked-brief', 'BRIEF.md'))
    expect(await f.run('/sdd')).toEqual({ kind: 'success', text: 'No features found in mai-specs.' })
    expect(await f.run('/sdd 999')).toEqual({
      kind: 'error', text: 'Feature 999 has no readable BRIEF.md.',
    })
  })

  it('does not treat an artifact reached through an intermediate symlink as present', async () => {
    const f = await fixture()
    await writeFeature(f.root, '999-sdd-command', BRIEF('draft'))
    const outside = await mkdtemp(join(tmpdir(), 'dsh-command-sdd-artifact-'))
    onTestFinished(async () => { await rm(outside, { recursive: true, force: true }) })
    await writeFile(join(outside, 'PRD.md'), 'outside\n')
    await symlink(outside, join(f.root, 'mai-specs', '999-sdd-command', 'spec'))
    const result = await f.run('/sdd 999')
    const text = result.kind === 'success' ? result.text : ''
    expect(text).toContain('PRD  spec/PRD.md  missing')
    expect(text).toContain('Spec document: mai-specs/999-sdd-command/BRIEF.md')
    expect(text).not.toContain('spec/PRD.md  present')
  })

  it('treats oversized or invalid UTF-8 BRIEF content as unreadable', async () => {
    const f = await fixture()
    await writeFeature(f.root, '999-big', BRIEF('draft'))
    await writeFile(join(f.root, 'mai-specs', '999-big', 'BRIEF.md'), 'a'.repeat(1024 * 1024 + 1))
    expect(await f.run('/sdd 999')).toEqual({
      kind: 'error', text: 'Feature 999 has no readable BRIEF.md.',
    })
    const list = await f.run('/sdd')
    expect(list.kind === 'success' ? list.text : '').toBe([
      'SDD features in mai-specs',
      '',
      '999  999-big — — · —',
    ].join('\n'))
    await writeFile(join(f.root, 'mai-specs', '999-big', 'BRIEF.md'), Buffer.from([0xff, 0xfe]))
    expect(await f.run('/sdd 999')).toEqual({
      kind: 'error', text: 'Feature 999 has no readable BRIEF.md.',
    })
  })

  it('reads a BRIEF of exactly the byte cap and rejects a cut multibyte character', async () => {
    const f = await fixture()
    const header = '# 998: Big\n\n| 项 | 值 |\n|---|---|\n| Phase | draft |\n'
    const exact = header + 'x'.repeat(1024 * 1024 - Buffer.byteLength(header))
    await writeFeature(f.root, '998-exact', exact)
    const exactResult = await f.run('/sdd 998')
    expect(exactResult.kind === 'success' ? exactResult.text : '').toContain('Feature 998 · Big')

    await writeFeature(f.root, '997-cut', undefined)
    const bytes = Buffer.alloc(1024 * 1024 + 2, 0x61)
    bytes[1024 * 1024 - 1] = 0xE2
    bytes[1024 * 1024] = 0x82
    bytes[1024 * 1024 + 1] = 0xAC
    await writeFile(join(f.root, 'mai-specs', '997-cut', 'BRIEF.md'), bytes)
    expect(await f.run('/sdd 997')).toEqual({
      kind: 'error', text: 'Feature 997 has no readable BRIEF.md.',
    })
  })

  it('treats a permission failure as an unreadable BRIEF', async () => {
    const f = await fixture()
    await writeFeature(f.root, '999-locked', BRIEF('draft'))
    const brief = join(f.root, 'mai-specs', '999-locked', 'BRIEF.md')
    await chmod(brief, 0o000)
    onTestFinished(async () => { await chmod(brief, 0o644) })
    expect(await f.run('/sdd 999')).toEqual({
      kind: 'error', text: 'Feature 999 has no readable BRIEF.md.',
    })
  })

  it('uses a project layout, including a relocated PRD path', async () => {
    const f = await fixture()
    await writeFeature(f.root, '999-sdd-command', BRIEF('draft'), ['spec/REQUIREMENTS.md'])
    await writeFile(join(f.root, 'mai-specs', 'FEATURE_LAYOUT.json'), JSON.stringify({
      version: 1,
      initialFiles: ['BRIEF.md'],
      artifacts: [{ id: 'prd', path: 'spec/REQUIREMENTS.md', skill: 'my-create-prd' }],
    }))
    const result = await f.run('/sdd 999')
    const text = result.kind === 'success' ? result.text : ''
    expect(text).toContain('PRD  spec/REQUIREMENTS.md  present')
    expect(text).toContain('Spec document: mai-specs/999-sdd-command/spec/REQUIREMENTS.md')
    expect(text).not.toContain('design/TECH_DESIGN.md')
  })

  it('uses a relocated design path for the spec document', async () => {
    const f = await fixture()
    await writeFeature(f.root, '999-sdd-command', BRIEF('design'), ['design/ARCH.md'])
    await writeFile(join(f.root, 'mai-specs', 'FEATURE_LAYOUT.json'), JSON.stringify({
      version: 1,
      initialFiles: ['BRIEF.md'],
      artifacts: [{ id: 'design', path: 'design/ARCH.md', skill: 'my-create-design' }],
    }))
    const result = await f.run('/sdd 999')
    expect(result.kind === 'success' ? result.text : '')
      .toContain('Spec document: mai-specs/999-sdd-command/design/ARCH.md')
  })

  it('falls back to BRIEF.md when the layout does not register it', async () => {
    const f = await fixture()
    await writeFeature(f.root, '999-sdd-command', BRIEF('draft'), ['context/_INDEX.md'])
    await writeFile(join(f.root, 'mai-specs', 'FEATURE_LAYOUT.json'), JSON.stringify({
      version: 1,
      initialFiles: ['context/_INDEX.md'],
      artifacts: [],
    }))
    const result = await f.run('/sdd 999')
    expect(result.kind === 'success' ? result.text : '')
      .toContain('Spec document: mai-specs/999-sdd-command/BRIEF.md')
  })

  it('renders a missing Phase as an em dash in both reports', async () => {
    const f = await fixture()
    await writeFeature(f.root, '999-no-phase', '# 999: No phase\n')
    const list = await f.run('/sdd')
    expect(list.kind === 'success' ? list.text : '').toContain('999  No phase — — · —')
    const detail = await f.run('/sdd 999')
    expect(detail.kind === 'success' ? detail.text : '').toContain('Phase: —')
  })

  it('reports invalid, symlinked, oversized, or unsafe project layouts', async () => {
    const f = await fixture()
    await writeFeature(f.root, '999-sdd-command', BRIEF('draft'))
    const layout = join(f.root, 'mai-specs', 'FEATURE_LAYOUT.json')

    await writeFile(layout, '{')
    expect(await f.run('/sdd 999')).toEqual({
      kind: 'error', text: 'Invalid mai-specs/FEATURE_LAYOUT.json: must be valid JSON.',
    })

    await writeFile(layout, JSON.stringify({
      version: 1, initialFiles: ['BRIEF.md'], artifacts: [{ id: 'prd', path: '../outside.md', skill: 'x' }],
    }))
    expect(await f.run('/sdd 999')).toEqual({
      kind: 'error', text: 'Invalid mai-specs/FEATURE_LAYOUT.json: artifacts contains an invalid entry.',
    })

    await rm(layout, { force: true })
    await mkdir(layout)
    expect(await f.run('/sdd 999')).toEqual({
      kind: 'error', text: 'Invalid mai-specs/FEATURE_LAYOUT.json: must be a regular file.',
    })

    await rm(layout, { recursive: true, force: true })
    const outside = await mkdtemp(join(tmpdir(), 'dsh-command-sdd-layout-'))
    onTestFinished(async () => { await rm(outside, { recursive: true, force: true }) })
    await writeFile(join(outside, 'FEATURE_LAYOUT.json'), '{}')
    await symlink(join(outside, 'FEATURE_LAYOUT.json'), layout)
    expect(await f.run('/sdd 999')).toEqual({
      kind: 'error', text: 'Invalid mai-specs/FEATURE_LAYOUT.json: must be a regular file.',
    })

    await rm(layout, { force: true })
    await writeFile(layout, 'a'.repeat(1024 * 1024 + 1))
    expect(await f.run('/sdd 999')).toEqual({
      kind: 'error', text: 'Invalid mai-specs/FEATURE_LAYOUT.json: is unreadable or exceeds 1 MiB.',
    })
  })

  it('truncates the list but still finds a feature beyond the cap', async () => {
    const f = await fixture()
    for (let index = 0; index <= 200; index += 1) {
      await writeFeature(f.root, `${String(index).padStart(3, '0')}-feature`, BRIEF('draft'))
    }
    const list = await f.run('/sdd')
    const text = list.kind === 'success' ? list.text : ''
    expect(text).toContain('Showing first 200 of 201 features.')
    expect(text).not.toContain('200  ')
    const detail = await f.run('/sdd 200')
    expect(detail.kind === 'success' ? detail.text : '').toContain('Feature 200 ·')
  })

  it('reports an I/O failure with its message and removes the command on disposal', async () => {
    const f = await fixture(StringThrowingFileSystem)
    await writeFeature(f.root, '999-sdd-command', BRIEF('draft'))
    expect(await f.run('/sdd')).toEqual({
      kind: 'error', text: 'Could not read mai-specs: directory listing failed.',
    })
    await f.fiber.dispose()
    expect(f.ctx.commands.find(f.agent, 'sdd')).toBeUndefined()
  })

  it('reports an Error I/O failure with its message', async () => {
    const f = await fixture(ErrorThrowingFileSystem)
    await writeFeature(f.root, '999-sdd-command', BRIEF('draft'))
    expect(await f.run('/sdd')).toEqual({
      kind: 'error', text: 'Could not read mai-specs: directory listing failed.',
    })
  })

  it('propagates cancellation from a metadata read', async () => {
    const controller = new AbortController()
    class AbortingFileSystem extends LocalFileSystem {
      override async readBytes(): Promise<Uint8Array> {
        controller.abort(new Error('read aborted'))
        throw new Error('read aborted')
      }
    }
    const f = await fixture(AbortingFileSystem)
    await writeFeature(f.root, '999-sdd-command', BRIEF('draft'))
    await expect(f.run('/sdd 999', controller.signal)).rejects.toThrow('read aborted')
  })
})
