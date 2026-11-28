import type { LearningRepositoryView, RepositorySymbol } from '@repopilot/repository'
import type { DemoAction, DemoEvidence, DemoScene, DemoStep, PanelRow } from '../scene'

const MAX_FOCUS_STEPS = 12

function fileName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1) || path
}

function evidence(repository: LearningRepositoryView, symbol: RepositorySymbol): DemoEvidence {
  return {
    cite: {
      path: symbol.path,
      startLine: symbol.line,
      endLine: symbol.endLine,
      repoVersion: repository.repo.version,
    },
    where: `structure:${symbol.path}:${symbol.line}`,
  }
}

export function buildStructuralScene(repository: LearningRepositoryView): DemoScene {
  const symbolsByFile = new Map<string, RepositorySymbol[]>()
  for (const symbol of repository.symbols) {
    const list = symbolsByFile.get(symbol.path) ?? []
    list.push(symbol)
    symbolsByFile.set(symbol.path, list)
  }
  for (const list of symbolsByFile.values()) {
    list.sort((a, b) => a.line - b.line || a.name.localeCompare(b.name))
  }
  const degree = new Map<string, number>()
  for (const edge of repository.graph.edges) {
    degree.set(edge.from, (degree.get(edge.from) ?? 0) + 1)
    degree.set(edge.to, (degree.get(edge.to) ?? 0) + 1)
  }
  const prioritized = [...repository.files].sort((a, b) =>
    (degree.get(`file:${b.path}`) ?? 0) - (degree.get(`file:${a.path}`) ?? 0)
    || (symbolsByFile.get(b.path)?.length ?? 0) - (symbolsByFile.get(a.path)?.length ?? 0)
    || a.path.localeCompare(b.path))
  const focused = prioritized.slice(0, MAX_FOCUS_STEPS)
  const steps: DemoStep[] = focused.map((file, index): DemoStep => {
    const id = `file:${file.path}`
    const related = repository.graph.edges.filter((edge) => edge.from === id || edge.to === id)
    const neighbors = [...new Set(related.flatMap((edge) => [edge.from, edge.to]))].filter((item) => item !== id)
    const symbols = (symbolsByFile.get(file.path) ?? []).slice(0, 3)
    const actions: DemoAction[] = [{
      kind: 'focus',
      moduleId: id,
      neighbors,
      relationEdgeIds: related.map((edge) => edge.id),
    }]
    const panel: PanelRow[] = [{
      kind: 'metrics',
      label: '本文件依赖边',
      value: related.length,
    }]
    if (symbols.length > 0) {
      actions.push({
        kind: 'expand',
        moduleId: id,
        symbols: symbols.map((symbol) => ({ name: symbol.name, path: symbol.path, line: symbol.line, endLine: symbol.endLine })),
      })
      for (const symbol of symbols) {
        const at = evidence(repository, symbol)
        panel.push({
          kind: 'structure',
          text: repository.sourceText[symbol.path]?.split('\n')[symbol.line - 1] ?? `${symbol.kind} ${symbol.name}`,
          evidence: at,
        })
      }
    }
    for (const edge of related.slice(0, 4)) {
      const direction = edge.from === id ? 'out' : 'in'
      actions.push({
        kind: 'flow',
        edgeId: edge.id,
        direction,
        fromModuleId: edge.from,
        toModuleId: edge.to,
        payloadLabel: `${edge.kind}${edge.typeOnly ? ' · type-only' : ''} · ${fileName(edge.from.slice(5))} → ${fileName(edge.to.slice(5))} · 文件依赖，非调用`,
      })
    }
    if (file.lineCount > 0) {
      panel.push({
        kind: 'evidenceOnly',
        text: `${file.path} · ${file.lineCount} 行 · tree-sitter 静态解析`,
        evidence: {
          cite: { path: file.path, startLine: 1, endLine: 1, repoVersion: repository.repo.version },
          where: `file:${file.path}`,
        },
      })
    }
    return {
      id: `structure:${file.path}`,
      moduleId: id,
      title: fileName(file.path),
      tier: related.length > 0 ? 'structural' : 'narration',
      actions,
      panel,
      camera: { focusModuleIds: [id, ...neighbors], zoom: 1 },
      durationMs: 1800 + actions.length * 350,
    }
  })
  if (repository.files.length > focused.length) {
    const evidenceFile = repository.files.find((file) => file.lineCount > 0)
    steps.push({
      id: 'structure:remaining',
      moduleId: steps[0]?.moduleId ?? `file:${repository.files[0]?.path ?? ''}`,
      title: `其余 ${repository.files.length - focused.length} 个文件`,
      tier: 'narration',
      actions: steps[0]?.actions.filter((action) => action.kind === 'focus') ?? [],
      panel: [
        { kind: 'metrics', label: '未聚焦文件', value: repository.files.length - focused.length },
        ...(evidenceFile ? [{
          kind: 'evidenceOnly' as const,
          text: `本演示仅聚焦 ${focused.length} / ${repository.files.length} 个文件；完整文件与依赖见结构地图和源码浏览。`,
          evidence: {
            cite: { path: evidenceFile.path, startLine: 1, endLine: 1, repoVersion: repository.repo.version },
            where: 'structure:remaining',
          },
        }] : []),
      ],
      camera: { focusModuleIds: [], zoom: 0.8 },
      durationMs: 2200,
    })
  }
  return { repoCommit: repository.repo.version, steps, capabilities: ['structural'] }
}
