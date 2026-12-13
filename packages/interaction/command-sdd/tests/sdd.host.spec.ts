import { describe, expect, it } from 'vitest'
import {
  DEFAULT_LAYOUT,
  MAX_FEATURES,
  SddLayoutError,
  ambiguousFeature,
  formatFeatureDetail,
  formatFeatureList,
  layoutRows,
  missingFeature,
  parseBrief,
  parseFeatureDirectory,
  parseFeatureNumber,
  parseLayout,
  pickSpecDocument,
  type SddFeature,
} from '../src/sdd.ts'

function layoutJson(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    version: 1,
    initialFiles: ['BRIEF.md', 'context/_INDEX.md'],
    artifacts: [
      { id: 'prd', path: 'spec/PRD.md', skill: 'my-create-prd' },
      { id: 'design', path: 'design/TECH_DESIGN.md', skill: 'my-create-design' },
    ],
    ...overrides,
  })
}

function feature(overrides: Partial<SddFeature> = {}): SddFeature {
  return {
    number: '999',
    directory: '999-sdd-command',
    title: 'SDD command',
    phase: 'draft',
    profile: 'standard',
    present: [],
    presentArtifacts: [],
    ...overrides,
  }
}

describe('feature directory and number parsing', () => {
  it('parses NNN-slug directories and rejects other names', () => {
    expect(parseFeatureDirectory('999-sdd-command')).toEqual({ number: '999', slug: 'sdd-command' })
    expect(parseFeatureDirectory('001-a')).toEqual({ number: '001', slug: 'a' })
    expect(parseFeatureDirectory(`999-${'a'.repeat(64)}`)).toEqual({ number: '999', slug: 'a'.repeat(64) })
    for (const invalid of [
      '999',
      '99-a',
      '9999-a',
      '999-A',
      '999-a-',
      '999--a',
      '999-a_b',
      `999-${'a'.repeat(65)}`,
      '_templates',
    ]) {
      expect(parseFeatureDirectory(invalid)).toBeUndefined()
    }
  })

  it('normalizes one to three digits and rejects everything else', () => {
    expect(parseFeatureNumber('1')).toBe('001')
    expect(parseFeatureNumber('12')).toBe('012')
    expect(parseFeatureNumber('123')).toBe('123')
    expect(parseFeatureNumber('01')).toBe('001')
    for (const invalid of ['', '1234', 'abc', '-1', '1.0', ' 1']) {
      expect(parseFeatureNumber(invalid)).toBeUndefined()
    }
  })
})

describe('BRIEF metadata parsing', () => {
  const brief = [
    '# 999: SDD 斜杠命令',
    '',
    '| 项 | 值 |',
    '|---|---|',
    '| Phase | draft |',
    '| Profile | standard |',
  ].join('\n')

  it('reads the title, Phase, and Profile from the metadata table', () => {
    expect(parseBrief(brief)).toEqual({ title: 'SDD 斜杠命令', phase: 'draft', profile: 'standard' })
    expect(parseBrief('# Hello')).toEqual({ title: 'Hello', phase: undefined, profile: undefined })
    expect(parseBrief('no heading')).toEqual({ title: undefined, phase: undefined, profile: undefined })
    expect(parseBrief('# 999:   ')).toEqual({ title: undefined, phase: undefined, profile: undefined })
  })

  it('ignores commented, fenced, and indented metadata copies', () => {
    const source = [
      '# 999: Title',
      '<!--',
      '| Phase | commented |',
      '-->',
      '<!-- | Profile | inline | -->',
      '```md',
      '| Phase | fenced |',
      '```',
      '~~~',
      '| Profile | fenced |',
      '~~~',
      '    | Phase | indented |',
      '| Phase | draft |',
      '| Profile | standard |',
    ].join('\n')
    expect(parseBrief(source)).toEqual({ title: 'Title', phase: 'draft', profile: 'standard' })
  })

  it('treats an empty field as absent and truncates long titles by code point', () => {
    expect(parseBrief('| Phase |  |')).toEqual({ title: undefined, phase: undefined, profile: undefined })
    const long = parseBrief(`# ${'a'.repeat(130)}`)
    expect(long.title).toBe('a'.repeat(130))
    const emoji = parseBrief(`# ${'😀'.repeat(130)}`)
    expect(emoji.title).toBe('😀'.repeat(130))
  })

  it('reads fields only from the metadata table when a body table precedes it', () => {
    const source = [
      '# 999: Title',
      '| Step | Value |',
      '|---|---|',
      '| Phase | body value |',
      '| 项 | 值 |',
      '|---|---|',
      '| Phase | draft |',
      '| Profile | standard |',
    ].join('\n')
    expect(parseBrief(source)).toEqual({ title: 'Title', phase: 'draft', profile: 'standard' })
    expect(parseBrief('| Phase | legacy |')).toEqual({ title: undefined, phase: 'legacy', profile: undefined })
    expect(parseBrief('| 项 | 值 |')).toEqual({ title: undefined, phase: undefined, profile: undefined })
    expect(parseBrief('| 项 | 值 |\nnot a separator')).toEqual({ title: undefined, phase: undefined, profile: undefined })
    expect(parseBrief('| 项 | 值 |\n|---|---|\n| Phase | draft |'))
      .toEqual({ title: undefined, phase: 'draft', profile: undefined })
  })
})

describe('layout parsing', () => {
  it('exposes the packaged default layout', () => {
    expect(DEFAULT_LAYOUT.initialFiles.map(entry => entry.label)).toEqual(['Brief', 'Context index'])
    expect(DEFAULT_LAYOUT.artifacts.map(entry => entry.label)).toEqual([
      'PRD', 'Technical design', 'Test plan', 'Design review', 'Code review',
    ])
  })

  it('parses a valid layout and derives display labels', () => {
    const layout = parseLayout(layoutJson({
      artifacts: [
        { id: 'prd', path: 'spec/PRD.md', skill: 'my-create-prd' },
        { id: 'custom', path: 'notes/NOTES.md', skill: 'custom' },
      ],
    }))
    expect(layout.artifacts).toEqual([
      { id: 'prd', label: 'PRD', path: 'spec/PRD.md' },
      { id: 'custom', label: 'custom', path: 'notes/NOTES.md' },
    ])
    expect(parseLayout(JSON.stringify({
      version: 1,
      initialFiles: ['other.md'],
      artifacts: [],
    })).initialFiles).toEqual([{ id: 'other.md', label: 'other.md', path: 'other.md' }])
    expect(parseLayout(JSON.stringify({ version: 1, initialFiles: ['BRIEF.md'], artifacts: [] })).artifacts)
      .toEqual([])
    const prototypeNamed = parseLayout(JSON.stringify({
      version: 1,
      initialFiles: ['constructor'],
      artifacts: [{ id: 'constructor', path: 'spec/notes.md', skill: 'x' }],
    }))
    expect(prototypeNamed.initialFiles[0]?.label).toBe('constructor')
    expect(prototypeNamed.artifacts[0]?.label).toBe('constructor')
  })

  it('rejects invalid JSON and invalid document structure', () => {
    for (const source of [
      '{',
      'not json',
      'null',
      '[]',
      JSON.stringify({ version: 2, initialFiles: ['BRIEF.md'], artifacts: [] }),
      JSON.stringify({ version: 1, artifacts: [] }),
      JSON.stringify({ version: 1, initialFiles: [], artifacts: [] }),
      JSON.stringify({ version: 1, initialFiles: 'BRIEF.md', artifacts: [] }),
      JSON.stringify({ version: 1, initialFiles: ['/abs.md'], artifacts: [] }),
      JSON.stringify({ version: 1, initialFiles: ['a\\b.md'], artifacts: [] }),
      JSON.stringify({ version: 1, initialFiles: ['../a.md'], artifacts: [] }),
      JSON.stringify({ version: 1, initialFiles: ['a//b.md'], artifacts: [] }),
      JSON.stringify({ version: 1, initialFiles: ['a/\u0000b.md'], artifacts: [] }),
      JSON.stringify({ version: 1, initialFiles: ['BRIEF.md'] }),
      JSON.stringify({ version: 1, initialFiles: ['BRIEF.md'], artifacts: 'x' }),
    ]) {
      expect(() => parseLayout(source)).toThrow(SddLayoutError)
    }
  })

  it('rejects invalid artifact entries, duplicate ids, paths, and basenames', () => {
    const invalid = [
      [{}],
      [{ id: 'PRD', path: 'spec/PRD.md', skill: 'x' }],
      [{ id: 'prd', path: '/abs.md', skill: 'x' }],
      [{ id: 'prd', path: 'spec/PRD.md', skill: '' }],
      [{ id: 'prd', path: 'spec/PRD.md' }],
      [{ id: 'prd', path: 'spec/PRD.md', skill: 'x' }, { id: 'prd', path: 'spec/OTHER.md', skill: 'x' }],
      [{ id: 'a', path: 'spec/PRD.md', skill: 'x' }, { id: 'b', path: 'spec/PRD.md', skill: 'x' }],
      [{ id: 'a', path: 'spec/PRD.md', skill: 'x' }, { id: 'b', path: 'other/prd.md', skill: 'x' }],
    ]
    for (const artifacts of invalid) {
      expect(() => parseLayout(layoutJson({ artifacts }))).toThrow(SddLayoutError)
    }
  })
})

describe('layout rows and spec document selection', () => {
  it('renders every layout entry with presence', () => {
    const rows = layoutRows(DEFAULT_LAYOUT, new Set(['BRIEF.md', 'design/TECH_DESIGN.md']))
    expect(rows.map(row => [row.label, row.path, row.present])).toEqual([
      ['Brief', 'BRIEF.md', true],
      ['Context index', 'context/_INDEX.md', false],
      ['PRD', 'spec/PRD.md', false],
      ['Technical design', 'design/TECH_DESIGN.md', true],
      ['Test plan', 'test/TEST_PLAN.md', false],
      ['Design review', 'review/design_review.md', false],
      ['Code review', 'review/code_review.md', false],
    ])
  })

  it('prefers design, then PRD, then the brief', () => {
    expect(pickSpecDocument(DEFAULT_LAYOUT, new Set(['BRIEF.md', 'spec/PRD.md', 'design/TECH_DESIGN.md']), '999-a'))
      .toBe('mai-specs/999-a/design/TECH_DESIGN.md')
    expect(pickSpecDocument(DEFAULT_LAYOUT, new Set(['BRIEF.md', 'spec/PRD.md']), '999-a'))
      .toBe('mai-specs/999-a/spec/PRD.md')
    expect(pickSpecDocument(DEFAULT_LAYOUT, new Set(['BRIEF.md']), '999-a'))
      .toBe('mai-specs/999-a/BRIEF.md')
    expect(pickSpecDocument(DEFAULT_LAYOUT, new Set(), '999-a')).toBeUndefined()
  })

  it('follows a project layout that relocates the PRD', () => {
    const layout = parseLayout(layoutJson({
      artifacts: [{ id: 'prd', path: 'spec/REQUIREMENTS.md', skill: 'my-create-prd' }],
    }))
    expect(pickSpecDocument(layout, new Set(['BRIEF.md', 'spec/REQUIREMENTS.md']), '999-a'))
      .toBe('mai-specs/999-a/spec/REQUIREMENTS.md')
  })
})

describe('command report formatting', () => {
  it('formats the empty list', () => {
    expect(formatFeatureList({ features: [], total: 0 })).toBe('No features found in mai-specs.')
  })

  it('formats features with phases and present artifacts', () => {
    const scan = {
      total: 2,
      features: [
        feature({ number: '998', title: 'Other', phase: 'design', presentArtifacts: ['PRD'] }),
        feature({ number: '999', title: 'SDD', phase: undefined, presentArtifacts: [] }),
      ],
    }
    expect(formatFeatureList(scan)).toBe([
      'SDD features in mai-specs',
      '',
      '998  Other — design · PRD',
      '999  SDD — — · —',
    ].join('\n'))
  })

  it('reports truncation at the list cap', () => {
    const scan = { total: MAX_FEATURES + 1, features: [feature()] }
    expect(formatFeatureList(scan)).toBe([
      'SDD features in mai-specs',
      '',
      '999  SDD command — draft · —',
      '',
      'Showing first 1 of 201 features.',
    ].join('\n'))
  })

  it('truncates long titles only in the list report', () => {
    const long = 'a'.repeat(130)
    const scan = { total: 1, features: [feature({ title: long })] }
    expect(formatFeatureList(scan)).toContain(`${'a'.repeat(120)}…`)
    expect(formatFeatureDetail(feature({ title: long }), layoutRows(DEFAULT_LAYOUT, new Set()), 'mai-specs/999-a/BRIEF.md'))
      .toContain(`Feature 999 · ${long}`)
  })

  it('formats a feature detail with the current spec document', () => {
    const rows = layoutRows(DEFAULT_LAYOUT, new Set(['BRIEF.md']))
    expect(formatFeatureDetail(feature(), rows, 'mai-specs/999-sdd-command/BRIEF.md')).toBe([
      'Feature 999 · SDD command',
      'Phase: draft',
      'Profile: standard',
      'Directory: mai-specs/999-sdd-command',
      '',
      'Artifacts',
      '  Brief  BRIEF.md  present',
      '  Context index  context/_INDEX.md  missing',
      '  PRD  spec/PRD.md  missing',
      '  Technical design  design/TECH_DESIGN.md  missing',
      '  Test plan  test/TEST_PLAN.md  missing',
      '  Design review  review/design_review.md  missing',
      '  Code review  review/code_review.md  missing',
      '',
      'Spec document: mai-specs/999-sdd-command/BRIEF.md',
    ].join('\n'))
  })

  it('renders missing metadata and omits an absent document line', () => {
    const text = formatFeatureDetail(
      feature({ phase: undefined, profile: undefined }),
      layoutRows(DEFAULT_LAYOUT, new Set()),
      undefined,
    )
    expect(text).toContain('Phase: —')
    expect(text).toContain('Profile: —')
    expect(text).not.toContain('Spec document:')
  })

  it('explains missing and ambiguous numbers', () => {
    expect(missingFeature('123', [])).toBe('No feature 123 in mai-specs.')
    expect(missingFeature('123', [
      { name: '999-a', number: '999' },
      { name: '999-b', number: '999' },
      { name: '998-c', number: '998' },
    ])).toBe('No feature 123 in mai-specs. Available: 998, 999.')
    const many = Array.from({ length: 11 }, (_, index) => ({
      name: `${String(index).padStart(3, '0')}-x`,
      number: String(index).padStart(3, '0'),
    }))
    expect(missingFeature('123', many)).toBe(
      'No feature 123 in mai-specs. Available: 000, 001, 002, 003, 004, 005, 006, 007, 008, 009, ….',
    )
    expect(ambiguousFeature('999', [
      { name: '999-a', number: '999' },
      { name: '999-b', number: '999' },
    ])).toBe('Feature 999 matches multiple directories: 999-a, 999-b.')
  })
})
