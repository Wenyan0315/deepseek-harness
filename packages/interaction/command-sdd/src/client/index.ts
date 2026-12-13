/**
 * `/sdd` browser half: after this browser runs a successful `/sdd <number>`,
 * open the spec document named by the command result in the right Sidebar.
 *
 * @module @deepseek-ai/dsh-command-sdd/client
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-session-controller/client'
import { sessionDirectory } from '@deepseek-ai/dsh-api-session-controller/client/directories'
import type {} from '@deepseek-ai/dsh-client-ui-commands/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { fileAddressFor } from '@deepseek-ai/dsh-util-workspace-path'
import { parseSpecDocumentPath } from '../protocol.ts'

/** Browser services the listener reads. */
export const inject = ['sessions', 'sidebarRight']

/**
 * Open the spec document a successful `/sdd <number>` named.
 * @param ctx - browser context carrying Sessions and the right Sidebar.
 */
export function apply(ctx: ClientContext): void {
  ctx.on('command/executed', (sessionId, name, result) => {
    if (name !== 'sdd' || result.kind !== 'success') return
    const path = parseSpecDocumentPath(result.text)
    if (path === undefined) return
    ctx.sidebarRight.openResourceIn(
      sessionId,
      fileAddressFor(sessionId, sessionDirectory(ctx.sessions, sessionId), path),
    )
  })
}
