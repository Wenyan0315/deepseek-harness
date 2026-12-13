/**
 * Pure SDD feature discovery and report formatting: directory names, BRIEF
 * metadata, the project or packaged artifact layout, and the command text.
 * No IO and no Cordis dependency, so both compiler faces share one contract.
 *
 * @module @deepseek-ai/dsh-command-sdd/sdd
 */
import { HarnessError } from '@deepseek-ai/dsh-error'
import { SPECS_DIRECTORY, formatSpecDocumentLine, isSafeRelativePath } from './protocol.ts'

/** Maximum number of features rendered by the list report. */
export const MAX_FEATURES = 200

/** Maximum bytes read from one metadata file (BRIEF.md or FEATURE_LAYOUT.json). */
export const MAX_METADATA_BYTES = 1024 * 1024

/** Maximum feature numbers named by one unknown-number error. */
export const MAX_AVAILABLE_NUMBERS = 10

const MAX_SLUG_LENGTH = 64
const MAX_TITLE_LENGTH = 120
const FEATURE_DIRECTORY = /^(\d{3})-([a-z0-9](?:[a-z0-9-]*[a-z0-9])?)$/u
const ARTIFACT_ID = /^[a-z][a-z0-9-]*$/u
const FEATURE_NUMBER = /^(\d{1,3})$/u

const ARTIFACT_LABELS: ReadonlyMap<string, string> = new Map([
  ['prd', 'PRD'],
  ['design', 'Technical design'],
  ['test-plan', 'Test plan'],
  ['design-review', 'Design review'],
  ['code-review', 'Code review'],
])

const INITIAL_LABELS: ReadonlyMap<string, string> = new Map([
  ['BRIEF.md', 'Brief'],
  ['context/_INDEX.md', 'Context index'],
])

/** One layout entry resolved to display metadata. */
export interface SddEntry {
  /** Stable entry identity; artifact id for artifacts, the path for initial files. */
  readonly id: string
  /** English display label. */
  readonly label: string
  /** `/`-separated path relative to the feature directory. */
  readonly path: string
}

/** Validated feature layout. */
export interface SddLayout {
  /** Initial files every Feature has. */
  readonly initialFiles: readonly SddEntry[]
  /** Later artifacts registered by the project or packaged default. */
  readonly artifacts: readonly SddEntry[]
}

/** One feature directory's display data. */
export interface SddFeature {
  /** Three-digit number. */
  readonly number: string
  /** Directory name, such as `999-sdd-command`. */
  readonly directory: string
  /** BRIEF title, or the directory name when no heading exists. */
  readonly title: string
  /** BRIEF `Phase` value. */
  readonly phase: string | undefined
  /** BRIEF `Profile` value. */
  readonly profile: string | undefined
  /** Layout paths that exist as regular files. */
  readonly present: readonly string[]
  /** Labels of present later artifacts, in layout order. */
  readonly presentArtifacts: readonly string[]
}

/** Result of scanning `mai-specs` for the list report. */
export interface SddScan {
  /** Features rendered in the list. */
  readonly features: readonly SddFeature[]
  /** Number of feature directories with a regular `BRIEF.md`. */
  readonly total: number
}

/** One artifact row in a feature report. */
export interface SddArtifactRow extends SddEntry {
  /** Whether the path exists as a regular file. */
  readonly present: boolean
}

/** A feature directory found by listing `mai-specs`. */
export interface SddFeatureDirectory {
  /** Directory name. */
  readonly name: string
  /** Three-digit number. */
  readonly number: string
}

/** The packaged default layout, mirroring `my-create-feature/template/FEATURE_LAYOUT.json`. */
export const DEFAULT_LAYOUT: SddLayout = parseLayout(JSON.stringify({
  version: 1,
  initialFiles: ['BRIEF.md', 'context/_INDEX.md'],
  artifacts: [
    { id: 'prd', path: 'spec/PRD.md', skill: 'my-create-prd' },
    { id: 'design', path: 'design/TECH_DESIGN.md', skill: 'my-create-design' },
    { id: 'test-plan', path: 'test/TEST_PLAN.md', skill: 'my-create-test-plan' },
    { id: 'design-review', path: 'review/design_review.md', skill: 'my-review-design' },
    { id: 'code-review', path: 'review/code_review.md', skill: 'my-review-code' },
  ],
}))

/** Layout validation failure; the command reports it as an invalid project layout. */
export class SddLayoutError extends HarnessError {
  /**
   * @param reason - one actionable phrase naming the failed rule.
   */
  constructor(reason: string) {
    super(reason, 'SDD_LAYOUT_INVALID')
  }
}

/**
 * Parse one `NNN-slug` feature directory name.
 * @param name - directory basename.
 * @returns the number and slug, or undefined when the name is not a feature directory.
 */
export function parseFeatureDirectory(name: string): { number: string; slug: string } | undefined {
  const match = FEATURE_DIRECTORY.exec(name)
  if (match === null) return undefined
  const number = match[1]
  const slug = match[2]
  if (number === undefined || slug === undefined || slug.length > MAX_SLUG_LENGTH) return undefined
  return { number, slug }
}

/**
 * Parse one to three digits into the canonical three-digit feature number.
 * @param input - trimmed command argument.
 * @returns the zero-padded number, or undefined for any other input.
 */
export function parseFeatureNumber(input: string): string | undefined {
  const match = FEATURE_NUMBER.exec(input)
  return match?.[1]?.padStart(3, '0')
}

/**
 * Parse the title, Phase, and Profile a BRIEF records.
 * @param source - BRIEF text.
 * @returns the parsed fields; absent fields are undefined.
 */
export function parseBrief(source: string): {
  title: string | undefined
  phase: string | undefined
  profile: string | undefined
} {
  const lines = metadataLines(source)
  const heading = lines.find(line => /^#\s+\S/u.test(line))
  const rows = metadataFields(lines) ?? lines
  return {
    title: heading === undefined ? undefined : normalizeTitle(heading.replace(/^#\s+/u, '')),
    phase: field(rows, 'Phase'),
    profile: field(rows, 'Profile'),
  }
}

/**
 * Validate a feature layout document.
 * @param source - FEATURE_LAYOUT.json text.
 * @returns the validated layout.
 * @throws {SddLayoutError} when the document is not a valid version-1 layout.
 */
export function parseLayout(source: string): SddLayout {
  let raw: unknown
  try {
    raw = JSON.parse(source)
  } catch {
    throw new SddLayoutError('must be valid JSON')
  }
  if (!isRecord(raw) || raw.version !== 1) throw new SddLayoutError('version must be 1')
  const initialFiles = initialEntries(raw.initialFiles)
  const artifacts = artifactEntries(raw.artifacts)
  const paths = [...initialFiles.map(entry => entry.path), ...artifacts.map(entry => entry.path)]
  if (new Set(paths).size !== paths.length) throw new SddLayoutError('duplicate artifact path')
  const basenames = paths.map(path => basename(path).toLowerCase())
  if (new Set(basenames).size !== basenames.length) throw new SddLayoutError('ambiguous artifact basename')
  return { initialFiles, artifacts }
}

/**
 * Render one row per layout entry in layout order.
 * @param layout - validated layout.
 * @param present - layout paths that exist.
 * @returns rows in initial-file then artifact order.
 */
export function layoutRows(layout: SddLayout, present: ReadonlySet<string>): SddArtifactRow[] {
  return [...layout.initialFiles, ...layout.artifacts]
    .map(entry => ({ ...entry, present: present.has(entry.path) }))
}

/**
 * Choose the current spec document: Technical design, then PRD, then the brief.
 * Paths come from the active layout, so a project that relocates an artifact
 * still opens the correct file.
 * @param layout - validated layout.
 * @param present - layout paths that exist.
 * @param featureDirectory - feature directory name.
 * @returns the workspace-relative document path, or undefined when none exists.
 */
export function pickSpecDocument(
  layout: SddLayout,
  present: ReadonlySet<string>,
  featureDirectory: string,
): string | undefined {
  const candidates = [
    layout.artifacts.find(entry => entry.id === 'design')?.path,
    layout.artifacts.find(entry => entry.id === 'prd')?.path,
    'BRIEF.md',
  ]
  const chosen = candidates.find(path => path !== undefined && present.has(path))
  return chosen === undefined ? undefined : `${SPECS_DIRECTORY}/${featureDirectory}/${chosen}`
}

/**
 * Format the `/sdd` list report.
 * @param scan - scanned features and total.
 * @returns the report text.
 */
export function formatFeatureList(scan: SddScan): string {
  if (scan.features.length === 0) return 'No features found in mai-specs.'
  const lines = ['SDD features in mai-specs', '']
  for (const feature of scan.features) {
    const artifacts = feature.presentArtifacts.length === 0 ? '—' : feature.presentArtifacts.join(', ')
    lines.push(`${feature.number}  ${truncateTitle(feature.title)} — ${feature.phase ?? '—'} · ${artifacts}`)
  }
  if (scan.total > scan.features.length) {
    lines.push('', `Showing first ${scan.features.length} of ${scan.total} features.`)
  }
  return lines.join('\n')
}

/**
 * Format the `/sdd <number>` feature report.
 * @param feature - selected feature.
 * @param rows - artifact rows in layout order.
 * @param documentPath - workspace-relative spec document path.
 * @returns the report text.
 */
export function formatFeatureDetail(
  feature: SddFeature,
  rows: readonly SddArtifactRow[],
  documentPath: string | undefined,
): string {
  const lines = [
    `Feature ${feature.number} · ${feature.title}`,
    `Phase: ${feature.phase ?? '—'}`,
    `Profile: ${feature.profile ?? '—'}`,
    `Directory: ${SPECS_DIRECTORY}/${feature.directory}`,
    '',
    'Artifacts',
  ]
  for (const row of rows) lines.push(`  ${row.label}  ${row.path}  ${row.present ? 'present' : 'missing'}`)
  if (documentPath !== undefined) lines.push('', formatSpecDocumentLine(documentPath))
  return lines.join('\n')
}

/**
 * Explain an unknown feature number.
 * @param number - requested three-digit number.
 * @param directories - every feature directory found.
 * @returns the error text.
 */
export function missingFeature(number: string, directories: readonly SddFeatureDirectory[]): string {
  const available = [...new Set(directories.map(directory => directory.number))].sort()
  if (available.length === 0) return `No feature ${number} in mai-specs.`
  const shown = available.slice(0, MAX_AVAILABLE_NUMBERS).join(', ')
  const tail = available.length > MAX_AVAILABLE_NUMBERS ? ', …' : ''
  return `No feature ${number} in mai-specs. Available: ${shown}${tail}.`
}

/**
 * Explain an ambiguous feature number.
 * @param number - requested three-digit number.
 * @param directories - matching directories.
 * @returns the error text.
 */
export function ambiguousFeature(number: string, directories: readonly SddFeatureDirectory[]): string {
  return `Feature ${number} matches multiple directories: ${directories.map(directory => directory.name).join(', ')}.`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function initialEntries(value: unknown): SddEntry[] {
  if (!Array.isArray(value) || value.length === 0) throw new SddLayoutError('initialFiles must be a non-empty array')
  return value.map((item) => {
    if (typeof item !== 'string' || !isSafeRelativePath(item)) {
      throw new SddLayoutError('initialFiles contains an unsafe path')
    }
    return { id: item, label: labelOf(INITIAL_LABELS, item), path: item }
  })
}

function artifactEntries(value: unknown): SddEntry[] {
  if (!Array.isArray(value)) throw new SddLayoutError('artifacts must be an array')
  const ids = new Set<string>()
  return value.map((item) => {
    if (!isRecord(item)
      || typeof item.id !== 'string' || !ARTIFACT_ID.test(item.id)
      || typeof item.skill !== 'string' || item.skill.trim() === ''
      || typeof item.path !== 'string' || !isSafeRelativePath(item.path)) {
      throw new SddLayoutError('artifacts contains an invalid entry')
    }
    if (ids.has(item.id)) throw new SddLayoutError('duplicate artifact id')
    ids.add(item.id)
    return { id: item.id, label: labelOf(ARTIFACT_LABELS, item.id), path: item.path }
  })
}

function metadataLines(source: string): string[] {
  const withoutComments = source.replace(/<!--[\s\S]*?-->/gu, '')
  const lines: string[] = []
  let fence: string | undefined
  for (const line of withoutComments.split(/\r?\n/u)) {
    if (fence !== undefined) {
      const closing = /^ {0,3}(`+|~+)[ \t]*$/u.exec(line)
      const marker = closing?.[1]
      if (marker !== undefined && marker[0] === fence[0] && marker.length >= fence.length) fence = undefined
      continue
    }
    if (/^(?: {4}|\t)/u.test(line)) continue
    const opening = /^ {0,3}(`{3,}|~{3,})/u.exec(line)
    if (opening !== null) {
      fence = opening[1]
      continue
    }
    lines.push(line)
  }
  return lines
}

function field(lines: readonly string[], name: string): string | undefined {
  const pattern = new RegExp(`^\\|\\s*${name}\\s*\\|\\s*([^|]*?)\\s*\\|\\s*$`, 'u')
  for (const line of lines) {
    const match = pattern.exec(line)
    const value = match?.[1]
    if (value !== undefined && value !== '') return value
  }
  return undefined
}

function metadataFields(lines: readonly string[]): string[] | undefined {
  for (const [index, line] of lines.entries()) {
    if (!/^\s*\|\s*(?:项|Item|Field|Key)\s*\|\s*(?:值|Value)\s*\|\s*$/iu.test(line)) continue
    const separator = lines[index + 1]
    if (separator === undefined || !/^\s*\|(?:\s*:?-+:?\s*\|){2}\s*$/u.test(separator)) continue
    const rows: string[] = []
    for (const row of lines.slice(index + 2)) {
      if (!/^\s*\|/u.test(row)) break
      rows.push(row)
    }
    return rows
  }
  return undefined
}

function labelOf(table: ReadonlyMap<string, string>, key: string): string {
  return table.get(key) ?? key
}

function normalizeTitle(value: string): string | undefined {
  const withoutNumber = value.replace(/^\d{3}\s*[:：]\s*/u, '')
  const normalized = withoutNumber.replace(/\s+/gu, ' ').trim()
  return normalized === '' ? undefined : normalized
}

function truncateTitle(title: string): string {
  const codePoints = Array.from(title)
  return codePoints.length <= MAX_TITLE_LENGTH
    ? title
    : `${codePoints.slice(0, MAX_TITLE_LENGTH).join('')}…`
}

function basename(path: string): string {
  const separator = path.lastIndexOf('/')
  return separator === -1 ? path : path.slice(separator + 1)
}
