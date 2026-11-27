import { useState, useSyncExternalStore, type FormEvent } from 'react'
import {
  clearConfig,
  getConfigSnapshot,
  isConfigReady,
  setConfig,
  subscribeConfig,
  testConnection,
  type ConnectionTestResult,
} from '../lib/agent/session'
import { agentErrorText } from '../lib/agent/types'
import { validateBaseUrl } from '../lib/agent/provider'

// BYOK 设置面板（V0.3A B1）。Key 仅存页面内存（session 模块），刷新清除；提供两级连接测试与一键清除。

type TestState = 'idle' | 'testing' | 'done'

export function AgentSettings({ onSaved }: { onSaved?: () => void }) {
  const saved = useSyncExternalStore(subscribeConfig, getConfigSnapshot)
  const [baseUrl, setBaseUrl] = useState(saved?.baseUrl ?? '')
  const [apiKey, setApiKey] = useState(saved?.apiKey ?? '')
  const [model, setModel] = useState(saved?.model ?? '')
  const [testState, setTestState] = useState<TestState>('idle')
  const [result, setResult] = useState<ConnectionTestResult | null>(null)

  const candidate = { baseUrl, apiKey, model }
  const ready = isConfigReady(candidate)
  const urlInvalid = baseUrl.trim().length > 0 && !validateBaseUrl(baseUrl)

  const save = (e: FormEvent) => {
    e.preventDefault()
    if (!ready) return
    setConfig(candidate)
    onSaved?.()
  }

  const clear = () => {
    clearConfig()
    setBaseUrl('')
    setApiKey('')
    setModel('')
    setResult(null)
    setTestState('idle')
  }

  const runTest = async () => {
    if (!ready || testState === 'testing') return
    setTestState('testing')
    setResult(null)
    const r = await testConnection(candidate)
    setResult(r)
    setTestState('done')
  }

  return (
    <div className="agent-settings">
      <form className="agent-settings-form" onSubmit={save}>
        <label className="agent-field">
          <span>Base URL</span>
          <input
            type="url"
            className="agent-input"
            placeholder="https://your-provider/v1"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            aria-label="Base URL"
          />
        </label>
        {urlInvalid && <p className="agent-field-error">只接受 http(s) 地址。</p>}
        <label className="agent-field">
          <span>API Key</span>
          <input
            type="password"
            className="agent-input"
            placeholder="仅存页面内存，刷新即清除"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            autoComplete="off"
            aria-label="API Key"
          />
        </label>
        <label className="agent-field">
          <span>模型名</span>
          <input
            type="text"
            className="agent-input"
            placeholder="如 gpt-4o-mini / qwen-plus"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            aria-label="模型名"
          />
        </label>
        <div className="agent-settings-actions">
          <button className="agent-btn primary" type="submit" disabled={!ready}>
            保存配置
          </button>
          <button className="agent-btn" type="button" onClick={runTest} disabled={!ready || testState === 'testing'}>
            {testState === 'testing' ? '测试中…' : '连接测试'}
          </button>
          <button className="agent-btn danger" type="button" onClick={clear}>
            清除 Key
          </button>
        </div>
      </form>

      {result && (
        <div className="agent-test-result">
          <p className={result.chat.ok ? 'ok' : 'fail'}>
            {result.chat.ok ? '✓ 普通聊天连通' : `✗ 普通聊天失败：${agentErrorText(result.chat.error?.code)}`}
          </p>
          <p className={result.tool.ok ? 'ok' : 'fail'}>
            {result.tool.ok ? '✓ 工具调用能力正常' : `✗ 工具调用失败：${agentErrorText(result.tool.error?.code)}`}
          </p>
        </div>
      )}

      <div className="agent-security-note">
        <p>· 源码片段会发送到你填写的服务商；模型费用由你与该服务商结算。</p>
        <p>· API Key 仅存页面内存，刷新或点击「清除 Key」即清除，不上传本站服务器。</p>
        <p>· 浏览器内存 Key 仍可能被页面脚本读取，并非绝对安全；停止生成不保证供应商零计费。</p>
        <p>· 工具只读、白名单化，仅访问当前仓库当前版本；BYOK 失败不会自动切换 QCA。</p>
      </div>
    </div>
  )
}