import type { DepEdge } from '@schema'
import type { DisplayKnowledgePack } from '../../../store'
import { checkCitation } from '@repopilot/evidence'
import type { DemoAction, DemoEvidence, DemoScene, DemoStep, PanelRow } from '../scene'
import { detectCapabilities } from './capabilities'
import { deriveCalls, deriveBranches } from './calls'
import { deriveMetrics } from './metrics'
import { deriveStateEvents } from './stateEvents'
import { createSourceReader, symbolRef } from './source'
import type { DemoGateSource } from '../../generation/types'

// NodeNext 风格的 TS 源码里相对 import 常写成编译产物名（./x.js），真实文件是 ./x.ts。
// 与 packages/repository/src/browser.ts、pipeline/src/parse.ts 的同名回退保持一致，否则证据行永远找不到、演示没有 flow 动作。
function typescriptEmittedCandidates(base: string): string[] {
  const match = base.match(/^(.*)\.(js|jsx|mjs|cjs)$/)
  if (!match) return []
  const stem = match[1]!
  if (match[2] === 'jsx') return [`${stem}.tsx`]
  if (match[2] === 'mjs') return [`${stem}.mts`, `${stem}.d.mts`]
  if (match[2] === 'cjs') return [`${stem}.cts`, `${stem}.d.cts`]
  return [`${stem}.ts`, `${stem}.tsx`, `${stem}.d.ts`]
}

function resolveJsImport(from: string, specifier: string, known: Set<string>): string | undefined {
  if (!specifier.startsWith('.')) return undefined
  const parts: string[] = []
  for (const part of `${from.slice(0, from.lastIndexOf('/') + 1)}${specifier}`.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') parts.pop()
    else parts.push(part)
  }
  const base = parts.join('/')
  const candidates = /\.(?:mjs|cjs|js)$/.test(from)
    ? [base, `${base}.js`, `${base}.mjs`, `${base}.cjs`, `${base}.jsx`, `${base}/index.js`]
    : [...typescriptEmittedCandidates(base), base, `${base}.ts`, `${base}.tsx`, `${base}.d.ts`, `${base}/index.ts`, `${base}/index.tsx`]
  return candidates.find((candidate) => known.has(candidate))
}

function resolvePythonImport(from: string, specifier: string, known: Set<string>): string | undefined {
  const level = specifier.match(/^\.+/)?.[0].length ?? 0
  const parts = specifier.slice(level).split('.').filter(Boolean)
  if (parts.length === 0) return undefined
  let directory = level === 0 ? '' : from.slice(0, from.lastIndexOf('/') + 1).replace(/\/$/, '')
  for (let index = 1; index < level; index++) {
    const slash = directory.lastIndexOf('/')
    directory = slash < 0 ? '' : directory.slice(0, slash)
  }
  const base = [directory, ...parts].filter(Boolean).join('/')
  return [`${base}.py`, `${base}/__init__.py`].find((candidate) => known.has(candidate))
}

export function dependencyEvidence(
  pack: DemoGateSource,
  reader: ReturnType<typeof createSourceReader>,
  edge: DepEdge,
): DemoEvidence | undefined {
  const source = reader.read(edge.from)
  if (!source) return undefined
  const known = new Set(pack.files.map((file) => file.path))
  const where = `dependency:${edge.from}:${edge.to}`
  for (let index = 0; index < source.lines.length; index++) {
    const line = index + 1, raw = source.lines[index]!, code = source.code[index]!
    if (edge.from.endsWith('.py')) {
      const from = code.match(/^\s*from\s+([.\w]+)\s+import\b/)
      const imported = code.match(/^\s*import\s+(.+)$/)?.[1]
      const specifiers = from ? [from[1]!] : imported?.split(',').map((part) => part.trim().split(/\s+as\s+/)[0]?.trim() ?? '') ?? []
      if (edge.kind === 'import' && !edge.typeOnly
        && specifiers.some((specifier) => resolvePythonImport(edge.from, specifier, known) === edge.to)) {
        return reader.cite(edge.from, line, where)
      }
      continue
    }
    if (/^\s*(?:import|export)\b/.test(code)) {
      for (let end = index; end < Math.min(source.lines.length, index + 50); end++) {
        const statement = source.lines.slice(index, end + 1).join('\n')
        const match = statement.match(/\bfrom\s*['"]([^'"]+)['"]/)
          ?? (index === end ? source.lines[end]!.match(/^\s*import\s*['"]([^'"]+)['"]/) : null)
        if (match) {
          const kind = /^\s*import\b/.test(code) ? 'import' : 'reexport'
          const typeOnly = kind === 'import' && /^\s*import\s+type\b/.test(code)
          if (kind === edge.kind && typeOnly === edge.typeOnly
            && resolveJsImport(edge.from, match[1]!, known) === edge.to) return reader.cite(edge.from, end + 1, where)
          break
        }
        if (end > index && /^\s*(?:import|export|const|let|var|function|class)\b/.test(source.code[end]!)) break
      }
    }
    const required = raw.match(/(?<![\w$.])require\s*\(\s*['"]([^'"]+)['"]\s*\)/)
    if (required && code.slice(required.index).startsWith('require') && edge.kind === 'import' && !edge.typeOnly
      && resolveJsImport(edge.from, required[1]!, known) === edge.to) return reader.cite(edge.from, line, where)
  }
  return undefined
}

export function buildScene(pack: DisplayKnowledgePack): DemoScene {
  const evidencePack = { ...pack, challenges: [] }
  const reader = createSourceReader(pack)
  const filesOf = new Map(pack.modules.map((module) => [module.id, new Set([module.entry.path, ...module.keySymbols.map((symbol) => symbol.path)])]))
  const steps = (pack.learningPath?.steps ?? []).map((step, index): DemoStep => {
    const paths = filesOf.get(step.moduleId) ?? new Set<string>()
    const edges = pack.graph.edges.filter((edge) => step.relationEdgeIds.includes(edge.id)
      && (edge.from === step.moduleId || edge.to === step.moduleId))
    const neighbors = [...new Set(edges.flatMap((edge) => [edge.from, edge.to]))].filter((id) => id !== step.moduleId)
    const evidence = step.evidence.flatMap((cite, i): DemoEvidence[] => {
      const where = `learningPath:${step.id}.evidence[${i}]`
      return paths.has(cite.path) && checkCitation(cite, where, evidencePack).length === 0 ? [{ cite, where }] : []
    })
    const actions: DemoAction[] = [{ kind: 'focus', moduleId: step.moduleId, neighbors, relationEdgeIds: edges.map((edge) => edge.id) }]
    const panel: PanelRow[] = [...deriveMetrics(pack, index)]
    if (pack.symbols.length > 0) {
      for (const edge of pack.depEdges.filter((edge) => paths.has(edge.from)).slice(0, 4)) {
        const evidence = dependencyEvidence(pack, reader, edge)
        if (!evidence) continue
        const target = pack.modules.find((module) => module.id !== step.moduleId && filesOf.get(module.id)?.has(edge.to))
          ?? pack.modules.find((module) => filesOf.get(module.id)?.has(edge.to))
        if (!target) continue
        const graphEdge = edges.find((item) => item.from === step.moduleId && item.to === target.id)
        actions.push({ kind: 'flow', edgeId: graphEdge?.id, direction: 'out', fromModuleId: step.moduleId, toModuleId: target.id,
          payloadLabel: `${edge.kind}${edge.typeOnly ? ' type' : ''}: ${edge.from} → ${edge.to} · 非调用事实` })
        panel.push({ kind: 'structure', text: reader.read(evidence.cite.path)!.lines[evidence.cite.startLine - 1]!, evidence })
      }
      const incomingFlows: { action: DemoAction; row: PanelRow }[] = []
      for (const edge of pack.depEdges.filter((edge) => paths.has(edge.to))) {
        if (incomingFlows.length >= 4) break
        const graphEdge = edges.find((item) => item.to === step.moduleId && filesOf.get(item.from)?.has(edge.from))
        if (!graphEdge) continue
        const evidence = dependencyEvidence(pack, reader, edge)
        if (!evidence) continue
        incomingFlows.push({
          action: { kind: 'flow', edgeId: graphEdge.id, direction: 'in', fromModuleId: graphEdge.from, toModuleId: graphEdge.to,
            payloadLabel: `被依赖 · ${edge.kind}${edge.typeOnly ? ' type' : ''} · 工件结构关系，非调用事实` },
          row: { kind: 'structure', text: reader.read(evidence.cite.path)!.lines[evidence.cite.startLine - 1]!, evidence },
        })
      }
      for (const item of incomingFlows) {
        actions.push(item.action)
        panel.push(item.row)
      }
      const invokes = deriveCalls(reader, paths).slice(0, 2)
      const states = deriveStateEvents(reader, paths).slice(0, 2)
      const branches = deriveBranches(reader, paths).slice(0, 1)
      actions.push(...invokes, ...states, ...branches)
      panel.push(...invokes.map((action): PanelRow => ({ kind: 'calls', text: reader.read(action.at.cite.path)!.lines[action.at.cite.startLine - 1]!, evidence: action.at })))
      panel.push(...states.map((action): PanelRow => ({ kind: 'stateDelta', text: `${action.symbol}: ${action.from} → ${action.to}（源码赋值，非运行结果）`, init: action.init, update: action.update })))
      panel.push(...branches.map((action): PanelRow => ({ kind: 'ops', text: reader.read(action.at.cite.path)!.lines[action.at.cite.startLine - 1]!, evidence: action.at })))
      const module = pack.modules.find((module) => module.id === step.moduleId)
      const expanded = (module?.keySymbols ?? []).flatMap((ref) => {
        const candidates = (reader.symbolsByPath.get(ref.path) ?? []).filter((symbol) => symbol.name === ref.name)
        if (candidates.length !== 1) return []
        const symbol = candidates[0]!
        const at = reader.cite(symbol.path, symbol.line, `expand:${step.id}:${symbol.name}`)
        if (!at || symbol.endLine < symbol.line || symbol.endLine > (reader.read(symbol.path)?.lines.length ?? 0)) return []
        return [{ symbol: symbolRef(symbol), at }]
      }).slice(0, 3)
      if (expanded.length > 0) {
        actions.push({ kind: 'expand', moduleId: step.moduleId, symbols: expanded.map((item) => item.symbol) })
        panel.push(...expanded.map((item): PanelRow => ({ kind: 'structure', text: reader.read(item.symbol.path)!.lines[item.symbol.line - 1]!, evidence: item.at })))
      }
    }
    const mechanism = actions.some((action) => ['invoke', 'stateDelta', 'branch'].includes(action.kind))
    const structural = actions.some((action) => action.kind === 'flow')
    const tier = mechanism ? 'mechanism' : structural ? 'structural' : 'narration'
    if (tier === 'narration') {
      actions.splice(1)
      panel.splice(8)
    }
    panel.push(...evidence.map((item): PanelRow => ({ kind: 'evidenceOnly', text: step.title, evidence: item })))
    return {
      id: step.id, moduleId: step.moduleId, title: step.title, tier, actions, panel,
      camera: { focusModuleIds: [step.moduleId, ...neighbors], zoom: 1 },
      durationMs: 1600 + actions.length * 420,
    }
  })
  return { repoCommit: pack.repo.commit, steps, capabilities: detectCapabilities(pack, steps) }
}
