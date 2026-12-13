import { describe, expect, it } from 'vitest'
import {
  SPEC_DOCUMENT_PREFIX,
  formatSpecDocumentLine,
  isSafeRelativePath,
  parseSpecDocumentPath,
} from '../src/protocol.ts'

describe('sdd command protocol', () => {
  it('accepts only safe workspace-relative paths', () => {
    expect(isSafeRelativePath('mai-specs/999-sdd-command/spec/PRD.md')).toBe(true)
    expect(isSafeRelativePath('BRIEF.md')).toBe(true)
    for (const unsafe of [
      '',
      '/absolute/path',
      'a\\b.md',
      'C:/windows/path',
      'a//b.md',
      'a/./b.md',
      'a/../b.md',
      'a/',
      './a.md',
      'a/\u0000b.md',
      'a/\nb.md',
    ]) {
      expect(isSafeRelativePath(unsafe)).toBe(false)
    }
  })

  it('formats the spec document line with one stable prefix', () => {
    expect(formatSpecDocumentLine('mai-specs/999-sdd-command/design/TECH_DESIGN.md'))
      .toBe(`${SPEC_DOCUMENT_PREFIX}mai-specs/999-sdd-command/design/TECH_DESIGN.md`)
  })

  it('parses a safe spec document line from a command result', () => {
    const text = [
      'Feature 999 · SDD',
      'Phase: design',
      '',
      formatSpecDocumentLine('mai-specs/999-sdd-command/design/TECH_DESIGN.md'),
    ].join('\n')
    expect(parseSpecDocumentPath(text)).toBe('mai-specs/999-sdd-command/design/TECH_DESIGN.md')
    expect(parseSpecDocumentPath(`${SPEC_DOCUMENT_PREFIX}  mai-specs/999-a/design/TECH_DESIGN.md  `))
      .toBe('mai-specs/999-a/design/TECH_DESIGN.md')
  })

  it('rejects absent, incomplete, or unsafe spec document lines', () => {
    expect(parseSpecDocumentPath(undefined)).toBeUndefined()
    expect(parseSpecDocumentPath('no spec line here')).toBeUndefined()
    expect(parseSpecDocumentPath(SPEC_DOCUMENT_PREFIX)).toBeUndefined()
    expect(parseSpecDocumentPath(`${SPEC_DOCUMENT_PREFIX}mai-specs`)).toBeUndefined()
    expect(parseSpecDocumentPath(`${SPEC_DOCUMENT_PREFIX}other/PRD.md`)).toBeUndefined()
    expect(parseSpecDocumentPath(`${SPEC_DOCUMENT_PREFIX}/mai-specs/PRD.md`)).toBeUndefined()
    expect(parseSpecDocumentPath(`${SPEC_DOCUMENT_PREFIX}mai-specs/../etc/passwd`)).toBeUndefined()
    expect(parseSpecDocumentPath(`${SPEC_DOCUMENT_PREFIX}mai-specs/a\\b.md`)).toBeUndefined()
    expect(parseSpecDocumentPath([
      'Feature 999 · SDD',
      `${SPEC_DOCUMENT_PREFIX}mai-specs/../etc/passwd`,
      `${SPEC_DOCUMENT_PREFIX}mai-specs/999-a/design/TECH_DESIGN.md`,
    ].join('\n'))).toBeUndefined()
  })
})
