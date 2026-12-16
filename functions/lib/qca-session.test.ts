import { deepStrictEqual, ok, strictEqual } from 'node:assert/strict'
import { checkCitation } from '@repopilot/evidence'
import type { RepoKnowledgePack, ToolContext } from '@repopilot/schema'
import {
  createTools,
  type ToolName,
  ToolNameSchema,
  type ToolRegistry,
} from '@repopilot/tools'
import {
  createQcaSessionRunner,
  parseSseBlock,
  type QcaEvent,
  type QcaInputEvent,
  type QcaStreamRequest,
  type QcaTransport,
  QcaTransportTimeoutError,
} from './qca-session.ts'
import {
  durationBudgetFixture,
  lateFrameFixture,
  multiRoundFixture,
  normalRoundFixture,
  type RecordedSseFixture,
  type RecordedSseFrame,
  roundBudgetFixture,
  timeoutReconnectFixture,
} from './qca-session.fixtures.ts'

const pack = JSON.parse(
  await Deno.readTextFile(
    new URL('../../artifacts/zustand/9fed2eb/pack.json', import.meta.url),
  ),
) as RepoKnowledgePack
const sharedTools = createTools(pack)

function context(maxToolRounds: number): ToolContext {
  return { repoVersion: pack.repo.commit, budget: { maxToolRounds } }
}

function parseFrame(frame: RecordedSseFrame): QcaEvent {
  const event = parseSseBlock(frame.sse)
  if (!event) throw new Error(`fixture ${frame.eventId} 不是事件`)
  return event
}

interface SendAttempt {
  connection: number
  sessionId: string
  events: QcaInputEvent[]
}

/** 只回放本地 fixture；requestTargets 永远为空，且没有任何 fetch/URL 实现。 */
class FixtureTransport implements QcaTransport {
  readonly requestTargets: string[] = []
  readonly createInputs: Array<{ title: string }> = []
  readonly streamRequests: Array<QcaStreamRequest & { connection: number }> = []
  readonly sendAttempts: SendAttempt[] = []
  readonly historyRequests: Array<{ sessionId: string; connection: number }> =
    []
  private readonly history: QcaEvent[]
  private activeConnection = 0
  private sentSequence = 0
  private lostToolResultResponse = false

  constructor(
    private readonly fixture: RecordedSseFixture,
    private readonly loseFirstToolResultResponse = false,
  ) {
    this.history = (fixture.history ?? []).map(parseFrame)
  }

  createSession(input: { title: string }): Promise<{ id: string }> {
    this.createInputs.push(input)
    return Promise.resolve({ id: this.fixture.sessionId })
  }

  sendEvents(sessionId: string, events: QcaInputEvent[]): Promise<void> {
    this.sendAttempts.push({
      connection: this.activeConnection,
      sessionId,
      events: [...events],
    })
    for (const event of events) {
      this.sentSequence += 1
      const id = event.type === 'user.custom_tool_result'
        ? `fixture-sent-result-${event.custom_tool_use_id}`
        : `fixture-sent-user-${this.sentSequence}`
      this.history.push({ ...event, id })
    }
    if (
      this.loseFirstToolResultResponse &&
      !this.lostToolResultResponse &&
      events.some((event) => event.type === 'user.custom_tool_result')
    ) {
      this.lostToolResultResponse = true
      // 事件已进入历史，但调用方没收到响应：恢复时不得重复执行或回填。
      throw new QcaTransportTimeoutError('fixture：tool_result 响应丢失')
    }
    return Promise.resolve()
  }

  getHistory(sessionId: string): Promise<QcaEvent[]> {
    this.historyRequests.push({ sessionId, connection: this.activeConnection })
    return Promise.resolve(this.history.map((event) => ({ ...event })))
  }

  streamEvents(request: QcaStreamRequest): AsyncIterable<string> {
    const attempt = this.fixture.attempts[this.streamRequests.length]
    if (!attempt) throw new Error('fixture 没有更多连接Attempt')
    this.streamRequests.push({ ...request, connection: attempt.connection })
    this.activeConnection = attempt.connection

    return (async function* (this: FixtureTransport) {
      for (
        const frame of [...attempt.frames].sort((a, b) =>
          a.arrivalOrder - b.arrivalOrder
        )
      ) {
        const event = parseFrame(frame)
        if (!this.history.some((candidate) => candidate.id === event.id)) {
          this.history.push(event)
        }
        yield frame.sse
      }
    }).call(this)
  }
}

function instrumentTools(onExecute?: (name: ToolName) => void) {
  const calls: ToolName[] = []
  const registry = {} as ToolRegistry
  for (const name of ToolNameSchema.options) {
    const tool = sharedTools[name]
    registry[name] = {
      ...tool,
      execute: async (input, toolContext) => {
        calls.push(name)
        onExecute?.(name)
        return await tool.execute(input, toolContext)
      },
    }
  }
  return { calls, registry }
}

function sentEvents<T extends QcaInputEvent['type']>(
  transport: FixtureTransport,
  type: T,
): Array<Extract<QcaInputEvent, { type: T }>> {
  return transport.sendAttempts.flatMap((attempt) =>
    attempt.events.filter((event) => event.type === type)
  ) as Array<Extract<QcaInputEvent, { type: T }>>
}

Deno.test('L9 正常一轮：建会话、发送一次 prompt、解析终态', async () => {
  const transport = new FixtureTransport(normalRoundFixture)
  const { registry, calls } = instrumentTools()
  const runner = createQcaSessionRunner({ transport, tools: registry, pack })
  const result = await runner.run({
    prompt: normalRoundFixture.prompt,
    context: context(2),
    title: 'fixture normal',
  })

  strictEqual(result.status, 'completed')
  strictEqual(result.text, 'fixture：正常一轮完成。')
  strictEqual(result.toolRounds, 0)
  strictEqual(transport.createInputs.length, 1)
  strictEqual(transport.streamRequests.length, 1)
  strictEqual(sentEvents(transport, 'user.message').length, 1)
  strictEqual(sentEvents(transport, 'user.custom_tool_result').length, 0)
  deepStrictEqual(calls, [])
  deepStrictEqual(transport.requestTargets, [])
})

Deno.test('L9 工具多轮：同轮合并回填、逐结果复检、只校验本轮引用', async () => {
  const transport = new FixtureTransport(multiRoundFixture)
  const { registry, calls } = instrumentTools()
  const evidenceCalls: Array<{ citationIndex: string; path: string }> = []
  const runner = createQcaSessionRunner({
    transport,
    tools: registry,
    pack,
    checkCitation: (citation, where, citationPack) => {
      evidenceCalls.push({ citationIndex: where, path: citation.path })
      return checkCitation(citation, where, citationPack)
    },
  })
  const result = await runner.run({
    prompt: multiRoundFixture.prompt,
    context: context(3),
  })

  strictEqual(result.status, 'completed')
  strictEqual(result.toolRounds, 2)
  deepStrictEqual(calls, ['search_code', 'read_source', 'get_module_card'])
  const batches = transport.sendAttempts
    .map((attempt) => attempt.events)
    .filter((events) =>
      events.some((event) => event.type === 'user.custom_tool_result')
    )
  strictEqual(batches.length, 2)
  strictEqual(batches[0]?.length, 2)
  strictEqual(batches[1]?.length, 1)

  const payloads = batches.flat().map((event) => {
    if (event.type !== 'user.custom_tool_result') {
      throw new Error('预期 tool_result')
    }
    const block = event.content[0]
    if (!block || block.type !== 'text' || typeof block.text !== 'string') {
      throw new Error('tool_result 必须是 text content block，官方接口不收字符串 content')
    }
    const payload = JSON.parse(block.text) as {
      summary: string
      evidence: Array<{ path: string }>
    }
    deepStrictEqual(Object.keys(payload).sort(), ['evidence', 'summary'])
    strictEqual(event.content.length, 1)
    return payload
  })
  const expectedCitationCount = payloads.reduce(
    (sum, payload) => sum + payload.evidence.length,
    0,
  )
  strictEqual(evidenceCalls.length, expectedCitationCount)
  strictEqual(
    new Set(evidenceCalls.map((call) => call.citationIndex)).size,
    expectedCitationCount,
  )
  deepStrictEqual(result.evidenceIssues, [])
  deepStrictEqual(transport.requestTargets, [])
})

Deno.test('L9 超时重连：先查历史，同 prompt 恢复且不新增发送或重复执行', async () => {
  const transport = new FixtureTransport(timeoutReconnectFixture, true)
  const { registry, calls } = instrumentTools()
  const runner = createQcaSessionRunner({
    transport,
    tools: registry,
    pack,
    maxReconnects: 1,
  })
  const result = await runner.run({
    prompt: timeoutReconnectFixture.prompt,
    context: context(2),
  })

  strictEqual(result.status, 'completed')
  strictEqual(result.reconnects, 1)
  strictEqual(transport.streamRequests.length, 2)
  strictEqual(
    transport.streamRequests[1]?.prompt,
    transport.streamRequests[0]?.prompt,
  )
  strictEqual(transport.historyRequests.length, 1)
  deepStrictEqual(calls, ['read_source'])
  strictEqual(sentEvents(transport, 'user.message').length, 1)
  strictEqual(sentEvents(transport, 'user.custom_tool_result').length, 1)
  deepStrictEqual(
    transport.sendAttempts.filter((attempt) => attempt.connection === 2),
    [],
    '第二次连接没有任何新的 prompt 或 tool_result 发送记录',
  )
  deepStrictEqual(transport.requestTargets, [])
})

Deno.test('L9 迟到帧：按历史事件 id 丢弃并记录计数与原因', async () => {
  const transport = new FixtureTransport(lateFrameFixture)
  const { registry } = instrumentTools()
  const runner = createQcaSessionRunner({ transport, tools: registry, pack })
  const result = await runner.run({
    prompt: lateFrameFixture.prompt,
    context: context(2),
    sessionId: lateFrameFixture.sessionId,
  })

  strictEqual(result.status, 'completed')
  strictEqual(result.droppedFrames.length, 1)
  deepStrictEqual(result.droppedFrames[0], {
    eventId: 'fixture-late-old',
    reason: 'late_after_resume',
  })
  strictEqual(
    result.text,
    'fixture：历史中的旧回答。\nfixture：新连接有效回答。',
  )
  ok(!result.text.includes('旧连接重复投递'))
  strictEqual(sentEvents(transport, 'user.message').length, 0)
  deepStrictEqual(transport.requestTargets, [])
})

Deno.test('L9 预算耗尽：轮数与时长中止后均不再回填新 tool_result', async (test) => {
  await test.step('maxToolRounds：第二轮不执行、不回填', async () => {
    const transport = new FixtureTransport(roundBudgetFixture)
    const { registry, calls } = instrumentTools()
    const runner = createQcaSessionRunner({ transport, tools: registry, pack })
    const result = await runner.run({
      prompt: roundBudgetFixture.prompt,
      context: context(1),
    })

    strictEqual(result.status, 'budget_exhausted')
    strictEqual(result.stopReason, 'max_tool_rounds')
    strictEqual(result.toolRounds, 1)
    deepStrictEqual(calls, ['read_source'])
    const results = sentEvents(transport, 'user.custom_tool_result')
    strictEqual(results.length, 1)
    strictEqual(results[0]?.custom_tool_use_id, 'fixture-budget-first')
    ok(!result.text.includes('预算中止后不应到达'))
    deepStrictEqual(transport.requestTargets, [])
  })

  await test.step('maxDurationMs：工具返回后已超预算，不回填首轮结果', async () => {
    const transport = new FixtureTransport(durationBudgetFixture)
    let clock = 0
    const { registry, calls } = instrumentTools(() => {
      clock = 51
    })
    const runner = createQcaSessionRunner({
      transport,
      tools: registry,
      pack,
      now: () => clock,
      maxDurationMs: 50,
      streamTimeoutMs: 1_000,
    })
    const result = await runner.run({
      prompt: durationBudgetFixture.prompt,
      context: context(3),
    })

    strictEqual(result.status, 'budget_exhausted')
    strictEqual(result.stopReason, 'max_duration_ms')
    deepStrictEqual(calls, ['read_source'])
    strictEqual(sentEvents(transport, 'user.custom_tool_result').length, 0)
    ok(!result.text.includes('超时时长后不应到达'))
    deepStrictEqual(transport.requestTargets, [])
  })
})
