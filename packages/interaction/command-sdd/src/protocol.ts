/**
 * Command-result protocol shared by the Host formatter and the Web client:
 * the current spec-document line and the workspace path rules around it.
 *
 * @module @deepseek-ai/dsh-command-sdd/protocol
 */

/** Prefix of the line naming the current spec document in a feature report. */
export const SPEC_DOCUMENT_PREFIX = 'Spec document: '

/** Workspace-relative directory holding SDD features. */
export const SPECS_DIRECTORY = 'mai-specs'

/**
 * Whether a path is a non-empty `/`-separated relative path with no empty,
 * `.`, or `..` segment, no backslash, and no Windows drive prefix.
 * @param path - candidate path.
 * @returns true when the path stays inside its composed root.
 */
export function isSafeRelativePath(path: string): boolean {
  if (path === '' || path.startsWith('/') || path.includes('\\')) return false
  if (/^[A-Za-z]:/u.test(path)) return false
  if (/[\u0000-\u001f\u007f]/u.test(path)) return false
  return path.split('/').every(segment => segment !== '' && segment !== '.' && segment !== '..')
}

/**
 * Render the line a feature report uses to name its current spec document.
 * @param path - workspace-relative document path.
 * @returns the prefixed line without a trailing newline.
 */
export function formatSpecDocumentLine(path: string): string {
  return `${SPEC_DOCUMENT_PREFIX}${path}`
}

/**
 * Read the current spec document from a command result. The result crosses the
 * command wire, so the path is checked against the workspace `mai-specs/` root
 * before any client opens it.
 * @param text - command result text.
 * @returns the safe workspace-relative path, or undefined when no valid line exists.
 */
export function parseSpecDocumentPath(text: string | undefined): string | undefined {
  if (text === undefined) return undefined
  for (const line of text.split('\n')) {
    if (!line.startsWith(SPEC_DOCUMENT_PREFIX)) continue
    const path = line.slice(SPEC_DOCUMENT_PREFIX.length).trim()
    if (!isSafeRelativePath(path) || !path.startsWith(`${SPECS_DIRECTORY}/`)) return undefined
    return path
  }
  return undefined
}
