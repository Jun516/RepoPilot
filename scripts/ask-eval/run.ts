import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { RepoKnowledgePack } from '@repopilot/schema'
import { MAIN_ANSWERS, NEGATIVE_ANSWERS } from './answers.fixture.ts'
import { gradeAnswer } from './grade.ts'
import { QUESTIONS } from './questions.ts'
import { REPO_ARTIFACT_DIR, type EvalQuestion, type MockAnswer, type RepoId } from './types.ts'

/**
 * L14 离线判分 CLI（Node，经 tsx 运行；cwd = 仓库根）。
 *
 *   npx tsx scripts/ask-eval/run.ts                 # 正例 13 条 + 评测集完整性 4 条，全绿 exit 0
 *   npx tsx scripts/ask-eval/run.ts --self-test     # 负例 10 条必须判红且命中预期原因
 *   npx tsx scripts/ask-eval/run.ts --case <id>     # 单条判分演示（如 neg-ghost-path），红即 exit 1
 *
 * 全程离线：只读 artifacts/<repo>/<commit>/pack.json 与本目录 fixture，
 * 零网络、零 QCA、不读任何 .env、不 import functions/ 下文件。
 */

const packCache = new Map<RepoId, RepoKnowledgePack>()

function getPack(repo: RepoId): RepoKnowledgePack {
  const cached = packCache.get(repo)
  if (cached) return cached
  const path = fileURLToPath(
    new URL(`../../artifacts/${repo}/${REPO_ARTIFACT_DIR[repo]}/pack.json`, import.meta.url),
  )
  const pack = JSON.parse(readFileSync(path, 'utf8')) as RepoKnowledgePack
  packCache.set(repo, pack)
  return pack
}

const questionById = new Map<string, EvalQuestion>(QUESTIONS.map((q) => [q.id, q]))
const allAnswers: MockAnswer[] = [...MAIN_ANSWERS, ...NEGATIVE_ANSWERS]

function gradeOne(answer: MockAnswer) {
  const question = questionById.get(answer.questionId)
  if (!question) throw new Error(`回答 ${answer.id} 指向不存在的问题 ${answer.questionId}`)
  return gradeAnswer(answer, question, getPack)
}

let passed = 0
let total = 0

function check(label: string, ok: boolean, detail?: string): void {
  total += 1
  if (ok) {
    passed += 1
    console.log(`PASS ${label}`)
  } else {
    console.log(`FAIL ${label}${detail ? ` — ${detail}` : ''}`)
  }
}

function runMain(): number {
  // 评测集完整性（可判伪断言，不是占位 true）
  const inRepo = QUESTIONS.filter((q) => q.kind === 'in-repo')
  const outRepo = QUESTIONS.filter((q) => q.kind === 'out-of-repo')
  check(
    '评测集规模：13 题 = 10 仓库内 + 3 仓库外',
    QUESTIONS.length === 13 && inRepo.length === 10 && outRepo.length === 3,
    `实际 ${QUESTIONS.length}/${inRepo.length}/${outRepo.length}`,
  )
  const covered = new Set(inRepo.map((q) => q.repo))
  check(
    '仓库内问题覆盖全部三仓库',
    covered.has('zustand') && covered.has('httpie') && covered.has('fastify'),
    `实际覆盖 ${[...covered].join(',')}`,
  )
  const qIds = new Set(QUESTIONS.map((q) => q.id))
  const aIds = new Set(allAnswers.map((a) => a.id))
  const mainQids = MAIN_ANSWERS.map((a) => a.questionId)
  check(
    '问题/回答 id 唯一，且每个问题恰有一条正例回答',
    qIds.size === QUESTIONS.length &&
      aIds.size === allAnswers.length &&
      mainQids.length === QUESTIONS.length &&
      new Set(mainQids).size === QUESTIONS.length &&
      mainQids.every((id) => qIds.has(id)),
  )
  check(
    '评测集与全部 mock 回答均显式标注 fixture:true',
    QUESTIONS.every((q) => q.fixture === true) && allAnswers.every((a) => a.fixture === true),
  )

  // 13 条正例判分
  for (const answer of MAIN_ANSWERS) {
    const result = gradeOne(answer)
    check(`正例 ${answer.id}（${answer.questionId}）`, result.pass, result.failures.join('；'))
  }
  console.log(`\n${passed === total ? 'PASS' : 'FAIL'} ${passed}/${total}`)
  return passed === total ? 0 : 1
}

function runSelfTest(): number {
  for (const answer of NEGATIVE_ANSWERS) {
    const result = gradeOne(answer)
    const expected = answer.expectFailure
    const ok =
      expected !== undefined &&
      result.pass === false &&
      result.failures.some((f) => f.includes(expected))
    check(
      `负例 ${answer.id} 必须判红且命中「${expected}」`,
      ok,
      result.pass ? '被判绿（假绿）' : `实际失败原因：${result.failures.join('；')}`,
    )
  }
  console.log(`\n${passed === total ? 'PASS' : 'FAIL'} ${passed}/${total}`)
  return passed === total ? 0 : 1
}

function runCase(id: string): number {
  const answer = allAnswers.find((a) => a.id === id)
  if (!answer) {
    console.error(`未知回答 id: ${id}（可用：${allAnswers.map((a) => a.id).join(', ')}）`)
    return 2
  }
  const result = gradeOne(answer)
  console.log(`${result.pass ? 'PASS' : 'FAIL'} ${result.answerId}（${result.questionId}）`)
  for (const failure of result.failures) console.log(`  - ${failure}`)
  return result.pass ? 0 : 1
}

const args = process.argv.slice(2)
let exitCode: number
if (args.length === 0) {
  exitCode = runMain()
} else if (args.length === 1 && args[0] === '--self-test') {
  exitCode = runSelfTest()
} else if (args.length === 2 && args[0] === '--case' && args[1]) {
  exitCode = runCase(args[1])
} else {
  console.error('用法: run.ts [--self-test | --case <answerId>]')
  exitCode = 2
}
process.exit(exitCode)