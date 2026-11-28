;(async () => {
  const [{ validateDemoCandidate }, { buildScene }, { detectCapabilities }] = await Promise.all([
    import('/src/lib/generation/demoGate.ts'),
    import('/src/lib/demo/derive/buildScene.ts'),
    import('/src/lib/demo/derive/capabilities.ts'),
  ])

  const repos = ['zustand', 'httpie', 'fastify', 'preact']
  const packs = {}
  const candidates = {}
  const results = []
  const failures = []

  const clone = (value) => structuredClone(value)
  const provenance = {
    kind: 'byok',
    providerHost: 'example.invalid',
    model: 'acceptance-only',
    generationConfigHash: 'batch4-2-config',
    promptVersion: 'batch4-2-prompt',
    artifactVersion: '1',
    granularity: 'repo',
  }
  const candidateFor = (pack, scene = buildScene(pack)) => ({
    repoVersion: pack.repo.commit,
    analysisHash: 'batch4-2-analysis',
    provenance: clone(provenance),
    scene: clone(scene),
  })
  const validate = (candidate, pack) => validateDemoCandidate(pack, candidate, {
    repoVersion: pack.repo.commit,
    analysisHash: 'batch4-2-analysis',
  })
  const hasCode = (result, code) => result.issues.some((issue) => issue.code === code)
  const run = (name, fn) => {
    try {
      fn()
      results.push({ name, ok: true })
    } catch (error) {
      failures.push({ name, error: error instanceof Error ? error.message : String(error) })
      results.push({ name, ok: false, error: failures.at(-1).error })
    }
  }
  const assert = (condition, message) => { if (!condition) throw new Error(message) }
  const expectReady = (candidate, pack) => {
    const result = validate(candidate, pack)
    assert(result.status === 'ready', `expected ready, got ${result.status}: ${JSON.stringify(result.issues)}`)
    assert(result.issues.length === 0, `ready issues not empty: ${JSON.stringify(result.issues)}`)
    return result
  }
  const expectIssue = (candidate, pack, code, allowed = ['degraded', 'rejected']) => {
    const result = validate(candidate, pack)
    assert(allowed.includes(result.status), `expected ${allowed.join('/')}, got ${result.status}: ${JSON.stringify(result.issues)}`)
    assert(hasCode(result, code), `missing ${code}: ${JSON.stringify(result.issues)}`)
    return result
  }
  const eachCandidate = (fn) => {
    for (const repo of repos) fn(repo, packs[repo], candidates[repo])
  }
  const findAction = (kind) => {
    for (const repo of repos) {
      for (const step of candidates[repo].scene.steps) {
        const action = step.actions.find((item) => item.kind === kind)
        if (action) return { repo, pack: packs[repo], candidate: candidates[repo], step, action }
      }
    }
    throw new Error(`No ${kind} action found in four repositories`)
  }
  const findFlow = (direction) => {
    for (const repo of repos) {
      for (const step of candidates[repo].scene.steps) {
        const action = step.actions.find((item) => item.kind === 'flow' && item.direction === direction)
        if (action) return { repo, pack: packs[repo], candidate: candidates[repo], step, action }
      }
    }
    throw new Error(`No ${direction} flow found in four repositories`)
  }
  const findStepWithRows = (minimum) => {
    for (const repo of repos) {
      for (const step of candidates[repo].scene.steps) {
        if (step.panel.filter((row) => row.kind !== 'metrics').length >= minimum) {
          return { repo, pack: packs[repo], candidate: candidates[repo], step }
        }
      }
    }
    throw new Error(`No step with ${minimum} non-metrics rows`)
  }
  const narrationCandidate = () => {
    const pack = packs.zustand
    const source = candidates.zustand.scene.steps[0]
    const focus = clone(source.actions.find((item) => item.kind === 'focus'))
    const step = {
      id: source.id,
      moduleId: source.moduleId,
      title: '合成 narration 负例基线',
      tier: 'narration',
      actions: [focus],
      panel: clone(source.panel.filter((row) => row.kind === 'metrics' || row.kind === 'evidenceOnly'))
        .map((row) => row.kind === 'evidenceOnly' ? { ...row, text: '合成 narration 负例基线' } : row),
      camera: { focusModuleIds: [source.moduleId, ...focus.neighbors], zoom: 1 },
      durationMs: 1600 + 420,
    }
    const scene = { repoCommit: pack.repo.commit, steps: [step], capabilities: [] }
    scene.capabilities = detectCapabilities(pack, scene.steps)
    const candidate = candidateFor(pack, scene)
    expectReady(candidate, pack)
    return { candidate, pack, step }
  }
  const firstCitation = (pack) => {
    for (const step of pack.learningPath?.steps ?? []) {
      if (step.evidence?.[0]) return step.evidence[0]
    }
    throw new Error('No learningPath citation found')
  }
  const validExpand = (pack, step) => {
    const module = pack.modules.find((item) => item.id === step.moduleId)
    const ref = module?.keySymbols?.[0]
    const symbol = ref && pack.symbols.find((item) => item.name === ref.name && item.path === ref.path && item.line === ref.line)
    assert(symbol, 'No valid keySymbol for narration expand negative')
    const anchor = pack.source[symbol.path].split('\n')[symbol.line - 1]
    assert(anchor && anchor.trim(), 'No non-empty source anchor for narration expand negative')
    const cite = { path: symbol.path, startLine: symbol.line, endLine: symbol.line, anchor, repoVersion: pack.repo.commit }
    return {
      action: { kind: 'expand', moduleId: step.moduleId, symbols: [{ name: symbol.name, path: symbol.path, line: symbol.line, endLine: symbol.endLine }] },
      row: { kind: 'structure', text: anchor, evidence: { cite, where: 'acceptance:narration-expand' } },
    }
  }

  for (const repo of repos) {
    const response = await fetch(`/data/${repo}/pack.json`)
    assert(response.ok, `${repo} pack fetch failed: ${response.status}`)
    packs[repo] = await response.json()
    candidates[repo] = candidateFor(packs[repo])
  }

  eachCandidate((repo, pack, candidate) => {
    run(`${repo}: buildScene candidate is ready`, () => expectReady(candidate, pack))
    run(`${repo}: deterministic`, () => {
      const first = validate(candidate, pack)
      const second = validate(candidate, pack)
      assert(JSON.stringify(first) === JSON.stringify(second), 'same input produced different results')
    })
    run(`${repo}: input unchanged`, () => {
      const before = JSON.stringify(candidate)
      validate(candidate, pack)
      assert(JSON.stringify(candidate) === before, 'candidate was mutated')
    })
  })

  run('provenance: qca rejected', () => {
    const candidate = clone(candidates.zustand)
    candidate.provenance.kind = 'qca'
    expectIssue(candidate, packs.zustand, 'provenance_kind_invalid', ['rejected'])
  })
  run('provenance: mock rejected', () => {
    const candidate = clone(candidates.zustand)
    candidate.provenance.kind = 'mock'
    expectIssue(candidate, packs.zustand, 'provenance_kind_invalid', ['rejected'])
  })
  run('provenance: missing field rejected', () => {
    const candidate = clone(candidates.zustand)
    delete candidate.provenance.model
    expectIssue(candidate, packs.zustand, 'provenance_field_missing', ['rejected'])
  })
  run('version: repoVersion rejected', () => {
    const candidate = clone(candidates.zustand)
    candidate.repoVersion = '__wrong__'
    expectIssue(candidate, packs.zustand, 'repo_version_mismatch', ['rejected'])
  })
  run('version: analysisHash rejected', () => {
    const candidate = clone(candidates.zustand)
    candidate.analysisHash = '__wrong__'
    expectIssue(candidate, packs.zustand, 'analysis_hash_mismatch', ['rejected'])
  })
  run('version: scene commit rejected', () => {
    const candidate = clone(candidates.zustand)
    candidate.scene.repoCommit = '__wrong__'
    expectIssue(candidate, packs.zustand, 'scene_commit_mismatch', ['rejected'])
  })
  run('metrics: reordered steps recomputed', () => {
    const candidate = clone(candidates.zustand)
    assert(candidate.scene.steps.length >= 2, 'need at least two steps')
    candidate.scene.steps.reverse()
    expectIssue(candidate, packs.zustand, 'metrics_recomputed')
  })
  run('structure: ghost module rejected', () => {
    const candidate = clone(candidates.zustand)
    candidate.scene.steps[0].moduleId = '__ghost_module__'
    expectIssue(candidate, packs.zustand, 'focus_module_missing', ['rejected'])
  })
  run('structure: ghost relation edge degraded', () => {
    const candidate = clone(candidates.zustand)
    candidate.scene.steps[0].actions[0].relationEdgeIds.push('__ghost_edge__')
    expectIssue(candidate, packs.zustand, 'action_closed_set_violation')
  })
  run('structure: flow wrong direction degraded', () => {
    const { candidate, pack, step, action } = findAction('flow')
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    const flow = target.actions.find((item) => item.kind === 'flow')
    flow.direction = flow.direction === 'out' ? 'in' : 'out'
    expectIssue(changed, pack, 'action_closed_set_violation')
    assert(action.direction !== flow.direction, 'flow direction was not changed')
  })
  run('structure: expand from another module degraded', () => {
    const { candidate, pack, step } = findAction('expand')
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    target.actions.find((item) => item.kind === 'expand').moduleId = pack.modules.find((item) => item.id !== step.moduleId)?.id ?? '__other_module__'
    expectIssue(changed, pack, 'action_closed_set_violation')
  })
  run('semantic: invoke citation mismatch degraded', () => {
    const { candidate, pack, step } = findAction('invoke')
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    target.actions.find((item) => item.kind === 'invoke').at.cite = clone(firstCitation(pack))
    expectIssue(changed, pack, 'action_evidence_invalid')
  })
  run('semantic: fake stateDelta degraded', () => {
    const { candidate, pack, step } = findAction('stateDelta')
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    target.actions.find((item) => item.kind === 'stateDelta').from = '__fake_state__'
    expectIssue(changed, pack, 'action_evidence_invalid')
  })
  run('semantic: branch citation mismatch degraded', () => {
    const { candidate, pack, step } = findAction('branch')
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    target.actions.find((item) => item.kind === 'branch').at.cite = clone(firstCitation(pack))
    expectIssue(changed, pack, 'action_evidence_invalid')
  })
  run('semantic: empty branch arms degraded', () => {
    const { candidate, pack, step } = findAction('branch')
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    target.actions.find((item) => item.kind === 'branch').arms = []
    expectIssue(changed, pack, 'action_evidence_invalid')
  })
  run('pairing: missing calls panel degraded', () => {
    const { candidate, pack, step, action } = findAction('invoke')
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    const key = (cite) => [cite.path, cite.startLine, cite.endLine, cite.repoVersion, cite.anchor ?? ''].join('|')
    target.panel = target.panel.filter((row) => !(row.kind === 'calls' && key(row.evidence.cite) === key(action.at.cite)))
    expectIssue(changed, pack, 'action_evidence_invalid')
  })
  run('pairing: missing flow structure degraded', () => {
    const { candidate, pack, step } = findAction('flow')
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    const index = target.panel.findIndex((row) => row.kind === 'structure')
    assert(index >= 0, 'flow step has no structure panel')
    target.panel.splice(index, 1)
    expectIssue(changed, pack, 'action_evidence_invalid')
  })
  run('pairing: orphan structure degraded', () => {
    const { candidate, pack, step } = findStepWithRows(1)
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    const source = target.panel.find((row) => row.kind !== 'metrics')
    target.panel.push({ kind: 'structure', text: source.text, evidence: clone(source.evidence) })
    expectIssue(changed, pack, 'panel_orphan_structure')
  })
  run('limit: outgoing flow clipped', () => {
    const { candidate, pack, step } = findFlow('out')
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    const flow = target.actions.find((item) => item.kind === 'flow' && item.direction === 'out')
    target.actions = [target.actions[0], ...Array.from({ length: 5 }, () => clone(flow))]
    const result = expectIssue(changed, pack, 'action_limit_exceeded')
    assert(result.scene.steps.find((item) => item.id === step.id).actions.filter((item) => item.kind === 'flow' && item.direction === 'out').length <= 4, 'outgoing flow limit not enforced')
  })
  run('limit: incoming flow clipped', () => {
    const { candidate, pack, step } = findFlow('in')
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    const flow = target.actions.find((item) => item.kind === 'flow' && item.direction === 'in')
    target.actions = [target.actions[0], ...Array.from({ length: 5 }, () => clone(flow))]
    const result = expectIssue(changed, pack, 'action_limit_exceeded')
    assert(result.scene.steps.find((item) => item.id === step.id).actions.filter((item) => item.kind === 'flow' && item.direction === 'in').length <= 4, 'incoming flow limit not enforced')
  })
  run('limit: invoke clipped', () => {
    const { candidate, pack, step } = findAction('invoke')
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    const invoke = target.actions.find((item) => item.kind === 'invoke')
    target.actions = [target.actions[0], ...Array.from({ length: 3 }, () => clone(invoke))]
    const result = expectIssue(changed, pack, 'action_limit_exceeded')
    assert(result.scene.steps.find((item) => item.id === step.id).actions.filter((item) => item.kind === 'invoke').length <= 2, 'invoke limit not enforced')
  })
  run('limit: stateDelta clipped', () => {
    const { candidate, pack, step } = findAction('stateDelta')
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    const state = target.actions.find((item) => item.kind === 'stateDelta')
    target.actions = [target.actions[0], ...Array.from({ length: 3 }, () => clone(state))]
    const result = expectIssue(changed, pack, 'action_limit_exceeded')
    assert(result.scene.steps.find((item) => item.id === step.id).actions.filter((item) => item.kind === 'stateDelta').length <= 2, 'stateDelta limit not enforced')
  })
  run('limit: expand cumulative symbols clipped', () => {
    const { candidate, pack, step } = findAction('expand')
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    const expand = target.actions.find((item) => item.kind === 'expand')
    target.actions = [target.actions[0], ...Array.from({ length: 4 }, () => clone(expand))]
    const result = expectIssue(changed, pack, 'action_limit_exceeded')
    const count = result.scene.steps.find((item) => item.id === step.id).actions
      .filter((item) => item.kind === 'expand').reduce((sum, item) => sum + item.symbols.length, 0)
    assert(count <= 3, 'expand cumulative symbol limit not enforced')
  })
  run('limit: branch clipped', () => {
    const { candidate, pack, step } = findAction('branch')
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    const branch = target.actions.find((item) => item.kind === 'branch')
    target.actions = [target.actions[0], ...Array.from({ length: 2 }, () => clone(branch))]
    const result = expectIssue(changed, pack, 'action_limit_exceeded')
    assert(result.scene.steps.find((item) => item.id === step.id).actions.filter((item) => item.kind === 'branch').length <= 1, 'branch limit not enforced')
  })
  run('narration: events removed with issue', () => {
    const { candidate, pack, step } = narrationCandidate()
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    const cite = firstCitation(pack)
    const anchor = pack.source[cite.path].split('\n')[cite.startLine - 1]
    target.panel.push({ kind: 'events', text: anchor, evidence: { cite: clone(cite), where: 'acceptance:narration-event' } })
    const result = expectIssue(changed, pack, 'panel_evidence_invalid')
    assert(result.scene.steps.find((item) => item.id === step.id).panel.every((row) => row.kind !== 'events'), 'narration events were not removed')
  })
  run('narration: expand removed with issue', () => {
    const { candidate, pack, step } = narrationCandidate()
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    const { action, row } = validExpand(pack, target)
    target.actions.push(action)
    target.panel.push(row)
    const result = expectIssue(changed, pack, 'action_closed_set_violation')
    assert(result.scene.steps.find((item) => item.id === step.id).actions.every((item) => item.kind !== 'expand'), 'narration expand was not removed')
  })
  run('flow: payloadLabel normalized with issue', () => {
    const { candidate, pack, step } = findAction('flow')
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    target.actions.find((item) => item.kind === 'flow').payloadLabel = '__wrong_payload__'
    expectIssue(changed, pack, 'action_evidence_invalid')
  })
  run('focus: neighbor order normalized with issue', () => {
    let found = false
    for (const repo of repos) {
      for (const step of candidates[repo].scene.steps) {
        const focus = step.actions[0]
        if (focus.neighbors.length >= 2) {
          const changed = clone(candidates[repo])
          const target = changed.scene.steps.find((item) => item.id === step.id)
          target.actions[0].neighbors.reverse()
          expectIssue(changed, packs[repo], 'action_closed_set_violation')
          found = true
          break
        }
      }
      if (found) break
    }
    assert(found, 'No focus with at least two neighbors')
  })
  run('focus: duplicate relation edge normalized with issue', () => {
    let found = false
    for (const repo of repos) {
      for (const step of candidates[repo].scene.steps) {
        if (step.actions[0].relationEdgeIds.length > 0) {
          const changed = clone(candidates[repo])
          const target = changed.scene.steps.find((item) => item.id === step.id)
          target.actions[0].relationEdgeIds.push(target.actions[0].relationEdgeIds[0])
          expectIssue(changed, packs[repo], 'action_closed_set_violation')
          found = true
          break
        }
      }
      if (found) break
    }
    assert(found, 'No focus relation edge to duplicate')
  })
  run('evidence: invoke where normalized with issue', () => {
    const { candidate, pack, step } = findAction('invoke')
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    target.actions.find((item) => item.kind === 'invoke').at.where = '__wrong_where__'
    expectIssue(changed, pack, 'panel_evidence_invalid')
  })
  run('evidence: stateDelta where normalized with issue', () => {
    const { candidate, pack, step } = findAction('stateDelta')
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    const state = target.actions.find((item) => item.kind === 'stateDelta')
    state.init.where = '__wrong_init_where__'
    state.update.where = '__wrong_update_where__'
    expectIssue(changed, pack, 'panel_evidence_invalid')
  })
  run('evidence: branch where normalized with issue', () => {
    const { candidate, pack, step } = findAction('branch')
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    target.actions.find((item) => item.kind === 'branch').at.where = '__wrong_where__'
    expectIssue(changed, pack, 'panel_evidence_invalid')
  })
  run('panel: row order normalized with issue', () => {
    const { candidate, pack, step } = findStepWithRows(2)
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    const indices = target.panel.map((row, index) => row.kind === 'metrics' ? -1 : index).filter((index) => index >= 0)
    ;[target.panel[indices[0]], target.panel[indices[1]]] = [target.panel[indices[1]], target.panel[indices[0]]]
    expectIssue(changed, pack, 'panel_evidence_invalid')
  })
  run('citation: all evidenceOnly bad paths removed', () => {
    const { candidate, pack, step } = findStepWithRows(1)
    const changed = clone(candidate)
    const target = changed.scene.steps.find((item) => item.id === step.id)
    const evidenceRows = target.panel.filter((row) => row.kind === 'evidenceOnly')
    assert(evidenceRows.length > 0, 'No evidenceOnly rows')
    for (const row of evidenceRows) row.evidence.cite.path = '__bad_path__'
    const result = expectIssue(changed, pack, 'panel_evidence_invalid')
    assert(result.scene.steps.find((item) => item.id === step.id).panel.every((row) => row.kind !== 'evidenceOnly'), 'bad evidenceOnly rows were not all removed')
  })

  const summary = { check: 'V0.5C-batch4-2', passed: failures.length === 0, total: results.length, passedCount: results.length - failures.length, failures, results }
  globalThis.__V05C_BATCH4_2__ = summary
  console.table(results)
  console.log(JSON.stringify(summary))
  if (!summary.passed) console.error('V0.5C-batch4-2 FAIL')
  else console.log('V0.5C-batch4-2 PASS')
})().catch((error) => {
  const summary = { check: 'V0.5C-batch4-2', passed: false, fatal: error instanceof Error ? error.stack : String(error) }
  globalThis.__V05C_BATCH4_2__ = summary
  console.error(summary)
})
