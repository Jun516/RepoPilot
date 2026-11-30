import type { LearningRepositoryView } from '@repopilot/repository'
import type { DisplayKnowledgePack } from '../store'
import { repoHealth } from '../analysis/repoHealth'

// 推荐提问动态生成（V1.0 UI-2）。只读当前仓库真实工件：模块卡、关键符号、学习路径步骤、
// 文件级静态依赖（repoHealth 的 hub / 环 / 孤岛）。不虚构统计、不猜测运行时行为。
// 问题文案一律要求「附 file:line 引用」，与 BYOK Agent 的六个只读取证工具一一对应。
// pack（工件）与 repository（视图）的模块/符号类型不同名同源，先各自归一化再取用，避免联合数组调用。

export interface RecommendedQuestion {
  id: string
  text: string
  basis: string
}

const LIMIT = 6

interface Args {
  pack?: DisplayKnowledgePack | null
  repository?: LearningRepositoryView | null
  moduleId?: string
  filePath?: string
}

interface RecoModule {
  id: string
  name: string
  entryPath: string
  keySymbols: { name: string; path: string; line: number }[]
}

interface RecoSymbol {
  name: string
  path: string
}

interface RecoStep {
  moduleId: string
  title: string
}

type ModuleLike = DisplayKnowledgePack['modules'][number] | NonNullable<LearningRepositoryView['modules']>[number]
type SymbolLike = DisplayKnowledgePack['symbols'][number] | LearningRepositoryView['symbols'][number]
type StepLike = NonNullable<DisplayKnowledgePack['learningPath']>['steps'][number] | NonNullable<NonNullable<LearningRepositoryView['learningPath']>>['steps'][number]

const asModule = (m: ModuleLike): RecoModule => ({
  id: m.id,
  name: m.name,
  entryPath: m.entry.path,
  keySymbols: m.keySymbols.map((s) => ({ name: s.name, path: s.path, line: s.line })),
})
const asSymbol = (s: SymbolLike): RecoSymbol => ({ name: s.name, path: s.path })
const asStep = (s: StepLike): RecoStep => ({ moduleId: s.moduleId, title: s.title })

export function recommendedQuestions({ pack, repository, moduleId, filePath }: Args): RecommendedQuestion[] {
  const out: RecommendedQuestion[] = []
  const push = (id: string, text: string, basis: string) => {
    if (out.length < LIMIT) out.push({ id, text, basis })
  }
  const packModules = pack?.modules.map(asModule) ?? []
  const viewModules = repository?.modules?.map(asModule) ?? []
  const modules = packModules.length > 0 ? packModules : viewModules
  const packSymbols = pack?.symbols.map(asSymbol) ?? []
  const viewSymbols = repository?.symbols.map(asSymbol) ?? []
  const symbols = packSymbols.length > 0 ? packSymbols : viewSymbols
  const packSteps = pack?.learningPath?.steps.map(asStep) ?? []
  const viewSteps = repository?.learningPath?.steps.map(asStep) ?? []
  const steps = packSteps.length > 0 ? packSteps : viewSteps

  if (filePath) {
    const own = symbols.filter((s) => s.path === filePath)
    push('reco-file-impact', `文件 ${filePath} 被哪些文件依赖？修改它会影响谁？请给出文件级依赖证据与 file:line 引用。`, '来自当前打开文件的文件级静态依赖')
    if (own.length > 0) {
      push('reco-file-symbols', `${filePath} 里的 ${own.slice(0, 3).map((s) => s.name).join('、')} 各自负责什么？请逐条附 file:line 引用。`, `解析到 ${own.length} 个符号`)
    }
    push('reco-file-read', `请只读 ${filePath} 的源码，说明它的入口函数如何被外部调用。`, '来自源码文件本身')
  }

  if (moduleId) {
    const mod = modules.find((m) => m.id === moduleId)
    if (mod) {
      push('reco-module', `模块「${mod.name}」的职责、入口与主要依赖是什么？请附可点击的源码引用。`, `模块卡 ${mod.id}`)
      const sym = mod.keySymbols[0]
      if (sym) push('reco-module-symbol', `${mod.name} 模块的关键符号 ${sym.name}（${sym.path}:${sym.line}）为什么重要？谁使用它？`, '模块卡关键符号')
    }
  }

  const firstStep = steps[0]
  if (firstStep) {
    push('reco-path-first', `学习路径第一步「${firstStep.title}」要解决什么问题？该先读哪个文件？请附引用。`, '学习路径 step 1')
    const next = steps[1]
    if (next) {
      push('reco-path-next', `为什么「${next.title}」要排在「${firstStep.title}」之后？它们之间的依赖关系是什么？`, `学习路径 step 1→2`)
    }
  }

  for (const mod of modules.slice(0, 2)) {
    push(
      `reco-module-${mod.id}`,
      `模块「${mod.name}」的入口 ${mod.entryPath} 里哪几行定义了对外 API？请给出行号引用。`,
      `模块卡 ${mod.id} 入口`,
    )
  }

  if (repository) {
    const health = repoHealth(repository)
    const hub = health.hubs[0]
    if (hub) {
      push('reco-hub', `文件 ${hub.path} 有 ${hub.inputs} 个文件级入边，它是枢纽还是聚合入口？修改它的风险面有多大？`, '文件级静态依赖入度排序')
    }
    const cycle = health.cycles[0]
    if (cycle) {
      push('reco-cycle', `文件级 import 环 ${cycle.path.join(' → ')} 是类型依赖还是值依赖？会不会造成循环引用问题？`, 'Kosaraju 环证据（文件级）')
    }
    const island = health.islands[0]
    if (island) {
      push('reco-island', `${island.path} 在文件级依赖图里没有任何入边和出边，它是入口、测试还是未被引用的文件？`, '文件级孤岛')
    }
  }

  if (out.length === 0 && modules.length > 0) {
    push('reco-fallback', '这个仓库整体架构分几层？每层的职责与入口模块是什么？请附 file:line 引用。', '模块分层')
  }
  if (out.length === 0) {
    push('reco-empty', '这个仓库的入口文件是哪个？它启动了哪些模块？请附可点击的源码引用。', `真实文件 ${repository?.files.length ?? 0} · 符号 ${symbols.length}`)
  }
  return out
}
