import { describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session'
import { fileAddressFor } from '@deepseek-ai/dsh-util-workspace-path'
import { apply, inject } from '../src/client/index.ts'

const SID = 'sdd-client-session' as SessionId
const CWD = '/work'
const DOCUMENT = 'mai-specs/999-sdd-command/design/TECH_DESIGN.md'

async function bench(): Promise<{
  readonly ctx: Context
  readonly openResourceIn: ReturnType<typeof vi.fn>
  readonly emit: (name: string, kind: 'success' | 'error', text?: string) => void
}> {
  const ctx = new Context()
  const openResourceIn = vi.fn()
  ctx.provide('sidebarRight', { openResourceIn } as never)
  ctx.provide('sessions', {
    binding: () => undefined,
    list: {
      getSnapshot: () => ({
        byId: {},
        projectionsBySession: { [SID]: { values: { workingDirectory: CWD } } },
      }),
    },
  } as never)
  await ctx.plugin({ inject: [...inject], apply })
  return {
    ctx,
    openResourceIn,
    emit: (name, kind, text) => {
      ctx.emit(
        'command/executed',
        SID,
        name,
        kind === 'success' && text !== undefined
          ? { kind: 'success', text }
          : { kind: 'error', text: text ?? 'failed' },
      )
    },
  }
}

describe('/sdd browser listener', () => {
  it('opens the named spec document in the executing Session', async () => {
    const b = await bench()
    b.emit('sdd', 'success', `Feature 999 · SDD\n\nSpec document: ${DOCUMENT}`)
    expect(b.openResourceIn).toHaveBeenCalledTimes(1)
    expect(b.openResourceIn).toHaveBeenCalledWith(SID, fileAddressFor(SID, CWD, DOCUMENT))
    expect(b.openResourceIn).toHaveBeenCalledWith(
      SID,
      'dsh-resource://file/session/sdd-client-session//work/mai-specs/999-sdd-command/design/TECH_DESIGN.md',
    )
  })

  it('ignores other commands, failed results, missing lines, and unsafe paths', async () => {
    const b = await bench()
    b.emit('other', 'success', `Spec document: ${DOCUMENT}`)
    b.emit('sdd', 'error', `Spec document: ${DOCUMENT}`)
    b.emit('sdd', 'success', 'Feature 999 · SDD')
    b.emit('sdd', 'success', 'Spec document: ../outside/TECH_DESIGN.md')
    b.emit('sdd', 'success', 'Spec document: /absolute/TECH_DESIGN.md')
    b.emit('sdd', 'success', 'Spec document: other/PRD.md')
    expect(b.openResourceIn).not.toHaveBeenCalled()
  })

  it('stops opening after disposal', async () => {
    const ctx = new Context()
    const openResourceIn = vi.fn()
    ctx.provide('sidebarRight', { openResourceIn } as never)
    ctx.provide('sessions', {
      binding: () => undefined,
      list: {
        getSnapshot: () => ({
          byId: {},
          projectionsBySession: { [SID]: { values: { workingDirectory: CWD } } },
        }),
      },
    } as never)
    const fiber = ctx.plugin({ inject: [...inject], apply })
    await fiber
    ctx.emit('command/executed', SID, 'sdd', { kind: 'success', text: `Spec document: ${DOCUMENT}` })
    expect(openResourceIn).toHaveBeenCalledTimes(1)
    await fiber.dispose()
    ctx.emit('command/executed', SID, 'sdd', { kind: 'success', text: `Spec document: ${DOCUMENT}` })
    expect(openResourceIn).toHaveBeenCalledTimes(1)
  })
})
