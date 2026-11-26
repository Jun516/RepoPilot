import { ToolNameSchema } from '@repopilot/tools'

export interface SiteContext {
  request: Request
  requestId?: string
  user?: { id: string } | null
}

export function stripFunctionPrefix(pathname: string): string | undefined {
  const match = pathname.match(/^\/(?:functions\/v1\/)?(?:app|app-d[0-9a-f]{32})(\/.*)?$/)
  if (!match) return undefined
  return match[1] ?? '/'
}

function json(value: unknown, status = 200): Response {
  return Response.json(value, { status, headers: { 'cache-control': 'no-store' } })
}

export function application() {
  return async (ctx: SiteContext): Promise<Response> => {
    const path = stripFunctionPrefix(new URL(ctx.request.url).pathname)
    if (path === undefined) return json({ error: { code: 'not_found' } }, 404)
    if (path === '/api/health' && ctx.request.method === 'GET') {
      return json({ ok: true, tools: ToolNameSchema.options })
    }
    return json({ error: { code: 'not_found' } }, 404)
  }
}