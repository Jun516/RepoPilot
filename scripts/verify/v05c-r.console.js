;(async () => {
  const github = await import('/src/lib/import/github.ts')
  const preflightLib = await import('/src/lib/import/preflight.ts')
  const content = await import('/src/lib/import/content.ts')
  const jobLib = await import('/src/lib/import/job.ts')
  const storage = await import('/src/lib/import/storage.ts')
  const { DEFAULT_IMPORT_FILTERS } = await import('/src/lib/import/types.ts')

  const results = []
  const failures = []
  const assert = (condition, message) => { if (!condition) throw new Error(message) }
  const run = async (name, fn) => {
    try {
      const details = await fn()
      results.push({ name, ok: true, details: details ?? null })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      failures.push({ name, error: message })
      results.push({ name, ok: false, error: message })
    }
  }
  const tick = () => new Promise((resolve) => setTimeout(resolve, 0))
  const waitFor = async (predicate, message, timeoutMs = 3000) => {
    const started = Date.now()
    while (!predicate()) {
      if (Date.now() - started > timeoutMs) throw new Error(message)
      await new Promise((resolve) => setTimeout(resolve, 25))
    }
  }
  const bytes = (source) => new TextEncoder().encode(source).byteLength
  const fixtureId = crypto.randomUUID().slice(0, 8)
  const fixtureRepo = {
    id: 1,
    owner: 'repopilot-fixture',
    name: `cr-${fixtureId}`,
    fullName: `repopilot-fixture/cr-${fixtureId}`,
    url: 'https://api.github.com/repos/repopilot-fixture/cr',
    htmlUrl: 'https://github.com/repopilot-fixture/cr',
    description: '[fixture] C-R acceptance only',
    language: 'TypeScript',
    sizeKb: 128,
    stars: 0,
    defaultBranch: 'main',
    license: 'MIT',
    private: false,
    archived: false,
    updatedAt: '2026-11-28T00:00:00Z',
  }
  const fixtureCommit = 'a'.repeat(40)
  const makeSnapshot = (count = 6, overrides = {}) => {
    const files = Array.from({ length: count }, (_, index) => {
      const path = `src/file-${String(index).padStart(2, '0')}.ts`
      const source = `export const fixture${index} = '${fixtureId}-${index}'\n`
      return { path, source, bytes: bytes(source) }
    })
    const tree = files.map((file) => ({ path: file.path, mode: '100644', type: 'blob', size: file.bytes }))
    return { repo: { ...fixtureRepo, ...overrides.repo }, commit: fixtureCommit, ref: 'main', tree, truncated: false, files }
  }
  const cleanupKeys = new Set()
  const originalFetch = globalThis.fetch.bind(globalThis)

  await run('UI: home entry opens a body-portal dialog without adding a top tab', async () => {
    const homeTab = [...document.querySelectorAll('.tabs .tab')].find((node) => node.textContent?.includes('首页'))
    homeTab?.click()
    await waitFor(() => Boolean(document.querySelector('.home-import')), 'home import entry not found')
    const tabCount = document.querySelectorAll('.tabs .tab').length
    assert(tabCount === 6, `expected 6 existing top tabs, got ${tabCount}`)
    document.querySelector('.home-import').click()
    await waitFor(() => Boolean(document.querySelector('.import-dialog')), 'import dialog did not open')
    const overlay = document.querySelector('.import-overlay')
    assert(overlay?.parentElement === document.body, 'import overlay is not portaled to body')
    assert(getComputedStyle(overlay).position === 'fixed', 'import overlay is not fixed')
    assert(document.querySelectorAll('.import-tabs [role="tab"]').length === 3, 'expected three import modes')
    assert(document.querySelector('.import-mode-note')?.textContent?.includes('BYOK 完整模式'), 'mode distinction missing')
    document.querySelector('.import-close').click()
    await waitFor(() => !document.querySelector('.import-dialog'), 'import dialog did not close')
    return { tabCount }
  })

  await run('links: root, tree, tag and commit links parse; invalid hosts reject', () => {
    const root = github.parseGithubLink('https://github.com/pmndrs/zustand')
    assert(root.owner === 'pmndrs' && root.repo === 'zustand', 'root link parsed incorrectly')
    const scoped = github.parseGithubLink('https://github.com/pmndrs/zustand/tree/v5.1.0/src/core')
    assert(scoped.ref === 'v5.1.0' && scoped.scopeRoot === 'src/core', 'tree link lost ref or scope')
    const tagged = github.parseGithubLink('https://github.com/pmndrs/zustand/tag/v5.1.0')
    assert(tagged.ref === 'v5.1.0', 'tag link lost ref')
    const committed = github.parseGithubLink(`https://github.com/pmndrs/zustand/commit/${fixtureCommit}`)
    assert(committed.ref === fixtureCommit, 'commit link lost SHA')
    for (const value of ['https://example.com/a/b', 'https://github.com/only-owner', 'https://github.com/a/b/pull/1']) {
      let rejected = false
      try { github.parseGithubLink(value) } catch (error) { rejected = error instanceof github.GithubRequestError && error.code === 'invalid_link' }
      assert(rejected, `invalid link accepted: ${value}`)
    }
  })

  await run('filter: extensions, configs, exclusions, symlink, gitlink and size reasons are deterministic', () => {
    const largeBytes = DEFAULT_IMPORT_FILTERS.maxFileBytes + 1
    const snapshot = makeSnapshot(2)
    snapshot.tree.push(
      { path: 'src/nested/helper.py', mode: '100644', type: 'blob', size: 10 },
      { path: 'src/package.json', mode: '100644', type: 'blob', size: 20 },
      { path: 'src/readme.md', mode: '100644', type: 'blob', size: 30 },
      { path: 'src/node_modules/dep/index.ts', mode: '100644', type: 'blob', size: 40 },
      { path: 'src/large.ts', mode: '100644', type: 'blob', size: largeBytes },
      { path: 'src/link.ts', mode: '120000', type: 'blob', size: 50 },
      { path: 'src/submodule', mode: '160000', type: 'commit' },
      { path: 'src/folder', mode: '040000', type: 'tree' },
    )
    const filtered = preflightLib.filterGithubTree(snapshot, 'src')
    assert(filtered.entries.some((entry) => entry.path === 'src/nested/helper.py'), 'Python source missing')
    assert(filtered.entries.some((entry) => entry.path === 'src/package.json'), 'scoped config missing')
    assert(!filtered.entries.some((entry) => entry.path.includes('node_modules')), 'excluded directory leaked')
    for (const reason of ['unsupported_or_excluded', 'file_too_large', 'symlink', 'gitlink']) {
      assert(filtered.skipped.some((entry) => entry.reason === reason), `missing skip reason ${reason}`)
    }
    assert(filtered.skipped.find((entry) => entry.path === 'src/submodule').bytes === 0, 'gitlink polluted byte total')
    const again = preflightLib.filterGithubTree(snapshot, 'src')
    assert(JSON.stringify(again) === JSON.stringify(filtered), 'filter result is not deterministic')
  })

  await run('preflight: GitHub identity, hashes, commit lock and scope separation', async () => {
    const snapshot = makeSnapshot(3)
    const root = await preflightLib.preflightGithub(snapshot)
    const scoped = await preflightLib.preflightGithub(snapshot, 'src/nested')
    cleanupKeys.add(root.reuseKey)
    cleanupKeys.add(scoped.reuseKey)
    assert(root.status === 'ready', `fixture preflight blocked: ${JSON.stringify(root.issues)}`)
    assert(root.repoKey === fixtureRepo.fullName.toLowerCase(), 'repo identity was not normalized')
    assert(root.repoVersion === fixtureCommit && root.displayVersion.includes(fixtureCommit), 'full commit was not locked')
    assert(root.reuseKey !== scoped.reuseKey && root.scopeHash !== scoped.scopeHash, 'different scopes share a reuse key')
    assert(root.filterHash.length === 64 && root.parserConfigHash.length === 64 && root.scopeHash.length === 64 && root.reuseKey.length === 64, 'identity hashes are not SHA-256 hex')
    const repeated = await preflightLib.preflightGithub(snapshot)
    assert(repeated.reuseKey === root.reuseKey, 'same input produced a different reuse key')
  })

  await run('preflight: unknown GitHub license, no sources and repository size block independently', async () => {
    const noLicense = await preflightLib.preflightGithub(makeSnapshot(1, { repo: { license: null } }))
    assert(noLicense.status === 'blocked' && noLicense.issues.some((issue) => issue.code === 'license_unknown' && issue.severity === 'blocking'), 'unknown GitHub license did not block')
    const emptySnapshot = makeSnapshot(0)
    emptySnapshot.tree.push({ path: 'README.md', mode: '100644', type: 'blob', size: 10 })
    const empty = await preflightLib.preflightGithub(emptySnapshot)
    assert(empty.status === 'blocked' && empty.issues.some((issue) => issue.code === 'no_sources'), 'no-source repository did not block')
    const oversizedRepo = await preflightLib.preflightGithub(makeSnapshot(1, { repo: { sizeKb: DEFAULT_IMPORT_FILTERS.maxRepositoryKb + 1 } }))
    assert(oversizedRepo.status === 'blocked' && oversizedRepo.issues.some((issue) => issue.code === 'repository_size_limit'), 'repository size limit did not block')
    const archived = await preflightLib.preflightGithub(makeSnapshot(1, { repo: { archived: true } }))
    assert(archived.status === 'ready' && archived.issues.some((issue) => issue.code === 'archived_repository' && issue.severity === 'warning'), 'archived repository warning is incorrect')
  })

  await run('preflight: local content identity is order-independent and license is only a warning', async () => {
    const snapshot = makeSnapshot(2)
    const input = { name: '[fixture] local folder', files: snapshot.files }
    const first = await preflightLib.preflightLocal(input)
    const second = await preflightLib.preflightLocal({ ...input, files: [...input.files].reverse() })
    cleanupKeys.add(first.reuseKey)
    assert(first.status === 'ready', `local fixture blocked: ${JSON.stringify(first.issues)}`)
    assert(first.repoVersion === second.repoVersion && first.reuseKey === second.reuseKey, 'local identity depends on input order or folder label')
    assert(first.repoVersion.length === 64, 'local repoVersion is not a content SHA-256')
    assert(first.issues.some((issue) => issue.code === 'license_unknown' && issue.severity === 'warning'), 'local license warning missing')
    assert(!first.issues.some((issue) => issue.code === 'license_unknown' && issue.severity === 'blocking'), 'local license warning incorrectly blocks')
  })

  await run('limits: 50,000 lines is a hard ceiling and lower limits block without truncation', async () => {
    const snapshot = makeSnapshot(1)
    snapshot.files[0].source = Array.from({ length: 50_001 }, (_, index) => `const line${index} = ${index}`).join('\n')
    snapshot.files[0].bytes = bytes(snapshot.files[0].source)
    let hardRejected = false
    try {
      await preflightLib.preflightLocal({ name: '[fixture] lines', files: snapshot.files, filters: { ...DEFAULT_IMPORT_FILTERS, maxLines: 50_001 } })
    } catch (error) {
      hardRejected = error instanceof Error && error.message.includes('硬上限')
    }
    assert(hardRejected, 'maxLines above 50,000 was accepted')
    const lower = await preflightLib.preflightLocal({ name: '[fixture] lines', files: snapshot.files, filters: { ...DEFAULT_IMPORT_FILTERS, maxLines: 50_000 } })
    assert(lower.status === 'blocked' && lower.issues.some((issue) => issue.code === 'line_limit'), '50,001-line source did not block')
    assert(lower.localFiles.length === 1 && lower.candidatePaths.length === 1, 'oversized source was silently truncated')
  })

  await run('raw: concurrency is capped at 8 and file progress is real and monotonic', async () => {
    const snapshot = makeSnapshot(20)
    const entries = snapshot.files.map((file) => ({ path: file.path, bytes: file.bytes, included: true }))
    let active = 0
    let maxActive = 0
    let calls = 0
    globalThis.fetch = async (_url, options) => {
      calls += 1
      active += 1
      maxActive = Math.max(maxActive, active)
      await new Promise((resolve) => setTimeout(resolve, 12))
      active -= 1
      const path = new URL(_url).pathname.split('/').slice(4).join('/')
      const file = snapshot.files.find((item) => item.path === path)
      assert(file, `unexpected raw path ${path}`)
      return new Response(file.source, { status: 200, headers: { etag: '"fixture-etag"' } })
    }
    const progress = []
    const files = await content.fetchGithubSources({
      owner: fixtureRepo.owner,
      repo: fixtureRepo.name,
      commit: fixtureCommit,
      entries,
      cached: new Map(),
      signal: new AbortController().signal,
      onProgress: (completed, total) => progress.push({ completed, total }),
    })
    assert(maxActive === 8, `expected max concurrency 8, got ${maxActive}`)
    assert(calls === 20 && files.length === 20, 'raw file count mismatch')
    assert(progress.every((item, index) => item.total === 20 && (index === 0 || item.completed >= progress[index - 1].completed)), 'progress regressed or used a false total')
    assert(progress.at(-1).completed === 20, 'final progress is incomplete')
    assert(files.every((file) => file.contentHash?.length === 64 && file.etag === '"fixture-etag"'), 'raw hash or ETag missing')
  })

  await run('cancel: queued raw requests stop and late responses never write', async () => {
    const snapshot = makeSnapshot(20)
    const entries = snapshot.files.map((file) => ({ path: file.path, bytes: file.bytes, included: true }))
    const controller = new AbortController()
    let calls = 0
    globalThis.fetch = (_url, options) => new Promise((_resolve, reject) => {
      calls += 1
      options.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
    })
    const pending = content.fetchGithubSources({ owner: 'fixture', repo: 'cancel', commit: fixtureCommit, entries, cached: new Map(), signal: controller.signal, concurrency: 2 })
    await waitFor(() => calls === 2, 'two raw workers did not start')
    controller.abort()
    let error = null
    try { await pending } catch (caught) { error = caught }
    assert(error instanceof content.ContentRequestError && error.code === 'cancelled', 'queued cancellation did not map to cancelled')
    assert(calls === 2, `queued requests leaked after cancellation: ${calls}`)

    const lateController = new AbortController()
    let release
    let lateCalls = 0
    let writes = 0
    globalThis.fetch = () => {
      lateCalls += 1
      return new Promise((resolve) => { release = () => resolve(new Response(snapshot.files[0].source, { status: 200 })) })
    }
    const latePending = content.fetchGithubSources({
      owner: 'fixture', repo: 'late', commit: fixtureCommit, entries: entries.slice(0, 2), cached: new Map(), signal: lateController.signal, concurrency: 1,
      onFile: async () => { writes += 1 },
    })
    await waitFor(() => lateCalls === 1, 'late-response request did not start')
    lateController.abort()
    release()
    let lateError = null
    try { await latePending } catch (caught) { lateError = caught }
    assert(lateError?.code === 'cancelled', 'late response was not rejected as cancelled')
    assert(lateCalls === 1 && writes === 0, 'late response issued another request or wrote a file')
  })

  await run('retry: 5xx retries at most three times; 404 never retries', async () => {
    const snapshot = makeSnapshot(1)
    const entries = [{ path: snapshot.files[0].path, bytes: snapshot.files[0].bytes, included: true }]
    let calls = 0
    globalThis.fetch = async () => { calls += 1; return new Response('', { status: 503 }) }
    let error = null
    try {
      await content.fetchGithubSources({ owner: 'fixture', repo: 'retry', commit: fixtureCommit, entries, cached: new Map(), signal: new AbortController().signal })
    } catch (caught) { error = caught }
    assert(error instanceof content.ContentRequestError && error.code === 'raw_unavailable' && error.retryable, '5xx did not end as retryable raw_unavailable')
    assert(calls === 3, `expected exactly 3 attempts, got ${calls}`)
    calls = 0
    globalThis.fetch = async () => { calls += 1; return new Response('', { status: 404 }) }
    error = null
    try {
      await content.fetchGithubSources({ owner: 'fixture', repo: 'missing', commit: fixtureCommit, entries, cached: new Map(), signal: new AbortController().signal })
    } catch (caught) { error = caught }
    assert(error?.code === 'file_not_found' && calls === 1, '404 was retried or mapped incorrectly')
  })

  await run('raw: actual bytes must match the locked tree entry', async () => {
    const snapshot = makeSnapshot(1)
    globalThis.fetch = async () => new Response(`${snapshot.files[0].source}\n`, { status: 200 })
    let error = null
    try {
      await content.fetchGithubSources({
        owner: 'fixture', repo: 'size', commit: fixtureCommit,
        entries: [{ path: snapshot.files[0].path, bytes: snapshot.files[0].bytes, included: true }],
        cached: new Map(), signal: new AbortController().signal,
      })
    } catch (caught) { error = caught }
    assert(error instanceof content.ContentRequestError && error.code === 'size_changed', 'tree/content byte mismatch was accepted')
  })

  let jobPreflight
  await run('job: same reuse key rejects concurrent jobs; cancellation checkpoints completed files', async () => {
    const snapshot = makeSnapshot(6)
    jobPreflight = await preflightLib.preflightGithub(snapshot)
    cleanupKeys.add(jobPreflight.reuseKey)
    let calls = 0
    globalThis.fetch = async (url) => {
      calls += 1
      await new Promise((resolve) => setTimeout(resolve, 30))
      const path = new URL(url).pathname.split('/').slice(4).join('/')
      const file = snapshot.files.find((item) => item.path === path)
      return new Response(file.source, { status: 200 })
    }
    let controller
    let cancelRequested = false
    const updates = []
    controller = jobLib.startImportJob({
      preflight: jobPreflight,
      onUpdate: (update) => {
        updates.push(update)
        if (update.progress.stage === 'fetch' && update.progress.completed >= 2 && !cancelRequested) {
          cancelRequested = true
          controller.cancel()
        }
      },
    })
    assert(jobLib.hasActiveImport(jobPreflight.reuseKey), 'active job was not registered')
    let duplicateRejected = false
    try { jobLib.startImportJob({ preflight: jobPreflight }) } catch (error) { duplicateRejected = error instanceof Error && error.message.includes('已有导入任务') }
    assert(duplicateRejected, 'same reuse key allowed a concurrent job')
    const cancelled = await controller.promise
    assert(cancelled.status === 'cancelled' && cancelled.resumable, 'cancellation did not preserve a resumable job')
    assert(cancelled.progress.indeterminate, 'raw fetch displayed a determinate percentage')
    const cached = await storage.getCachedFiles(jobPreflight.reuseKey)
    const checkpoint = await storage.getImportCheckpoint(jobPreflight.reuseKey)
    assert(cached.size >= 2 && cached.size <= 6, `unexpected cached file count ${cached.size}`)
    assert(checkpoint?.completedPaths.length >= 2 && checkpoint.completedPaths.length <= cached.size, 'checkpoint does not match reusable cached files')
    assert(checkpoint.completedPaths.every((path) => cached.has(path)), 'checkpoint contains a path without a reusable cached file')
    assert(updates.some((update) => update.progress.completed > 0 && update.progress.indeterminate), 'real file count was not reported with indeterminate progress')
    assert(calls <= 6, 'cancelled job fetched more than the locked candidate list')
    return { cached: cached.size, calls }
  })

  await run('job: resume fetches only missing files and publishes a complete snapshot', async () => {
    assert(jobPreflight, 'checkpoint preflight missing')
    const snapshot = makeSnapshot(6)
    const cachedBefore = await storage.getCachedFiles(jobPreflight.reuseKey)
    let calls = 0
    globalThis.fetch = async (url) => {
      calls += 1
      const path = new URL(url).pathname.split('/').slice(4).join('/')
      const file = snapshot.files.find((item) => item.path === path)
      return new Response(file.source, { status: 200 })
    }
    const result = await jobLib.startImportJob({ preflight: jobPreflight }).promise
    assert(result.status === 'succeeded', `resume failed: ${JSON.stringify(result.error)}`)
    assert(calls === 6 - cachedBefore.size, `resume requested ${calls} files instead of ${6 - cachedBefore.size}`)
    assert(result.result.files.length === 6, 'resumed snapshot is incomplete')
    assert(result.completedStages.join(',') === 'preflight,fetch,filter,persist', 'C-R ran or skipped an unexpected stage')
    assert(result.pendingStages.join(',') === 'parse,structure,semantic,gate', 'future stages were not left pending')
    assert(result.result.files.every((file) => file.contentHash?.length === 64), 'published file hash missing')
    assert((await storage.getCachedFiles(jobPreflight.reuseKey)).size === 0, 'partial file cache was not cleared after success')
    return { resumedFiles: 6 - cachedBefore.size }
  })

  await run('cache: complete snapshot reuse performs zero raw requests', async () => {
    let rawCalls = 0
    globalThis.fetch = async (url) => {
      if (String(url).startsWith('https://raw.githubusercontent.com/')) rawCalls += 1
      throw new Error('cache reuse must not fetch raw content')
    }
    const result = await jobLib.startImportJob({ preflight: jobPreflight }).promise
    assert(result.status === 'succeeded' && result.result?.files.length === 6, 'complete cache was not reused')
    assert(rawCalls === 0, `cache reuse issued ${rawCalls} raw requests`)
  })

  await run('cache: corrupted content hash forces revalidation and repair', async () => {
    const record = await storage.getImportSource(jobPreflight.reuseKey)
    assert(record, 'complete cache record missing')
    record.snapshot.files[0].source += '\n'
    await storage.saveImportSource(record)
    let rawCalls = 0
    globalThis.fetch = async (url) => {
      rawCalls += 1
      const path = new URL(url).pathname.split('/').slice(4).join('/')
      const file = makeSnapshot(6).files.find((item) => item.path === path)
      return new Response(file.source, { status: 200 })
    }
    const result = await jobLib.startImportJob({ preflight: jobPreflight }).promise
    assert(result.status === 'succeeded', `cache repair failed: ${JSON.stringify(result.error)}`)
    assert(rawCalls === 6, `corrupted snapshot did not force full repair: ${rawCalls} raw calls`)
    const repaired = await storage.getImportSource(jobPreflight.reuseKey)
    assert(repaired.snapshot.files[0].source === makeSnapshot(6).files[0].source, 'cache content was not repaired')
  })

  await run('search: real GitHub metadata honors language, stars and size filters', async () => {
    globalThis.fetch = originalFetch
    const result = await github.searchGithubRepositories({ query: 'zustand state management', language: 'TypeScript', minStars: 100, maxSizeKb: 100_000 })
    assert(result.items.length > 0, 'GitHub search returned no results')
    assert(result.items.every((repo) => !repo.private), 'private repository leaked into public search')
    assert(result.items.every((repo) => repo.language === 'TypeScript'), 'language filter mismatch')
    assert(result.items.every((repo) => repo.stars >= 100), 'minimum stars filter mismatch')
    assert(result.items.every((repo) => repo.sizeKb <= 100_000), 'maximum size filter mismatch')
    return { totalCount: result.totalCount, returned: result.items.length, incomplete: result.incomplete }
  })

  await run('search: pre-aborted requests map to cancelled', async () => {
    const controller = new AbortController()
    controller.abort()
    let error = null
    try {
      await github.searchGithubRepositories({ query: `repopilot-cancel-${fixtureId}`, signal: controller.signal })
    } catch (caught) { error = caught }
    assert(error instanceof github.GithubRequestError && error.code === 'cancelled', 'pre-aborted search was not cancelled')
  })

  await run('real GitHub: zustand v5.1.0 locks the known commit and imports every candidate file', async () => {
    const manifestResponse = await originalFetch('/data/zustand/callgraph-source-51.json')
    assert(manifestResponse.ok, `zustand source manifest unavailable: HTTP ${manifestResponse.status}`)
    const manifest = await manifestResponse.json()
    assert(manifest.fixture === true && manifest.repo?.commit === '9fed2eb2f3af672da9f7bf694b996df3831fc207', 'zustand manifest identity mismatch')
    assert(Array.isArray(manifest.files) && manifest.files.length === 51, 'zustand source manifest must contain the established 51 source files')
    const requiredConfigs = ['package.json', 'tsconfig.json']
    const expectedPaths = [...manifest.files.map((file) => file.path), ...requiredConfigs].sort((a, b) => a.localeCompare(b))
    let rawCalls = 0
    let apiCalls = 0
    globalThis.fetch = async (url, options) => {
      if (String(url).startsWith('https://raw.githubusercontent.com/')) rawCalls += 1
      else if (String(url).startsWith('https://api.github.com/')) apiCalls += 1
      return originalFetch(url, options)
    }
    const link = github.parseGithubLink('https://github.com/pmndrs/zustand/tree/v5.1.0')
    const snapshot = await github.prepareGithubSnapshot(link)
    assert(snapshot.commit === '9fed2eb2f3af672da9f7bf694b996df3831fc207', `unexpected zustand commit ${snapshot.commit}`)
    assert(!snapshot.truncated, 'zustand tree was truncated')
    for (const path of requiredConfigs) assert(snapshot.tree.some((entry) => entry.path === path && entry.type === 'blob'), `required root config missing: ${path}`)
    const realPreflight = await preflightLib.preflightGithub(snapshot)
    assert(realPreflight.status === 'ready', `zustand preflight blocked: ${JSON.stringify(realPreflight.issues)}`)
    assert(realPreflight.candidatePaths.length === 53, `expected 53 zustand candidates (51 sources + 2 root configs), got ${realPreflight.candidatePaths.length}`)
    assert(JSON.stringify(realPreflight.candidatePaths) === JSON.stringify(expectedPaths), 'zustand candidate paths differ from the established source manifest plus root configs')
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('repopilot-imports')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const transaction = database.transaction(['sources', 'checkpoints', 'files', 'analyses'], 'readwrite')
    const cleared = new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
    })
    transaction.objectStore('sources').delete(realPreflight.reuseKey)
    transaction.objectStore('checkpoints').delete(realPreflight.reuseKey)
    transaction.objectStore('analyses').delete(realPreflight.reuseKey)
    const fileStore = transaction.objectStore('files')
    const keysRequest = fileStore.index('reuseKey').getAllKeys(realPreflight.reuseKey)
    keysRequest.onsuccess = () => { for (const key of keysRequest.result) fileStore.delete(key) }
    await cleared
    database.close()
    const progress = []
    const result = await jobLib.startImportJob({ preflight: realPreflight, onUpdate: (update) => progress.push(update) }).promise
    assert(result.status === 'succeeded', `real import failed: ${JSON.stringify(result.error)}`)
    assert(result.result.files.length === 53 && rawCalls === 53, `real import file/raw mismatch ${result.result.files.length}/${rawCalls}`)
    assert(result.result.totalLines <= 50_000, 'real import exceeded the hard line ceiling')
    assert(progress.filter((update) => update.progress.stage === 'fetch').every((update) => update.progress.indeterminate), 'real raw fetch showed a determinate percentage')
    assert(apiCalls === 3, `expected metadata + ref + tree API calls, got ${apiCalls}`)
    return { commit: snapshot.commit, files: result.result.files.length, bytes: result.result.totalBytes, lines: result.result.totalLines, apiCalls, rawCalls }
  })

  await run('real GitHub: second import of the same commit and scope reuses IndexedDB', async () => {
    const snapshot = await github.prepareGithubSnapshot(github.parseGithubLink('https://github.com/pmndrs/zustand/tree/v5.1.0'))
    const realPreflight = await preflightLib.preflightGithub(snapshot)
    let rawCalls = 0
    globalThis.fetch = async (url, options) => {
      if (String(url).startsWith('https://raw.githubusercontent.com/')) rawCalls += 1
      return originalFetch(url, options)
    }
    const result = await jobLib.startImportJob({ preflight: realPreflight }).promise
    assert(result.status === 'succeeded' && result.result?.files.length === 53, 'second real import did not reuse the complete 53-file snapshot')
    assert(rawCalls === 0, `second real import issued ${rawCalls} raw requests`)
    return { rawCalls }
  })

  globalThis.fetch = originalFetch
  await run('cleanup: synthetic fixture records are removed without touching real imports', async () => {
    const database = await new Promise((resolve, reject) => {
      const request = indexedDB.open('repopilot-imports')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const transaction = database.transaction(['sources', 'checkpoints', 'files', 'analyses'], 'readwrite')
    const completion = new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
    })
    for (const key of cleanupKeys) {
      transaction.objectStore('sources').delete(key)
      transaction.objectStore('checkpoints').delete(key)
      transaction.objectStore('analyses').delete(key)
      const fileStore = transaction.objectStore('files')
      const keysRequest = fileStore.index('reuseKey').getAllKeys(key)
      keysRequest.onsuccess = () => { for (const fileKey of keysRequest.result) fileStore.delete(fileKey) }
    }
    await completion
    database.close()
    assert(cleanupKeys.size >= 3, 'synthetic cleanup scope was unexpectedly empty')
    return { removedReuseKeys: cleanupKeys.size }
  })

  const summary = {
    passed: failures.length === 0,
    total: results.length,
    passedCount: results.length - failures.length,
    failures,
    results,
  }
  window.__V05C_CR__ = summary
  console.table(results)
  console.log(JSON.stringify(summary, null, 2))
  console.log(failures.length === 0 ? 'V0.5C-C-R PASS' : 'V0.5C-C-R FAIL')
})().catch((error) => {
  const summary = { passed: false, fatal: error instanceof Error ? error.message : String(error) }
  window.__V05C_CR__ = summary
  console.error(summary)
  console.log('V0.5C-C-R FAIL')
})
