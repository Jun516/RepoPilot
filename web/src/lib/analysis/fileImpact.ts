import type { RepositoryDependency } from '@repopilot/repository'

export interface FileImpactRelation {
  path: string
  distance: number
  typeOnly: boolean
  via: string[]
}

export interface FileImpactResult {
  path: string
  direct: FileImpactRelation[]
  transitive: FileImpactRelation[]
  excludedScopeOut: number
  note: string
}

export function analyzeFileImpact(
  path: string,
  files: Array<{ path: string }>,
  depEdges: RepositoryDependency[],
): FileImpactResult {
  const known = new Set(files.map((file) => file.path))
  const reverse = new Map<string, Array<{ path: string; typeOnly: boolean }>>()
  let excludedScopeOut = 0
  for (const edge of depEdges) {
    if (!known.has(edge.from)) continue
    if (edge.resolution !== 'in-scope' || !edge.to || !known.has(edge.to)) {
      if (edge.from === path) excludedScopeOut++
      continue
    }
    const list = reverse.get(edge.to) ?? []
    list.push({ path: edge.from, typeOnly: edge.typeOnly })
    reverse.set(edge.to, list)
  }
  for (const list of reverse.values()) {
    list.sort((a, b) => a.path.localeCompare(b.path) || Number(a.typeOnly) - Number(b.typeOnly))
  }

  const directByPath = new Map<string, FileImpactRelation>()
  for (const edge of reverse.get(path) ?? []) {
    const existing = directByPath.get(edge.path)
    directByPath.set(edge.path, {
      path: edge.path,
      distance: 1,
      typeOnly: existing ? existing.typeOnly && edge.typeOnly : edge.typeOnly,
      via: [path, edge.path],
    })
  }
  const direct = [...directByPath.values()].sort((a, b) => a.path.localeCompare(b.path))
  const transitive: FileImpactRelation[] = []
  const visited = new Set([path, ...direct.map((edge) => edge.path)])
  const queue = [...direct]
  for (let index = 0; index < queue.length; index++) {
    const current = queue[index]!
    for (const edge of reverse.get(current.path) ?? []) {
      if (visited.has(edge.path)) continue
      visited.add(edge.path)
      const relation: FileImpactRelation = {
        path: edge.path,
        distance: current.distance + 1,
        typeOnly: current.typeOnly && edge.typeOnly,
        via: [...current.via, edge.path],
      }
      transitive.push(relation)
      queue.push(relation)
    }
  }
  transitive.sort((a, b) => a.distance - b.distance || a.path.localeCompare(b.path))
  return {
    path,
    direct,
    transitive,
    excludedScopeOut,
    note: '文件级静态反向依赖，仅覆盖已分析范围；类型-only 单独标注，不证明运行时行为或函数级影响。',
  }
}
