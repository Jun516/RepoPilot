import { RepoKnowledgePackSchema, toPublicPack, type PublicKnowledgePack, type RepoKnowledgePack } from '@repopilot/schema'
import { fail } from './errors.ts'
import zustandPack from '../../artifacts/zustand/9fed2eb/pack.json' with { type: 'json' }
import httpiePack from '../../artifacts/httpie/2105caa/pack.json' with { type: 'json' }
import fastifyPack from '../../artifacts/fastify/0c7413a/pack.json' with { type: 'json' }
import preactPack from '../../artifacts/preact/c95929d/pack.json' with { type: 'json' }

// 完整工件进 bundle（createTools 对 challenges.min(1) 有硬校验）；
// 答案只留服务端，/api/pack 只回 toPublicPack 投影。
const PACKS: Record<string, RepoKnowledgePack> = {
  zustand: RepoKnowledgePackSchema.parse(zustandPack),
  httpie: RepoKnowledgePackSchema.parse(httpiePack),
  fastify: RepoKnowledgePackSchema.parse(fastifyPack),
  preact: RepoKnowledgePackSchema.parse(preactPack),
}

export const REPO_IDS = Object.keys(PACKS)

export function getPack(repoId: string): RepoKnowledgePack {
  const pack = PACKS[repoId]
  if (!pack) fail('not_found', 404)
  return pack
}

export function getPublicPack(repoId: string): PublicKnowledgePack {
  return toPublicPack(getPack(repoId))
}

export function repoSummaries(): Array<{ id: string; name: string; commit: string; version: string }> {
  return REPO_IDS.map((id) => {
    const pack = PACKS[id]!
    return { id, name: pack.repo.name, commit: pack.repo.commit, version: pack.repo.version }
  })
}