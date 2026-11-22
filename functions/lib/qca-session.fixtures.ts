/**
 * L9 离线契约 fixture：按 ARCHITECTURE §2.2 手工构造，不是真实 QCA 产物。
 * 每个 frame 保留 SSE 事件 id、连接代次与到达顺序，测试 transport 原样回放 sse 文本。
 */

export interface RecordedSseFrame {
  fixture: true
  connection: number
  arrivalOrder: number
  eventId: string
  eventType: string
  sse: string
}

export interface RecordedSseAttempt {
  connection: number
  frames: RecordedSseFrame[]
}

export interface RecordedSseFixture {
  fixture: true
  source: 'hand-authored-from-ARCHITECTURE-QCA-contract'
  sessionId: string
  prompt: string
  history?: RecordedSseFrame[]
  attempts: RecordedSseAttempt[]
}

function frame(
  connection: number,
  arrivalOrder: number,
  eventId: string,
  eventType: string,
  data: Record<string, unknown>,
): RecordedSseFrame {
  return {
    fixture: true,
    connection,
    arrivalOrder,
    eventId,
    eventType,
    sse: `id: ${eventId}\nevent: ${eventType}\ndata: ${
      JSON.stringify(data)
    }\n\n`,
  }
}

function message(
  connection: number,
  arrivalOrder: number,
  eventId: string,
  text: string,
): RecordedSseFrame {
  return frame(connection, arrivalOrder, eventId, 'agent.message', {
    content: [{ type: 'text', text }],
  })
}

function userMessage(
  arrivalOrder: number,
  eventId: string,
  text: string,
): RecordedSseFrame {
  return frame(0, arrivalOrder, eventId, 'user.message', {
    content: [{ type: 'text', text }],
  })
}

function toolUse(
  connection: number,
  arrivalOrder: number,
  eventId: string,
  name: string,
  input: Record<string, unknown>,
): RecordedSseFrame {
  return frame(connection, arrivalOrder, eventId, 'agent.custom_tool_use', {
    name,
    input,
  })
}

function idle(
  connection: number,
  arrivalOrder: number,
  eventId: string,
  stopReason: Record<string, unknown> = { type: 'end_turn' },
): RecordedSseFrame {
  return frame(connection, arrivalOrder, eventId, 'session.status_idle', {
    stop_reason: stopReason,
  })
}

function requiresAction(
  connection: number,
  arrivalOrder: number,
  eventId: string,
  callIds: string[],
): RecordedSseFrame {
  return idle(connection, arrivalOrder, eventId, {
    type: 'requires_action',
    event_ids: callIds,
  })
}

export const normalRoundFixture: RecordedSseFixture = {
  fixture: true,
  source: 'hand-authored-from-ARCHITECTURE-QCA-contract',
  sessionId: 'fixture-normal-session',
  prompt: '正常一轮 fixture prompt',
  attempts: [{
    connection: 1,
    frames: [
      message(1, 1, 'fixture-normal-message', 'fixture：正常一轮完成。'),
      idle(1, 2, 'fixture-normal-idle'),
    ],
  }],
}

export const multiRoundFixture: RecordedSseFixture = {
  fixture: true,
  source: 'hand-authored-from-ARCHITECTURE-QCA-contract',
  sessionId: 'fixture-multi-session',
  prompt: '工具多轮 fixture prompt',
  attempts: [{
    connection: 1,
    frames: [
      toolUse(1, 1, 'fixture-call-search', 'search_code', {
        query: 'createStore',
        limit: 2,
      }),
      toolUse(1, 2, 'fixture-call-read', 'read_source', {
        path: 'src/vanilla.ts',
        startLine: 1,
        endLine: 3,
      }),
      requiresAction(1, 3, 'fixture-round-one', [
        'fixture-call-search',
        'fixture-call-read',
      ]),
      toolUse(1, 4, 'fixture-call-module', 'get_module_card', {
        moduleId: 'vanilla-store',
      }),
      requiresAction(1, 5, 'fixture-round-two', ['fixture-call-module']),
      message(1, 6, 'fixture-multi-message', 'fixture：两轮工具调用完成。'),
      idle(1, 7, 'fixture-multi-idle'),
    ],
  }],
}

export const timeoutReconnectFixture: RecordedSseFixture = {
  fixture: true,
  source: 'hand-authored-from-ARCHITECTURE-QCA-contract',
  sessionId: 'fixture-timeout-session',
  prompt: '超时重连 fixture prompt',
  attempts: [
    {
      connection: 1,
      frames: [
        toolUse(1, 1, 'fixture-timeout-call', 'read_source', {
          path: 'src/index.ts',
          startLine: 1,
          endLine: 2,
        }),
        requiresAction(1, 2, 'fixture-timeout-round', ['fixture-timeout-call']),
      ],
    },
    {
      connection: 2,
      frames: [
        message(
          2,
          3,
          'fixture-timeout-message',
          'fixture：历史去重后恢复完成。',
        ),
        idle(2, 4, 'fixture-timeout-idle'),
      ],
    },
  ],
}

export const lateFrameFixture: RecordedSseFixture = {
  fixture: true,
  source: 'hand-authored-from-ARCHITECTURE-QCA-contract',
  sessionId: 'fixture-late-session',
  prompt: '迟到帧 fixture prompt',
  history: [
    userMessage(1, 'fixture-late-prompt', '迟到帧 fixture prompt'),
    message(0, 2, 'fixture-late-old', 'fixture：历史中的旧回答。'),
  ],
  attempts: [{
    connection: 2,
    frames: [
      message(2, 3, 'fixture-late-old', 'fixture：旧连接重复投递，应丢弃。'),
      message(2, 4, 'fixture-late-new', 'fixture：新连接有效回答。'),
      idle(2, 5, 'fixture-late-idle'),
    ],
  }],
}

export const roundBudgetFixture: RecordedSseFixture = {
  fixture: true,
  source: 'hand-authored-from-ARCHITECTURE-QCA-contract',
  sessionId: 'fixture-round-budget-session',
  prompt: '轮数预算 fixture prompt',
  attempts: [{
    connection: 1,
    frames: [
      toolUse(1, 1, 'fixture-budget-first', 'read_source', {
        path: 'src/index.ts',
        startLine: 1,
        endLine: 2,
      }),
      requiresAction(1, 2, 'fixture-budget-round-one', [
        'fixture-budget-first',
      ]),
      toolUse(1, 3, 'fixture-budget-second', 'search_symbols', {
        query: 'combine',
        limit: 1,
      }),
      requiresAction(1, 4, 'fixture-budget-round-two', [
        'fixture-budget-second',
      ]),
      message(
        1,
        5,
        'fixture-budget-unreachable',
        'fixture：预算中止后不应到达。',
      ),
      idle(1, 6, 'fixture-budget-unreachable-idle'),
    ],
  }],
}

export const durationBudgetFixture: RecordedSseFixture = {
  fixture: true,
  source: 'hand-authored-from-ARCHITECTURE-QCA-contract',
  sessionId: 'fixture-duration-budget-session',
  prompt: '时长预算 fixture prompt',
  attempts: [{
    connection: 1,
    frames: [
      toolUse(1, 1, 'fixture-duration-call', 'read_source', {
        path: 'src/index.ts',
        startLine: 1,
        endLine: 2,
      }),
      requiresAction(1, 2, 'fixture-duration-round', ['fixture-duration-call']),
      message(
        1,
        3,
        'fixture-duration-unreachable',
        'fixture：超时时长后不应到达。',
      ),
      idle(1, 4, 'fixture-duration-unreachable-idle'),
    ],
  }],
}
