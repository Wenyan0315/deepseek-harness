/**
 * `/sdd` Host plugin: list features under `mai-specs`, show one feature's
 * artifact status, and name the current spec document for the Web client.
 *
 * @module @deepseek-ai/dsh-command-sdd
 */
import type { Context } from '@deepseek-ai/cordis'
import type { CommandDefinitionId, CommandInvocation, CommandResult } from '@deepseek-ai/dsh-commands'
import { brandString } from '@deepseek-ai/dsh-brand'
import { errorMessage } from '@deepseek-ai/dsh-error'
import type { FileSystem, FsTarget } from '@deepseek-ai/dsh-fs'
import type {} from '@deepseek-ai/dsh-working-directory'
import { SPECS_DIRECTORY } from './protocol.ts'
import {
  DEFAULT_LAYOUT,
  MAX_FEATURES,
  MAX_METADATA_BYTES,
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
  type SddFeatureDirectory,
  type SddLayout,
  type SddScan,
} from './sdd.ts'

/** Plugin name. */
export const name = 'command-sdd'

/** Host services the command reads through. */
export const inject = ['commands', 'fs', 'workingDirectory']

const COMMAND_NAME = 'sdd'
const NO_SPECS = 'No mai-specs directory under the current workspace.'
const BAD_NUMBER = 'Expected a 1–3 digit feature number, e.g. /sdd 999.'
const MAX_METADATA_MIB = MAX_METADATA_BYTES / (1024 * 1024)

function noBrief(number: string): string {
  return `Feature ${number} has no readable BRIEF.md.`
}

/**
 * Register the `/sdd` command.
 * @param ctx - Host context carrying the command registry, filesystem, and working directory.
 */
export function apply(ctx: Context): void {
  ctx.effect(() => ctx.commands.register({
    definitionId: brandString<CommandDefinitionId>('@deepseek-ai/dsh-command-sdd'),
    name: COMMAND_NAME,
    description: 'Browse mai-specs features and open a spec document',
    input: { hint: '[<feature number>]' },
    handler: invocation => execute(ctx, invocation),
  }), 'command-sdd: command')
}

async function execute(ctx: Context, invocation: CommandInvocation): Promise<CommandResult> {
  const signal = invocation.signal
  const cwd = ctx.workingDirectory.get(invocation.agent.session)
  try {
    const argument = invocation.rawInput.trim()
    const number = argument === '' ? undefined : parseFeatureNumber(argument)
    if (argument !== '' && number === undefined) return { kind: 'error', text: BAD_NUMBER }
    const root = await ctx.fs.resolve(SPECS_DIRECTORY, { cwd, signal })
    const info = await ctx.fs.stat(root, signal)
    if (info?.type !== 'directory') {
      return number === undefined
        ? { kind: 'success', text: NO_SPECS }
        : { kind: 'error', text: NO_SPECS }
    }
    const load = async (): Promise<{ layout: SddLayout; directories: SddFeatureDirectory[] }> => ({
      layout: await readLayout(ctx.fs, cwd, signal),
      directories: await listFeatureDirectories(ctx.fs, root, signal),
    })
    if (number === undefined) {
      const { layout, directories } = await load()
      return { kind: 'success', text: formatFeatureList(await scanList(ctx.fs, root, cwd, directories, layout, signal)) }
    }
    const { layout, directories } = await load()
    const matches = directories.filter(directory => directory.number === number)
    if (matches.length === 0) {
      const available: SddFeatureDirectory[] = []
      for (const directory of directories) {
        if (await briefTarget(ctx.fs, root, cwd, directory, signal) !== undefined) available.push(directory)
      }
      return { kind: 'error', text: missingFeature(number, available) }
    }
    if (matches.length > 1) return { kind: 'error', text: ambiguousFeature(number, matches) }
    const [directory] = matches
    /* v8 ignore next -- a single match always yields one entry. */
    if (directory === undefined) return { kind: 'error', text: missingFeature(number, []) }
    const target = await briefTarget(ctx.fs, root, cwd, directory, signal)
    if (target === undefined) return { kind: 'error', text: noBrief(number) }
    const { feature, readable } = await readFeature(ctx.fs, root, cwd, directory, target, layout, signal)
    if (!readable) return { kind: 'error', text: noBrief(number) }
    const present = new Set(feature.present)
    return {
      kind: 'success',
      text: formatFeatureDetail(feature, layoutRows(layout, present), pickSpecDocument(layout, present, feature.directory)),
    }
  } catch (error: unknown) {
    signal.throwIfAborted()
    if (error instanceof SddLayoutError) {
      return { kind: 'error', text: `Invalid mai-specs/FEATURE_LAYOUT.json: ${error.message}.` }
    }
    return { kind: 'error', text: `Could not read mai-specs: ${errorMessage(error)}.` }
  }
}

async function readLayout(fs: FileSystem, cwd: string, signal: AbortSignal): Promise<SddLayout> {
  const path = `${SPECS_DIRECTORY}/FEATURE_LAYOUT.json`
  const info = await fs.lstat(path, { cwd }, signal)
  if (info === undefined) return DEFAULT_LAYOUT
  if (info.type !== 'file') throw new SddLayoutError('must be a regular file')
  const target = await fs.resolve(path, { cwd, signal })
  const source = await readMetadata(fs, target, signal)
  if (source === undefined) throw new SddLayoutError(`is unreadable or exceeds ${MAX_METADATA_MIB} MiB`)
  return parseLayout(source)
}

async function listFeatureDirectories(
  fs: FileSystem,
  root: FsTarget,
  signal: AbortSignal,
): Promise<SddFeatureDirectory[]> {
  const entries = await fs.listDir(root, signal)
  const directories: SddFeatureDirectory[] = []
  for (const entry of entries) {
    if (entry.type !== 'directory') continue
    const parsed = parseFeatureDirectory(entry.name)
    if (parsed === undefined) continue
    directories.push({ name: entry.name, number: parsed.number })
  }
  return directories.sort((left, right) => left.number.localeCompare(right.number)
    || left.name.localeCompare(right.name))
}

async function scanList(
  fs: FileSystem,
  root: FsTarget,
  cwd: string,
  directories: readonly SddFeatureDirectory[],
  layout: SddLayout,
  signal: AbortSignal,
): Promise<SddScan> {
  const features: SddFeature[] = []
  let total = 0
  for (const directory of directories) {
    const target = await briefTarget(fs, root, cwd, directory, signal)
    if (target === undefined) continue
    total += 1
    if (features.length >= MAX_FEATURES) continue
    features.push((await readFeature(fs, root, cwd, directory, target, layout, signal)).feature)
  }
  return { features, total }
}

async function briefTarget(
  fs: FileSystem,
  root: FsTarget,
  cwd: string,
  directory: SddFeatureDirectory,
  signal: AbortSignal,
): Promise<FsTarget | undefined> {
  const path = `${SPECS_DIRECTORY}/${directory.name}/BRIEF.md`
  const info = await fs.lstat(path, { cwd }, signal)
  if (info?.type !== 'file') return undefined
  const target = await fs.resolve(path, { cwd, signal })
  return fs.contains(root, target) ? target : undefined
}

async function readFeature(
  fs: FileSystem,
  root: FsTarget,
  cwd: string,
  directory: SddFeatureDirectory,
  target: FsTarget,
  layout: SddLayout,
  signal: AbortSignal,
): Promise<{ readonly feature: SddFeature; readonly readable: boolean }> {
  const source = await readMetadata(fs, target, signal)
  const brief = source === undefined
    ? { title: undefined, phase: undefined, profile: undefined }
    : parseBrief(source)
  const present: string[] = []
  for (const entry of [...layout.initialFiles, ...layout.artifacts]) {
    const path = `${SPECS_DIRECTORY}/${directory.name}/${entry.path}`
    const info = await fs.lstat(path, { cwd }, signal)
    if (info?.type !== 'file') continue
    const candidate = await fs.resolve(path, { cwd, signal })
    if (fs.contains(root, candidate)) present.push(entry.path)
  }
  if (!present.includes('BRIEF.md')) present.push('BRIEF.md')
  return {
    readable: source !== undefined,
    feature: {
      number: directory.number,
      directory: directory.name,
      title: brief.title ?? directory.name,
      phase: brief.phase,
      profile: brief.profile,
      present,
      presentArtifacts: layout.artifacts
        .filter(entry => present.includes(entry.path))
        .map(entry => entry.label),
    },
  }
}

async function readMetadata(fs: FileSystem, target: FsTarget, signal: AbortSignal): Promise<string | undefined> {
  try {
    const bytes = await fs.readBytes(target, signal, MAX_METADATA_BYTES)
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    signal.throwIfAborted()
    return undefined
  }
}
